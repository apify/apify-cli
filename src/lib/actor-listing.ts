import process from 'node:process';

import axios, { type AxiosError } from 'axios';

import { resolveAuth } from './auth.js';
import { getConsoleRoutePrefix, getConsoleUrl, type ConsoleAccount } from './console-url.js';
import { APIFY_CLIENT_DEFAULT_HEADERS } from './consts.js';
import { useCLIMetadata } from './hooks/useCLIMetadata.js';
import { cliDebugPrint } from './utils/cliDebugPrint.js';

const DEFAULT_API_BASE_URL = 'https://api.apify.com';

/** The listing runs alongside the command the user asked for, so the lookup gets one short attempt. */
const LISTING_LOOKUP_TIMEOUT_MILLIS = 3_000;

/** As the listing endpoint returns it. Unset `isListed` is reported as `PENDING`. */
export type ActorListingState = 'PENDING' | 'LISTED' | 'DELISTED';

export interface ActorListingGateResult {
	gateId: string;
	/** `null` while the metric behind the check has not been collected yet. */
	isSatisfied: boolean | null;
}

export interface ActorListing {
	state: ActorListingState;
	listedAt: string | null;
	delistedAt: string | null;
	/** Set once a listed Actor is warned about delisting. Absent until the platform starts sending it. */
	willBeDelistedAt?: string | null;
	gates: ActorListingGateResult[];
	meetsOtherRequirements: boolean;
}

/**
 * What the Actor's listing amounts to for the creator. Mirrors the banner Console shows on the
 * publication tab, so the two never disagree about the same Actor.
 */
export type ActorListingStatus = 'pending' | 'listed' | 'atRisk' | 'notListed' | 'delisted' | 'otherGuidelines';

/**
 * Titles of the checks a creator may see. The platform reads the enforced checks from its own
 * configuration, so this is an open set - an id missing here is rendered from the id itself.
 */
const LISTING_CHECK_TITLES: Record<string, string> = {
	HAS_README: 'README is missing',
	NOT_TEMPLATE_README: 'README looks like a template',
	NOT_TEMPLATE_NAME: 'Actor name is still the default',
	HAS_INPUT_SCHEMA: 'Input schema is missing',
	HAS_OUTPUT_SCHEMA: 'Output schema is missing',
	NOT_DEPRECATED: 'Actor is deprecated',
};

/** The order Console lists the checks in. Anything else follows, in the order the API sent it. */
const LISTING_CHECK_ORDER = Object.keys(LISTING_CHECK_TITLES);

