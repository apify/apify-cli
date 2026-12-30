import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { EnvLsCommand } from '../../../../src/commands/env/ls.js';
import { testRunCommand } from '../../../../src/lib/command-framework/apify-command.js';
import { listPlatformEnvVars } from '../../../../src/lib/env-vars/platform.js';
import { useConsoleSpy } from '../../../__setup__/hooks/useConsoleSpy.js';
import { resetCwdCaches } from '../../../__setup__/reset-cwd-caches.js';

vitest.mock('../../../../src/lib/utils.js', async (importOriginal) => {
	const { envPlatform } = await import('../../../__setup__/env-platform-mock.js');
	return {
		...(await importOriginal<typeof import('../../../../src/lib/utils.js')>()),
		getLoggedClientOrThrow: vitest.fn(async () => envPlatform.client),
		getCurrentUserInfo: vitest.fn(async () => envPlatform.state.user),
	};
});

// Wraps the real listing, so a test can hand the command a secret value the listing would have dropped.
vitest.mock('../../../../src/lib/env-vars/platform.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('../../../../src/lib/env-vars/platform.js')>();
	return { ...original, listPlatformEnvVars: vitest.fn(original.listPlatformEnvVars) };
});

const { envPlatform } = await import('../../../__setup__/env-platform-mock.js');
const { getLoggedClientOrThrow } = await import('../../../../src/lib/utils.js');

const SECRET_VALUE = 's3cr3t-sentinel';

const { logMessages } = useConsoleSpy();

let actorDir: string;
let originalExitCode: typeof process.exitCode;

beforeEach(() => {
	originalExitCode = process.exitCode;
	process.exitCode = undefined;
	resetCwdCaches();
	vitest.mocked(getLoggedClientOrThrow).mockClear();
	envPlatform.reset();
	envPlatform.state.actors.push({
		id: 'actor-1',
		username: 'tester',
		name: 'my-actor',
		versions: [
			{
				versionNumber: '0.0',
				envVars: [
					{ name: 'LOG_LEVEL', value: 'debug', isSecret: false },
					{ name: 'API_KEY', value: SECRET_VALUE, isSecret: true },
				],
			},
			{ versionNumber: '1.0', envVars: [] },
		],
	});

	actorDir = mkdtempSync(join(tmpdir(), 'env-ls-test-'));
	mkdirSync(join(actorDir, '.actor'));
	writeFileSync(join(actorDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));
});

afterEach(() => {
	rmSync(actorDir, { recursive: true, force: true });
	process.exitCode = originalExitCode;
});

const expectNoSecretValue = (instance: unknown) => {
	expect(logMessages.log.join('\n')).not.toContain(SECRET_VALUE);
	expect(logMessages.error.join('\n')).not.toContain(SECRET_VALUE);
	expect(JSON.stringify((instance as Record<string, unknown>).telemetryData)).not.toContain(SECRET_VALUE);
};

