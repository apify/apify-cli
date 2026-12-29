import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import process from 'node:process';

import { ApifyClient } from 'apify-client';

import {
	createPlatformEnvVar,
	deletePlatformEnvVar,
	getPlatformEnvVar,
	listPlatformEnvVars,
	updatePlatformEnvVar,
	validateEnvVarName,
	validateEnvVarValue,
} from '../../../../src/lib/env-vars/platform.js';
import type { EnvTarget } from '../../../../src/lib/env-vars/target.js';

const targetWithClient = (client: unknown): EnvTarget => ({
	client: client as ApifyClient,
	actorDir: '/actor',
	actor: { id: 'actor-1', username: 'tester', name: 'my-actor' },
	actorLabel: 'tester/my-actor',
	versionNumber: '0.0',
	versionSource: 'default',
});

const targetListing = (items: Record<string, unknown>[]): EnvTarget =>
	targetWithClient({
		actor: () => ({ version: () => ({ envVars: () => ({ list: async () => ({ total: items.length, items }) }) }) }),
	});

describe('listPlatformEnvVars', () => {
	it('drops the value of a secret even when the API returns one, and keeps the platform order', async () => {
		const envVars = await listPlatformEnvVars(
			targetListing([
				{ name: 'Z_PLAIN', value: 'plain-value', isSecret: false },
				{ name: 'A_SECRET', value: 's3cr3t-sentinel', valueHash: 'hash', isSecret: true },
				{ name: 'NO_TYPE', value: 'v' },
			]),
		);

		expect(envVars).toEqual([
			{ name: 'Z_PLAIN', isSecret: false, value: 'plain-value' },
			{ name: 'A_SECRET', isSecret: true },
			{ name: 'NO_TYPE', isSecret: false, value: 'v' },
		]);
		expect(JSON.stringify(envVars)).not.toContain('s3cr3t-sentinel');
	});

	it('gives a plain variable without a value an empty one', async () => {
		await expect(listPlatformEnvVars(targetListing([{ name: 'EMPTY', isSecret: false }]))).resolves.toEqual([
			{ name: 'EMPTY', isSecret: false, value: '' },
		]);
	});
});

describe('getPlatformEnvVar', () => {
	const targetWith = (item: Record<string, unknown> | undefined) =>
		targetWithClient({ actor: () => ({ version: () => ({ envVar: () => ({ get: async () => item }) }) }) });

	it('drops the value of a secret', async () => {
		await expect(
			getPlatformEnvVar(
				targetWith({ name: 'API_KEY', value: 's3cr3t-sentinel', valueHash: 'hash', isSecret: true }),
				'API_KEY',
			),
		).resolves.toEqual({ name: 'API_KEY', isSecret: true });
	});

	it('keeps the value of a plain variable', async () => {
		await expect(
			getPlatformEnvVar(targetWith({ name: 'LOG_LEVEL', value: 'debug', isSecret: false }), 'LOG_LEVEL'),
		).resolves.toEqual({ name: 'LOG_LEVEL', isSecret: false, value: 'debug' });
	});

	it('returns undefined for a missing variable', async () => {
		await expect(getPlatformEnvVar(targetWith(undefined), 'MISSING')).resolves.toBeUndefined();
	});
});

describe('platform env var writes', () => {
	const calls: { method: string; actorId: string; version: string; name?: string; body?: unknown }[] = [];
	const target = targetWithClient({
		// A write function swaps the logger of the HTTP client while its request carries a value.
		httpClient: { logger: { LEVELS: { OFF: 0 }, child: () => ({}) } },
		actor: (actorId: string) => ({
			version: (version: string) => ({
				envVars: () => ({ create: async (body: unknown) => calls.push({ method: 'create', actorId, version, body }) }),
				envVar: (name: string) => ({
					update: async (body: unknown) => calls.push({ method: 'update', actorId, version, name, body }),
					delete: async () => calls.push({ method: 'delete', actorId, version, name }),
				}),
			}),
		}),
	});

	beforeEach(() => {
		calls.length = 0;
	});

	it('creates a variable on the target version', async () => {
		await createPlatformEnvVar(target, { name: 'A', value: 'v', isSecret: false });

		expect(calls).toEqual([
			{ method: 'create', actorId: 'actor-1', version: '0.0', body: { name: 'A', value: 'v', isSecret: false } },
		]);
	});

	it('always sends the type on update', async () => {
		await updatePlatformEnvVar(target, { name: 'A', value: 'v', isSecret: false });
		await updatePlatformEnvVar(target, { name: 'A', value: 'v', isSecret: true });

		expect(calls.map(({ body }) => body)).toEqual([
			{ name: 'A', value: 'v', isSecret: false },
			{ name: 'A', value: 'v', isSecret: true },
		]);
		expect(calls[0]).toMatchObject({ method: 'update', actorId: 'actor-1', version: '0.0', name: 'A' });
	});

	it('deletes a variable', async () => {
		await deletePlatformEnvVar(target, 'A');

		expect(calls).toEqual([{ method: 'delete', actorId: 'actor-1', version: '0.0', name: 'A' }]);
	});
});

