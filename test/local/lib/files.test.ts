import { existsSync, statSync, utimesSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isLocalCopyOlder, rimrafPromised } from '../../../src/lib/files.js';

describe('rimrafPromised()', () => {
	let testRoot: string;

	beforeEach(async () => {
		testRoot = await mkdtemp(join(tmpdir(), 'apify-cli-rimraf-'));
	});

	afterEach(async () => {
		await rm(testRoot, { recursive: true, force: true });
	});

	it('removes a nested directory tree given a single string path', async () => {
		const dir = join(testRoot, 'single');
		await mkdir(join(dir, 'nested'), { recursive: true });
		await writeFile(join(dir, 'nested', 'file.txt'), 'content');

		await rimrafPromised(dir);

		expect(existsSync(dir)).toBe(false);
	});

	it('removes every path when given an array', async () => {
		const dirA = join(testRoot, 'a');
		const dirB = join(testRoot, 'b');
		await mkdir(dirA);
		await mkdir(dirB);
		await writeFile(join(dirA, 'file.txt'), 'a');
		await writeFile(join(dirB, 'file.txt'), 'b');

		await rimrafPromised([dirA, dirB]);

		expect(existsSync(dirA)).toBe(false);
		expect(existsSync(dirB)).toBe(false);
	});

	it('resolves without throwing when the path does not exist', async () => {
		const missing = join(testRoot, 'does-not-exist');

		await expect(rimrafPromised(missing)).resolves.toBeUndefined();
	});

	it('resolves without throwing when an array mixes existing and missing paths', async () => {
		const existing = join(testRoot, 'existing');
		await mkdir(existing);
		const missing = join(testRoot, 'missing');

		await expect(rimrafPromised([existing, missing])).resolves.toBeUndefined();
		expect(existsSync(existing)).toBe(false);
	});
});

describe('isLocalCopyOlder()', () => {
	const HOUR_MS = 60 * 60 * 1000;
	let testRoot: string;

	beforeEach(async () => {
		testRoot = await mkdtemp(join(tmpdir(), 'apify-cli-local-copy-older-'));
		await writeFile(join(testRoot, 'main.js'), '');
		await writeFile(join(testRoot, 'package.json'), '{}');
	});

	afterEach(async () => {
		await rm(testRoot, { recursive: true, force: true });
	});

	const files = ['main.js', 'package.json'];

	it('is false without a modifiedAt', () => {
		expect(isLocalCopyOlder(undefined, files, testRoot)).toBe(false);
	});

	it('is false when a file is newer than the Actor', () => {
		expect(isLocalCopyOlder(new Date(Date.now() - HOUR_MS), files, testRoot)).toBe(false);
	});

	it('is true when the Actor is newer than every file', () => {
		expect(isLocalCopyOlder(new Date(Date.now() + HOUR_MS), files, testRoot)).toBe(true);
	});

	it('counts the ctime of a file whose mtime is old', () => {
		for (const file of files) utimesSync(join(testRoot, file), new Date('2000-01-01'), new Date('2000-01-01'));

		expect(isLocalCopyOlder(new Date(Date.now() - HOUR_MS), files, testRoot)).toBe(false);
	});

	it('is false when the Actor time equals the newest file time', () => {
		const newestSeconds = Math.ceil((Date.now() + HOUR_MS) / 1000);
		utimesSync(join(testRoot, 'main.js'), newestSeconds, newestSeconds);
		expect(statSync(join(testRoot, 'main.js')).mtimeMs).toBe(newestSeconds * 1000);

		expect(isLocalCopyOlder(new Date(newestSeconds * 1000), files, testRoot)).toBe(false);
	});
});

// Check the retry options delegated to fs.rm; these mocks do not exercise native retry timing.
describe('rimrafPromised() retry configuration', () => {
	const mockRm = (impl: (path: string, options: unknown) => Promise<unknown>) => {
		vi.doMock('node:fs/promises', async (importOriginal) => {
			const original = await importOriginal<typeof import('node:fs/promises')>();
			return { ...original, rm: vi.fn(impl) };
		});
	};

	it('passes maxRetries and retryDelay to fs.rm alongside recursive/force', async () => {
		vi.resetModules();
		mockRm(async () => undefined);

		const { rm: mockedRm } = await import('node:fs/promises');
		const { rimrafPromised: rimrafPromisedFresh } = await import('../../../src/lib/files.js');

		await rimrafPromisedFresh('/tmp/apify-cli-fake-path');

		expect(mockedRm).toHaveBeenCalledWith('/tmp/apify-cli-fake-path', {
			recursive: true,
			force: true,
			maxRetries: 10,
			retryDelay: 100,
		});
	});

	it('passes the same retry options to every path in an array', async () => {
		vi.resetModules();
		mockRm(async () => undefined);

		const { rm: mockedRm } = await import('node:fs/promises');
		const { rimrafPromised: rimrafPromisedFresh } = await import('../../../src/lib/files.js');

		await rimrafPromisedFresh(['/tmp/apify-cli-fake-a', '/tmp/apify-cli-fake-b']);

		expect(mockedRm).toHaveBeenCalledTimes(2);
		expect(mockedRm).toHaveBeenNthCalledWith(1, '/tmp/apify-cli-fake-a', {
			recursive: true,
			force: true,
			maxRetries: 10,
			retryDelay: 100,
		});
		expect(mockedRm).toHaveBeenNthCalledWith(2, '/tmp/apify-cli-fake-b', {
			recursive: true,
			force: true,
			maxRetries: 10,
			retryDelay: 100,
		});
	});

	it('propagates the fs.rm rejection unchanged', async () => {
		vi.resetModules();
		const originalError = Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
		mockRm(async () => {
			throw originalError;
		});

		const { rimrafPromised: rimrafPromisedFresh } = await import('../../../src/lib/files.js');

		await expect(rimrafPromisedFresh('/tmp/apify-cli-fake-path')).rejects.toBe(originalError);
	});
});
