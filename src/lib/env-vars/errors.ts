import process from 'node:process';

import { ApifyApiError } from 'apify-client';

import { CommandExitCodes } from '../consts.js';

/** Sets the exit code and throws; the command framework prints "Error: <message>" to stderr and keeps the code. */
export function envFail(message: string, exitCode: number = CommandExitCodes.InvalidInput): never {
	process.exitCode = exitCode;
	throw new Error(message);
}

/** A code such as ECONNREFUSED or ETIMEDOUT. */
const isErrorCode = (code: unknown): code is string => typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code);

/**
 * What to print about the error of a request that carried a value. The error's own text can repeat the request: for a
 * response that isn't in the API's error format, the message holds the whole body; the API's answer to a failed input
 * check (status 400) ends with the value it received; and the client's other errors quote what they received. So the
 * message is printed only when it's the API's own fixed text. Any other error is reduced to a status, a type, a code,
 * or a class name.
 */
export function describeWriteError(err: unknown): string {
	if (err instanceof ApifyApiError) {
		if (err.type && err.message && err.statusCode !== 400) return err.message;

		return `the API answered with status ${err.statusCode}${err.type ? ` (${err.type})` : ''}`;
	}

	const { code, name, cause } = (err ?? {}) as { code?: unknown; name?: unknown; cause?: { code?: unknown } };
	// The fetch of Node.js reports a network error as a TypeError and puts the code on its cause.
	const detail = [code, cause?.code].find(isErrorCode) ?? (typeof name === 'string' && name !== 'Error' ? name : '');

	return detail ? `the request failed (${detail})` : 'the request failed';
}
