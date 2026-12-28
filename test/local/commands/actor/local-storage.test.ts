import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ActorPushDataCommand } from '../../../../src/commands/actor/push-data.js';
import { ActorSetValueCommand } from '../../../../src/commands/actor/set-value.js';
import { outputRecordFromDefaultStore, setRecordInDefaultStore } from '../../../../src/lib/actor.js';
import { testRunCommand } from '../../../../src/lib/command-framework/apify-command.js';
import { readStdin } from '../../../../src/lib/commands/read-stdin.js';
import { writeKvsRecord } from '../../../../src/lib/kvs-metadata.js';
import { useTempPath } from '../../../__setup__/hooks/useTempPath.js';

vitest.mock('../../../../src/lib/commands/read-stdin.js', async (importOriginal) => ({
	...(await importOriginal()),
	readStdin: vitest.fn(),
}));

const { beforeAllCalls, afterAllCalls, joinPath } = useTempPath('local-storage', {
	create: true,
	remove: true,
	cwd: false,
	cwdParent: false,
});

beforeAll(beforeAllCalls);
afterAll(afterAllCalls);

afterEach(() => {
	vitest.unstubAllEnvs();
	vitest.restoreAllMocks();
});

let counter = 0;

const json = (value: unknown) => JSON.stringify(value, null, 2);

// What each SDK wrote for `setValue('A', {x:1})`, `setValue('TXT', 'hello', text/plain)` and two `pushData` calls.
const SDK_FILES: Record<string, Record<string, string>> = {
	js3: {
		'key_value_stores/default/A.json': json({ x: 1 }),
		'key_value_stores/default/TXT.txt': 'hello',
	},
	js4: {
		'key_value_stores/default/__metadata__.json': json({ id: 'X4nSx7ClqiWtRanOA', name: null }),
		'key_value_stores/default/A': json({ x: 1 }),
		'key_value_stores/default/A.__metadata__.json': json({ key: 'A', contentType: 'application/json' }),
		'key_value_stores/default/TXT': 'hello',
		'key_value_stores/default/TXT.__metadata__.json': json({ key: 'TXT', contentType: 'text/plain' }),
		'datasets/default/__metadata__.json': json({ id: 'uP5nTwC6bT434IdVA', name: null, itemCount: 2 }),
	},
	py: {
		'key_value_stores/default/__metadata__.json': json({ id: 'K66hNcBGVQMqEoyUR', name: null }),
		'key_value_stores/default/A': json({ x: 1 }),
		'key_value_stores/default/A.__metadata__.json': json({ key: 'A', content_type: 'application/json' }),
		'key_value_stores/default/TXT': 'hello',
		'key_value_stores/default/TXT.__metadata__.json': json({ key: 'TXT', content_type: 'text/plain' }),
		'datasets/default/__metadata__.json': json({ id: 'OUxEcCBwVneFwTiN2', name: null, item_count: 2 }),
	},
};

/** Write what the given SDK leaves on disk (or nothing) to a fresh temp folder and point the CLI at it. */
function useStorage(sdk?: string) {
	const dir = joinPath(`s${counter++}`);
	const kvs = join(dir, 'key_value_stores', 'default');
	const ds = join(dir, 'datasets', 'default');
	mkdirSync(dir, { recursive: true });

	if (sdk) {
		mkdirSync(kvs, { recursive: true });
		mkdirSync(ds, { recursive: true });
		const files = {
			...SDK_FILES[sdk],
			'datasets/default/000000001.json': json({ i: 1 }),
			'datasets/default/000000002.json': json({ i: 2 }),
		};
		for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
	}

	vitest.stubEnv('APIFY_LOCAL_STORAGE_DIR', dir);
	return { kvs, ds };
}

async function getValue(key: string) {
	const chunks: string[] = [];
	vitest.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Buffer) => {
		chunks.push(chunk.toString());
		return true;
	}) as typeof process.stdout.write);
	await outputRecordFromDefaultStore(key);
	vitest.restoreAllMocks();
	return chunks.join('');
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

