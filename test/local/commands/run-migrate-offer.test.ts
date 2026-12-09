import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { stripVTControlCharacters } from 'node:util';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { CommandExitCodes, LOCAL_CONFIG_PATH, SECRETS_FILE_PATH } from '../../../src/lib/consts.js';
import { TEST_TIMEOUT } from '../../__setup__/consts.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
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

// Runs the real prompt wrapper by default; a test with someone to ask answers with `mockResolvedValueOnce`.
const yesNoConfirm = vitest.hoisted(() => vitest.fn());
vitest.mock('../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js', async (importOriginal) => {
	const original =
		await importOriginal<typeof import('../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js')>();
	yesNoConfirm.mockImplementation(original.useYesNoConfirm);
	return { useYesNoConfirm: yesNoConfirm };
});

// Taken before useIsolatedGit points HOME elsewhere, to make sure no test writes the developer's own secrets.
const REAL_APIFY_DIR = join(homedir(), '.apify');

const actName = 'run-migrate-offer';

useAuthSetup({ perTest: true });

// The Actor sits in test/tmp, which the apify-cli .gitignore ignores, so the ignore rules are read from the Actor's own
// .gitignore and the global excludes file.
const { stubGitHome } = useIsolatedGit('run-migrate-offer-git-home');

const { beforeAllCalls, afterAllCalls, joinPath, toggleCwdBetweenFullAndParentPath } = useTempPath(actName, {
	create: true,
	remove: true,
	cwd: true,
	cwdParent: true,
});

const { logMessages } = useConsoleSpy();

const { CreateCommand } = await import('../../../src/commands/create.js');
const { RunCommand } = await import('../../../src/commands/run.js');
// The command sets the exit code on this mocked copy of `node:process`, not on the global one.
const { default: commandProcess } = await import('node:process');

const REMOVED =
	'"environmentVariables" in .actor/actor.json is no longer supported. Run apify env migrate to move the values to .env.';
const QUESTION = 'Move them to .env now?';

const SECRET_VALUE = 's3cr3t-sentinel';
const PLAIN_VALUE = 'pl41n sentinel';
const LOCAL_VALUE = 'l0cal-sentinel';

const RECORDED_VARS = ['PLAIN', 'API_KEY', 'LOCAL'];

