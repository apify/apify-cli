import { ApifyApiError, InvalidResponseBodyError } from 'apify-client';

import { describeWriteError } from '../../../../src/lib/env-vars/errors.js';

const VALUE = 's3cr3t-sentinel';

// Real errors of apify-client, not look-alikes: describeWriteError tells the errors apart by their class.
const apiError = (status: number, data: unknown) =>
	ApifyApiError.fromResponse({ status, data, config: {}, headers: {} } as never, 1);

describe('describeWriteError', () => {
	it('returns the message of an API error that has a type and a status other than 400', () => {
		const error = apiError(403, {
			error: { type: 'env-var-already-exists', message: 'Environment variable with this name already exists' },
		});

		expect(describeWriteError(error)).toBe('Environment variable with this name already exists');
	});

	it.each([
		[
			'a 400 with a type',
			apiError(400, { error: { type: 'invalid-value', message: `Invalid value provided. Received "${VALUE}"` } }),
			'the API answered with status 400 (invalid-value)',
		],
		['a 400 without a type', apiError(400, { request: { value: VALUE } }), 'the API answered with status 400'],
		[
			'a body that is not in the error format of the API',
			apiError(422, { request: { value: VALUE } }),
			'the API answered with status 422',
		],
		[
			'a server error with a body that is not JSON',
			apiError(502, `<html>${VALUE}</html>`),
			'the API answered with status 502',
		],
	])('returns the status and the type, and never the message, of %s', (_, error, expected) => {
		expect(error.message).toContain(VALUE);
		expect(describeWriteError(error)).toBe(expected);
	});

	it('returns the status and the type of an API error that has a type and no message', () => {
		const error = apiError(403, { error: { type: 'insufficient-permissions' } });

		expect(error.message).toBe('');
		expect(describeWriteError(error)).toBe('the API answered with status 403 (insufficient-permissions)');
	});

	it.each([
		[
			'its code',
			Object.assign(new Error(`connect ECONNREFUSED after ${VALUE} was sent`), { code: 'ECONNREFUSED' }),
			'the request failed (ECONNREFUSED)',
		],
		[
			'the code of its cause, where the fetch of Node.js puts it',
			new TypeError('fetch failed', {
				cause: Object.assign(new Error(`connect ETIMEDOUT after ${VALUE} was sent`), { code: 'ETIMEDOUT' }),
			}),
			'the request failed (ETIMEDOUT)',
		],
		[
			'its class name when its code is of another kind',
			new InvalidResponseBodyError({} as never, new SyntaxError(`Unexpected token in ${VALUE}`)),
			'the request failed (InvalidResponseBodyError)',
		],
		[
			'its name when it has no code, as the timeout of the client',
			new DOMException(`timeout of 1000ms exceeded after ${VALUE} was sent`, 'TimeoutError'),
			'the request failed (TimeoutError)',
		],
		['nothing more when it is a plain Error', new Error(`Sending ${VALUE} failed`), 'the request failed'],
		['nothing more when it is not an Error', `Sending ${VALUE} failed`, 'the request failed'],
		['nothing more when it is undefined', undefined, 'the request failed'],
	])('reduces an error that is not from the API to %s', (_, error, expected) => {
		expect(describeWriteError(error)).toBe(expected);
	});
});
