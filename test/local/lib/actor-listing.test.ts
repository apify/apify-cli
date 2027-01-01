import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { inspect } from 'node:util';

import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';

const { default: axios } = await import('axios');
const { AUTH_FILE_PATH } = await import('../../../src/lib/consts.js');
const {
	fetchActorListing,
	getActorListingLabel,
	getActorListingStatus,
	getFailedListingChecks,
	renderActorListing,
	toActorListingJson,
} = await import('../../../src/lib/actor-listing.js');

type Listing = Parameters<typeof getActorListingLabel>[0];

const actorId = 'someActorId123';

function listing(overrides: Partial<Listing> = {}): Listing {
	return {
		state: 'PENDING',
		listedAt: null,
		delistedAt: null,
		gates: [],
		meetsOtherRequirements: true,
		...overrides,
	};
}

function failing(...gateIds: string[]) {
	return gateIds.map((gateId) => ({ gateId, isSatisfied: false }));
}

/** A check the platform has not evaluated, because the metric behind it is not collected yet. */
function unevaluated(...gateIds: string[]) {
	return gateIds.map((gateId) => ({ gateId, isSatisfied: null }));
}

useAuthSetup();

async function writeAuthFile() {
	const path = AUTH_FILE_PATH();

	await mkdir(dirname(path), { recursive: true });
	await writeFile(
		path,
		JSON.stringify({
			version: 2,
			activeProfile: 'user-id',
			profiles: {
				'user-id': {
					username: 'some-user',
					name: null,
					authMethod: 'token',
					expiresAt: null,
					hasRefreshToken: false,
					loggedInAt: null,
				},
			},
			token: 'apify_api_token',
		}),
	);
}

afterEach(() => {
	vitest.restoreAllMocks();
});

describe('getFailedListingChecks', () => {
	it('names only the checks that failed', () => {
		const checks = getFailedListingChecks(
			listing({
				gates: [
					{ gateId: 'HAS_README', isSatisfied: false },
					{ gateId: 'HAS_INPUT_SCHEMA', isSatisfied: true },
					{ gateId: 'HAS_OUTPUT_SCHEMA', isSatisfied: null },
				],
			}),
		);

		expect(checks).toEqual([{ id: 'HAS_README', title: 'README is missing' }]);
	});

	it('orders the checks the way Console does, whatever order the API sent them in', () => {
		const checks = getFailedListingChecks(listing({ gates: failing('NOT_DEPRECATED', 'HAS_README') }));

		expect(checks.map(({ id }) => id)).toEqual(['HAS_README', 'NOT_DEPRECATED']);
	});

	it('counts a check whose metric is not collected yet as neither passed nor failed', () => {
		expect(getFailedListingChecks(listing({ gates: unevaluated('HAS_README', 'HAS_INPUT_SCHEMA') }))).toEqual([]);
	});

	it('renders a check it does not know, since the platform decides which ones it enforces', () => {
		const checks = getFailedListingChecks(listing({ gates: failing('SOME_FUTURE_GATE') }));

		expect(checks).toEqual([{ id: 'SOME_FUTURE_GATE', title: 'Some future gate' }]);
	});

	it('puts an unknown check after the known ones', () => {
		const checks = getFailedListingChecks(listing({ gates: failing('SOME_FUTURE_GATE', 'HAS_README') }));

		expect(checks.map(({ id }) => id)).toEqual(['HAS_README', 'SOME_FUTURE_GATE']);
	});
});

describe('getActorListingStatus', () => {
	it('is pending while the platform has not decided', () => {
		expect(getActorListingStatus(listing({ state: 'PENDING' }), 0)).toBe('pending');
		expect(getActorListingStatus(listing({ state: 'PENDING', gates: failing('HAS_README') }), 1)).toBe('pending');
	});

	it('is listed for a listed Actor with no delisting warning', () => {
		expect(getActorListingStatus(listing({ state: 'LISTED' }), 0)).toBe('listed');
	});

	it('is at risk once a listed Actor is warned about delisting, whether or not a check failed', () => {
		const warned = listing({ state: 'LISTED', willBeDelistedAt: '2026-12-01T00:00:00.000Z' });

		expect(getActorListingStatus(warned, 1)).toBe('atRisk');
		// No failed check also means no check was evaluated, so it never outweighs the warning.
		expect(getActorListingStatus(warned, 0)).toBe('atRisk');
		expect(getActorListingStatus(listing({ state: 'LISTED' }), 1)).toBe('listed');
	});

	it('tells a delisted Actor from one that was never listed', () => {
		const failed = { state: 'DELISTED', gates: failing('HAS_README') } as const;

		expect(getActorListingStatus(listing({ ...failed, listedAt: '2026-01-01T00:00:00.000Z' }), 1)).toBe('delisted');
		expect(getActorListingStatus(listing(failed), 1)).toBe('notListed');
	});

	it('reports a delisted Actor with no failed check as pending, because the next pass will list it', () => {
		expect(getActorListingStatus(listing({ state: 'DELISTED' }), 0)).toBe('pending');
	});

	it('never names checks when a hidden requirement fails', () => {
		expect(getActorListingStatus(listing({ state: 'DELISTED', meetsOtherRequirements: false }), 2)).toBe(
			'otherGuidelines',
		);
		expect(
			getActorListingStatus(
				listing({ state: 'LISTED', willBeDelistedAt: '2026-12-01T00:00:00.000Z', meetsOtherRequirements: false }),
				2,
			),
		).toBe('otherGuidelines');
	});
});

