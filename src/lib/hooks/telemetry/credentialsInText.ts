import process from 'node:process';

import { APIFY_ENV_VARS } from '@apify/consts';

import { listProfiles } from '../../auth-file.js';
import { ensureCredentialsCurrent, getSecret, SECRET_KINDS } from '../../credentials.js';
import { cliDebugPrint } from '../../utils/cliDebugPrint.js';

const MASK = '***';

/** Anything shorter is too likely to match ordinary text by accident. */
const MIN_STORED_SECRET_LENGTH = 8;

// Mirrors the MCP server's `maskAccessKeyTokens`: any `apify_<type>_` or `integration_api_token_` prefix
// followed by the secret. A look-alike word such as `apify_proxy_groups` doesn't match.
const PREFIXED_TOKEN_REGEX =
	/((?:apify(?:_[a-z]{1,16}){1,4}|integration_api_token)_)(?:(?!apify_|integration_api_token_)[a-zA-Z0-9]){20,36}/g;

// A value handed to something named like a credential: `--token abc…`, `?token=abc…`, `APIFY_TOKEN=abc…`,
// `"password": "abc…"`, `Bearer abc…`. Catches tokens that carry no prefix.
// A bare space only counts after a flag or `Bearer`, so prose such as "Invalid token ApifyApiError401" doesn't match.
// `-t` is the short form of `--token` in `apify login`.
// The value runs to whitespace or a quote, because a password can hold any other character.
const KEYED_SECRET_REGEX =
	/((?:token|password|passwd|secret|api[_-]?key)["']?\s*[=:]\s*["']?|--[\w-]*(?:token|password|passwd|secret|api[_-]?key)\s+["']?|(?<=^|\s)-t(?:\s+|=)["']?|bearer\s+)([^\s"'`]{16,})/gi;

// The password in `scheme://user:password@host`, such as a proxy URL.
const URL_PASSWORD_REGEX = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@?#"'`]+:)([^\s/@?#"'`]+)(?=@)/gi;

const PLACEHOLDER_REGEX = /^(?:<[^>]*>|\$\{?\w+\}?|\*+)$/;

const CODE_REFERENCE_REGEX = /^[A-Za-z_]+(?:\.[A-Za-z_]+)+$/;

/**
 * A digit or mixed case, so a long word or a placeholder such as `YOUR_APIFY_TOKEN_HERE` isn't taken for a secret.
 * Neither is a reference to where the secret lives, such as `process.env.APIFY_TOKEN`.
 */
function looksGenerated(value: string) {
	// Code and prose wrap the value: `${process.env.APIFY_TOKEN}`, `token: process.env.APIFY_TOKEN })`.
	const core = value.replace(/^[$({<[]+/, '').replace(/[)\]}>,;.:!?]+$/, '');

	if (CODE_REFERENCE_REGEX.test(core)) return false;

	return /\d/.test(core) || (/[a-z]/.test(core) && /[A-Z]/.test(core));
}

/** Replaces every credential recognised by its shape with `***`. A prefixed token keeps its prefix. */
export function maskCredentials(text: string): string {
	return text
		.replace(PREFIXED_TOKEN_REGEX, `$1${MASK}`)
		.replace(URL_PASSWORD_REGEX, (match, prefix: string, password: string) =>
			PLACEHOLDER_REGEX.test(password) ? match : `${prefix}${MASK}`,
		)
		.replace(KEYED_SECRET_REGEX, (match, key: string, value: string) =>
			looksGenerated(value) ? `${key}${MASK}` : match,
		);
}

/** {@link maskCredentials} for every string in a JSON-like value. */
export function maskCredentialsDeep<T>(value: T): T {
	if (typeof value === 'string') return maskCredentials(value) as T;
	if (Array.isArray(value)) return value.map(maskCredentialsDeep) as T;

	if (value && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskCredentialsDeep(item)])) as T;
	}

	return value;
}

/**
 * Every credential this machine holds for the CLI: the ones in the environment and each stored account's.
 * These are matched verbatim, which is the only way to recognise a token that has no prefix.
 */
async function ownCredentials(): Promise<string[]> {
	const found: (string | undefined)[] = [process.env[APIFY_ENV_VARS.TOKEN], process.env[APIFY_ENV_VARS.PROXY_PASSWORD]];

	const attempt = async (read: () => Promise<void> | void) => {
		try {
			await read();
		} catch (error) {
			cliDebugPrint('credentialsInText', 'failed to read the stored credentials', error);
		}
	};

	await attempt(ensureCredentialsCurrent);

	let profileIds: string[] = [];
	await attempt(() => {
		profileIds = listProfiles().map(({ id }) => id);
	});

	for (const id of profileIds) {
		for (const kind of SECRET_KINDS) {
			// One unreadable secret mustn't leave the other accounts' tokens unmasked.
			await attempt(async () => {
				found.push(await getSecret(id, kind));
			});
		}
	}

	return found.map((value) => value?.trim() ?? '').filter((value) => value.length >= MIN_STORED_SECRET_LENGTH);
}

/**
 * Masks credentials in text the user typed for `apify feedback`: this machine's own credentials, matched verbatim,
 * then anything shaped like a token or password. Reads the stored credentials once for all fields.
 * `masked` names the fields that changed.
 */
export async function maskCredentialsInFeedback<Field extends string>(
	fields: Record<Field, string | undefined>,
): Promise<{ fields: Record<Field, string | undefined>; masked: Field[] }> {
	// Longest first, so a credential that contains another one is replaced whole.
	const credentials = (await ownCredentials()).sort((a, b) => b.length - a.length);

	const result = { ...fields };
	const masked: Field[] = [];

	for (const name of Object.keys(fields) as Field[]) {
		const original = fields[name];
		if (original === undefined) continue;

		let text = original;
		for (const credential of credentials) text = text.replaceAll(credential, MASK);
		text = maskCredentials(text);

		if (text !== original) {
			result[name] = text;
			masked.push(name);
		}
	}

	return { fields: result, masked };
}
