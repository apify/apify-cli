import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { ApifyApiError } from 'apify-client';
import stripAnsi from 'strip-ansi';

import { EnvPushCommand } from '../../../../src/commands/env/push.js';
import { testRunCommand } from '../../../../src/lib/command-framework/apify-command.js';
import { registerCommandForHelpGeneration, renderHelpForCommand } from '../../../../src/lib/command-framework/help.js';
import { describeWriteError } from '../../../../src/lib/env-vars/errors.js';
import { actorJsonMtimeMs, HOUR_MS, pushWouldAskForForce } from '../../../__setup__/env-push-time.js';
import { useConsoleSpy } from '../../../__setup__/hooks/useConsoleSpy.js';
import { resetCwdCaches } from '../../../__setup__/reset-cwd-caches.js';

// A terminal outside CI unless a test says otherwise, so the tests don't depend on where the suite runs.
const terminal = vitest.hoisted(() => ({ isTTY: true, isCI: false }));
vitest.mock('../../../../src/lib/hooks/useStdin.js', () => ({
	useStdin: async () => ({ isTTY: terminal.isTTY, hasData: !terminal.isTTY, waitDelay: 0, stream: process.stdin }),
}));
vitest.mock('ci-info', async (importOriginal) => ({
	...(await importOriginal<typeof import('ci-info')>()),
	get isCI() {
		return terminal.isCI;
	},
}));

// Runs the real prompt wrapper by default; a test answers the prompt with `mockResolvedValueOnce`.
const yesNoConfirm = vitest.hoisted(() => vitest.fn());
vitest.mock('../../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js', async (importOriginal) => {
	const original =
		await importOriginal<typeof import('../../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js')>();
	yesNoConfirm.mockImplementation(original.useYesNoConfirm);
	return { useYesNoConfirm: yesNoConfirm };
});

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

const SECRET_VALUE = 's3cr3t-sentinel';
const NEW_SECRET_VALUE = 'n3w-s3cr3t-sentinel';
const PLAIN_VALUE = 'pl41n-sentinel';

const { logMessages } = useConsoleSpy();

let actorDir: string;
let originalExitCode: typeof process.exitCode;

const envVarsOnPlatform = () => envPlatform.state.actors[0].versions[0].envVars;
const envVarOnPlatform = (name: string) => envVarsOnPlatform().find((envVar) => envVar.name === name);
const writeDotEnv = (content: string) => writeFileSync(join(actorDir, '.env'), content);
const stdout = () => logMessages.log.join('\n');
const stderr = () => logMessages.error.join('\n');

beforeEach(() => {
	originalExitCode = process.exitCode;
	process.exitCode = undefined;
	resetCwdCaches();
	terminal.isTTY = true;
	terminal.isCI = false;
	yesNoConfirm.mockClear();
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
					{ name: 'SAME', value: 'same-value', isSecret: false },
					{ name: 'CHANGED', value: 'old-value', isSecret: false },
					{ name: 'API_KEY', value: SECRET_VALUE, isSecret: true },
					{ name: 'OLD_VAR', value: 'old', isSecret: false },
				],
			},
		],
	});

	actorDir = mkdtempSync(join(tmpdir(), 'env-push-test-'));
	mkdirSync(join(actorDir, '.actor'));
	writeFileSync(join(actorDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));
});

afterEach(() => {
	rmSync(actorDir, { recursive: true, force: true });
	process.exitCode = originalExitCode;
});

const expectNoValues = (instance: unknown) => {
	for (const value of [SECRET_VALUE, NEW_SECRET_VALUE, PLAIN_VALUE]) {
		expect(stdout()).not.toContain(value);
		expect(stderr()).not.toContain(value);
		expect(JSON.stringify((instance as Record<string, unknown>).telemetryData)).not.toContain(value);
	}
};

