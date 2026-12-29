import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { ApifyApiError } from 'apify-client';
import stripAnsi from 'strip-ansi';

import { EnvIndexCommand } from '../../../../src/commands/env/_index.js';
import { EnvLsCommand } from '../../../../src/commands/env/ls.js';
import { EnvRmCommand } from '../../../../src/commands/env/rm.js';
import { EnvSetCommand } from '../../../../src/commands/env/set.js';
import { testRunCommand } from '../../../../src/lib/command-framework/apify-command.js';
import { registerCommandForHelpGeneration, renderHelpForCommand } from '../../../../src/lib/command-framework/help.js';
import { actorJsonMtimeMs, HOUR_MS, pushWouldAskForForce } from '../../../__setup__/env-push-time.js';
import { useConsoleSpy } from '../../../__setup__/hooks/useConsoleSpy.js';
import { resetCwdCaches } from '../../../__setup__/reset-cwd-caches.js';

// Unmocked, both cache per process and the implicit read waits on the worker's stdin.
const stdin = vitest.hoisted(() => ({ data: undefined as Buffer | undefined, isTTY: false }));
vitest.mock('../../../../src/lib/hooks/useStdin.js', () => ({
	useStdin: async () => ({ isTTY: stdin.isTTY, hasData: !stdin.isTTY, waitDelay: 0, stream: process.stdin }),
}));
vitest.mock('../../../../src/lib/commands/read-stdin.js', () => ({
	readStdin: async () => stdin.data,
	stdinWasCutShort: () => false,
}));
// A terminal prompts only outside CI, so the TTY test must not depend on the CI the suite runs in.
vitest.mock('ci-info', async (importOriginal) => ({
	...(await importOriginal<typeof import('ci-info')>()),
	isCI: false,
}));
const maskedInput = vitest.hoisted(() => vitest.fn());
const userInput = vitest.hoisted(() => vitest.fn());
vitest.mock('../../../../src/lib/hooks/user-confirmations/useMaskedInput.js', () => ({ useMaskedInput: maskedInput }));
vitest.mock('../../../../src/lib/hooks/user-confirmations/useUserInput.js', () => ({ useUserInput: userInput }));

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

const { logMessages } = useConsoleSpy();

let actorDir: string;
let originalExitCode: typeof process.exitCode;

const envVarsOnPlatform = () => envPlatform.state.actors[0].versions[0].envVars;

beforeEach(() => {
	originalExitCode = process.exitCode;
	process.exitCode = undefined;
	resetCwdCaches();
	vitest.mocked(getLoggedClientOrThrow).mockClear();
	stdin.data = Buffer.from(`${SECRET_VALUE}\n`);
	stdin.isTTY = false;
	maskedInput.mockReset().mockResolvedValue(SECRET_VALUE);
	userInput.mockReset().mockResolvedValue(SECRET_VALUE);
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
					{ name: 'API_KEY', value: 'old-secret', isSecret: true },
				],
			},
		],
	});

	actorDir = mkdtempSync(join(tmpdir(), 'env-set-test-'));
	mkdirSync(join(actorDir, '.actor'));
	writeFileSync(join(actorDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));
});

afterEach(() => {
	rmSync(actorDir, { recursive: true, force: true });
	process.exitCode = originalExitCode;
});

const expectNoValue = (instance: unknown) => {
	expect(logMessages.log.join('\n')).not.toContain(SECRET_VALUE);
	expect(logMessages.error.join('\n')).not.toContain(SECRET_VALUE);
	expect(JSON.stringify((instance as Record<string, unknown>).telemetryData)).not.toContain(SECRET_VALUE);
};

// A real error of apify-client, not a look-alike: the command tells the errors apart by their class.
const apiError = (status: number, data: unknown, attempt = 1) =>
	ApifyApiError.fromResponse({ status, data, config: {}, headers: {} } as never, attempt);

const alreadyExists = (attempt: number) =>
	apiError(
		403,
		{ error: { type: 'env-var-already-exists', message: 'Environment variable with this name already exists' } },
		attempt,
	);

