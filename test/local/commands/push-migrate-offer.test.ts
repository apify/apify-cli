import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { CommandExitCodes, LOCAL_CONFIG_PATH, SECRETS_FILE_PATH } from '../../../src/lib/consts.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useIsolatedGit } from '../../__setup__/hooks/useIsolatedGit.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';
import { resetCwdCaches } from '../../__setup__/reset-cwd-caches.js';

// Nobody to ask by default, on a developer's machine and in CI alike. See
// src/lib/hooks/user-confirmations/_stdinCheckWrapper.ts.
vitest.mock('ci-info', async (importOriginal) => ({
	...(await importOriginal<typeof import('ci-info')>()),
	isCI: true,
}));

const actName = 'push-migrate-offer-actor';
const ACTOR_ID = 'aBcD1234efGh';

const actor = {
	id: ACTOR_ID,
	name: actName,
	// Older than any local file, so the "modified on the platform" check never trips unless a test moves it.
	modifiedAt: new Date(0),
	taggedBuilds: { latest: { buildId: 'build1' } },
};
const build = { id: 'build1', actId: ACTOR_ID, buildNumber: '0.0.1', status: 'SUCCEEDED' };

const versionUpdate = vitest.fn(async (_modifier: Record<string, unknown>) => ({}));

// Stands in for the platform: the Actor and its version exist, and every version write is recorded.
vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	getCurrentUserInfo: vitest.fn(async () => ({ id: 'userId', username: 'user' })),
	outputJobLog: vitest.fn(async () => {}),
	getLoggedClientOrThrow: vitest.fn(async () => ({
		baseUrl: 'https://api.apify.com/v2',
		actor: () => ({
			get: async () => actor,
			version: () => ({
				get: async () => ({ versionNumber: '0.0', sourceType: 'SOURCE_FILES' }),
				update: versionUpdate,
			}),
			build: async () => build,
		}),
		build: () => ({ get: async () => build }),
	})),
}));

// Runs the real prompt wrapper by default; a test with someone to ask answers with `mockResolvedValueOnce`.
const yesNoConfirm = vitest.hoisted(() => vitest.fn());
vitest.mock('../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js', async (importOriginal) => {
	const original =
		await importOriginal<typeof import('../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js')>();
	yesNoConfirm.mockImplementation(original.useYesNoConfirm);
	return { useYesNoConfirm: yesNoConfirm };
});

// The mocked `node:process` copy has no signal handlers; nothing here needs them.
vitest.mock('../../../src/lib/hooks/useAbortJobOnSignal.js', () => ({
	useAbortJobOnSignal: () => ({ [Symbol.dispose]() {} }),
}));

// Taken before useIsolatedGit points HOME elsewhere, to make sure no test writes the developer's own secrets.
const REAL_APIFY_DIR = join(homedir(), '.apify');

// The Actor sits in test/tmp, which the apify-cli .gitignore ignores, so the ignore rules are read from the Actor's own
// .gitignore and the global excludes file.
useIsolatedGit('push-migrate-offer-git-home');

const { beforeAllCalls, afterAllCalls, joinPath } = useTempPath(actName, {
	create: true,
	remove: true,
	cwd: true,
	cwdParent: false,
});

const { logMessages } = useConsoleSpy();

const { ActorsPushCommand } = await import('../../../src/commands/actors/push.js');
// envFail sets the exit code on this mocked copy of `node:process`, not on the global one.
const { default: commandProcess } = await import('node:process');

const REMOVED =
	'"environmentVariables" in .actor/actor.json is no longer supported. Run apify env migrate to move the values to .env.';
const QUESTION = 'Move them to .env now?';

const SECRET_VALUE = 's3cr3t-sentinel';
const PLAIN_VALUE = 'pl41n sentinel';
const LOCAL_VALUE = 'l0cal-sentinel';

