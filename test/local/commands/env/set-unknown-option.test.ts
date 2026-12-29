import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import stripAnsi from 'strip-ansi';

import { TELEMETRY_FILE_PATH } from '../../../../src/lib/consts.js';
import { useAuthSetup } from '../../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../../__setup__/hooks/useConsoleSpy.js';
import { resetCwdCaches } from '../../../__setup__/reset-cwd-caches.js';

const PIPED_VALUE = vitest.hoisted(() => 'MARK-piped-value');

// The value comes from standard input, as in a script. Unmocked, the read waits on the worker's stdin.
vitest.mock('../../../../src/lib/hooks/useStdin.js', () => ({
	useStdin: async () => ({ isTTY: false, hasData: true, waitDelay: 0, stream: process.stdin }),
}));
vitest.mock('../../../../src/lib/commands/read-stdin.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../src/lib/commands/read-stdin.js')>()),
	readStdin: async () => Buffer.from(`${PIPED_VALUE}\n`),
	stdinWasCutShort: () => false,
}));

vitest.mock('../../../../src/lib/utils.js', async (importOriginal) => {
	const { envPlatform } = await import('../../../__setup__/env-platform-mock.js');
	return {
		...(await importOriginal<typeof import('../../../../src/lib/utils.js')>()),
		getLoggedClientOrThrow: vitest.fn(async () => envPlatform.client),
		getCurrentUserInfo: vitest.fn(async () => envPlatform.state.user),
	};
});

const { envPlatform } = await import('../../../__setup__/env-platform-mock.js');
const { getLoggedClientOrThrow } = await import('../../../../src/lib/utils.js');
// The whole CLI, so these tests go through the real parser and the entrypoint's handling of its errors.
const { runApifyEntrypoint } = await import('../../../__setup__/run-entrypoint.js');

const VALUE_ON_COMMAND_LINE =
	"Error: apify env set doesn't read the value from the command line, so nothing was set. The extra argument may now be in your shell history; if it holds a secret, rotate it. Pass only the name, then type the value at the prompt or pipe it in.";

// Made-up text in the shape of a private key: it starts with dashes, and has several lines.
const FAKE_KEY = [
	'-----BEGIN FAKE TEST KEY-----',
	'MARKkeyTUFSSy1rZXktNTogdGhpcyBpcyBub3QgYSBrZXkuIEl0IGlz',
	'MARKkeyU2Vjb25kIGxpbmUgb2YgdGhlIG1hZGUtdXAgdGVzdCB0ZXh0',
	'MARKkeyIG5vdCBhIGtleS4=',
	'-----END FAKE TEST KEY-----',
].join('\n');

const ACTOR = ['--actor', 'tester/my-actor'];

// A usage error writes the telemetry state file, and nothing else. The value must stay out of it too.
useAuthSetup();

const { logMessages } = useConsoleSpy();

let actorDir: string;

/** Everything the command printed, to stdout and to stderr. */
const printed = () => stripAnsi([...logMessages.log, ...logMessages.error].join('\n'));

const envVarsOf = (versionNumber: string) =>
	envPlatform.state.actors[0].versions.find((version) => version.versionNumber === versionNumber)!.envVars;

beforeEach(() => {
	resetCwdCaches();
	vitest.mocked(getLoggedClientOrThrow).mockClear();
	envPlatform.reset();
	envPlatform.state.actors.push({
		id: 'actor-1',
		username: 'tester',
		name: 'my-actor',
		versions: [{ versionNumber: '0.0', envVars: [{ name: 'API_KEY', value: 'old-secret', isSecret: true }] }],
	});

	actorDir = mkdtempSync(join(tmpdir(), 'env-set-unknown-option-test-'));
	mkdirSync(join(actorDir, '.actor'));
	writeFileSync(join(actorDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));
});

afterEach(() => {
	rmSync(actorDir, { recursive: true, force: true });
});