describe('getActorListingLabel', () => {
	it('matches the badge Console shows', () => {
		expect(getActorListingLabel(listing({ state: 'PENDING' }))).toBe('Listing pending');
		expect(getActorListingLabel(listing({ state: 'LISTED' }))).toBe('Listed');
		expect(getActorListingLabel(listing({ state: 'DELISTED', gates: failing('HAS_README') }))).toBe('Not listed');
	});

	it('gives the delisting date for an Actor at risk', () => {
		const label = getActorListingLabel(
			listing({ state: 'LISTED', willBeDelistedAt: '2026-12-01T09:30:00.000Z', gates: failing('HAS_README') }),
		);

		expect(label).toBe('Delisting on 2026-12-01');
	});

	it('gives the delisting date even when no check has been evaluated yet', () => {
		const label = getActorListingLabel(
			listing({
				state: 'LISTED',
				willBeDelistedAt: '2026-12-01T09:30:00.000Z',
				gates: [...unevaluated('HAS_README', 'HAS_INPUT_SCHEMA'), { gateId: 'NOT_DEPRECATED', isSatisfied: true }],
			}),
		);

		expect(label).toBe('Delisting on 2026-12-01');
	});

	it('gives the delisting date of a listed Actor held to another guideline', () => {
		const label = getActorListingLabel(
			listing({
				state: 'LISTED',
				willBeDelistedAt: '2026-12-01T09:30:00.000Z',
				meetsOtherRequirements: false,
			}),
		);

		// The Actor is in the Store right now, so `Not listed` would be wrong as well as dateless.
		expect(label).toBe('Delisting on 2026-12-01');
	});
});

describe('renderActorListing', () => {
	it('names every failed check and links the publication tab', () => {
		const message = renderActorListing(
			listing({ state: 'DELISTED', gates: failing('HAS_README', 'HAS_INPUT_SCHEMA') }),
			{ actorId },
		);

		expect(message).toContain('Store listing: Not listed');
		expect(message).toContain('it fails 2 checks:');
		expect(message).toContain('  - README is missing');
		expect(message).toContain('  - Input schema is missing');
		expect(message).toContain(`https://console.apify.com/actors/${actorId}/publication`);
	});

	it('uses the singular for one failed check', () => {
		const message = renderActorListing(listing({ state: 'DELISTED', gates: failing('HAS_README') }), { actorId });

		expect(message).toContain('it fails 1 check:');
	});

	it('says nothing about the checks when a hidden requirement fails', () => {
		const message = renderActorListing(
			listing({ state: 'DELISTED', meetsOtherRequirements: false, gates: failing('HAS_README') }),
			{ actorId },
		);

		expect(message).toContain("Your Actor doesn't meet Apify Store guidelines.");
		expect(message).not.toContain('README');
	});

	it('keeps the delisting date of a listed Actor held to another guideline', () => {
		const message = renderActorListing(
			listing({ state: 'LISTED', willBeDelistedAt: '2026-12-01T09:30:00.000Z', meetsOtherRequirements: false }),
			{ actorId },
		);

		expect(message).toContain('Store listing: Delisting on 2026-12-01');
		expect(message).toContain("Your Actor doesn't meet Apify Store guidelines.");
	});

	it('is a status line and a link for a listed Actor', () => {
		const message = renderActorListing(listing({ state: 'LISTED' }), { actorId });

		expect(message.split('\n')).toEqual([
			'Store listing: Listed',
			`Publication tab: https://console.apify.com/actors/${actorId}/publication`,
		]);
	});

	it('lists no checks under a status that announces none', () => {
		// A listed Actor that has just broken a check sits here until the platform's next pass.
		const stillListed = renderActorListing(listing({ state: 'LISTED', gates: failing('HAS_README') }), { actorId });
		const stillPending = renderActorListing(listing({ state: 'PENDING', gates: failing('HAS_README') }), { actorId });

		expect(stillListed).not.toContain('README');
		expect(stillPending).not.toContain('README');
	});

	it('warns about the delisting without naming checks when none was evaluated', () => {
		const message = renderActorListing(
			listing({
				state: 'LISTED',
				listedAt: '2026-06-01T00:00:00.000Z',
				willBeDelistedAt: '2026-12-01T09:30:00.000Z',
				gates: unevaluated('HAS_README', 'HAS_INPUT_SCHEMA'),
			}),
			{ actorId },
		);

		expect(message.split('\n')).toEqual([
			'Store listing: Delisting on 2026-12-01',
			'Your Actor is at risk of being delisted from Apify Store.',
			`Publication tab: https://console.apify.com/actors/${actorId}/publication`,
		]);
	});

	it('routes the link through the organization an organization login runs under', () => {
		const message = renderActorListing(listing({ state: 'LISTED' }), {
			actorId,
			account: { id: 'org-id', organizationOwnerUserId: 'owner-id' },
		});

		expect(message).toContain(`https://console.apify.com/organization/org-id/actors/${actorId}/publication`);
	});
});