describe('platform env var writes that the API client retries', () => {
	const VALUE = 's3cr3t-sentinel';

	let server: Server;
	let client: ApifyClient;
	let requests: number;

	beforeEach(async () => {
		requests = 0;
		// Answers like a gateway that repeats the request: a status the client retries, and a body that isn't an API error.
		server = createServer((request, response) => {
			requests++;
			const chunks: Buffer[] = [];
			request
				.on('data', (chunk: Buffer) => chunks.push(chunk))
				.on('end', () => {
					response.writeHead(502, { 'content-type': 'application/json' });
					response.end(JSON.stringify({ request: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
				});
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

		const { port } = server.address() as AddressInfo;
		client = new ApifyClient({
			baseUrl: `http://127.0.0.1:${port}`,
			token: 'test-token',
			minDelayBetweenRetriesMillis: 1,
		});
	});

	afterEach(async () => {
		await new Promise((resolve) => server.close(resolve));
	});

	it.each([
		['create', createPlatformEnvVar],
		['update', updatePlatformEnvVar],
	])('%s keeps the retry warning of the client, which holds the value, out of the output', async (_, write) => {
		const printed: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
			vitest.spyOn(console, method).mockImplementation((...args) => {
				printed.push(args.join(' '));
			});
		}
		const { logger } = client.httpClient;

		// The error itself still holds the value: the caller reduces it before it prints it.
		await expect(write(targetWithClient(client), { name: 'A', value: VALUE, isSecret: true })).rejects.toMatchObject({
			statusCode: 502,
			message: expect.stringContaining(VALUE),
		});

		expect(requests).toBe(9);
		expect(printed.join('\n')).not.toContain(VALUE);
		expect(client.httpClient.logger).toBe(logger);
	});
});

describe('env var validation', () => {
	let originalExitCode: typeof process.exitCode;

	beforeEach(() => {
		originalExitCode = process.exitCode;
		process.exitCode = undefined;
	});

	afterEach(() => {
		process.exitCode = originalExitCode;
	});

	it.each(['A', 'my-var.1', 'A'.repeat(100)])('accepts the name %s', (name) => {
		expect(() => validateEnvVarName(name)).not.toThrow();
	});

	it.each([
		['an empty name', '', "can't be empty"],
		['a name longer than 100 characters', 'A'.repeat(101), 'at most 100 characters'],
		['a name with "="', 'API_KEY=s3cr3t-sentinel', 'can\'t contain "="'],
	])('rejects %s with exit code 5', (_, name, message) => {
		expect(() => validateEnvVarName(name)).toThrow(message);
		expect(process.exitCode).toBe(5);
	});

	it('does not echo a name that holds "=", which may carry a value', () => {
		expect(() => validateEnvVarName('API_KEY=s3cr3t-sentinel')).toThrow(
			expect.objectContaining({ message: expect.not.stringContaining('s3cr3t-sentinel') }),
		);
	});

	it.each(['x', 'x'.repeat(50_000)])('accepts a value of length %#', (value) => {
		expect(() => validateEnvVarValue('A', value)).not.toThrow();
	});

	it.each([
		['an empty value', '', 'The value of API_KEY is empty.'],
		['a value longer than 50 000 characters', 's3cr3t-sentinel'.repeat(4000), 'longer than 50000 characters'],
	])('rejects %s without printing it', (_, value, message) => {
		expect(() => validateEnvVarValue('API_KEY', value)).toThrow(message);
		expect(process.exitCode).toBe(5);
		expect(() => validateEnvVarValue('API_KEY', value)).toThrow(
			expect.objectContaining({ message: expect.not.stringContaining('s3cr3t-sentinel') }),
		);
	});
});