// Parses the arguments the way the entrypoint does, so a test covers how they reach the command.
const runWithArguments = async (args: string[]) => {
	const instance = new EnvPushCommand('apify', 'env push', 'env');
	instance['skipTelemetry'] = true;
	instance['skipNotices'] = true;

	await instance['_run'](parseArgs({ ...instance['_buildParseArgsOption'](), args }));
};

// A real error of apify-client, not a look-alike: the command tells the errors apart by their class.
const apiError = (status: number, data: unknown) =>
	ApifyApiError.fromResponse({ status, data, config: {}, headers: {} } as never, 1);

describe('apify env push', () => {
	it('adds, updates, and replaces with --yes, and keeps variables only on the platform', async () => {
		writeDotEnv(`SAME=same-value\nCHANGED=${PLAIN_VALUE}\nAPI_KEY=${NEW_SECRET_VALUE}\nNEW_VAR=${NEW_SECRET_VALUE}\n`);

		const instance = await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes).toEqual([
			{ method: 'create', actorId: 'actor-1', version: '0.0', name: 'NEW_VAR' },
			{ method: 'update', actorId: 'actor-1', version: '0.0', name: 'API_KEY' },
			{ method: 'update', actorId: 'actor-1', version: '0.0', name: 'CHANGED' },
		]);
		expect(envVarOnPlatform('NEW_VAR')).toEqual({ name: 'NEW_VAR', value: NEW_SECRET_VALUE, isSecret: true });
		expect(envVarOnPlatform('API_KEY')).toEqual({ name: 'API_KEY', value: NEW_SECRET_VALUE, isSecret: true });
		expect(envVarOnPlatform('CHANGED')).toEqual({ name: 'CHANGED', value: PLAIN_VALUE, isSecret: false });
		expect(envVarOnPlatform('OLD_VAR')).toBeDefined();

		expect(stdout()).toContain('Changes to tester/my-actor version 0.0:');
		expect(stdout()).toContain('+ NEW_VAR (secret)');
		expect(stdout()).toContain('~ CHANGED');
		expect(stdout()).toContain("~ API_KEY (secret, replaced: secret values can't be compared)");
		expect(stdout()).toContain('Unchanged: SAME');
		expect(stdout()).toContain('Only on the platform, kept: OLD_VAR. Pass --prune to delete.');
		expect(stdout()).toContain('Added NEW_VAR (secret)');
		expect(stdout()).toContain('Updated CHANGED');
		expect(stdout()).toContain('Replaced API_KEY (secret)');
		expect(stdout()).toContain('Pushed 3 of 3 changes.');
		expect(stderr()).toContain('Rebuild the Actor before runs see the change');
		expectNoValues(instance);
	});

	it('creates new variables as plain with --plain and keeps the type of existing ones', async () => {
		writeDotEnv(`NEW_VAR=${PLAIN_VALUE}\nAPI_KEY=${NEW_SECRET_VALUE}\nCHANGED=x\n`);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_plain: true });

		expect(envVarOnPlatform('NEW_VAR')).toMatchObject({ isSecret: false });
		expect(envVarOnPlatform('API_KEY')).toMatchObject({ isSecret: true });
		expect(envVarOnPlatform('CHANGED')).toMatchObject({ isSecret: false });
	});

	it('creates new variables as secrets with --secret and keeps the type of existing ones', async () => {
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\nAPI_KEY=${NEW_SECRET_VALUE}\nCHANGED=${PLAIN_VALUE}\n`);

		const instance = await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_secret: true });

		expect(process.exitCode).toBeUndefined();
		expect(envVarOnPlatform('NEW_VAR')).toEqual({ name: 'NEW_VAR', value: NEW_SECRET_VALUE, isSecret: true });
		expect(envVarOnPlatform('API_KEY')).toEqual({ name: 'API_KEY', value: NEW_SECRET_VALUE, isSecret: true });
		expect(envVarOnPlatform('CHANGED')).toEqual({ name: 'CHANGED', value: PLAIN_VALUE, isSecret: false });
		expectNoValues(instance);
	});

	it.each([
		[
			'--no-secret',
			{ flags_secret: false },
			"apify env push doesn't take --no-secret. To create new env vars as plain text, pass --plain.",
		],
		[
			'--no-plain',
			{ flags_plain: false },
			"apify env push doesn't take --no-plain. To create new env vars as secrets, pass --secret.",
		],
		[
			'--secret together with --plain',
			{ flags_secret: true, flags_plain: true },
			'Pass either --secret or --plain, not both.',
		],
	])('refuses %s with exit code 5, before any request', async (_, flags, message) => {
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\n`);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, ...flags });

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain(message);
		expect(stdout()).toBe('');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	it('deletes variables that are not in .env with --prune, after the other writes', async () => {
		writeDotEnv('SAME=same-value\nNEW_VAR=new\n');

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_prune: true });

		expect(envPlatform.writes.map(({ method, name }) => `${method} ${name}`)).toEqual([
			'create NEW_VAR',
			'delete API_KEY',
			'delete CHANGED',
			'delete OLD_VAR',
		]);
		expect(envVarsOnPlatform().map(({ name }) => name)).toEqual(['SAME', 'NEW_VAR']);
		expect(stdout()).toContain('- API_KEY (secret)');
		expect(stdout()).toContain('- OLD_VAR');
		expect(stdout()).toContain('Deleted OLD_VAR');
	});

	it('skips keys with an empty value and leaves an empty secret from apify env pull untouched', async () => {
		writeDotEnv('API_KEY=\nCHANGED=\nEMPTY_NEW=\nSAME=same-value\n');

		const instance = await testRunCommand(EnvPushCommand, {
			flags_dir: actorDir,
			flags_yes: true,
			flags_json: true,
		});

		expect(envPlatform.writes).toEqual([]);
		expect(envVarOnPlatform('API_KEY')).toEqual({ name: 'API_KEY', value: SECRET_VALUE, isSecret: true });
		expect(envVarOnPlatform('CHANGED')).toMatchObject({ value: 'old-value' });
		expect(stderr()).toContain('Nothing to push.');

		const output = JSON.parse(stdout());
		expect(output).toEqual({
			ok: true,
			operation: 'env.push',
			actor: { id: 'actor-1', name: 'tester/my-actor' },
			version: '0.0',
			prune: false,
			confirmed: false,
			changes: [
				{ name: 'API_KEY', action: 'skip-empty', isSecret: true },
				{ name: 'CHANGED', action: 'skip-empty', isSecret: false },
				{ name: 'EMPTY_NEW', action: 'skip-empty', isSecret: true },
				{ name: 'OLD_VAR', action: 'keep', isSecret: false },
				{ name: 'SAME', action: 'unchanged', isSecret: false },
			],
		});
		expectNoValues(instance);
	});

	it('reports skipped empty keys in the plan', async () => {
		writeDotEnv('API_KEY=\nNEW_VAR=x\n');

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(stdout()).toContain('Skipped, empty in .env: API_KEY');
		expect(envPlatform.writes.map(({ name }) => name)).toEqual(['NEW_VAR']);
	});

	it('prints the plan and "Nothing to push." when nothing changes', async () => {
		writeDotEnv('SAME=same-value\n');

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir });

		expect(stdout()).toContain('No changes to tester/my-actor version 0.0.');
		expect(stdout()).toContain('Unchanged: SAME');
		expect(stderr()).toContain('Nothing to push.');
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(process.exitCode).toBeUndefined();
	});

	it('refuses --prune when .env defines no variables', async () => {
		writeDotEnv('# nothing here\n');

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_prune: true });

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain('The .env file defines no variables, so --prune would delete every variable.');
		expect(envPlatform.writes).toEqual([]);
	});

	it('fails with exit code 5 without a .env file', async () => {
		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain(`No .env file in ${actorDir}.`);
		expect(stderr()).toContain('run apify env pull to start from the platform values.');
		expect(envPlatform.writes).toEqual([]);
	});

	it('stops with --actor when the Actor has several versions, before it plans or writes', async () => {
		envPlatform.state.actors[0].versions.push({ versionNumber: '1.0', envVars: [] });
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\n`);

		const instance = await testRunCommand(EnvPushCommand, {
			flags_dir: actorDir,
			flags_actor: 'tester/my-actor',
			flags_prune: true,
			flags_yes: true,
		});

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain('Actor tester/my-actor has several versions: 0.0, 1.0. Pass --version <number>.');
		expect(stdout()).toBe('');
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expectNoValues(instance);
	});

	it.each(
		[
			{ where: 'when there is no terminal', state: { isTTY: false } },
			{ where: 'in CI, also in a terminal', state: { isCI: true } },
		].flatMap((environment) =>
			[
				{ what: 'something to push', dotEnv: `NEW_VAR=${NEW_SECRET_VALUE}\n` },
				{ what: 'nothing to push', dotEnv: 'SAME=same-value\n' },
			].flatMap((content) => [
				{ ...environment, ...content, json: false },
				{ ...environment, ...content, json: true },
			]),
		),
	)(
		'fails without --yes $where, with exit code 5 and before any request ($what, --json: $json)',
		async ({ state, dotEnv, json }) => {
			Object.assign(terminal, state);
			writeDotEnv(dotEnv);

			const instance = await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_json: json });

			expect(process.exitCode).toBe(5);
			expect(stderr()).toContain(
				'apify env push asks before it changes anything. To push without a prompt, pass --yes.',
			);
			expect(stdout()).toBe('');
			expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
			expect(yesNoConfirm).not.toHaveBeenCalled();
			expect(envPlatform.writes).toEqual([]);
			expectNoValues(instance);
		},
	);

	const ARGUMENT_REFUSED =
		'apify env push takes no arguments and uploads all of .env, so nothing was pushed. To pick another folder, pass --dir.';

	it.each([
		['a file name', ['.env.production']],
		['a name', ['API_KEY']],
		['several words', ['API_KEY', 'OTHER_WORD']],
	])('refuses %s as an argument before any request, without printing it', async (_, words) => {
		writeDotEnv(`API_KEY=${NEW_SECRET_VALUE}\n`);

		await runWithArguments([...words, '--dir', actorDir, '--yes']);

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain(ARGUMENT_REFUSED);
		for (const word of words) expect(`${stdout()}\n${stderr()}`).not.toContain(word);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	it('refuses an argument before it checks the flags and --yes', async () => {
		terminal.isTTY = false;

		await testRunCommand(EnvPushCommand, { args_extra: 'API_KEY', flags_dir: actorDir, flags_secret: false });

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain(ARGUMENT_REFUSED);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
	});

	it('keeps the argument out of help', () => {
		registerCommandForHelpGeneration('apify', EnvPushCommand);

		expect(stripAnsi(renderHelpForCommand(EnvPushCommand))).not.toContain('extra');
	});

	it('pushes with --yes in CI without a terminal', async () => {
		Object.assign(terminal, { isTTY: false, isCI: true });
		writeDotEnv('NEW_VAR=x\n');

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes.map(({ name }) => name)).toEqual(['NEW_VAR']);
	});

	it('asks before pushing and pushes nothing when declined', async () => {
		writeDotEnv('NEW_VAR=x\n');
		yesNoConfirm.mockResolvedValueOnce(false);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir });

		expect(yesNoConfirm).toHaveBeenCalledWith(
			expect.objectContaining({ message: 'Push these changes to tester/my-actor version 0.0?', default: false }),
		);
		expect(envPlatform.writes).toEqual([]);
		expect(stderr()).toContain('Nothing was pushed.');
		expect(process.exitCode).toBeUndefined();
	});

	it('pushes after a confirmed prompt', async () => {
		writeDotEnv('NEW_VAR=x\n');
		yesNoConfirm.mockResolvedValueOnce(true);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir });

		expect(envPlatform.writes.map(({ name }) => name)).toEqual(['NEW_VAR']);
	});

	it('continues after a failed variable, reports it, and exits with 1', async () => {
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\nCHANGED=${PLAIN_VALUE}\nAPI_KEY=${NEW_SECRET_VALUE}\n`);
		envPlatform.failNext('update', 'API_KEY', new Error('Concurrent update'));

		const instance = await testRunCommand(EnvPushCommand, {
			flags_dir: actorDir,
			flags_yes: true,
			flags_json: true,
		});

		expect(process.exitCode).toBe(1);
		expect(envPlatform.writes.map(({ name }) => name)).toEqual(['NEW_VAR', 'CHANGED']);
		expect(envVarOnPlatform('API_KEY')).toMatchObject({ value: SECRET_VALUE });
		expect(stderr()).toContain("Couldn't replace API_KEY: the request failed");
		expect(stderr()).toContain('Pushed 2 of 3 changes.');
		expect(stderr()).toContain('Rebuild the Actor before runs see the change');

		const output = JSON.parse(stdout());
		expect(output).toMatchObject({ ok: false, operation: 'env.push', prune: false, confirmed: true });
		expect(output.changes).toEqual([
			{ name: 'API_KEY', action: 'replace-secret', isSecret: true, result: 'failed', error: 'the request failed' },
			{ name: 'CHANGED', action: 'update', isSecret: false, result: 'done' },
			{ name: 'NEW_VAR', action: 'add', isSecret: true, result: 'done' },
			{ name: 'OLD_VAR', action: 'keep', isSecret: false },
			{ name: 'SAME', action: 'keep', isSecret: false },
		]);
		expectNoValues(instance);
	});

	describe.each([
		['', false],
		[' with --json', true],
	])('when a write fails%s', (_, json) => {
		const WRITES = [
			{ method: 'create', name: 'NEW_VAR', verb: 'add', change: { action: 'add', isSecret: true } },
			{ method: 'update', name: 'CHANGED', verb: 'update', change: { action: 'update', isSecret: false } },
			{ method: 'update', name: 'API_KEY', verb: 'replace', change: { action: 'replace-secret', isSecret: true } },
		] as const;

		const ERRORS = [
			{
				kind: 'a 400 that repeats the value',
				makeError: () =>
					apiError(400, {
						error: { type: 'invalid-value', message: `Invalid value provided. Received "${NEW_SECRET_VALUE}"` },
					}),
				reason: 'the API answered with status 400 (invalid-value)',
			},
			{
				kind: 'a 422 that repeats the request',
				makeError: () => apiError(422, { request: { value: NEW_SECRET_VALUE } }),
				reason: 'the API answered with status 422',
			},
			{
				kind: 'a 502 that is not JSON',
				makeError: () => apiError(502, `<html>${NEW_SECRET_VALUE}</html>`),
				reason: 'the API answered with status 502',
			},
			{
				kind: 'a network error with a code',
				makeError: () =>
					Object.assign(new Error(`connect ECONNREFUSED after ${NEW_SECRET_VALUE} was sent`), { code: 'ECONNREFUSED' }),
				reason: 'the request failed (ECONNREFUSED)',
			},
		];

		const expectFailedWrite = (name: string, verb: string, change: object, reason: string) => {
			expect(process.exitCode).toBe(1);
			expect(envPlatform.writes).toEqual([]);
			const printed = stripAnsi(json ? stderr() : stdout());
			expect(printed.split('\n')).toContain(`✘ Couldn't ${verb} ${name}: ${reason}`);
			expect(printed).toContain('Pushed 0 of 1 changes.');
			expect(stderr()).not.toContain('Rebuild the Actor');
			if (json) {
				expect(JSON.parse(stdout()).changes).toContainEqual({ name, ...change, result: 'failed', error: reason });
			}
		};

		it.each(WRITES.flatMap((write) => ERRORS.map((error) => ({ ...write, ...error }))))(
			'keeps the value out of everything it prints for $change.action and $kind',
			async ({ method, name, verb, change, makeError, reason }) => {
				const error = makeError();
				expect(error.message).toContain(NEW_SECRET_VALUE);
				expect(describeWriteError(error)).toBe(reason);
				writeDotEnv(`${name}=${NEW_SECRET_VALUE}\n`);
				envPlatform.failNext(method, name, error);

				const instance = await testRunCommand(EnvPushCommand, {
					flags_dir: actorDir,
					flags_yes: true,
					flags_json: json,
				});

				expectFailedWrite(name, verb, change, reason);
				expectNoValues(instance);
			},
		);

		it('still prints the message of an API error that has a type and a status other than 400', async () => {
			const message = 'Environment variable with this name already exists';
			writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\n`);
			envPlatform.failNext('create', 'NEW_VAR', apiError(403, { error: { type: 'env-var-already-exists', message } }));

			await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_json: json });

			expectFailedWrite('NEW_VAR', 'add', { action: 'add', isSecret: true }, message);
		});

		it('still prints the message of a failed delete, which sends no value', async () => {
			envPlatform.state.actors[0].versions[0].envVars = [{ name: 'OLD_VAR', value: 'old', isSecret: false }];
			writeDotEnv('EMPTY=\n');
			envPlatform.failNext('delete', 'OLD_VAR', new Error('Request failed'));

			await testRunCommand(EnvPushCommand, {
				flags_dir: actorDir,
				flags_yes: true,
				flags_prune: true,
				flags_json: json,
			});

			expectFailedWrite('OLD_VAR', 'delete', { action: 'remove', isSecret: false }, 'Request failed');
		});
	});

	it('prints the plan to stderr and only JSON on stdout with --json and a prompt', async () => {
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\n`);
		yesNoConfirm.mockResolvedValueOnce(false);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_json: true });

		expect(stderr()).toContain('+ NEW_VAR (secret)');
		expect(stderr()).toContain('Nothing was pushed.');
		expect(JSON.parse(stdout())).toMatchObject({ ok: true, confirmed: false });
		expect(envPlatform.writes).toEqual([]);
	});

	it('fails on a value that is too long before any write, without printing it', async () => {
		writeDotEnv(`NEW_VAR=x\nLONG=${NEW_SECRET_VALUE.repeat(3000)}\n`);

		const instance = await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(5);
		expect(stderr()).toContain('The value of LONG is longer than 50000 characters.');
		expect(envPlatform.writes).toEqual([]);
		expectNoValues(instance);
	});

	it('prints only JSON on stdout with --json and --yes', async () => {
		writeDotEnv(`NEW_VAR=${NEW_SECRET_VALUE}\n`);

		const instance = await testRunCommand(EnvPushCommand, {
			flags_dir: actorDir,
			flags_yes: true,
			flags_json: true,
			flags_prune: true,
		});

		const output = JSON.parse(stdout());
		expect(output).toMatchObject({ ok: true, prune: true, confirmed: true });
		expect(output.changes).toContainEqual({ name: 'OLD_VAR', action: 'remove', isSecret: false, result: 'done' });
		expect(stderr()).toContain('Pushed 5 of 5 changes.');
		expect(stderr()).not.toContain('Changes to');
		expectNoValues(instance);
	});

	it('fails on malformed .env lines before any write and names them only by number', async () => {
		writeDotEnv(`NEW_VAR=x\nNO_EQUALS_SIGN\nBAD-NAME=${PLAIN_VALUE}\n`);

		const instance = await testRunCommand(EnvPushCommand, {
			flags_dir: actorDir,
			flags_yes: true,
			flags_json: true,
		});

		expect(process.exitCode).toBe(5);
		expect(envPlatform.writes).toEqual([]);
		expect(stdout()).toBe('');
		expect(stderr()).toContain(`Can't push ${join(actorDir, '.env')}: lines 2, 3 are malformed.`);
		expect(stderr()).not.toMatch(/NO_EQUALS_SIGN|BAD-NAME/);
		expectNoValues(instance);
	});

	// Secret material from unquoted multi-line values and a stray line: no part of them may be pushed or printed.
	const PEM_TAIL = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7secretmaterialQ';
	const MALFORMED_DOTENVS = {
		'an unquoted PEM key': {
			content: `PLAIN=${PLAIN_VALUE}\nKEY=-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgk+qhkiG9w0BAQEFAA/SCBKcwggSjAgEA\n${PEM_TAIL}==\n-----END PRIVATE KEY-----\n`,
			lines: 'lines 3, 5 are',
			material: [PEM_TAIL, 'MIIEvQIBADANBgk', 'BEGIN PRIVATE KEY'],
		},
		'an unquoted service account JSON': {
			content: `PLAIN=${PLAIN_VALUE}\nGOOGLE_CREDENTIALS={\n  "type": "service_account",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\nsa-key-material==\\n-----END PRIVATE KEY-----\\n",\n}\n`,
			lines: 'lines 3, 4, 5 are',
			material: ['sa-key-material', 'private_key', 'GOOGLE_CREDENTIALS'],
		},
		'a stray connection string': {
			content: `PLAIN=${PLAIN_VALUE}\npostgres://admin:hunter2@db/app?sslmode=require\n`,
			lines: 'line 2 is',
			material: ['hunter2', 'postgres'],
		},
	};

	it.each(
		Object.entries(MALFORMED_DOTENVS).flatMap(([name, dotEnv]) => [
			{ name, json: false, ...dotEnv },
			{ name, json: true, ...dotEnv },
		]),
	)(
		'fails without pushing or printing any part of $name (--json: $json)',
		async ({ content, lines, material, json }) => {
			writeDotEnv(content);

			const instance = await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_json: json });

			expect(process.exitCode).toBe(5);
			expect(envPlatform.writes).toEqual([]);
			expect(stdout()).toBe('');
			expect(stderr()).toContain(`Can't push ${join(actorDir, '.env')}: ${lines} malformed.`);
			for (const text of material) {
				expect(stderr()).not.toContain(text);
				expect(JSON.stringify((instance as unknown as Record<string, unknown>).telemetryData)).not.toContain(text);
			}
			expectNoValues(instance);
		},
	);

	describe("with platform names that .env can't hold", () => {
		beforeEach(() => {
			envVarsOnPlatform().push(
				{ name: 'DATABASE-URL', value: SECRET_VALUE, isSecret: true },
				{ name: 'CLEAR\u001b[2J', value: 'x', isSecret: false },
			);
		});

		it('keeps them with --prune and names them in a warning with control characters escaped', async () => {
			writeDotEnv('SAME=same-value\n');

			const instance = await testRunCommand(EnvPushCommand, {
				flags_dir: actorDir,
				flags_yes: true,
				flags_prune: true,
			});

			expect(process.exitCode).toBeUndefined();
			expect(envPlatform.writes.map(({ method, name }) => `${method} ${name}`)).toEqual([
				'delete API_KEY',
				'delete CHANGED',
				'delete OLD_VAR',
			]);
			expect(envVarOnPlatform('DATABASE-URL')).toEqual({ name: 'DATABASE-URL', value: SECRET_VALUE, isSecret: true });
			expect(envVarOnPlatform('CLEAR\u001b[2J')).toBeDefined();
			expect(stderr()).toContain(
				"Skipped DATABASE-URL, CLEAR\\x1b[2J: a name in .env can only have letters, digits, and underscores, and can't start with a digit.",
			);
			expect(stdout()).not.toMatch(/DATABASE-URL|CLEAR/);
			expect(`${stdout()}\n${stderr()}`).not.toContain('\u001b[2J');
			expectNoValues(instance);
		});

		it('leaves them out of the --json changes', async () => {
			writeDotEnv('SAME=same-value\n');

			await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_json: true });

			expect(JSON.parse(stdout()).changes.map(({ name }: { name: string }) => name)).toEqual([
				'API_KEY',
				'CHANGED',
				'OLD_VAR',
				'SAME',
			]);
			expect(envPlatform.writes).toEqual([]);
		});

		it('escapes a newline in a skipped name, so the warning stays on one line', async () => {
			envVarsOnPlatform().push({ name: 'X\n✔ Pushed 0 of 0 changes. Y', value: 'x', isSecret: false });
			writeDotEnv('SAME=same-value\n');

			await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

			expect(stderr()).toContain('Skipped DATABASE-URL, CLEAR\\x1b[2J, X\\n✔ Pushed 0 of 0 changes. Y: a name');
			expect(`${stdout()}\n${stderr()}`).not.toContain('\n✔ Pushed 0 of 0 changes. Y');
		});

		it('keeps a platform var named __proto__ with --prune', async () => {
			envVarsOnPlatform().push({ name: '__proto__', value: SECRET_VALUE, isSecret: true });
			writeDotEnv('SAME=same-value\n');

			await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_prune: true });

			expect(process.exitCode).toBeUndefined();
			expect(envPlatform.writes.map(({ method, name }) => `${method} ${name}`)).toEqual([
				'delete API_KEY',
				'delete CHANGED',
				'delete OLD_VAR',
			]);
			expect(envVarOnPlatform('__proto__')).toEqual({ name: '__proto__', value: SECRET_VALUE, isSecret: true });
			expect(stderr()).toContain('Skipped DATABASE-URL, CLEAR\\x1b[2J, __proto__: a name');
		});

		it('stops on a __proto__ line in .env before any write', async () => {
			envVarsOnPlatform().push({ name: '__proto__', value: SECRET_VALUE, isSecret: true });
			writeDotEnv('SAME=same-value\n__proto__=proto-value\n');

			await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true, flags_prune: true });

			expect(process.exitCode).toBe(5);
			expect(envPlatform.writes).toEqual([]);
			expect(stderr()).toContain('line 2 is malformed');
			expect(stderr()).not.toContain('proto-value');
		});
	});

	it('fails on a name that is too long before any write', async () => {
		writeDotEnv(`${'A'.repeat(101)}=x\nNEW_VAR=x\n`);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(5);
		expect(envPlatform.writes).toEqual([]);
	});
});