describe('apify env ls', () => {
	it('prints a table with plain values and hides secrets', async () => {
		const instance = await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

		const output = logMessages.log.join('\n');
		expect(output).toMatch(/LOG_LEVEL.*plain.*debug/);
		expect(output).toMatch(/API_KEY.*secret.*\(hidden\)/);
		expect(output.indexOf('LOG_LEVEL')).toBeLessThan(output.indexOf('API_KEY'));
		expect(process.exitCode).toBeUndefined();
		expectNoSecretValue(instance);
	});

	it('prints a plain value that is the word hidden without the brackets of a secret', async () => {
		envPlatform.state.actors[0].versions[0].envVars.push({ name: 'MODE', value: 'hidden', isSecret: false });

		await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

		const rows = logMessages.log.join('\n').split('\n');
		const plainRow = rows.find((row) => row.includes('MODE'));
		expect(plainRow).toMatch(/MODE.*plain.*hidden/);
		expect(plainRow).not.toContain('(hidden)');
		expect(rows.find((row) => row.includes('API_KEY'))).toMatch(/API_KEY.*secret.*\(hidden\)/);
	});

	it('names the Actor and version on stderr, so stdout holds only the table', async () => {
		await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

		expect(logMessages.error.join('\n')).toContain('Env vars on tester/my-actor version 0.0:');
		expect(logMessages.log.join('\n')).not.toContain('Env vars on');
	});

	it('prints JSON with --json', async () => {
		const instance = await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_json: true });

		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({
			ok: true,
			operation: 'env.ls',
			actor: { id: 'actor-1', name: 'tester/my-actor' },
			version: '0.0',
			envVars: [
				{ name: 'LOG_LEVEL', isSecret: false, value: 'debug' },
				{ name: 'API_KEY', isSecret: true },
			],
		});
		expectNoSecretValue(instance);
	});

	it.each([
		['the table', {}],
		['--json', { flags_json: true }],
	])('keeps a secret value the API returns out of %s', async (_, flags) => {
		envPlatform.state.leakSecretValues = true;

		const instance = await testRunCommand(EnvLsCommand, { flags_dir: actorDir, ...flags });

		expect(logMessages.log.join('\n')).toContain('API_KEY');
		expectNoSecretValue(instance);
	});

	describe('with a secret value that gets past the listing', () => {
		beforeEach(() => {
			vitest
				.mocked(listPlatformEnvVars)
				.mockResolvedValueOnce([{ name: 'API_KEY', isSecret: true, value: SECRET_VALUE }]);
		});

		it('shows the secret as hidden in the table', async () => {
			const instance = await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

			expect(logMessages.log.join('\n')).toMatch(/API_KEY.*secret.*\(hidden\)/);
			expectNoSecretValue(instance);
		});

		it('leaves the value out of --json', async () => {
			const instance = await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_json: true });

			expect(JSON.parse(logMessages.log.join('\n')).envVars).toEqual([{ name: 'API_KEY', isSecret: true }]);
			expectNoSecretValue(instance);
		});
	});

	describe('with control characters in a name and a value', () => {
		const value = 'a\u001b[2Jb\u009bc\td\ne\r\nf';

		beforeEach(() => {
			envPlatform.state.actors[0].versions[0].envVars.push({ name: 'BELL\u0007', value });
		});

		it('escapes them in the table', async () => {
			await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

			const table = logMessages.log.join('\n');
			expect(table).toContain('a\\x1b[2Jb\\x9bc\\td\\ne\\r\\nf');
			expect(table).toContain('BELL\\x07');
			for (const raw of ['\u001b[2J', '\u009b', '\t', '\r', '\u0007']) {
				expect(table).not.toContain(raw);
			}
		});

		it('keeps them in --json', async () => {
			await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_json: true });

			expect(JSON.parse(logMessages.log.join('\n')).envVars).toContainEqual({
				name: 'BELL\u0007',
				isSecret: false,
				value,
			});
		});
	});

	describe('with a line break in a name and a value', () => {
		const tableWith = async (envVar: { name: string; value: string }) => {
			envPlatform.state.actors[0].versions[0].envVars = [envVar];
			await testRunCommand(EnvLsCommand, { flags_dir: actorDir });

			return logMessages.log.join('\n');
		};

		it('shows the line break as \\n and keeps the variable on one table row', async () => {
			const table = await tableWith({ name: 'DOMAINS', value: 'example.com\nexample.org' });

			expect(table.split('\n').filter((line) => line.includes('example'))).toEqual([
				expect.stringMatching(/DOMAINS.*plain.*example\.com\\nexample\.org/),
			]);
		});

		it.each([
			['a Windows line break', 'one\r\ntwo', 'one\\r\\ntwo'],
			['a lone carriage return', 'one\rtwo', 'one\\rtwo'],
			['a tab', 'one\ttwo', 'one\\ttwo'],
			['ESC', 'one\u001b[31mtwo', 'one\\x1b[31mtwo'],
		])('shows %s as an escape', async (_, value, shown) => {
			const table = await tableWith({ name: 'VALUE', value });

			expect(table).toContain(shown);
			expect(table).not.toContain(value);
		});

		it('escapes a line break in a name', async () => {
			const table = await tableWith({ name: 'TWO\nLINES', value: 'x' });

			expect(table).toMatch(/TWO\\nLINES.*plain.*x/);
		});

		it('keeps the exact value in --json', async () => {
			const value = 'one\ntwo\r\nthree\tfour';
			envPlatform.state.actors[0].versions[0].envVars = [{ name: 'VALUE', value }];

			await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_json: true });

			expect(JSON.parse(logMessages.log.join('\n')).envVars).toEqual([{ name: 'VALUE', isSecret: false, value }]);
		});
	});

	it('says when the version has no env vars', async () => {
		await testRunCommand(EnvLsCommand, { flags_actor: 'tester/my-actor', flags_version: '1.0' });

		expect(logMessages.log).toEqual(['No env vars on tester/my-actor version 1.0.']);
	});

	it('prints an empty list with --json', async () => {
		await testRunCommand(EnvLsCommand, { flags_actor: 'actor-1', flags_version: '1.0', flags_json: true });

		expect(JSON.parse(logMessages.log.join('\n'))).toMatchObject({ ok: true, version: '1.0', envVars: [] });
	});

	it('lists the only version of an Actor with --actor and no --version', async () => {
		envPlatform.state.actors.push({
			id: 'actor-2',
			username: 'tester',
			name: 'one-version',
			versions: [{ versionNumber: '2.5', envVars: [{ name: 'MODE', value: 'fast', isSecret: false }] }],
		});

		await testRunCommand(EnvLsCommand, { flags_actor: 'tester/one-version' });

		expect(logMessages.error.join('\n')).toContain('Env vars on tester/one-version version 2.5:');
		expect(logMessages.log.join('\n')).toMatch(/MODE.*plain.*fast/);
		expect(process.exitCode).toBeUndefined();
	});

	it.each([
		['the table', {}],
		['--json', { flags_json: true }],
	])('fails with exit code 5 and lists the versions with --actor and several versions, for %s', async (_, flags) => {
		const instance = await testRunCommand(EnvLsCommand, { flags_actor: 'tester/my-actor', ...flags });

		expect(process.exitCode).toBe(5);
		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.join('\n')).toContain(
			'Actor tester/my-actor has several versions: 0.0, 1.0. Pass --version <number>.',
		);
		expectNoSecretValue(instance);
	});

	it('ignores the local actor.json with --actor', async () => {
		writeFileSync(
			join(actorDir, '.actor', 'actor.json'),
			JSON.stringify({ actorSpecification: 1, name: 'my-actor', version: '1.0' }),
		);

		await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_actor: 'tester/my-actor' });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('Actor tester/my-actor has several versions: 0.0, 1.0.');
	});

	it.each([
		['an empty --actor', { flags_actor: '' }, '--actor'],
		['an --actor of only whitespace', { flags_actor: ' \t' }, '--actor'],
		['an empty --version', { flags_version: '' }, '--version'],
	])('fails with exit code 5 on %s before any request, and lists nothing', async (_, flags, flag) => {
		await testRunCommand(EnvLsCommand, { flags_dir: actorDir, ...flags });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			`${flag} is empty. If the value comes from a shell variable, make sure the variable is set.`,
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(logMessages.log).toEqual([]);
	});

	it('fails with exit code 250 when the version does not exist', async () => {
		await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_version: '9.9', flags_json: true });

		expect(process.exitCode).toBe(250);
		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.join('\n')).toContain("Version 9.9 doesn't exist on Actor tester/my-actor.");
	});

	it('fails with exit code 250 when the Actor does not exist', async () => {
		await testRunCommand(EnvLsCommand, { flags_actor: 'nobody/nothing' });

		expect(process.exitCode).toBe(250);
		expect(logMessages.error.join('\n')).toContain(`Actor "nobody/nothing" doesn't exist`);
	});
});