const BASE_CONFIG = { actorSpecification: 1, name: actName, version: '0.0', buildTag: 'latest' };
const actorJsonWith = (environmentVariables: unknown) =>
	`${JSON.stringify({ ...BASE_CONFIG, environmentVariables }, null, '\t')}\n`;
const actorJsonWithout = () => `${JSON.stringify(BASE_CONFIG, null, '\t')}\n`;

const actorJsonPath = () => joinPath(LOCAL_CONFIG_PATH);
const readActorJson = () => readFileSync(actorJsonPath(), 'utf8');
const readDotEnvFile = () => readFileSync(joinPath('.env'), 'utf8');
const stderr = () => logMessages.error.join('\n');
const output = () => [...logMessages.log, ...logMessages.error].join('\n');

const writeActorJson = (environmentVariables: unknown) => {
	const actorJson = actorJsonWith(environmentVariables);
	writeFileSync(actorJsonPath(), actorJson);
	return actorJson;
};
const writeSecrets = (content: string) => {
	mkdirSync(dirname(SECRETS_FILE_PATH()), { recursive: true });
	writeFileSync(SECRETS_FILE_PATH(), content);
};

const run = (flags: Parameters<typeof testRunCommand<typeof ActorsPushCommand>>[1] = {}) =>
	testRunCommand(ActorsPushCommand, flags);

const question = () => {
	expect(yesNoConfirm).toHaveBeenCalledTimes(1);
	const [input] = yesNoConfirm.mock.calls[0];
	return { ...input, lines: stripVTControlCharacters(input.message).split('\n') };
};
const pushedFiles = (): Record<string, string> => {
	expect(versionUpdate).toHaveBeenCalledTimes(1);
	const { sourceFiles } = versionUpdate.mock.calls[0][0] as { sourceFiles: { name: string; content: string }[] };
	return Object.fromEntries(sourceFiles.map((file) => [file.name, file.content]));
};

const expectNoValues = (instance?: unknown) => {
	for (const value of [SECRET_VALUE, PLAIN_VALUE, LOCAL_VALUE]) {
		expect(output()).not.toContain(value);
		expect(JSON.stringify(yesNoConfirm.mock.calls)).not.toContain(value);
		expect(JSON.stringify(versionUpdate.mock.calls)).not.toContain(value);
		if (instance) {
			expect(JSON.stringify((instance as Record<string, unknown>).telemetryData)).not.toContain(value);
		}
	}
};
const expectStoppedAsBefore = () => {
	expect(commandProcess.exitCode).toBe(CommandExitCodes.InvalidActorJson);
	expect(logMessages.error.filter((line) => line.includes(REMOVED))).toHaveLength(1);
	expect(versionUpdate).not.toHaveBeenCalled();
};

// The command framework records a thrown error on the real `process`, not on the `node:process` copy
// `useTempPath({ cwd: true })` mocks. Put it back so a failing run cannot leak into the tests that follow.
let originalExitCode: typeof process.exitCode;

beforeEach(async () => {
	originalExitCode = process.exitCode;
	commandProcess.exitCode = undefined;
	actor.modifiedAt = new Date(0);
	versionUpdate.mockClear();
	yesNoConfirm.mockClear();
	resetCwdCaches();

	vitest.stubEnv('__APIFY_INTERNAL_TEST_AUTH_PATH__', `push-migrate-offer-${process.pid}`);
	if (SECRETS_FILE_PATH().startsWith(REAL_APIFY_DIR)) {
		throw new Error(`The secrets file isn't sandboxed: ${SECRETS_FILE_PATH()}`);
	}
	rmSync(SECRETS_FILE_PATH(), { force: true });

	await beforeAllCalls();
	mkdirSync(joinPath('.actor'), { recursive: true });
	mkdirSync(joinPath('src'), { recursive: true });
	writeFileSync(joinPath('src', 'main.js'), 'console.log("hi")');
});

afterEach(async () => {
	process.exitCode = originalExitCode;
	await afterAllCalls();
});