describe('toActorListingJson', () => {
	it('carries the platform response plus the status and checks the human output names', () => {
		const payload = toActorListingJson(listing({ state: 'DELISTED', gates: failing('HAS_README') }), { actorId });

		expect(payload).toEqual({
			state: 'DELISTED',
			listedAt: null,
			delistedAt: null,
			gates: [{ gateId: 'HAS_README', isSatisfied: false }],
			meetsOtherRequirements: true,
			status: 'notListed',
			failedChecks: [{ id: 'HAS_README', title: 'README is missing' }],
			url: `https://console.apify.com/actors/${actorId}/publication`,
		});
	});
});

describe('fetchActorListing', () => {
	it('returns the listing for a logged in account', async () => {
		await writeAuthFile();
		const spy = vitest.spyOn(axios, 'get').mockResolvedValue({ data: { data: listing({ state: 'LISTED' }) } });

		await expect(fetchActorListing(actorId)).resolves.toEqual(listing({ state: 'LISTED' }));

		const [url, config] = spy.mock.calls[0] as [string, { headers: Record<string, string> }];
		expect(url).toBe(`https://api.apify.com/v2/actors/${actorId}/listing`);
		expect(config.headers.Authorization).toBe('Bearer apify_api_token');
	});

	it('stays silent on a non-2xx', async () => {
		await writeAuthFile();
		vitest.spyOn(axios, 'get').mockRejectedValue(new Error('Request failed with status code 404'));

		await expect(fetchActorListing(actorId)).resolves.toBeNull();
	});

	it('stays silent on a 200 that is not a listing', async () => {
		await writeAuthFile();
		vitest.spyOn(axios, 'get').mockResolvedValue({ data: { data: { state: 'SOMETHING_ELSE' } } });

		await expect(fetchActorListing(actorId)).resolves.toBeNull();
	});

	it('stays silent when a date the status depends on is missing', async () => {
		await writeAuthFile();
		const { listedAt, ...withoutListedAt } = listing({ state: 'DELISTED' });
		vitest.spyOn(axios, 'get').mockResolvedValue({ data: { data: withoutListedAt } });

		await expect(fetchActorListing(actorId)).resolves.toBeNull();
	});

	it('keeps the path of a custom API base URL', async () => {
		await writeAuthFile();
		vitest.stubEnv('APIFY_CLIENT_BASE_URL', 'http://localhost:3000/api');
		const spy = vitest.spyOn(axios, 'get').mockResolvedValue({ data: { data: listing() } });

		await fetchActorListing(actorId);

		expect(spy.mock.calls[0][0]).toBe(`http://localhost:3000/api/v2/actors/${actorId}/listing`);
	});

	it('makes no request when nobody is logged in', async () => {
		const spy = vitest.spyOn(axios, 'get');

		await expect(fetchActorListing(actorId)).resolves.toBeNull();
		expect(spy).not.toHaveBeenCalled();
	});

	it('stays silent when a gate has no id', async () => {
		await writeAuthFile();
		const malformed = { ...listing({ state: 'DELISTED', delistedAt: '2026-01-01T00:00:00.000Z' }) };
		malformed.gates = [{ isSatisfied: false }] as never;
		vitest.spyOn(axios, 'get').mockResolvedValue({ data: { data: malformed } });

		await expect(fetchActorListing(actorId)).resolves.toBeNull();
	});

	it('keeps the token out of the debug output', async () => {
		await writeAuthFile();
		vitest.stubEnv('APIFY_CLI_DEBUG', '1');
		// The shape axios rejects with: the bearer token is on the request it already sent.
		vitest.spyOn(axios, 'get').mockRejectedValue(
			Object.assign(new Error('Request failed with status code 403'), {
				code: 'ERR_BAD_REQUEST',
				config: { headers: { Authorization: 'Bearer apify_api_token' } },
				request: { _header: 'GET /v2 HTTP/1.1\r\nAuthorization: Bearer apify_api_token\r\n' },
				response: { status: 403 },
			}),
		);
		const printed: string[] = [];
		vitest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
			printed.push(args.map((arg) => inspect(arg, { depth: 8 })).join(' '));
		});

		await expect(fetchActorListing(actorId)).resolves.toBeNull();

		expect(printed.join('\n')).not.toContain('apify_api_token');
		expect(printed.join('\n')).toContain('403');
	});
});