// The temp dir differs per OS: on Windows it has "\\" and "~", which the suggested command quotes.
const shellQuoted = (word: string) =>
	/^[\w%+,./:@][\w%+,./:=@-]*$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;

const rebuildReminder =
	'Rebuild the Actor before runs see the change: apify builds create tester/my-actor --version 0.0';

describe('apify env', () => {
	it('registers set and rm under apify env', async () => {
		const { apifyCommands } = await import('../../../../src/commands/_register.js');

		expect(apifyCommands).toContain(EnvIndexCommand);
		expect(EnvIndexCommand.subcommands).toEqual(expect.arrayContaining([EnvSetCommand, EnvRmCommand]));
	});

	it('lists set and rm with one short line each in its help', () => {
		registerCommandForHelpGeneration('apify', EnvIndexCommand);
		const help = stripAnsi(renderHelpForCommand(EnvIndexCommand));

		expect(help.replace(/\s+/g, ' ')).toContain(
			'env set Creates or updates an env var on an Actor version. env rm Deletes an env var from an Actor version. EXAMPLES',
		);
	});
});

describe('apify env set', () => {
	it('stops with exit code 5 on a value passed as an argument, without printing it', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'API_KEY',
			args_value: SECRET_VALUE,
			flags_dir: actorDir,
		});

		expect(process.exitCode).toBe(5);
		const errors = logMessages.error.join('\n');
		expect(errors).toContain("apify env set doesn't read the value from the command line, so nothing was set.");
		expect(errors).toContain('may now be in your shell history');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: 'old-secret', isSecret: true });
		expectNoValue(instance);
	});

	// A lone "-" isn't a way to ask for standard input here: it's an extra argument like any other.
	describe.each([
		['piped', false],
		['not piped', true],
	])('with a lone "-" after the name, and standard input %s', (_, isTTY) => {
		const valueOnCommandLine =
			"Error: apify env set doesn't read the value from the command line, so nothing was set. The extra argument may now be in your shell history; if it holds a secret, rotate it. Pass only the name, then type the value at the prompt or pipe it in.";

		beforeEach(() => {
			stdin.isTTY = isTTY;
			if (isTTY) stdin.data = undefined;
		});

		it('gets the same answer as any other extra argument, and sends no request', async () => {
			const instance = await testRunCommand(EnvSetCommand, {
				args_name: 'API_KEY',
				args_value: '-',
				flags_dir: actorDir,
			});

			expect(process.exitCode).toBe(5);
			expect(logMessages.log).toEqual([]);
			expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([valueOnCommandLine]);
			expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
			expect(maskedInput).not.toHaveBeenCalled();
			expect(userInput).not.toHaveBeenCalled();
			expect(envPlatform.writes).toEqual([]);
			expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: 'old-secret', isSecret: true });
			expectNoValue(instance);
		});

		it('prints nothing of a name that holds a value', async () => {
			await testRunCommand(EnvSetCommand, { args_name: 'NAME=secretpart', args_value: '-', flags_dir: actorDir });

			expect(process.exitCode).toBe(5);
			expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([valueOnCommandLine]);
			expect([...logMessages.log, ...logMessages.error].join('\n')).not.toContain('secretpart');
			expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
			expect(envPlatform.writes).toEqual([]);
		});
	});

	it('keeps the value argument out of help, and documents the one-line prompt', () => {
		registerCommandForHelpGeneration('apify', EnvSetCommand);
		const help = stripAnsi(renderHelpForCommand(EnvSetCommand));

		expect(help).toContain('<name>');
		expect(help).not.toContain('[value]');
		const argumentsSection = help.slice(help.indexOf('ARGUMENTS'), help.indexOf('FLAGS'));
		expect(argumentsSection).toContain('name');
		expect(argumentsSection).not.toMatch(/^\s+value\b/m);
		expect(help).toContain('apify env set PRIVATE_KEY < key.pem');
		expect(help.replace(/\s+/g, ' ')).toContain('refuses a pasted multi-line value');
	});

	it('keeps a plain value out of --json', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'LOG_LEVEL',
			flags_dir: actorDir,
			flags_plain: true,
			flags_json: true,
		});

		expect(envVarsOnPlatform()).toContainEqual({ name: 'LOG_LEVEL', value: SECRET_VALUE, isSecret: false });
		expect(JSON.parse(logMessages.log.join('\n'))).toMatchObject({ name: 'LOG_LEVEL', isSecret: false });
		expectNoValue(instance);
	});

	describe.each([
		['', {}],
		[' with --json', { flags_json: true }],
	])('when the write fails%s', (_, jsonFlags) => {
		const expectOnlyThisError = (instance: unknown, name: string, reason: string) => {
			expect(process.exitCode).toBe(1);
			expect(logMessages.log).toEqual([]);
			expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([
				`Error: Couldn't set ${name} on tester/my-actor version 0.0: ${reason}`,
			]);
			expectNoValue(instance);
		};

		it.each([
			[
				'an API error without a type, whose message is the whole response body',
				() => apiError(422, { request: { name: 'NEW_VAR', value: SECRET_VALUE, isSecret: true } }),
				'the API answered with status 422',
			],
			[
				'a 400 of the API, whose message ends with the value it received',
				() =>
					apiError(400, {
						error: { type: 'invalid-value', message: `Invalid value provided. Received "${SECRET_VALUE}"` },
					}),
				'the API answered with status 400 (invalid-value)',
			],
			[
				'an error with a code that is not from the API',
				() => Object.assign(new Error(`connect ECONNREFUSED after ${SECRET_VALUE} was sent`), { code: 'ECONNREFUSED' }),
				'the request failed (ECONNREFUSED)',
			],
		])('keeps the value out of everything it prints for %s', async (_case, makeError, reason) => {
			const error = makeError();
			expect(error.message).toContain(SECRET_VALUE);
			envPlatform.failNext('create', 'NEW_VAR', error);

			const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir, ...jsonFlags });

			expectOnlyThisError(instance, 'NEW_VAR', reason);
			expect(envPlatform.writes).toEqual([]);
		});

		it('keeps the value out of everything it prints for a failed update too', async () => {
			const error = apiError(502, `<html>${JSON.stringify({ name: 'API_KEY', value: SECRET_VALUE })}</html>`);
			expect(error.message).toContain(SECRET_VALUE);
			envPlatform.failNext('update', 'API_KEY', error);

			const instance = await testRunCommand(EnvSetCommand, { args_name: 'API_KEY', flags_dir: actorDir, ...jsonFlags });

			expectOnlyThisError(instance, 'API_KEY', 'the API answered with status 502');
			expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: 'old-secret', isSecret: true });
		});

		it('still prints the message of an API error that has a type and a status other than 400', async () => {
			envPlatform.failNext(
				'create',
				'NEW_VAR',
				apiError(403, {
					error: { type: 'env-var-already-exists', message: 'Environment variable with this name already exists' },
				}),
			);

			const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir, ...jsonFlags });

			expectOnlyThisError(instance, 'NEW_VAR', 'Environment variable with this name already exists');
		});
	});

	it('creates a secret from stdin by default', async () => {
		const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'NEW_VAR', value: SECRET_VALUE, isSecret: true });
		expect(envPlatform.writes).toEqual([{ method: 'create', actorId: 'actor-1', version: '0.0', name: 'NEW_VAR' }]);
		expect(logMessages.log.join('\n')).toContain('Created NEW_VAR (secret) on tester/my-actor version 0.0.');
		expect(logMessages.error.join('\n')).toContain(rebuildReminder);
		expect(process.exitCode).toBeUndefined();
		expectNoValue(instance);
	});

	it('reports a create as done when it landed and the client\'s retry got "already exists"', async () => {
		envPlatform.failNext('create', 'NEW_VAR', alreadyExists(2), { landed: true });

		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'NEW_VAR',
			flags_dir: actorDir,
			flags_plain: true,
			flags_json: true,
		});

		expect(process.exitCode).toBeUndefined();
		expect(envVarsOnPlatform().filter(({ name }) => name === 'NEW_VAR')).toEqual([
			{ name: 'NEW_VAR', value: SECRET_VALUE, isSecret: false },
		]);
		expect(envPlatform.writes).toEqual([{ method: 'update', actorId: 'actor-1', version: '0.0', name: 'NEW_VAR' }]);
		expect(JSON.parse(logMessages.log.join('\n'))).toMatchObject({ ok: true, name: 'NEW_VAR', created: true });
		expect(logMessages.error.join('\n')).toContain(rebuildReminder);
		expectNoValue(instance);
	});

	it('still fails when someone else created the variable since the command looked', async () => {
		envPlatform.failNext('create', 'NEW_VAR', alreadyExists(1));

		const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(1);
		expect(envPlatform.writes).toEqual([]);
		expect(logMessages.error.join('\n')).toContain(
			"Couldn't set NEW_VAR on tester/my-actor version 0.0: Environment variable with this name already exists",
		);
		expect(logMessages.error.join('\n')).not.toContain(rebuildReminder);
		expectNoValue(instance);
	});

	it('creates a plain variable with --plain', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'NEW_VAR',
			flags_dir: actorDir,
			flags_plain: true,
		});

		expect(envVarsOnPlatform()).toContainEqual({ name: 'NEW_VAR', value: SECRET_VALUE, isSecret: false });
		expect(logMessages.log.join('\n')).toContain('Created NEW_VAR on tester/my-actor version 0.0.');
		expectNoValue(instance);
	});

	it('creates a secret with --secret', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'NEW_SECRET',
			flags_dir: actorDir,
			flags_secret: true,
		});

		expect(envVarsOnPlatform()).toContainEqual({ name: 'NEW_SECRET', value: SECRET_VALUE, isSecret: true });
		expect(logMessages.log.join('\n')).toContain('Created NEW_SECRET (secret) on tester/my-actor version 0.0.');
		expectNoValue(instance);
	});

	it('updates an existing secret and keeps its type', async () => {
		const instance = await testRunCommand(EnvSetCommand, { args_name: 'API_KEY', flags_dir: actorDir });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: SECRET_VALUE, isSecret: true });
		expect(envPlatform.writes).toEqual([{ method: 'update', actorId: 'actor-1', version: '0.0', name: 'API_KEY' }]);
		expect(logMessages.log.join('\n')).toContain('Updated API_KEY (secret) on tester/my-actor version 0.0.');
		expect(logMessages.error.join('\n')).not.toContain('Changed API_KEY');
		expectNoValue(instance);
	});

	it('updates an existing plain variable and keeps its type', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'LOG_LEVEL', value: SECRET_VALUE, isSecret: false });
		expect(logMessages.log.join('\n')).toContain('Updated LOG_LEVEL on tester/my-actor version 0.0.');
	});

	it('changes a secret to plain with --plain', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'API_KEY',
			flags_dir: actorDir,
			flags_plain: true,
		});

		expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: SECRET_VALUE, isSecret: false });
		expect(logMessages.error.join('\n')).toContain('Changed API_KEY from secret to plain.');
		expectNoValue(instance);
	});

	it('rejects --no-secret before any API call and points to --plain', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_secret: false });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain("apify env set doesn't take --no-secret.");
		expect(logMessages.error.join('\n')).toContain('pass --plain');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: 'old-secret', isSecret: true });
	});

	it('rejects --no-plain before any API call', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir, flags_plain: false });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain("apify env set doesn't take --no-plain.");
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
	});

	it('fails with exit code 5 on --secret together with --plain, before any API call', async () => {
		await testRunCommand(EnvSetCommand, {
			args_name: 'LOG_LEVEL',
			flags_dir: actorDir,
			flags_secret: true,
			flags_plain: true,
		});

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('Pass either --secret or --plain, not both.');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	it('changes a plain variable to secret with --secret', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir, flags_secret: true });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'LOG_LEVEL', value: SECRET_VALUE, isSecret: true });
		expect(logMessages.error.join('\n')).toContain('Changed LOG_LEVEL from plain to secret.');
	});

	it('prints JSON without the value', async () => {
		const instance = await testRunCommand(EnvSetCommand, {
			args_name: 'NEW_SECRET',
			flags_dir: actorDir,
			flags_secret: true,
			flags_json: true,
		});

		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({
			ok: true,
			operation: 'env.set',
			actor: { id: 'actor-1', name: 'tester/my-actor' },
			version: '0.0',
			name: 'NEW_SECRET',
			isSecret: true,
			created: true,
		});
		expect(logMessages.error.join('\n')).toContain(rebuildReminder);
		expectNoValue(instance);
	});

	it('reports an update as created: false in JSON', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir, flags_json: true });

		expect(JSON.parse(logMessages.log.join('\n'))).toMatchObject({
			name: 'LOG_LEVEL',
			isSecret: false,
			created: false,
		});
	});

	it('fails on an empty value and writes nothing', async () => {
		stdin.data = Buffer.from('\n');

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('The value of NEW_VAR is empty.');
		expect(envPlatform.writes).toEqual([]);
	});

	it('fails when stdin has no value and writes nothing', async () => {
		stdin.data = undefined;

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('No value for NEW_VAR.');
		expect(envPlatform.writes).toEqual([]);
	});

	it('suggests piping the value into the same command, with the flags of the user', async () => {
		stdin.data = undefined;

		await testRunCommand(EnvSetCommand, {
			args_name: 'NEW_VAR',
			flags_dir: actorDir,
			flags_plain: true,
			flags_version: '0.0',
		});

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			`pipe it: printf '%s' "$VALUE" | apify env set NEW_VAR --plain --dir ${shellQuoted(actorDir)} --version 0.0`,
		);
	});

	it('keeps --secret and --actor in the suggested command', async () => {
		stdin.data = undefined;

		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_actor: 'tester/my-actor', flags_secret: true });

		expect(logMessages.error.join('\n')).toContain(
			`pipe it: printf '%s' "$VALUE" | apify env set LOG_LEVEL --secret --actor tester/my-actor`,
		);
	});

	it('quotes the name and the flag values in the suggested command for the shell', async () => {
		stdin.data = undefined;
		const spacedDir = join(actorDir, "it's here");
		mkdirSync(join(spacedDir, '.actor'), { recursive: true });
		writeFileSync(join(spacedDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));

		await testRunCommand(EnvSetCommand, { args_name: "MY 'VAR", flags_dir: spacedDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			`pipe it: printf '%s' "$VALUE" | apify env set 'MY '\\''VAR' --dir '${spacedDir.replaceAll("'", `'\\''`)}'`,
		);
	});

	it('puts a name that starts with "-" after "--" in the suggested command', async () => {
		stdin.data = undefined;

		await testRunCommand(EnvSetCommand, { args_name: '-X', flags_actor: 'tester/my-actor', flags_plain: true });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			`pipe it: printf '%s' "$VALUE" | apify env set --plain --actor tester/my-actor -- '-X'`,
		);
	});

	it('fails on an invalid name before any API call, without echoing a value in it', async () => {
		await testRunCommand(EnvSetCommand, { args_name: `API_KEY=${SECRET_VALUE}`, flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('can\'t contain "="');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(logMessages.error.join('\n')).not.toContain(SECRET_VALUE);
	});

	it('escapes control characters in the name it prints', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'CLEAR\u001b[2J', flags_dir: actorDir });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'CLEAR\u001b[2J', value: SECRET_VALUE, isSecret: true });
		expect(logMessages.log.join('\n')).toContain('Created CLEAR\\x1b[2J (secret) on tester/my-actor version 0.0.');
		expect(`${logMessages.log.join('\n')}\n${logMessages.error.join('\n')}`).not.toContain('\u001b[2J');
	});

	it('escapes a newline in the name it prints, so the name stays on one line', async () => {
		await testRunCommand(EnvSetCommand, { args_name: 'X\n✔ Forged', flags_dir: actorDir });

		expect(envVarsOnPlatform()).toContainEqual({ name: 'X\n✔ Forged', value: SECRET_VALUE, isSecret: true });
		expect(logMessages.log.join('\n')).toContain('Created X\\n✔ Forged (secret) on tester/my-actor version 0.0.');
		expect(`${logMessages.log.join('\n')}\n${logMessages.error.join('\n')}`).not.toContain('\n✔ Forged');
	});

	it('reports an API failure with exit code 1 and without the value', async () => {
		envPlatform.failNext('create', 'NEW_VAR', new Error('Request failed'));

		const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(1);
		expect(logMessages.error.join('\n')).toContain(
			"Couldn't set NEW_VAR on tester/my-actor version 0.0: the request failed",
		);
		expect(logMessages.log).toEqual([]);
		expectNoValue(instance);
	});

	it('targets an Actor with --actor and --version', async () => {
		envPlatform.state.actors[0].versions.push({ versionNumber: '1.0', envVars: [] });

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_actor: 'tester/my-actor', flags_version: '1.0' });

		expect(envPlatform.writes).toEqual([{ method: 'create', actorId: 'actor-1', version: '1.0', name: 'NEW_VAR' }]);
		expect(logMessages.error.join('\n')).toContain('apify builds create tester/my-actor --version 1.0');
	});

	it('stops with --actor when the Actor has several versions, before it asks for the value or writes', async () => {
		envPlatform.state.actors[0].versions.push({ versionNumber: '1.0', envVars: [] });
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_actor: 'tester/my-actor' });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'Actor tester/my-actor has several versions: 0.0, 1.0. Pass --version <number>.',
		);
		expect(maskedInput).not.toHaveBeenCalled();
		expect(userInput).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expect(logMessages.log).toEqual([]);
	});

	it.each([
		['a new variable', 'NEW_VAR'],
		['an existing variable', 'API_KEY'],
	])('stops on an empty --actor before any request, with a piped value for %s', async (_, name) => {
		const instance = await testRunCommand(EnvSetCommand, { args_name: name, flags_dir: actorDir, flags_actor: '' });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'--actor is empty. If the value comes from a shell variable, make sure the variable is set.',
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expect(envVarsOnPlatform()).toEqual([
			{ name: 'LOG_LEVEL', value: 'debug', isSecret: false },
			{ name: 'API_KEY', value: 'old-secret', isSecret: true },
		]);
		expectNoValue(instance);
	});

	it.each([
		['empty', ''],
		['only whitespace', '  '],
	])('stops on a --version that is %s before any request, and before it asks for the value', async (_, version) => {
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir, flags_version: version });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'--version is empty. If the value comes from a shell variable, make sure the variable is set.',
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(maskedInput).not.toHaveBeenCalled();
		expect(userInput).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	it('masks the prompt in a terminal when the variable stays secret, also without --secret', async () => {
		stdin.isTTY = true;

		const instance = await testRunCommand(EnvSetCommand, { args_name: 'API_KEY', flags_dir: actorDir });

		expect(maskedInput).toHaveBeenCalledWith(expect.objectContaining({ message: 'Value of API_KEY (one line):' }));
		expect(userInput).not.toHaveBeenCalled();
		expect(envVarsOnPlatform()).toContainEqual({ name: 'API_KEY', value: SECRET_VALUE, isSecret: true });
		expectNoValue(instance);
	});

	it('masks the prompt in a terminal for a new variable without a flag', async () => {
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(maskedInput).toHaveBeenCalledWith(expect.objectContaining({ message: 'Value of NEW_VAR (one line):' }));
		expect(userInput).not.toHaveBeenCalled();
		expect(envVarsOnPlatform()).toContainEqual({ name: 'NEW_VAR', value: SECRET_VALUE, isSecret: true });
	});

	it('masks the prompt in a terminal when --secret turns a plain variable into a secret', async () => {
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir, flags_secret: true });

		expect(maskedInput).toHaveBeenCalledWith(expect.objectContaining({ message: 'Value of LOG_LEVEL (one line):' }));
		expect(userInput).not.toHaveBeenCalled();
	});

	it('uses the plain prompt in a terminal with --plain', async () => {
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir, flags_plain: true });

		expect(userInput).toHaveBeenCalledWith(expect.objectContaining({ message: 'Value of NEW_VAR (one line):' }));
		expect(maskedInput).not.toHaveBeenCalled();
	});

	it('uses the plain prompt in a terminal when a plain variable stays plain', async () => {
		stdin.isTTY = true;

		await testRunCommand(EnvSetCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir });

		expect(userInput).toHaveBeenCalledWith(expect.objectContaining({ message: 'Value of LOG_LEVEL (one line):' }));
		expect(maskedInput).not.toHaveBeenCalled();
	});

	it('stops with exit code 5 when more text follows the first line at the prompt, and writes nothing', async () => {
		stdin.isTTY = true;
		// The prompt calls `validate` at the first Enter. The next line of the paste arrives meanwhile.
		maskedInput.mockImplementation(async ({ validate }) => {
			const valid = validate(SECRET_VALUE);
			process.stdin.emit('keypress', 'x', { sequence: 'x' });
			await valid;
			return SECRET_VALUE;
		});

		const instance = await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.map((line) => stripAnsi(line))).toEqual([
			`Error: More text followed the first line, so this looks like a pasted multi-line value. The prompt takes one line, so nothing was set. Read the value from a file: apify env set NEW_VAR --dir ${shellQuoted(actorDir)} < value.txt`,
		]);
		expect(envPlatform.writes).toEqual([]);
		expectNoValue(instance);
	});

	it('sets a variable through stdin, lists it with env ls, and removes it with env rm', async () => {
		const setInstance = await testRunCommand(EnvSetCommand, {
			args_name: 'ROUND_TRIP',
			flags_dir: actorDir,
			flags_secret: true,
		});

		const lsStart = logMessages.log.length;
		await testRunCommand(EnvLsCommand, { flags_dir: actorDir, flags_json: true });
		expect(JSON.parse(logMessages.log.slice(lsStart).join('\n')).envVars).toContainEqual({
			name: 'ROUND_TRIP',
			isSecret: true,
		});

		const rmInstance = await testRunCommand(EnvRmCommand, {
			args_name: 'ROUND_TRIP',
			flags_dir: actorDir,
			flags_yes: true,
		});
		expect(envVarsOnPlatform().map(({ name }) => name)).not.toContain('ROUND_TRIP');
		expect(process.exitCode).toBeUndefined();

		expectNoValue(setInstance);
		expectNoValue(rmInstance);
	});
});

describe('apify env set and the next apify push', () => {
	const actor = () => envPlatform.state.actors[0];

	// The write lands later than the local files by a margin, so without the fix push would ask for --force.
	const platformUpToDateWithLocal = () => {
		actor().modifiedAt = new Date(Date.now() - HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + HOUR_MS);
	};

	it('moves the time of .actor/actor.json up to the new modifiedAt when the local copy was up to date', async () => {
		platformUpToDateWithLocal();
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBeUndefined();
		expect(actor().modifiedAt).toEqual(envPlatform.state.modifiedAtOnWrite);
		expect(actorJsonMtimeMs(actorDir)).toBeGreaterThanOrEqual(actor().modifiedAt!.valueOf());
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);
	});

	it('changes nothing when the local copy was already older than the platform', async () => {
		actor().modifiedAt = new Date(Date.now() + HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + 2 * HOUR_MS);
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBeUndefined();
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});

	it('changes nothing with --actor, even next to a local Actor folder', async () => {
		platformUpToDateWithLocal();
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir, flags_actor: 'tester/my-actor' });

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes).toHaveLength(1);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
	});

	it('changes nothing when the write fails, even when the platform moved its modifiedAt', async () => {
		platformUpToDateWithLocal();
		envPlatform.failNext('create', 'NEW_VAR', new Error('Request timed out'), {
			landed: true,
		});
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvSetCommand, { args_name: 'NEW_VAR', flags_dir: actorDir });

		expect(process.exitCode).toBe(1);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});
});
