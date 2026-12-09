import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import process from 'node:process';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { LOCAL_CONFIG_PATH } from '../../../src/lib/consts.js';
import { __resetDeprecationWarningsForTests } from '../../../src/lib/env-vars/deprecations.js';
import { getLocalDatasetPath } from '../../../src/lib/utils.js';
import { TEST_TIMEOUT } from '../../__setup__/consts.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';
import { resetCwdCaches } from '../../__setup__/reset-cwd-caches.js';

const actName = 'run-dotenv';

useAuthSetup({ perTest: true });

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

const RECORDED_VARS = [
	'FROM_SHELL',
	'CRAWLEE_PURGE_ON_START',
	'FROM_ACTOR_JSON',
	'FROM_DOTENV',
	'SECRET_REF',
	'EMPTY',
	'BAD-NAME',
];

describe('apify run with .env', () => {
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
		resetCwdCaches();
		__resetDeprecationWarningsForTests();
		writeFileSync(joinPath(LOCAL_CONFIG_PATH), originalActorJson);
		rmSync(joinPath('.env'), { force: true });
		rmSync(resultPath, { force: true });
	});

	afterEach(() => {
		vitest.unstubAllEnvs();
		process.exitCode = undefined;
		commandProcess.exitCode = undefined;
	});

	const setEnvironmentVariables = (environmentVariables: Record<string, string>) => {
		const actorJson = JSON.parse(originalActorJson);
		writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify({ ...actorJson, environmentVariables }, null, '\t'));
	};

	const runAndReadEnv = async (): Promise<Record<string, string | null>> => {
		await testRunCommand(RunCommand, {});
		expect(existsSync(resultPath)).toBe(true);
		return JSON.parse(readFileSync(resultPath, 'utf8'));
	};

	it('runs without .env and applies environmentVariables', async () => {
		setEnvironmentVariables({ FROM_ACTOR_JSON: 'actor-json' });

		const env = await runAndReadEnv();

		expect(env.FROM_ACTOR_JSON).toBe('actor-json');
		expect(env.FROM_DOTENV).toBeNull();
	});

	it('applies shell < CLI-set vars < environmentVariables < .env', async () => {
		for (const name of ['FROM_SHELL', 'CRAWLEE_PURGE_ON_START', 'FROM_ACTOR_JSON', 'FROM_DOTENV']) {
			vitest.stubEnv(name, 'shell');
		}
		setEnvironmentVariables({ FROM_ACTOR_JSON: 'actor-json', FROM_DOTENV: 'actor-json' });
		writeFileSync(joinPath('.env'), 'FROM_DOTENV=dotenv\n');

		const env = await runAndReadEnv();

		expect(env.FROM_SHELL).toBe('shell');
		expect(env.CRAWLEE_PURGE_ON_START).toMatch(/^[01]$/);
		expect(env.FROM_ACTOR_JSON).toBe('actor-json');
		expect(env.FROM_DOTENV).toBe('dotenv');
	});

	it('lets environmentVariables override a CLI-set var', async () => {
		setEnvironmentVariables({ CRAWLEE_PURGE_ON_START: 'actor-json' });

		expect((await runAndReadEnv()).CRAWLEE_PURGE_ON_START).toBe('actor-json');
	});

	it('lets .env override a CLI-set var and environmentVariables', async () => {
		setEnvironmentVariables({ CRAWLEE_PURGE_ON_START: 'actor-json' });
		writeFileSync(joinPath('.env'), 'CRAWLEE_PURGE_ON_START=dotenv\n');

		expect((await runAndReadEnv()).CRAWLEE_PURGE_ON_START).toBe('dotenv');
	});

	describe('deprecation of environmentVariables', () => {
		const DEPRECATION = '"environmentVariables" in .actor/actor.json is deprecated';
		const deprecationLines = () => logMessages.error.filter((line) => line.includes(DEPRECATION));

		it('warns once on stderr and records it when environmentVariables is non-empty', async () => {
			setEnvironmentVariables({ FROM_ACTOR_JSON: 'actor-json', SECRET_REF: '@missing' });

			const instance = await testRunCommand(RunCommand, { flags_allowMissingSecrets: true });

			expect(deprecationLines()).toHaveLength(1);
			expect(logMessages.log.join('\n')).not.toContain(DEPRECATION);
			expect(instance['telemetryData'].deprecationWarnings).toEqual(['environmentVariables']);
			expect(JSON.parse(readFileSync(resultPath, 'utf8')).FROM_ACTOR_JSON).toBe('actor-json');
		});

		it("doesn't warn when environmentVariables is empty", async () => {
			setEnvironmentVariables({});

			const instance = await testRunCommand(RunCommand, {});

			expect(deprecationLines()).toHaveLength(0);
			expect(instance['telemetryData'].deprecationWarnings).toBeUndefined();
		});

		it("doesn't warn without environmentVariables", async () => {
			const instance = await testRunCommand(RunCommand, {});

			expect(deprecationLines()).toHaveLength(0);
			expect(instance['telemetryData'].deprecationWarnings).toBeUndefined();
		});
	});

	it('passes @secret references and empty values in .env literally', async () => {
		writeFileSync(joinPath('.env'), 'SECRET_REF=@foo\nEMPTY=\n');

		const env = await runAndReadEnv();

		expect(env.SECRET_REF).toBe('@foo');
		expect(env.EMPTY).toBe('');
	});

	it('skips malformed .env lines and names them only by number', async () => {
		writeFileSync(joinPath('.env'), 'FROM_DOTENV=dotenv\nNO_EQUALS_SIGN\nBAD-NAME=bad-value\n');

		const env = await runAndReadEnv();

		expect(env.FROM_DOTENV).toBe('dotenv');
		expect(env['BAD-NAME']).toBeNull();
		const stderr = logMessages.error.join('\n');
		expect(stderr).toContain(`Skipped 2 malformed lines in ${joinPath('.env')} (lines 2, 3).`);
		expect(stderr).not.toMatch(/NO_EQUALS_SIGN|BAD-NAME|bad-value/);
	});

	it('skips a value with a NUL character and never prints it', async () => {
		writeFileSync(joinPath('.env'), 'FROM_DOTENV=dotenv\nSECRET_REF=hunter2-very-secret\0tail\n');

		const env = await runAndReadEnv();

		expect(env.FROM_DOTENV).toBe('dotenv');
		expect(env.SECRET_REF).toBeNull();
		const stderr = logMessages.error.join('\n');
		expect(stderr).toContain(`Skipped 1 malformed line in ${joinPath('.env')} (line 2).`);
		expect(stderr).not.toContain('hunter2');
	});

	it('warns once, sorted and without values, about .env vars that replace a different shell value', async () => {
		vitest.stubEnv('LOG_LEVEL', 'info-from-shell');
		vitest.stubEnv('APP_MODE', 'prod-from-shell');
		vitest.stubEnv('EMPTIED', 'emptied-from-shell');
		vitest.stubEnv('SAME_VALUE', 'same-in-both');
		for (const name of ['ONLY_IN_DOTENV', 'FROM_DOTENV']) vitest.stubEnv(name, undefined);
		writeFileSync(
			joinPath('.env'),
			'LOG_LEVEL=debug-from-file\nSAME_VALUE=same-in-both\nAPP_MODE=dev-from-file\nEMPTIED=\nONLY_IN_DOTENV=only-from-file\nFROM_DOTENV=dotenv\n',
		);

		const env = await runAndReadEnv();

		expect(env.FROM_DOTENV).toBe('dotenv');
		const stderr = logMessages.error.join('\n');
		expect(stderr).toContain(`${joinPath('.env')} overrides 3 shell variables: APP_MODE, EMPTIED, LOG_LEVEL.`);
		expect(stderr.match(/shell variable/g)).toHaveLength(1);
		expect(stderr).not.toMatch(/SAME_VALUE|ONLY_IN_DOTENV|from-shell|from-file|same-in-both/);
	});

	it("doesn't warn about .env vars that only replace environmentVariables or a CLI-set var", async () => {
		for (const name of ['FROM_ACTOR_JSON', 'CRAWLEE_PURGE_ON_START']) vitest.stubEnv(name, undefined);
		setEnvironmentVariables({ FROM_ACTOR_JSON: 'actor-json' });
		writeFileSync(joinPath('.env'), 'FROM_ACTOR_JSON=dotenv\nCRAWLEE_PURGE_ON_START=dotenv\n');

		const env = await runAndReadEnv();

		expect(env.FROM_ACTOR_JSON).toBe('dotenv');
		expect(logMessages.error.join('\n')).not.toContain('shell variable');
	});

	it('runs with a missing @secret in environmentVariables when .env sets the same name', async () => {
		setEnvironmentVariables({ SECRET_REF: '@notInLocalSecrets', FROM_ACTOR_JSON: 'actor-json' });
		writeFileSync(joinPath('.env'), 'SECRET_REF=dotenv\n');

		const env = await runAndReadEnv();

		expect(env.SECRET_REF).toBe('dotenv');
		expect(env.FROM_ACTOR_JSON).toBe('actor-json');
		expect(process.exitCode).toBeFalsy();
		expect(logMessages.error.join('\n')).not.toContain('notInLocalSecrets');
	});

	it("still stops on a missing @secret in environmentVariables that .env doesn't set", async () => {
		setEnvironmentVariables({ SECRET_REF: '@notInLocalSecrets' });
		writeFileSync(joinPath('.env'), 'FROM_DOTENV=dotenv\n');

		await testRunCommand(RunCommand, {});

		// The command framework sets this exit code on the global process.
		expect(process.exitCode).toBe(1);
		expect(logMessages.error.join('\n')).toMatch(/The following secrets are missing:\n\s+- notInLocalSecrets/);
		expect(existsSync(resultPath)).toBe(false);
	});

	it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
		'stops before purging storage when .env cannot be read',
		async () => {
			const datasetItem = joinPath(getLocalDatasetPath(), '000000001.json');
			mkdirSync(joinPath(getLocalDatasetPath()), { recursive: true });
			writeFileSync(datasetItem, '{}');
			writeFileSync(joinPath('.env'), 'A=one\n');
			chmodSync(joinPath('.env'), 0o000);

			await testRunCommand(RunCommand, { flags_purge: true });

			expect(commandProcess.exitCode).toBe(5);
			expect(logMessages.error.join('\n')).toContain(`Couldn't read ${joinPath('.env')} (EACCES).`);
			expect(existsSync(resultPath)).toBe(false);
			expect(existsSync(datasetItem)).toBe(true);
		},
	);
});