function titleForGate(gateId: string) {
	const known = LISTING_CHECK_TITLES[gateId];
	if (known) return known;

	const words = gateId.toLowerCase().replaceAll('_', ' ');

	return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The checks the Actor fails, in Console's order. A check whose metric is not collected yet counts
 * as neither passed nor failed.
 */
export function getFailedListingChecks({ gates }: Pick<ActorListing, 'gates'>) {
	const failed = gates.filter(({ isSatisfied }) => isSatisfied === false);

	return failed
		.map(({ gateId }) => ({ id: gateId, title: titleForGate(gateId) }))
		.sort((a, b) => {
			const left = LISTING_CHECK_ORDER.indexOf(a.id);
			const right = LISTING_CHECK_ORDER.indexOf(b.id);

			return (left === -1 ? LISTING_CHECK_ORDER.length : left) - (right === -1 ? LISTING_CHECK_ORDER.length : right);
		});
}

/**
 * The checks read the current metrics while the listing state only changes on the platform's next
 * pass, so an Actor that passes every check is reported as that pass will leave it. A check the
 * creator cannot see is never named, it only turns the whole listing into `otherGuidelines`.
 */
export function getActorListingStatus(listing: ActorListing, failedCheckCount: number): ActorListingStatus {
	const { state, willBeDelistedAt, listedAt, meetsOtherRequirements } = listing;

	if (state === 'LISTED') {
		if (willBeDelistedAt && !meetsOtherRequirements) return 'otherGuidelines';

		// Console also asks for a failed check here, but a metric that is not collected yet reads as
		// `null` rather than as a pass, so that test drops the delisting date on the Actors it matters
		// most to. The date is worth the divergence.
		return willBeDelistedAt ? 'atRisk' : 'listed';
	}

	if (state === 'PENDING') return 'pending';
	if (!meetsOtherRequirements) return 'otherGuidelines';
	if (!failedCheckCount) return 'pending';

	return listedAt ? 'delisted' : 'notListed';
}

const LISTING_STATUS_LABELS: Record<Exclude<ActorListingStatus, 'atRisk'>, string> = {
	pending: 'Listing pending',
	listed: 'Listed',
	notListed: 'Not listed',
	delisted: 'Not listed',
	otherGuidelines: 'Not listed',
};

/** The short label shown next to PUBLIC, matching the badge Console shows for the same Actor. */
export function getActorListingLabel(listing: ActorListing): string {
	const failedChecks = getFailedListingChecks(listing);

	return labelForStatus(listing, getActorListingStatus(listing, failedChecks.length));
}

function labelForStatus(listing: ActorListing, status: ActorListingStatus) {
	// A delisting date is only set on a listed Actor, so every other label would read `Not listed`
	// for one that is in the Store right now, and would drop the date its creator has to act on.
	if (status === 'atRisk' || listing.willBeDelistedAt) {
		return `Delisting on ${formatListingDate(listing.willBeDelistedAt!)}`;
	}

	return LISTING_STATUS_LABELS[status];
}

function formatListingDate(value: string) {
	const date = new Date(value);

	return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

function checkWord(count: number) {
	return count === 1 ? 'check' : 'checks';
}

/** Where the creator sees the listing in full, including the checks the CLI does not name. */
export function getPublicationTabUrl(actorId: string, account?: ConsoleAccount) {
	return `${getConsoleUrl()}${getConsoleRoutePrefix(account) ?? ''}/actors/${actorId}/publication`;
}

export interface RenderActorListingOptions {
	actorId: string;
	account?: ConsoleAccount;
}

/**
 * The listing block printed after a push of a public Actor: where the Actor stands, which checks it
 * fails, and where to read the rest. States the facts only - what to change about a failed check is
 * on the publication tab.
 */
export function renderActorListing(listing: ActorListing, { actorId, account }: RenderActorListingOptions): string {
	const failedChecks = getFailedListingChecks(listing);
	const status = getActorListingStatus(listing, failedChecks.length);
	const count = failedChecks.length;

	const lines = [`Store listing: ${labelForStatus(listing, status)}`];

	// The checks are listed by the same branch that announces them, so a sentence ending in a count
	// can never lose its list, and a status that names no count can never grow one.
	const checkLines = failedChecks.map(({ title }) => `  - ${title}`);

	switch (status) {
		case 'pending':
			lines.push("Listing checks are running. We'll notify you once they finish.");
			break;
		case 'atRisk':
			lines.push(
				count
					? `Your Actor is at risk of being delisted from Apify Store because it fails ${count} ${checkWord(count)}:`
					: 'Your Actor is at risk of being delisted from Apify Store.',
				...checkLines,
			);
			break;
		case 'delisted':
			lines.push(
				`Your Actor has been delisted from Apify Store because it fails ${count} ${checkWord(count)}:`,
				...checkLines,
			);
			break;
		case 'notListed':
			lines.push(
				`Your Actor is published, but it isn't listed in Apify Store yet because it fails ${count} ${checkWord(count)}:`,
				...checkLines,
			);
			break;
		case 'otherGuidelines':
			lines.push("Your Actor doesn't meet Apify Store guidelines.");
			break;
		case 'listed':
			break;
	}

	lines.push(`Publication tab: ${getPublicationTabUrl(actorId, account)}`);

	return lines.join('\n');
}

/** The listing as `--json` reports it, with the status the human output names. */
export interface ActorListingJson extends ActorListing {
	status: ActorListingStatus;
	failedChecks: { id: string; title: string }[];
	url: string;
}

export function toActorListingJson(listing: ActorListing, { actorId, account }: RenderActorListingOptions) {
	const failedChecks = getFailedListingChecks(listing);

	return {
		...listing,
		status: getActorListingStatus(listing, failedChecks.length),
		failedChecks,
		url: getPublicationTabUrl(actorId, account),
	} satisfies ActorListingJson;
}

function isActorListing(value: unknown): value is ActorListing {
	const candidate = value as ActorListing | undefined;

	return (
		!!candidate &&
		['PENDING', 'LISTED', 'DELISTED'].includes(candidate.state) &&
		// A missing `listedAt` would silently turn a delisted Actor into one that was never listed.
		isNullableString(candidate.listedAt) &&
		isNullableString(candidate.delistedAt) &&
		Array.isArray(candidate.gates) &&
		// `titleForGate` reads `gateId`; an element without one would throw out of a finished push.
		candidate.gates.every((gate) => typeof gate?.gateId === 'string') &&
		typeof candidate.meetsOtherRequirements === 'boolean'
	);
}

function isNullableString(value: unknown) {
	return value === null || typeof value === 'string';
}

/**
 * The listing of an Actor the current account may write.
 *
 * Returns `null` for every kind of failed lookup - no token, a refused or timed out request, a
 * non-2xx status, or a 200 that is not a listing. The listing is extra information on top of the
 * command the user asked for, so not knowing it must stay silent rather than throw. A 403 is the
 * normal answer for an Actor the account cannot write.
 */
export async function fetchActorListing(actorId: string): Promise<ActorListing | null> {
	try {
		const auth = await resolveAuth();

		if (!auth) {
			cliDebugPrint('fetchActorListing', 'No token available, skipping the lookup');

			return null;
		}

		const metadata = useCLIMetadata();
		// Appended rather than resolved as an absolute path: `APIFY_CLIENT_BASE_URL` may carry a path
		// of its own, which `new URL('/v2/...', base)` would drop, and ApifyClient keeps.
		const baseUrl = (process.env.APIFY_CLIENT_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
		const url = `${baseUrl}/v2/actors/${encodeURIComponent(actorId)}/listing`;

		// axios rather than `fetch`, so the lookup honors HTTP_PROXY/HTTPS_PROXY/NO_PROXY like every
		// other request the CLI makes - Node's global fetch ignores them.
		const { data } = await axios.get<{ data?: unknown }>(url, {
			timeout: LISTING_LOOKUP_TIMEOUT_MILLIS,
			headers: {
				...APIFY_CLIENT_DEFAULT_HEADERS,
				Authorization: `Bearer ${auth.token}`,
				'User-Agent': `Apify CLI/${metadata.version} (https://github.com/apify/apify-cli)`,
			},
		});

		if (!isActorListing(data?.data)) {
			cliDebugPrint('fetchActorListing', 'Listing response has an unexpected shape', { body: data });

			return null;
		}

		return data.data;
	} catch (err) {
		// Only the fields that say what went wrong: an axios error carries the request headers, and
		// `cliDebugPrint` would print the `Authorization` bearer token with them.
		const { message, code, response } = err as AxiosError;

		cliDebugPrint('fetchActorListing', 'Failed to look up the Actor listing', {
			message,
			code,
			status: response?.status,
		});

		return null;
	}
}
