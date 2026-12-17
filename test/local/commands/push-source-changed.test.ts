import { chmod, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { ACTOR_SOURCE_TYPES } from '@apify/consts';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { LOCAL_CONFIG_PATH, LAST_PUSHED_SOURCES_FILE_PATH } from '../../../src/lib/consts.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useIsolatedGit } from '../../__setup__/hooks/useIsolatedGit.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';

const actName = 'push-source-changed-actor';
const ACTOR_ID = 'sRcChAnGeD1234';

const actor = { id: ACTOR_ID, name: actName, modifiedAt: new Date(0), taggedBuilds: { latest: { buildId: 'build1' } } };
const build = { id: 'build1', actId: ACTOR_ID, buildNumber: '0.0.1', status: 'SUCCEEDED' };

let currentVersion: Record<string, unknown>;
const versionUpdate = vitest.fn(async (_modifier: { sourceFiles: { name: string; content: string }[] }) => ({}));

// Stands in for the platform: the Actor exists, with the version and the modifiedAt each test sets.
vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	getCurrentUserInfo: vitest.fn(async () => ({ id: 'userId', username: 'user' })),
	outputJobLog: vitest.fn(async () => {}),
	getLoggedClientOrThrow: vitest.fn(async () => ({
		baseUrl: 'https://api.apify.com/v2',
		actor: () => ({
			get: async () => ({ ...actor, versions: [currentVersion] }),
			version: () => ({ get: async () => currentVersion, update: versionUpdate }),
			build: async () => build,
		}),
		build: () => ({ get: async () => build }),
	})),
}));

// The mocked `node:process` copy has no signal handlers; nothing here needs them.
vitest.mock('../../../src/lib/hooks/useAbortJobOnSignal.js', () => ({
	useAbortJobOnSignal: () => ({ [Symbol.dispose]() {} }),
}));

const { beforeAllCalls, afterAllCalls, joinPath } = useTempPath(actName, {
	create: true,
	remove: true,
	cwd: true,
	cwdParent: false,
});

const { logMessages } = useConsoleSpy();

// A temp home, so the source hash push and pull save to ~/.apify stays out of the developer's own.
useIsolatedGit('push-source-changed-home');

const { ActorsPushCommand } = await import('../../../src/commands/actors/push.js');
const { ActorsPullCommand } = await import('../../../src/commands/actors/pull.js');

const run = (force = false) => testRunCommand(ActorsPushCommand, { flags_force: force });

/** Pushes once, then puts the version on the platform as that push left it. */
const pushAndMirror = async () => {
	await run();
	expect(process.exitCode).toBeFalsy();
	currentVersion = {
		versionNumber: '0.0',
		sourceType: ACTOR_SOURCE_TYPES.SOURCE_FILES,
		sourceFiles: versionUpdate.mock.calls[0][0].sourceFiles,
	};
};

const editedOnPlatform = () =>
	(currentVersion.sourceFiles as { name: string; content: string }[]).map((file) =>
		file.name === 'src/main.js' ? { ...file, content: 'console.log("edited in Console")' } : file,
	);

// The command framework records a thrown error on the real `process`, not on the `node:process` copy
// `useTempPath({ cwd: true })` mocks. Put it back so a failing run cannot leak into the tests that follow.
let originalExitCode: typeof process.exitCode;

beforeEach(async () => {
	originalExitCode = process.exitCode;
	versionUpdate.mockClear();
	actor.modifiedAt = new Date(0);
	currentVersion = { versionNumber: '0.0', sourceType: ACTOR_SOURCE_TYPES.SOURCE_FILES, sourceFiles: [] };
	await rm(LAST_PUSHED_SOURCES_FILE_PATH(), { force: true });
	await beforeAllCalls();
	await mkdir(joinPath('src'), { recursive: true });
	await mkdir(joinPath('.actor'), { recursive: true });
	await writeFile(
		joinPath(LOCAL_CONFIG_PATH),
		JSON.stringify({ actorSpecification: 1, name: actName, version: '0.0', buildTag: 'latest' }),
	);
	await writeFile(join(joinPath('src'), 'main.js'), 'console.log("hi")\n');
});

afterEach(async () => {
	process.exitCode = originalExitCode;
	await afterAllCalls();
});

describe('apify push when the Actor changed on the platform', () => {
	it('pushes when only a build or a settings change moved modifiedAt since the last push', async () => {
		await pushAndMirror();
		actor.modifiedAt = new Date(Date.now() + 60 * 60 * 1000);

		await run();

		expect(process.exitCode).toBeFalsy();
		expect(versionUpdate).toHaveBeenCalledTimes(2);
	});

	it('stops when the source on the platform changed since the last push, even with an older modifiedAt', async () => {
		await pushAndMirror();
		currentVersion.sourceFiles = editedOnPlatform();

		await run();

		expect(process.exitCode).toBe(1);
		expect(versionUpdate).toHaveBeenCalledTimes(1);
		expect(logMessages.error.join('\n')).toContain('was changed on the platform since your last push or pull');
	});

	it('overwrites the changed source with --force', async () => {
		await pushAndMirror();
		currentVersion.sourceFiles = editedOnPlatform();

		await run(true);

		expect(process.exitCode).toBeFalsy();
		expect(versionUpdate).toHaveBeenCalledTimes(2);
	});

	it('pushes after a pull when only a build or a settings change moved modifiedAt since', async () => {
		currentVersion.sourceFiles = [{ name: 'src/main.js', format: 'TEXT', content: 'console.log("pulled")\n' }];
		await testRunCommand(ActorsPullCommand, {});
		expect(process.exitCode).toBeFalsy();
		actor.modifiedAt = new Date(Date.now() + 60 * 60 * 1000);

		await run();

		expect(process.exitCode).toBeFalsy();
		expect(versionUpdate).toHaveBeenCalledTimes(1);
	});

	// chmod doesn't make a folder read-only on Windows.
	it.skipIf(process.platform === 'win32')('builds when it cannot save the hash to the config folder', async () => {
		const configFolder = dirname(LAST_PUSHED_SOURCES_FILE_PATH());
		await mkdir(configFolder, { recursive: true });
		await chmod(configFolder, 0o555);

		try {
			await run();
		} finally {
			await chmod(configFolder, 0o755);
		}

		expect(process.exitCode).toBeFalsy();
		expect(logMessages.error.join('\n')).toContain('Building Actor');
	});
});