describe('apify run with environmentVariables in actor.json', () => {
	let originalActorJson: string;
	let resultPath: string;

	beforeAll(async () => {
		await beforeAllCalls();

		await testRunCommand(CreateCommand, {
			args_actorName: actName,
			flags_template: 'project_empty',
			flags_skipDependencyInstall: true,
		});

		toggleCwdBetweenFullAndParentPath();

		resultPath = joinPath('env-result.json');
		originalActorJson = readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8');

		writeFileSync(
			joinPath('src/main.js'),
			`
import { writeFileSync } from 'node:fs';
const names = ${JSON.stringify(RECORDED_VARS)};
writeFileSync(String.raw\`${resultPath}\`, JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name] ?? null]))));
`,
			{ flag: 'w' },
		);
	}, TEST_TIMEOUT);

	afterAll(async () => {
		await afterAllCalls();
	});

	beforeEach(() => {
		// useAuthSetup removes every env stub after each test, the ones of useIsolatedGit included.
		stubGitHome();
		if (SECRETS_FILE_PATH().startsWith(REAL_APIFY_DIR)) {
			throw new Error(`The secrets file isn't sandboxed: ${SECRETS_FILE_PATH()}`);
		}

		resetCwdCaches();
		yesNoConfirm.mockClear();
		rmSync(joinPath('.env'), { recursive: true, force: true });
		rmSync(resultPath, { force: true });
		writeFileSync(joinPath('.gitignore'), 'node_modules\n');
	});

	afterEach(() => {
		rmSync(joinPath(LOCAL_CONFIG_PATH), { force: true });
		rmSync(SECRETS_FILE_PATH(), { force: true });
		process.exitCode = undefined;
		commandProcess.exitCode = undefined;
	});

	const actorJsonPath = () => joinPath(LOCAL_CONFIG_PATH);
	const readActorJson = () => readFileSync(actorJsonPath(), 'utf8');
	const readDotEnvFile = () => readFileSync(joinPath('.env'), 'utf8');
	const readGitignore = () => readFileSync(joinPath('.gitignore'), 'utf8');
	const output = () => [...logMessages.log, ...logMessages.error].join('\n');
	const stderr = () => logMessages.error.join('\n');

	const setEnvironmentVariables = (environmentVariables: Record<string, unknown>) => {
		const actorJson = `${JSON.stringify({ ...JSON.parse(originalActorJson), environmentVariables }, null, '\t')}\n`;
		writeFileSync(actorJsonPath(), actorJson);
		return actorJson;
	};
	const writeSecrets = (content: string) => {
		mkdirSync(dirname(SECRETS_FILE_PATH()), { recursive: true });
		writeFileSync(SECRETS_FILE_PATH(), content);
	};
	const readRecordedEnv = (): Record<string, string | null> => JSON.parse(readFileSync(resultPath, 'utf8'));
	const question = () => {
		expect(yesNoConfirm).toHaveBeenCalledTimes(1);
		const [input] = yesNoConfirm.mock.calls[0];
		return { ...input, lines: stripVTControlCharacters(input.message).split('\n') };
	};

	const expectNoValues = () => {
		for (const value of [SECRET_VALUE, PLAIN_VALUE, LOCAL_VALUE]) {
			expect(output()).not.toContain(value);
			expect(JSON.stringify(yesNoConfirm.mock.calls)).not.toContain(value);
		}
	};
	const expectNothingChanged = (actorJson: string) => {
		expect(readActorJson()).toBe(actorJson);
		expect(existsSync(joinPath('.env'))).toBe(false);
		expect(readGitignore()).toBe('node_modules\n');
		expect(existsSync(resultPath)).toBe(false);
	};
	const expectStoppedAsBefore = () => {
		expect(commandProcess.exitCode).toBe(CommandExitCodes.InvalidActorJson);
		expect(logMessages.error.filter((line) => line.includes(REMOVED))).toHaveLength(1);
	};

	it('shows the plan, migrates on a yes, and runs the Actor with the values', async () => {
		writeSecrets(JSON.stringify({ apiKey: SECRET_VALUE }));
		setEnvironmentVariables({ PLAIN: PLAIN_VALUE, API_KEY: '@apiKey' });
		yesNoConfirm.mockResolvedValueOnce(true);

		await testRunCommand(RunCommand, {});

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
		expect(readGitignore()).toBe('node_modules\n\n# Added by Apify CLI\n.env\n');
		expect(readActorJson()).toBe(`${JSON.stringify(JSON.parse(originalActorJson), null, '\t')}\n`);

		expect(stderr()).toContain('Added .env to .gitignore.');
		expect(stderr()).toContain('Moved 2 variables to .env.');
		expect(stderr()).toContain('Next step: run apify env push to set these values on the platform.');
		expect(stderr()).not.toContain(REMOVED);
		expect(logMessages.log.join('\n')).not.toContain('Moved 2 variables');

		expect(readRecordedEnv()).toMatchObject({ PLAIN: PLAIN_VALUE, API_KEY: SECRET_VALUE });
		expectNoValues();
	});

	it('stops as before and changes nothing on a no', async () => {
		const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });
		yesNoConfirm.mockResolvedValueOnce(false);

		await testRunCommand(RunCommand, {});

		expect(question().lines.at(-1)).toBe(QUESTION);
		expectStoppedAsBefore();
		expectNothingChanged(actorJson);
		expectNoValues();
	});

	it('stops as before without a plan or a question when there is nobody to ask', async () => {
		const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });

		await testRunCommand(RunCommand, {});

		// The real prompt wrapper answered: with nobody to ask it prints nothing and says no.
		expect(question()).toMatchObject({ defaultWhenNonInteractive: false });
		expectStoppedAsBefore();
		expect(output()).not.toContain('Moving "environmentVariables"');
		expect(output()).not.toContain(QUESTION);
		expectNothingChanged(actorJson);
		expectNoValues();
	});

	describe("when the migration can't run as it is", () => {
		const expectNoQuestion = (actorJson: string) => {
			expect(yesNoConfirm).not.toHaveBeenCalled();
			expectStoppedAsBefore();
			expect(readActorJson()).toBe(actorJson);
			expect(readGitignore()).toBe('node_modules\n');
			expect(existsSync(resultPath)).toBe(false);
			expectNoValues();
		};

		it.each([
			['a secret is missing from the local secrets store', { PLAIN: PLAIN_VALUE, TOKEN: '@missingSecret' }],
			["a name can't be in .env", { PLAIN: PLAIN_VALUE, 'BAD-NAME': 'x' }],
		])('stops as before without a question when %s', async (_label, environmentVariables) => {
			const actorJson = setEnvironmentVariables(environmentVariables);

			await testRunCommand(RunCommand, {});

			expectNoQuestion(actorJson);
			expect(existsSync(joinPath('.env'))).toBe(false);
		});

		it("stops as before without a question when the secrets store can't be read", async () => {
			writeSecrets('{ not json');
			const actorJson = setEnvironmentVariables({ API_KEY: '@apiKey' });

			await testRunCommand(RunCommand, {});

			expectNoQuestion(actorJson);
			expect(existsSync(joinPath('.env'))).toBe(false);
		});

		it('stops as before without a question when .env is a directory', async () => {
			mkdirSync(joinPath('.env'));
			const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });

			await testRunCommand(RunCommand, {});

			expectNoQuestion(actorJson);
		});

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when .env can't be read",
			async () => {
				writeFileSync(joinPath('.env'), `LOCAL=${LOCAL_VALUE}\n`);
				chmodSync(joinPath('.env'), 0o000);
				const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });

				await testRunCommand(RunCommand, {});

				expectNoQuestion(actorJson);
			},
		);

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when .env can't be written",
			async () => {
				writeFileSync(joinPath('.env'), `LOCAL=${LOCAL_VALUE}\n`);
				chmodSync(joinPath('.env'), 0o400);
				const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });

				await testRunCommand(RunCommand, {});

				expectNoQuestion(actorJson);
				expect(readDotEnvFile()).toBe(`LOCAL=${LOCAL_VALUE}\n`);
			},
		);

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
			"stops as before without a question when actor.json can't be written",
			async () => {
				const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });
				chmodSync(actorJsonPath(), 0o400);

				await testRunCommand(RunCommand, {});

				expectNoQuestion(actorJson);
				expect(existsSync(joinPath('.env'))).toBe(false);
			},
		);

		it.skipIf(process.platform === 'win32' || process.getuid?.() === 0).each([
			["stops as before without a question when .gitignore can't be written", () => joinPath('.gitignore'), 0o400],
			["stops as before without a question when .env can't be created", () => joinPath(), 0o555],
		])('%s', async (_label, path, mode) => {
			const actorJson = setEnvironmentVariables({ PLAIN: PLAIN_VALUE });
			const { mode: originalMode } = statSync(path());
			chmodSync(path(), mode);

			try {
				await testRunCommand(RunCommand, {});
			} finally {
				chmodSync(path(), originalMode);
			}

			expectNoQuestion(actorJson);
			expect(existsSync(joinPath('.env'))).toBe(false);
		});
	});

	it('keeps a key that .env already has and never prints a value', async () => {
		writeFileSync(joinPath('.env'), `# local\nPLAIN=${LOCAL_VALUE}\nLOCAL=${LOCAL_VALUE}\n`);
		writeSecrets(JSON.stringify({ apiKey: SECRET_VALUE }));
		setEnvironmentVariables({ PLAIN: PLAIN_VALUE, API_KEY: '@apiKey' });
		yesNoConfirm.mockResolvedValueOnce(true);

		await testRunCommand(RunCommand, {});

		expect(commandProcess.exitCode).toBeFalsy();
		expect(question().lines).toContain('  + API_KEY (from secret apiKey)');
		expect(question().lines).toContain('  ~ PLAIN (.env keeps its value; actor.json has a different one)');
		expect(readDotEnvFile()).toBe(`# local\nPLAIN=${LOCAL_VALUE}\nLOCAL=${LOCAL_VALUE}\nAPI_KEY=${SECRET_VALUE}\n`);
		expect(readActorJson()).not.toContain('environmentVariables');
		expect(stderr()).toContain('Kept the .env value of PLAIN; actor.json had a different one.');
		expect(stderr()).toContain('Moved 1 variable to .env.');
		expect(readRecordedEnv()).toEqual({ PLAIN: LOCAL_VALUE, API_KEY: SECRET_VALUE, LOCAL: LOCAL_VALUE });
		expectNoValues();
	});

	it.each([
		['an empty object', {}],
		['a value that is not an object', ['A']],
	])('ignores %s and asks nothing', async (_label, environmentVariables) => {
		const actorJson = setEnvironmentVariables(environmentVariables as never);

		await testRunCommand(RunCommand, {});

		expect(commandProcess.exitCode).toBeFalsy();
		expect(yesNoConfirm).not.toHaveBeenCalled();
		expect(existsSync(resultPath)).toBe(true);
		expect(readActorJson()).toBe(actorJson);
		expect(stderr()).not.toContain('environmentVariables');
	});
});
