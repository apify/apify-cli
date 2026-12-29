import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import stripAnsi from 'strip-ansi';

import { EnvRmCommand } from '../../../../src/commands/env/rm.js';
import { testRunCommand } from '../../../../src/lib/command-framework/apify-command.js';
import { registerCommandForHelpGeneration, renderHelpForCommand } from '../../../../src/lib/command-framework/help.js';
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

const { logMessages } = useConsoleSpy();

let actorDir: string;
let originalExitCode: typeof process.exitCode;

const envVarNames = () => envPlatform.state.actors[0].versions[0].envVars.map(({ name }) => name);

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
					{ name: 'LOG_LEVEL', value: 'debug', isSecret: false },
					{ name: 'API_KEY', value: SECRET_VALUE, isSecret: true },
				],
			},
		],
	});

	actorDir = mkdtempSync(join(tmpdir(), 'env-rm-test-'));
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

// Parses the arguments the way the entrypoint does, so a test covers how they reach the command.
const runWithArguments = async (args: string[]) => {
	const instance = new EnvRmCommand('apify', 'env rm', 'env');
	instance['skipTelemetry'] = true;
	instance['skipNotices'] = true;

	await instance['_run'](parseArgs({ ...instance['_buildParseArgsOption'](), args }));
};

describe('apify env rm', () => {
	it('deletes a variable with --yes', async () => {
		const instance = await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_yes: true });

		expect(envVarNames()).toEqual(['LOG_LEVEL']);
		expect(envPlatform.writes).toEqual([{ method: 'delete', actorId: 'actor-1', version: '0.0', name: 'API_KEY' }]);
		expect(logMessages.log.join('\n')).toContain('Deleted API_KEY from tester/my-actor version 0.0.');
		expect(logMessages.error.join('\n')).toContain(
			'Rebuild the Actor before runs see the change: apify builds create tester/my-actor --version 0.0',
		);
		expect(process.exitCode).toBeUndefined();
		expectNoSecretValue(instance);
	});

	it('deletes after a confirmed prompt', async () => {
		yesNoConfirm.mockResolvedValueOnce(true);

		await testRunCommand(EnvRmCommand, { args_name: 'LOG_LEVEL', flags_dir: actorDir });

		expect(yesNoConfirm).toHaveBeenCalledWith(
			expect.objectContaining({ message: 'Delete LOG_LEVEL from tester/my-actor version 0.0?', default: false }),
		);
		expect(envVarNames()).toEqual(['API_KEY']);
	});

	it('deletes nothing when the prompt is declined', async () => {
		yesNoConfirm.mockResolvedValueOnce(false);

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir });

		expect(envPlatform.writes).toEqual([]);
		expect(logMessages.error.join('\n')).toContain('Nothing was deleted.');
		expect(logMessages.log).toEqual([]);
		expect(process.exitCode).toBeUndefined();
	});

	it.each([
		['when there is no terminal', { isTTY: false }],
		['in CI, also in a terminal', { isCI: true }],
	])('fails without --yes %s, with exit code 5 and before any request', async (_, state) => {
		Object.assign(terminal, state);

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'apify env rm asks before it deletes anything. To delete without a prompt, pass --yes.',
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
	});

	it.each([
		['a second name', ['API_KEY', 'LOG_LEVEL']],
		['more names', ['API_KEY', 'LOG_LEVEL', 'OTHER']],
		// As from an unset shell variable: apify env rm "$A" "$B" "$C" --yes.
		['an empty second argument', ['API_KEY', '']],
		['a name after an empty argument', ['API_KEY', '', 'LOG_LEVEL']],
	])('refuses %s before any request, and deletes nothing', async (_, names) => {
		await runWithArguments([...names, '--dir', actorDir, '--yes']);

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'apify env rm deletes one env var at a time, so nothing was deleted. Run it once for each name.',
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
	});

	it('refuses an extra argument without --yes too, before it says that --yes is missing', async () => {
		terminal.isTTY = false;

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', args_extra: 'LOG_LEVEL', flags_dir: actorDir });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain('apify env rm deletes one env var at a time');
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(yesNoConfirm).not.toHaveBeenCalled();
	});

	it('keeps the extra argument out of help', () => {
		registerCommandForHelpGeneration('apify', EnvRmCommand);
		const help = stripAnsi(renderHelpForCommand(EnvRmCommand));

		expect(help).toContain('<name>');
		expect(help).not.toContain('extra');
	});

	it('fails with exit code 250 when the variable does not exist', async () => {
		await testRunCommand(EnvRmCommand, { args_name: 'MISSING', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(250);
		expect(logMessages.error.join('\n')).toContain("MISSING doesn't exist on tester/my-actor version 0.0.");
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
	});

	it('stops with --actor when the Actor has several versions, and deletes nothing', async () => {
		envPlatform.state.actors[0].versions.push({
			versionNumber: '1.0',
			envVars: [{ name: 'API_KEY', value: 'x', isSecret: true }],
		});

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_actor: 'tester/my-actor', flags_yes: true });

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			'Actor tester/my-actor has several versions: 0.0, 1.0. Pass --version <number>.',
		);
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(envPlatform.writes).toEqual([]);
		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
	});

	it.each([
		['empty', ''],
		['only whitespace', ' \t'],
	])(
		'stops on an --actor that is %s before any request, and deletes nothing from the local Actor',
		async (_, actor) => {
			await testRunCommand(EnvRmCommand, {
				args_name: 'API_KEY',
				flags_dir: actorDir,
				flags_actor: actor,
				flags_yes: true,
			});

			expect(process.exitCode).toBe(5);
			expect(logMessages.error.join('\n')).toContain(
				'--actor is empty. If the value comes from a shell variable, make sure the variable is set.',
			);
			expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
			expect(envPlatform.writes).toEqual([]);
			expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
		},
	);

	it.each([
		['--actor', ['--actor', '']],
		['--actor', ['--actor=']],
		['--version', ['--version', '']],
		['--version', ['--version=']],
	])('stops on an empty %s passed as %j', async (flag, flagArguments) => {
		await runWithArguments(['API_KEY', '--dir', actorDir, '--yes', ...flagArguments]);

		expect(process.exitCode).toBe(5);
		expect(logMessages.error.join('\n')).toContain(
			`${flag} is empty. If the value comes from a shell variable, make sure the variable is set.`,
		);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
	});

	it('fails on an invalid name before any API call', async () => {
		await testRunCommand(EnvRmCommand, { args_name: 'A=B', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(5);
		expect(getLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(logMessages.error.join('\n')).toContain('An env var name can\'t contain "=". Pass only the name.');
		expect(logMessages.error.join('\n')).not.toContain('value');
	});

	it('escapes control characters in the name it prints', async () => {
		envPlatform.state.actors[0].versions[0].envVars.push({ name: 'CLEAR\u001b[2J', value: 'x', isSecret: false });

		await testRunCommand(EnvRmCommand, { args_name: 'CLEAR\u001b[2J', flags_dir: actorDir, flags_yes: true });

		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
		expect(logMessages.log.join('\n')).toContain('Deleted CLEAR\\x1b[2J from tester/my-actor version 0.0.');
		expect(`${logMessages.log.join('\n')}\n${logMessages.error.join('\n')}`).not.toContain('\u001b[2J');
	});

	it('escapes a newline in the name it prints, so the name stays on one line', async () => {
		envPlatform.state.actors[0].versions[0].envVars.push({ name: 'X\n✔ Forged', value: 'x', isSecret: false });

		await testRunCommand(EnvRmCommand, { args_name: 'X\n✔ Forged', flags_dir: actorDir, flags_yes: true });

		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
		expect(logMessages.log.join('\n')).toContain('Deleted X\\n✔ Forged from tester/my-actor version 0.0.');
		expect(`${logMessages.log.join('\n')}\n${logMessages.error.join('\n')}`).not.toContain('\n✔ Forged');
	});

	it('prints JSON', async () => {
		const instance = await testRunCommand(EnvRmCommand, {
			args_name: 'API_KEY',
			flags_dir: actorDir,
			flags_yes: true,
			flags_json: true,
		});

		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({
			ok: true,
			operation: 'env.rm',
			actor: { id: 'actor-1', name: 'tester/my-actor' },
			version: '0.0',
			name: 'API_KEY',
		});
		expectNoSecretValue(instance);
	});

	it('reports an API failure with exit code 1', async () => {
		envPlatform.failNext('delete', 'API_KEY', new Error('Request failed'));

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(1);
		expect(logMessages.error.join('\n')).toContain(
			"Couldn't delete API_KEY from tester/my-actor version 0.0: Request failed",
		);
		expect(envVarNames()).toEqual(['LOG_LEVEL', 'API_KEY']);
	});
});

describe('apify env rm and the next apify push', () => {
	const actor = () => envPlatform.state.actors[0];

	// The write lands later than the local files by a margin, so without the fix push would ask for --force.
	const platformUpToDateWithLocal = () => {
		actor().modifiedAt = new Date(Date.now() - HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + HOUR_MS);
	};

	it('moves the time of .actor/actor.json up to the new modifiedAt when the local copy was up to date', async () => {
		platformUpToDateWithLocal();
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(actor().modifiedAt).toEqual(envPlatform.state.modifiedAtOnWrite);
		expect(actorJsonMtimeMs(actorDir)).toBeGreaterThanOrEqual(actor().modifiedAt!.valueOf());
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(false);
	});

	it('changes nothing when the local copy was already older than the platform', async () => {
		actor().modifiedAt = new Date(Date.now() + HOUR_MS);
		envPlatform.state.modifiedAtOnWrite = new Date(Date.now() + 2 * HOUR_MS);
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBeUndefined();
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});

	it('changes nothing with --actor, even next to a local Actor folder', async () => {
		platformUpToDateWithLocal();
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvRmCommand, {
			args_name: 'API_KEY',
			flags_dir: actorDir,
			flags_actor: 'tester/my-actor',
			flags_yes: true,
		});

		expect(process.exitCode).toBeUndefined();
		expect(envPlatform.writes).toHaveLength(1);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
	});

	it('changes nothing when the write fails, even when the platform moved its modifiedAt', async () => {
		platformUpToDateWithLocal();
		envPlatform.failNext('delete', 'API_KEY', new Error('Request timed out'), {
			landed: true,
		});
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		await testRunCommand(EnvRmCommand, { args_name: 'API_KEY', flags_dir: actorDir, flags_yes: true });

		expect(process.exitCode).toBe(1);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
		expect(await pushWouldAskForForce(actorDir, actor().modifiedAt)).toBe(true);
	});
});