describe('apify env set with a value on the command line', () => {
	it.each([
		{ how: 'without a leading dash', value: 'MARK-plain-1', marker: 'MARK-plain-1' },
		{ how: 'that starts with two dashes', value: '--MARK-me-2', marker: 'MARK-me-2' },
		{ how: 'that starts with one dash', value: '-MARK-one-3', marker: 'MARK-one-3' },
		{ how: 'that is a negative number', value: '-12345', marker: '12345' },
		{ how: 'that has an uppercase letter', value: '--markUpper', marker: 'markUpper' },
		{ how: 'that is longer than 30 characters', value: `--mark-${'a'.repeat(24)}`, marker: 'mark-a' },
		{ how: 'that is a multi-line key', value: FAKE_KEY, marker: 'MARKkey' },
		{ how: 'that is a multi-line key without "="', value: FAKE_KEY.replace('=', ''), marker: 'MARKkey' },
	])('refuses a value $how with the same answer, and never prints it', async ({ value, marker }) => {
		const exitCode = await runApifyEntrypoint(['env', 'set', 'API_KEY', value, ...ACTOR]);

		expect(exitCode).toBe(5);
		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([VALUE_ON_COMMAND_LINE]);
		expect(printed()).not.toContain(marker);
		for (const line of value.split('\n')) {
			expect(printed()).not.toContain(line);
		}

		const telemetryState = readFileSync(TELEMETRY_FILE_PATH(), 'utf-8');
		expect(JSON.parse(telemetryState)).toMatchObject({ lastCommand: 'env set', lastCommandExitCode: 5 });
		expect(telemetryState).not.toContain(marker);

		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envVarsOf('0.0')).toEqual([{ name: 'API_KEY', value: 'old-secret', isSecret: true }]);
	});

	// A lone "-" doesn't stand for standard input here. The second name holds a value, which must not be printed either.
	it.each(['API_KEY', 'NAME=secretpart'])('gives a lone "-" after the name %s the same answer', async (name) => {
		const exitCode = await runApifyEntrypoint(['env', 'set', name, '-', ...ACTOR]);

		expect(exitCode).toBe(5);
		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([VALUE_ON_COMMAND_LINE]);
		expect(printed()).not.toContain('secretpart');
		expect(readFileSync(TELEMETRY_FILE_PATH(), 'utf-8')).not.toContain('secretpart');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	// The last one has 30 characters, the longest that still counts as a flag name.
	const mistypedFlags = ['--secrte', '--no-secrte', '--user-agnet', '-s', '-S', '--typo-2', `--typo-${'a'.repeat(23)}`];

	it.each(mistypedFlags)('still names the mistyped flag %s', async (flag) => {
		const exitCode = await runApifyEntrypoint(['env', 'set', 'API_KEY', flag, ...ACTOR]);

		expect(exitCode).toBe(1);
		expect(logMessages.log).toEqual([]);
		expect(printed()).toContain(`Error: Unknown flag provided: ${flag}\n`);
		expect(printed()).toContain('USAGE\n  $ apify env set <name>');
		expect(printed()).not.toContain("doesn't read the value");
		expect(JSON.parse(readFileSync(TELEMETRY_FILE_PATH(), 'utf-8'))).toMatchObject({
			lastCommand: 'env set',
			lastCommandExitCode: 1,
		});
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
	});

	it('names only the flag of --name=value, never the value', async () => {
		const exitCode = await runApifyEntrypoint(['env', 'set', 'API_KEY', '--value=MARK-inline-4', ...ACTOR]);

		expect(exitCode).toBe(1);
		expect(printed()).toContain('Error: Unknown flag provided: --value\n');
		expect(printed()).not.toContain('MARK-inline-4');
		expect(readFileSync(TELEMETRY_FILE_PATH(), 'utf-8')).not.toContain('MARK-inline-4');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
	});
});

describe('apify env set with a valid command line', () => {
	it.each([
		{ line: 'NEW_VAR --actor tester/my-actor', isSecret: true },
		// What bash passes for an unquoted $FLAGS that holds "--secret --actor tester/my-actor".
		{ line: 'NEW_VAR --secret --actor tester/my-actor', isSecret: true },
		{ line: '--plain --actor=tester/my-actor NEW_VAR', isSecret: false },
		{ line: '--actor tester/my-actor NEW_VAR --plain', isSecret: false },
		{ line: 'NEW_VAR --actor tester/my-actor --version 1.0', isSecret: true, version: '1.0' },
		{ line: 'NEW_VAR --actor tester/my-actor --version=1.0', isSecret: true, version: '1.0' },
		{ line: 'NEW_VAR --actor tester/my-actor -v 1.0', isSecret: true, version: '1.0' },
		{ line: 'NEW_VAR --actor tester/my-actor -v1.0', isSecret: true, version: '1.0' },
		{ line: 'NEW_VAR --actor tester/my-actor -v=1.0 --plain', isSecret: false, version: '1.0' },
		{ line: 'NEW_VAR --actor tester/my-actor --user-agent test-caller/1.0', isSecret: true },
		{ line: '--actor tester/my-actor --plain -- -X', isSecret: false, name: '-X' },
	])('sets the env var for: apify env set $line', async ({ line, isSecret, version = '0.0', name = 'NEW_VAR' }) => {
		// With --actor and no --version, the Actor must have one version only.
		if (version !== '0.0') envPlatform.state.actors[0].versions.push({ versionNumber: version, envVars: [] });

		const exitCode = await runApifyEntrypoint(['env', 'set', ...line.split(' ')]);

		expect(printed()).toContain(
			`Success: Created ${name}${isSecret ? ' (secret)' : ''} on tester/my-actor version ${version}.`,
		);
		expect(exitCode).toBe(0);
		expect(envPlatform.writes).toEqual([{ method: 'create', actorId: 'actor-1', version, name }]);
		expect(envVarsOf(version)).toContainEqual({ name, value: PIPED_VALUE, isSecret });
		expect(printed()).not.toContain(PIPED_VALUE);
	});

	it('sets the env var with --dir, and prints JSON with --json', async () => {
		const exitCode = await runApifyEntrypoint(['env', 'set', 'NEW_VAR', '--json', '--dir', actorDir, '--plain']);

		expect(exitCode).toBe(0);
		expect(JSON.parse(logMessages.log.join('\n'))).toMatchObject({ name: 'NEW_VAR', isSecret: false, created: true });
		expect(envVarsOf('0.0')).toContainEqual({ name: 'NEW_VAR', value: PIPED_VALUE, isSecret: false });
	});

	it.each([
		{ line: 'API_KEY --secret --plain', exitCode: 5, answer: 'Pass either --secret or --plain, not both.' },
		{ line: 'API_KEY --no-secret', exitCode: 5, answer: "apify env set doesn't take --no-secret." },
		{ line: 'API_KEY --secret=yes', exitCode: 1, answer: 'Flag --secret does not take an argument' },
		{ line: 'API_KEY --version', exitCode: 1, answer: 'Flag --version expects a value' },
		{ line: 'API_KEY --version -1', exitCode: 1, answer: 'Flag --version is ambiguous' },
		{ line: 'API_KEY -v 0.0 -v 0.0', exitCode: 1, answer: 'Flag --version can only be specified once.' },
		{ line: '--plain', exitCode: 1, answer: 'Missing 1 required argument:' },
	])('keeps the answer to: apify env set $line', async ({ line, exitCode, answer }) => {
		expect(await runApifyEntrypoint(['env', 'set', ...ACTOR, ...line.split(' ')])).toBe(exitCode);

		expect(printed()).toContain(answer);
		expect(printed()).not.toContain("doesn't read the value");
		expect(envPlatform.writes).toEqual([]);
	});
});