describe('apify env push and the next apify push', () => {
	const actor = () => envPlatform.state.actors[0];

	// The writes land later than the local files by a margin, so without the fix push would ask for --force.
	const platformUpToDateWithLocal = () => {
		actor().modifiedAt = new Date(Date.now() - HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + HOUR_MS);
	};

	beforeEach(() => {
		writeDotEnv(`CHANGED=${PLAIN_VALUE}\nNEW_VAR=${NEW_SECRET_VALUE}\n`);
	});

	it('moves the time of .actor/actor.json up to the new modifiedAt when the local copy was up to date', async () => {
		platformUpToDateWithLocal();
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes).toHaveLength(2);
		expect(actorJsonMtimeMs(actorDir)).toBeGreaterThanOrEqual(actor().modifiedAt!.valueOf());
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);
	});

	it('moves it when only some of the writes succeeded', async () => {
		platformUpToDateWithLocal();
		envPlatform.failNext('update', 'CHANGED', new Error('Request failed'));

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(1);
		expect(envPlatform.writes).toHaveLength(1);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);
	});

	it('changes nothing when the local copy was already older than the platform', async () => {
		actor().modifiedAt = new Date(Date.now() + HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + 2 * HOUR_MS);
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});

	it('changes nothing with --actor, even next to a local Actor folder', async () => {
		platformUpToDateWithLocal();
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_actor: 'tester/my-actor', flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes).toHaveLength(2);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
	});

	it('changes nothing when every write fails, even when the platform moved its modifiedAt', async () => {
		platformUpToDateWithLocal();
		envPlatform.failNext('update', 'CHANGED', new Error('Request timed out'), { landed: true });
		envPlatform.failNext('create', 'NEW_VAR', new Error('Request timed out'), { landed: true });
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvPushCommand, { flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(1);
		expect(envPlatform.writes).toEqual([]);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});
});