describe('local actor storage commands', () => {
	describe.each([
		['js3', 'A.json', undefined],
		['js4', 'A', 'itemCount'],
		['py', 'A', 'item_count'],
	])('%s storage', (fixture, fileOfA, countKey) => {
		it('reads records written by the SDK', async () => {
			useStorage(fixture);
			expect(JSON.parse(await getValue('A'))).toEqual({ x: 1 });
			expect(await getValue('TXT')).toBe('hello');
			expect(await getValue('MISSING')).toBe('');
		});

		it('round-trips set-value and replaces an existing record', async () => {
			const { kvs } = useStorage(fixture);
			await testRunCommand(ActorSetValueCommand, {
				args_key: 'A',
				args_value: '{"x":2}',
			});
			expect(JSON.parse(await getValue('A'))).toEqual({ x: 2 });
			// The SDK-written file is rewritten in place, so no second copy of the record is left behind.
			expect(readdirSync(kvs).filter((file) => file.startsWith('A') && !file.includes('__metadata__'))).toEqual([
				fileOfA,
			]);
		});

		it('deletes a record when set-value gets "null"', async () => {
			const { kvs } = useStorage(fixture);
			await testRunCommand(ActorSetValueCommand, {
				args_key: 'A',
				args_value: 'null',
			});
			expect(await getValue('A')).toBe('');
			expect(readdirSync(kvs).filter((file) => file.startsWith('A'))).toEqual([]);
		});

		it('deletes a record when set-value gets no value and nothing on stdin', async () => {
			const { kvs } = useStorage(fixture);
			vitest.mocked(readStdin).mockResolvedValueOnce(undefined);
			await testRunCommand(ActorSetValueCommand, { args_key: 'A' });
			expect(await getValue('A')).toBe('');
			expect(readdirSync(kvs).filter((file) => file.startsWith('A'))).toEqual([]);
		});

		it('appends push-data after the SDK items and bumps the count', async () => {
			const { ds } = useStorage(fixture);
			await testRunCommand(ActorPushDataCommand, {
				args_item: '[{"i":3},{"i":4}]',
			});
			await testRunCommand(ActorPushDataCommand, {
				args_item: '{"i":5}',
			});

			expect(readdirSync(ds).filter((file) => file.startsWith('0'))).toEqual(
				[1, 2, 3, 4, 5].map((n) => `${String(n).padStart(9, '0')}.json`),
			);
			expect(readJson(join(ds, '000000005.json'))).toEqual({ i: 5 });

			if (countKey) {
				const metadata = readJson(join(ds, '__metadata__.json'));
				expect(metadata[countKey]).toBe(5);
			} else {
				expect(existsSync(join(ds, '__metadata__.json'))).toBe(false);
			}
		});
	});

	it('writes SDK 4 style records into an empty store, bare file plus sidecar', async () => {
		const { kvs } = useStorage();
		await testRunCommand(ActorSetValueCommand, {
			args_key: 'OUTPUT',
			args_value: '{"ok":true}',
		});
		// The second write must not mistake the CLI's own first record for an SDK 3 store.
		await testRunCommand(ActorSetValueCommand, {
			args_key: 'T',
			args_value: 'text',
			flags_contentType: 'text/plain',
		});
		expect(readdirSync(kvs).sort()).toEqual(['OUTPUT', 'OUTPUT.__metadata__.json', 'T', 'T.__metadata__.json']);
		expect(JSON.parse(await getValue('OUTPUT'))).toEqual({ ok: true });
	});

	it('keeps the JS SDK 3 layout when apify run left an INPUT sidecar', async () => {
		const { kvs } = useStorage('js3');
		await writeKvsRecord({
			storePath: kvs,
			key: 'INPUT',
			fileName: 'INPUT.json',
			contentType: 'application/json',
			body: '{}',
		});
		await testRunCommand(ActorSetValueCommand, {
			args_key: 'OUT',
			args_value: '{"ok":true}',
		});
		expect(readJson(join(kvs, 'OUT.json'))).toEqual({ ok: true });
		expect(existsSync(join(kvs, 'OUT'))).toBe(false);

		await testRunCommand(ActorSetValueCommand, { args_key: 'T', args_value: 'x', flags_contentType: 'text/plain' });
		expect(readFileSync(join(kvs, 'T.txt'), 'utf8')).toBe('x');
	});

	it('uses the SDK 4 layout when the store only holds the INPUT that apify run wrote', async () => {
		const { kvs } = useStorage();
		mkdirSync(kvs, { recursive: true });
		await writeKvsRecord({
			storePath: kvs,
			key: 'INPUT',
			fileName: 'INPUT.json',
			contentType: 'application/json',
			body: '{}',
		});
		await testRunCommand(ActorSetValueCommand, {
			args_key: 'OUT',
			args_value: '{"ok":true}',
		});
		expect(readdirSync(kvs).sort()).toEqual(['INPUT.__metadata__.json', 'INPUT.json', 'OUT', 'OUT.__metadata__.json']);
		expect(JSON.parse(await getValue('INPUT'))).toEqual({});
	});

	it('leaves the SDK 4 record "B.json" alone when deleting the missing key "B"', async () => {
		const { kvs } = useStorage('js4');
		await writeKvsRecord({
			storePath: kvs,
			key: 'B.json',
			fileName: 'B.json',
			contentType: 'application/json',
			body: '{}',
		});
		await testRunCommand(ActorSetValueCommand, { args_key: 'B', args_value: 'null' });
		expect(existsSync(join(kvs, 'B.json'))).toBe(true);
	});

	it('keeps the JS SDK 3 record "TXT" when setting the key "TX"', async () => {
		useStorage('js3');
		await testRunCommand(ActorSetValueCommand, { args_key: 'TX', args_value: 'x', flags_contentType: 'text/plain' });
		expect(await getValue('TXT')).toBe('hello');
	});

	it('refuses keys that would escape the store', async () => {
		useStorage();
		await expect(setRecordInDefaultStore('..', '1', 'text/plain')).rejects.toThrow(/Invalid record key/);
	});
});