describe('apify push with environmentVariables in actor.json', () => {
	it('shows the plan, migrates on a yes, and pushes without env vars', async () => {
		writeSecrets(JSON.stringify({ apiKey: SECRET_VALUE }));
		writeActorJson({ PLAIN: PLAIN_VALUE, API_KEY: '@apiKey' });
		yesNoConfirm.mockResolvedValueOnce(true);

		const instance = await run({ flags_force: true });

		expect(process.exitCode).toBeFalsy();
		expect(commandProcess.exitCode).toBeFalsy();
		expect(question()).toMatchObject({ default: false, defaultWhenNonInteractive: false });
		expect(question().lines).toEqual([
			'"environmentVariables" in .actor/actor.json is no longer supported.',
			`Moving "environmentVariables" from .actor/actor.json to ${joinPath('.env')}:`,
			'  + API_KEY (from secret apiKey)',
			'  + PLAIN',
			'Adding .env to .gitignore.',
			'Removing "environmentVariables" from .actor/actor.json.',
			QUESTION,
		]);

		expect(readDotEnvFile()).toBe(`PLAIN='${PLAIN_VALUE}'\nAPI_KEY=${SECRET_VALUE}\n`);
		expect(readFileSync(joinPath('.gitignore'), 'utf8')).toBe('.env\n');
		expect(readActorJson()).toBe(actorJsonWithout());

		expect(stderr()).toContain('Added .env to .gitignore.');
		expect(stderr()).toContain('Moved 2 variables to .env.');
		expect(stderr()).toContain('Next step: run apify env push to set these values on the platform.');
		expect(stderr()).not.toContain(REMOVED);

		expect(versionUpdate.mock.calls[0][0]).not.toHaveProperty('envVars');
		expect(pushedFiles()).toEqual({
			'.actor/actor.json': actorJsonWithout(),
			'.gitignore': '.env\n',
			'src/main.js': 'console.log("hi")',
		});
		expect(logMessages.log.join('\n')).toContain('Apify push result: SUCCEEDED');
		// Counted before the question, as on a push that stops.
		expect(instance['telemetryData'].push).toMatchObject({ envVarsCount: 2, secretRefsCount: 1 });
		expectNoValues(instance);
	});

	it('keeps stdout to the --json result when it migrates', async () => {
		writeActorJson({ PLAIN: PLAIN_VALUE });
		yesNoConfirm.mockResolvedValueOnce(true);

		await run({ flags_force: true, flags_json: true });

		expect(logMessages.log).toHaveLength(1);
		expect(JSON.parse(logMessages.log[0])).toMatchObject({ ok: true, operation: 'push', actor: { id: ACTOR_ID } });
		expect(stderr()).toContain('Moved 1 variable to .env.');
		expect(readActorJson()).toBe(actorJsonWithout());
	});

	describe('when the Actor changed on the platform after the last local edit', () => {
		// Says yes once the Actor has changed on the platform, before the migration writes its files.
		const answerYesAfterPlatformChange = () =>
			yesNoConfirm.mockImplementationOnce(async () => {
				await sleep(50);
				actor.modifiedAt = new Date();
				await sleep(50);
				return true;
			});

		it('still stops on the newer changes after a yes', async () => {
			writeActorJson({ PLAIN: PLAIN_VALUE });
			answerYesAfterPlatformChange();

			await run();

			expect(readActorJson()).toBe(actorJsonWithout());
			expect(readDotEnvFile()).toBe(`PLAIN='${PLAIN_VALUE}'\n`);
			expect(stderr()).toContain('has newer changes than your local copy');
			expect(versionUpdate).not.toHaveBeenCalled();
			expectNoValues();
		});

		it('still stops on the newer changes after a yes in a monorepo', async () => {
			const git = (...args: string[]) => execFileSync('git', args, { cwd: joinPath(), stdio: 'ignore' });
			const monorepoActorJson = joinPath('actors', 'a', LOCAL_CONFIG_PATH);
			mkdirSync(dirname(monorepoActorJson), { recursive: true });
			writeFileSync(joinPath('Dockerfile'), 'FROM apify/actor-node:20\n');
			writeFileSync(
				monorepoActorJson,
				JSON.stringify({
					...BASE_CONFIG,
					dockerContextDir: '../../..',
					dockerfile: '../../../Dockerfile',
					environmentVariables: { PLAIN: PLAIN_VALUE },
				}),
			);
			git('init', '--quiet');
			git('add', '.');
			git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--quiet', '-m', 'init');
			answerYesAfterPlatformChange();

			await run({ flags_dir: 'actors/a' });

			expect(readFileSync(monorepoActorJson, 'utf8')).not.toContain('environmentVariables');
			expect(readFileSync(joinPath('actors', 'a', '.env'), 'utf8')).toBe(`PLAIN='${PLAIN_VALUE}'\n`);
			expect(stderr()).toContain('has newer changes than your local copy');
			expect(versionUpdate).not.toHaveBeenCalled();
			expectNoValues();
		});
	});

	it('stops as before and changes nothing on a no', async () => {
		const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });
		yesNoConfirm.mockResolvedValueOnce(false);

		await run({ flags_force: true });

		expect(question().lines.at(-1)).toBe(QUESTION);
		expectStoppedAsBefore();
		expect(readActorJson()).toBe(actorJson);
		expect(existsSync(joinPath('.env'))).toBe(false);
		expect(existsSync(joinPath('.gitignore'))).toBe(false);
		expectNoValues();
	});

	it('stops as before without a plan or a question when there is nobody to ask', async () => {
		const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });

		await run({ flags_force: true });

		// The real prompt wrapper answered: with nobody to ask it prints nothing and says no.
		expect(question()).toMatchObject({ defaultWhenNonInteractive: false });
		expectStoppedAsBefore();
		expect(output()).not.toContain('Moving "environmentVariables"');
		expect(output()).not.toContain(QUESTION);
		expect(readActorJson()).toBe(actorJson);
		expect(existsSync(joinPath('.env'))).toBe(false);
		expect(existsSync(joinPath('.gitignore'))).toBe(false);
		expectNoValues();
	});

	describe("when the migration can't run as it is", () => {
		const expectNoQuestion = (actorJson: string) => {
			expect(yesNoConfirm).not.toHaveBeenCalled();
			expectStoppedAsBefore();
			expect(readActorJson()).toBe(actorJson);
			expect(existsSync(joinPath('.gitignore'))).toBe(false);
			expectNoValues();
		};

		it.each([
			['a secret is missing from the local secrets store', { PLAIN: PLAIN_VALUE, TOKEN: '@missingSecret' }],
			["a name can't be in .env", { PLAIN: PLAIN_VALUE, 'BAD-NAME': 'x' }],
		])('stops as before without a question when %s', async (_label, environmentVariables) => {
			const actorJson = writeActorJson(environmentVariables);

			await run({ flags_force: true });

			expectNoQuestion(actorJson);
			expect(existsSync(joinPath('.env'))).toBe(false);
		});

		it("stops as before without a question when the secrets store can't be read", async () => {
			writeSecrets('{ not json');
			const actorJson = writeActorJson({ API_KEY: '@apiKey' });

			await run({ flags_force: true });

			expectNoQuestion(actorJson);
			expect(existsSync(joinPath('.env'))).toBe(false);
		});

		it('stops as before without a question when .env is a directory', async () => {
			mkdirSync(joinPath('.env'));
			const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });

			await run({ flags_force: true });

			expectNoQuestion(actorJson);
		});

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when .env can't be read",
			async () => {
				writeFileSync(joinPath('.env'), `LOCAL=${LOCAL_VALUE}\n`);
				chmodSync(joinPath('.env'), 0o000);
				const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });

				await run({ flags_force: true });

				expectNoQuestion(actorJson);
			},
		);

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when .env can't be written",
			async () => {
				writeFileSync(joinPath('.env'), `LOCAL=${LOCAL_VALUE}\n`);
				chmodSync(joinPath('.env'), 0o400);
				const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });

				await run({ flags_force: true });

				expectNoQuestion(actorJson);
				expect(readDotEnvFile()).toBe(`LOCAL=${LOCAL_VALUE}\n`);
			},
		);

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when actor.json can't be written",
			async () => {
				const actorJson = writeActorJson({ PLAIN: PLAIN_VALUE });
				chmodSync(actorJsonPath(), 0o400);

				await run({ flags_force: true });

				expectNoQuestion(actorJson);
				expect(existsSync(joinPath('.env'))).toBe(false);
			},
		);
	});

	it('keeps a key that .env already has and never prints a value', async () => {
		writeFileSync(joinPath('.gitignore'), '.env\n');
		writeFileSync(joinPath('.env'), `# local\nPLAIN=${LOCAL_VALUE}\n`);
		writeSecrets(JSON.stringify({ apiKey: SECRET_VALUE }));
		writeActorJson({ PLAIN: PLAIN_VALUE, API_KEY: '@apiKey' });
		yesNoConfirm.mockResolvedValueOnce(true);

		const instance = await run({ flags_force: true });

		expect(commandProcess.exitCode).toBeFalsy();
		expect(question().lines).toEqual([
			'"environmentVariables" in .actor/actor.json is no longer supported.',
			`Moving "environmentVariables" from .actor/actor.json to ${joinPath('.env')}:`,
			'  + API_KEY (from secret apiKey)',
			'  ~ PLAIN (.env keeps its value; actor.json has a different one)',
			'Removing "environmentVariables" from .actor/actor.json.',
			QUESTION,
		]);
		expect(readDotEnvFile()).toBe(`# local\nPLAIN=${LOCAL_VALUE}\nAPI_KEY=${SECRET_VALUE}\n`);
		expect(readActorJson()).toBe(actorJsonWithout());
		expect(stderr()).toContain('Kept the .env value of PLAIN; actor.json had a different one.');
		expect(stderr()).toContain('Moved 1 variable to .env.');
		expect(Object.keys(pushedFiles()).sort()).toEqual(['.actor/actor.json', '.gitignore', 'src/main.js']);
		expectNoValues(instance);
	});

	it('ignores a value that is not an object and asks nothing', async () => {
		const actorJson = writeActorJson(['A']);

		await run({ flags_force: true });

		expect(commandProcess.exitCode).toBeFalsy();
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(versionUpdate).toHaveBeenCalledTimes(1);
		expect(versionUpdate.mock.calls[0][0]).not.toHaveProperty('envVars');
		expect(readActorJson()).toBe(actorJson);
		expect(stderr()).not.toContain(REMOVED);
	});

	it('names malformed .env lines in the question only by number and keeps them', async () => {
		writeFileSync(joinPath('.gitignore'), '.env\n');
		writeFileSync(joinPath('.env'), 'LOCAL=1\nNO_EQUALS_SIGN\nBAD-NAME=bad-value\n');
		writeActorJson({ PLAIN: 'p' });
		yesNoConfirm.mockResolvedValueOnce(true);

		await run({ flags_force: true });

		expect(commandProcess.exitCode).toBeFalsy();
		expect(question().lines[1]).toBe(
			`Skipped 2 malformed lines in ${joinPath('.env')} (lines 2, 3). They stay in .env unchanged.`,
		);
		expect(readDotEnvFile()).toBe('LOCAL=1\nNO_EQUALS_SIGN\nBAD-NAME=bad-value\nPLAIN=p\n');
		expect(`${output()}\n${question().message}`).not.toMatch(/NO_EQUALS_SIGN|BAD-NAME|bad-value/);
	});
});
