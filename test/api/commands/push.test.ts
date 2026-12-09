import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ActorCollectionCreateOptions } from 'apify-client';

import { ACTOR_SOURCE_TYPES, SOURCE_FILE_FORMATS, STORAGE_GENERAL_ACCESS } from '@apify/consts';
import { createHmacSignature } from '@apify/utilities';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { CommandExitCodes, LOCAL_CONFIG_PATH } from '../../../src/lib/consts.js';
import { createSourceFiles, getActorLocalFilePaths, getLocalUserInfo } from '../../../src/lib/utils.js';
import { testUserClient } from '../../__setup__/config.js';
import { TEST_TIMEOUT } from '../../__setup__/consts.js';
import { safeLogin, useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';
import { useUniqueId } from '../../__setup__/hooks/useUniqueId.js';
import { resetCwdCaches } from '../../__setup__/reset-cwd-caches.js';

const ACTOR_NAME = useUniqueId('cli-push');
// No name here: each create needs a unique one, or an Actor left behind by a failed test breaks every later create.
const TEST_ACTOR: ActorCollectionCreateOptions = {
	isPublic: false,
	versions: [
		{
			versionNumber: '0.0',
			sourceType: 'SOURCE_FILES' as never,
			buildTag: 'latest',
			sourceFiles: [],
		},
	],
};

const ACT_TEMPLATE = 'project_empty';

// The API and the local file listing don't guarantee the same order, so source files are compared sorted by name.
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

useAuthSetup({ perTest: false });

const {
	beforeAllCalls,
	afterAllCalls,
	joinPath,
	tmpPath,
	toggleCwdBetweenFullAndParentPath,
	joinCwdPath,
	forceNewCwd,
} = useTempPath(ACTOR_NAME, { create: true, remove: true, cwd: true, cwdParent: true });

const { lastErrorMessage, logMessages } = useConsoleSpy();

const { CreateCommand } = await import('../../../src/commands/create.js');
const { ActorsPushCommand } = await import('../../../src/commands/actors/push.js');
// The command sets the exit code on this mocked copy of `node:process`, not on the global one.
const { default: commandProcess } = await import('node:process');
const { InitCommand } = await import('../../../src/commands/init.js');

describe('[api] apify push', () => {
	const actorsForCleanup = new Set<string>();

	beforeAll(async () => {
		await beforeAllCalls();

		await safeLogin();

		await testRunCommand(CreateCommand, {
			args_actorName: ACTOR_NAME,
			flags_template: ACT_TEMPLATE,
			flags_skipDependencyInstall: true,
		});

		toggleCwdBetweenFullAndParentPath();
	}, TEST_TIMEOUT);

	afterAll(async () => {
		await afterAllCalls();

		for (const actorId of actorsForCleanup) {
			const actorClient = testUserClient.actor(actorId);
			await actorClient.delete();
		}
	});

	beforeEach(() => {
		resetCwdCaches();
	});

	it(
		'should work without actorId',
		async () => {
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			const pushInstance = await testRunCommand(ActorsPushCommand, {
				flags_noPrompt: true,
				flags_force: true,
			});

			const userInfo = await getLocalUserInfo();
			const { name } = actorJson;
			const actorId = `${userInfo.username}/${name}`;
			actorsForCleanup.add(actorId);
			const createdActorClient = testUserClient.actor(actorId);
			const createdActor = await createdActorClient.get();
			const createdActorVersion = await createdActorClient.version(actorJson.version).get();

			const filePathsToPush = await getActorLocalFilePaths(tmpPath);
			const sourceFiles = await createSourceFiles(filePathsToPush, tmpPath);

			if (createdActor) await createdActorClient.delete();

			expect(createdActorVersion!.versionNumber).to.be.eql(actorJson.version);
			expect(createdActorVersion!.buildTag).to.be.eql('latest');
			expect(createdActorVersion!.envVars ?? []).to.be.eql([]);
			// TODO: vlad, fix this too
			expect((createdActorVersion as any)!.sourceFiles.sort(byName)).to.be.eql(sourceFiles.sort(byName));
			expect(createdActorVersion!.sourceType).to.be.eql(ACTOR_SOURCE_TYPES.SOURCE_FILES);

			// eslint-disable-next-line dot-notation
			expect(pushInstance['telemetryData'].push).to.be.eql({
				actorId: createdActor!.id,
				wasCreated: true,
				envVarsCount: 0,
				secretRefsCount: 0,
			});
		},
		TEST_TIMEOUT,
	);

	it(
		'should work with actorId',
		async () => {
			let testActor = await testUserClient
				.actors()
				.create({ ...TEST_ACTOR, name: useUniqueId('cli-push-with-actor-id') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			const pushInstance = await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
			});

			testActor = (await testActorClient.get())!;
			const testActorVersion = await testActorClient.version(actorJson!.version).get();

			const filePathsToPush = await getActorLocalFilePaths(tmpPath);
			const sourceFiles = await createSourceFiles(filePathsToPush, tmpPath);

			if (testActor) await testActorClient.delete();

			expect(testActorVersion!.versionNumber).to.be.eql(actorJson.version);
			expect(testActorVersion!.buildTag).to.be.eql('latest');
			expect(testActorVersion!.envVars ?? []).to.be.eql([]);
			expect((testActorVersion as any).sourceFiles.sort(byName)).to.be.eql(sourceFiles.sort(byName));
			expect(testActorVersion!.sourceType).to.be.eql(ACTOR_SOURCE_TYPES.SOURCE_FILES);

			// eslint-disable-next-line dot-notation
			expect(pushInstance['telemetryData'].push).to.be.eql({
				actorId: testActor.id,
				wasCreated: false,
				envVarsCount: 0,
				secretRefsCount: 0,
			});
		},
		TEST_TIMEOUT,
	);

	it(
		'should not rewrite current Actor envVars',
		async () => {
			const testActorWithEnvVars = { ...TEST_ACTOR };
			testActorWithEnvVars.versions = [
				{
					versionNumber: '0.0',
					sourceType: 'SOURCE_FILES' as never,
					buildTag: 'latest',
					sourceFiles: [],
					envVars: [
						{
							name: 'MY_TEST',
							value: 'myValue',
						},
					],
				},
			];
			let testActor = await testUserClient
				.actors()
				.create({ ...testActorWithEnvVars, name: useUniqueId('cli-push-keep-env-vars') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);

			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));
			delete actorJson.environmentVariables;
			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

			await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_noPrompt: true });

			testActor = (await testActorClient.get())!;
			const testActorVersion = await testActorClient.version(actorJson.version).get();

			const filePathsToPush = await getActorLocalFilePaths(tmpPath);
			const sourceFiles = await createSourceFiles(filePathsToPush, tmpPath);

			if (testActor) await testActorClient.delete();

			expect(testActorVersion!.versionNumber).to.be.eql(actorJson.version);
			expect(testActorVersion!.envVars).to.be.eql(testActorWithEnvVars.versions[0].envVars);
			expect((testActorVersion as any).sourceFiles.sort(byName)).to.be.eql(sourceFiles.sort(byName));
			expect(testActorVersion!.sourceType).to.be.eql(ACTOR_SOURCE_TYPES.SOURCE_FILES);
		},
		TEST_TIMEOUT,
	);

	it(
		'should stop before the upload when actor.json has environmentVariables',
		async () => {
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));
			const originalEnvironmentVariables = actorJson.environmentVariables;

			// The platform version is the one push updates, so the test can't pass by pushing into another version.
			const testActor = await testUserClient.actors().create({
				...TEST_ACTOR,
				name: useUniqueId('cli-push-ignore-env-vars'),
				versions: [
					{
						...TEST_ACTOR.versions![0],
						versionNumber: actorJson.version,
						envVars: [
							{ name: 'CONSOLE_ONLY', value: 'consoleValue' },
							{ name: 'CONSOLE_SECRET', value: 'consoleSecret', isSecret: true },
						],
					},
				],
			});
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const versionBefore = await testActorClient.version(actorJson.version).get();
			const envVarsBefore = await testActorClient.version(actorJson.version).envVars().list();

			try {
				// A different value, a new name, and an @ref without a stored secret.
				actorJson.environmentVariables = {
					CONSOLE_ONLY: 'localValue',
					LOCAL_ONLY: 'localOnly',
					LOCAL_SECRET: '@cliPushMissingSecret',
				};
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				resetCwdCaches();

				const pushInstance = await testRunCommand(ActorsPushCommand, {
					args_actorId: testActor.id,
					flags_force: true,
				});

				expect(commandProcess.exitCode).to.be.eql(CommandExitCodes.InvalidActorJson);

				const versionAfter = await testActorClient.version(actorJson.version).get();
				const envVarsAfter = await testActorClient.version(actorJson.version).envVars().list();

				const byEnvVarName = (a: { name?: string }, b: { name?: string }) =>
					String(a.name).localeCompare(String(b.name));
				expect(envVarsAfter.items.sort(byEnvVarName)).to.be.eql(envVarsBefore.items.sort(byEnvVarName));
				expect(envVarsAfter.items.map((envVar) => envVar.name).sort()).to.be.eql(['CONSOLE_ONLY', 'CONSOLE_SECRET']);
				expect((versionAfter as any).sourceFiles).to.be.eql((versionBefore as any).sourceFiles);
				expect(logMessages.error.join('\n')).to.include(
					'"environmentVariables" in .actor/actor.json is no longer supported. Run apify env migrate to move the values to .env.',
				);
				// eslint-disable-next-line dot-notation
				expect(pushInstance['telemetryData'].push).to.be.eql({ envVarsCount: 3, secretRefsCount: 1 });
			} finally {
				commandProcess.exitCode = undefined;
				actorJson.environmentVariables = originalEnvironmentVariables;
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				await testActorClient.delete();
			}
		},
		TEST_TIMEOUT,
	);

	it(
		'should not rewrite current Actor envVars when environmentVariables is empty',
		async () => {
			const existingEnvVars = [{ name: 'MY_TEST', value: 'myValue' }];
			const testActor = await testUserClient.actors().create({
				...TEST_ACTOR,
				versions: [{ ...TEST_ACTOR.versions![0], envVars: existingEnvVars }],
				name: useUniqueId('cli-push-empty-env-vars'),
			});
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);

			const originalActorJson = readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8');
			try {
				const actorJson = JSON.parse(originalActorJson);
				actorJson.environmentVariables = {};
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

				await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_force: true });

				const testActorVersion = await testActorClient.version(actorJson.version).get();
				// The Actor was created without source files, so this proves the push updated the version.
				expect((testActorVersion as any).sourceFiles).not.toHaveLength(0);
				expect(testActorVersion!.envVars).to.be.eql(existingEnvVars);
			} finally {
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), originalActorJson, { flag: 'w' });
			}
		},
		TEST_TIMEOUT,
	);

	it(
		'should not rewrite current Actor envVars after apify init',
		async () => {
			const existingEnvVars = [{ name: 'MY_TEST', value: 'myValue' }];
			const testActor = await testUserClient.actors().create({
				...TEST_ACTOR,
				versions: [{ ...TEST_ACTOR.versions![0], envVars: existingEnvVars }],
				name: useUniqueId('cli-push-init-env-vars'),
			});
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);

			const originalActorJson = readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8');
			try {
				unlinkSync(joinPath(LOCAL_CONFIG_PATH));
				await testRunCommand(InitCommand, { args_actorName: ACTOR_NAME, flags_yes: true });
				resetCwdCaches();

				const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));
				expect(actorJson).not.toHaveProperty('environmentVariables');

				await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_force: true });

				const testActorVersion = await testActorClient.version(actorJson.version).get();
				// The Actor was created without source files, so this proves the push updated the version.
				expect((testActorVersion as any).sourceFiles).not.toHaveLength(0);
				expect(testActorVersion!.envVars).to.be.eql(existingEnvVars);
			} finally {
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), originalActorJson, { flag: 'w' });
				resetCwdCaches();
			}
		},
		TEST_TIMEOUT,
	);

	it(
		'should set applyEnvVarsToBuild when the flag is passed and keep it when omitted',
		async () => {
			const testActor = await testUserClient
				.actors()
				.create({ ...TEST_ACTOR, name: useUniqueId('cli-push-apply-env-vars-flag') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
				flags_applyEnvVarsToBuild: true,
			});

			const versionWithFlag = await testActorClient.version(actorJson.version).get();

			await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
			});

			const versionWithoutFlag = await testActorClient.version(actorJson.version).get();

			// false is what --no-apply-env-vars-to-build parses to
			await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
				flags_applyEnvVarsToBuild: false,
			});

			const versionWithNegatedFlag = await testActorClient.version(actorJson.version).get();

			await testActorClient.delete();

			expect(versionWithFlag!.applyEnvVarsToBuild).to.be.eql(true);
			// omitting the flag must preserve the value stored on the platform
			expect(versionWithoutFlag!.applyEnvVarsToBuild).to.be.eql(true);
			// the negated flag must actively turn the setting off
			expect(versionWithNegatedFlag!.applyEnvVarsToBuild).to.be.eql(false);
		},
		TEST_TIMEOUT,
	);

	it(
		'should read applyEnvVarsToBuild from actor.json, with the flag taking precedence',
		async () => {
			const testActor = await testUserClient
				.actors()
				.create({ ...TEST_ACTOR, name: useUniqueId('cli-push-apply-env-vars-json') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			try {
				actorJson.applyEnvVarsToBuild = true;
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

				await testRunCommand(ActorsPushCommand, {
					args_actorId: testActor.id,
					flags_noPrompt: true,
					flags_force: true,
				});

				const versionWithFieldTrue = await testActorClient.version(actorJson.version).get();

				actorJson.applyEnvVarsToBuild = false;
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				// the actor config is cached per cwd, so mid-test rewrites need a reset
				resetCwdCaches();

				await testRunCommand(ActorsPushCommand, {
					args_actorId: testActor.id,
					flags_noPrompt: true,
					flags_force: true,
				});

				const versionWithFieldFalse = await testActorClient.version(actorJson.version).get();

				// the file still says false, but the flag must win
				await testRunCommand(ActorsPushCommand, {
					args_actorId: testActor.id,
					flags_noPrompt: true,
					flags_force: true,
					flags_applyEnvVarsToBuild: true,
				});

				const versionWithFlagOverride = await testActorClient.version(actorJson.version).get();

				// and the negated flag must also win over a true in the file
				actorJson.applyEnvVarsToBuild = true;
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				resetCwdCaches();

				await testRunCommand(ActorsPushCommand, {
					args_actorId: testActor.id,
					flags_noPrompt: true,
					flags_force: true,
					flags_applyEnvVarsToBuild: false,
				});

				const versionWithNegatedFlagOverride = await testActorClient.version(actorJson.version).get();

				expect(versionWithFieldTrue!.applyEnvVarsToBuild).to.be.eql(true);
				expect(versionWithFieldFalse!.applyEnvVarsToBuild).to.be.eql(false);
				expect(versionWithFlagOverride!.applyEnvVarsToBuild).to.be.eql(true);
				expect(versionWithNegatedFlagOverride!.applyEnvVarsToBuild).to.be.eql(false);
			} finally {
				delete actorJson.applyEnvVarsToBuild;
				writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				await testActorClient.delete();
			}
		},
		TEST_TIMEOUT,
	);

	it(
		'should upload zip for source files larger that 3MB',
		async () => {
			const testActorWithEnvVars = { ...TEST_ACTOR };
			testActorWithEnvVars.versions = [
				{
					versionNumber: '0.0',
					sourceType: 'TARBALL' as any,
					buildTag: 'latest',
					tarballUrl: 'http://example.com/my_test.zip',
					envVars: [
						{
							name: 'MY_TEST',
							value: 'myValue',
						},
					],
				},
			];
			let testActor = await testUserClient
				.actors()
				.create({ ...testActorWithEnvVars, name: useUniqueId('cli-push-zip-upload') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			delete actorJson.environmentVariables;
			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

			// Create large file to ensure Actor will be uploaded as zip
			writeFileSync(joinPath('3mb-file.txt'), Buffer.alloc(1024 * 1024 * 3));

			await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_noPrompt: true });

			// Remove the big file so sources in following tests are not zipped
			unlinkSync(joinPath('3mb-file.txt'));

			testActor = (await testActorClient.get())!;
			const testActorVersion = await testActorClient.version(actorJson.version).get();
			const store = await testUserClient.keyValueStores().getOrCreate(`actor-${testActor.id}-source`);

			// Update the store's general access to RESTRICTED
			await testUserClient.keyValueStore(store.id).update({ generalAccess: STORAGE_GENERAL_ACCESS.RESTRICTED });

			expect(store.urlSigningSecretKey).toBeDefined();
			const signature = createHmacSignature(store.urlSigningSecretKey!, `version-${actorJson.version}.zip`);

			// Check if the tarball URL is accessible
			await expect(fetch((testActorVersion as { tarballUrl: string }).tarballUrl)).resolves.toHaveProperty(
				'status',
				200,
			);

			await testUserClient.keyValueStore(store.id).delete();

			if (testActor) await testActorClient.delete();

			expect(testActorVersion).to.be.eql({
				versionNumber: actorJson.version,
				buildTag: 'latest',
				tarballUrl:
					`${testActorClient.baseUrl}/key-value-stores/${store.id}` +
					`/records/version-${actorJson.version}.zip?disableRedirect=true&signature=${signature}`,
				envVars: testActorWithEnvVars.versions[0].envVars,
				sourceType: ACTOR_SOURCE_TYPES.TARBALL,
			});
		},
		TEST_TIMEOUT,
	);

	it(
		'typescript files should be treated as text',
		async () => {
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));
			const { name, version } = actorJson;

			writeFileSync(joinPath('some-typescript-file.ts'), `console.log('ok');`);

			await testRunCommand(ActorsPushCommand, { flags_noPrompt: true, flags_force: true });

			if (existsSync(joinPath('some-typescript-file.ts'))) unlinkSync(joinPath('some-typescript-file.ts'));

			const userInfo = await getLocalUserInfo();
			const actorId = `${userInfo.username}/${name}`;
			actorsForCleanup.add(actorId);
			const createdActorClient = testUserClient.actor(actorId);
			const createdActor = await createdActorClient.get();
			const createdActorVersion = await createdActorClient.version(version).get();

			if (createdActor) await createdActorClient.delete();

			expect(
				(createdActorVersion as any).sourceFiles.find((file: any) => file.name === 'some-typescript-file.ts').format,
			).to.be.equal(SOURCE_FILE_FORMATS.TEXT);
		},
		TEST_TIMEOUT,
	);

	it(
		'should not push Actor when there is newer version on platform',
		async () => {
			const testActor = await testUserClient
				.actors()
				.create({ ...TEST_ACTOR, name: useUniqueId('cli-push-newer-version') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			// @ts-expect-error Wrong typing of update method
			await testActorClient.version(actorJson.version).update({ buildTag: 'beta' });

			await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_noPrompt: true });
			if (testActor) await testActorClient.delete();

			expect(lastErrorMessage()).to.includes('already exists on the platform');
		},
		TEST_TIMEOUT,
	);

	it(
		'should set title and description when creating a new actor',
		async () => {
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			actorJson.name = `${actorJson.name}-title-test`;
			actorJson.title = 'My Custom Actor Title';
			actorJson.description = 'This is a custom description for the actor.';

			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
			await testRunCommand(ActorsPushCommand, { flags_noPrompt: true, flags_force: true });

			const userInfo = await getLocalUserInfo();
			const actorId = `${userInfo.username}/${actorJson.name}`;
			actorsForCleanup.add(actorId);
			const createdActorClient = testUserClient.actor(actorId);
			const createdActor = await createdActorClient.get();

			expect(createdActor?.title).to.be.eql('My Custom Actor Title');
			expect(createdActor?.description).to.be.eql('This is a custom description for the actor.');

			if (createdActor) await createdActorClient.delete();
		},
		TEST_TIMEOUT,
	);

	it(
		'should not rewrite current Actor title and description',
		async () => {
			const testActorWithTitleDesc = {
				...TEST_ACTOR,
				title: 'Original Title',
				description: 'Original description.',
			};
			let testActor = await testUserClient
				.actors()
				.create({ ...testActorWithTitleDesc, name: useUniqueId('cli-push-keep-title-desc') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);

			// Remove title and description from local actor.json
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));
			delete actorJson.title;
			delete actorJson.description;
			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

			await testRunCommand(ActorsPushCommand, { args_actorId: testActor.id, flags_noPrompt: true });

			testActor = (await testActorClient.get())!;
			if (testActor) await testActorClient.delete();

			// Title and description should be preserved from the original actor
			expect(testActor.title).to.be.eql('Original Title');
			expect(testActor.description).to.be.eql('Original description.');
		},
		TEST_TIMEOUT,
	);

	it(
		'should enable standby mode when usesStandbyMode is true in actor.json',
		async () => {
			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			actorJson.name = `${actorJson.name}-standBy-test`;
			actorJson.usesStandbyMode = true;

			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });

			await testRunCommand(ActorsPushCommand, { flags_noPrompt: true, flags_force: true });

			const userInfo = await getLocalUserInfo();
			const actorId = `${userInfo.username}/${actorJson.name}`;
			actorsForCleanup.add(actorId);
			const createdActorClient = testUserClient.actor(actorId);
			const createdActor = await createdActorClient.get();

			// Verify all standby options are set to default values. Match a subset so the
			// assertion doesn't break when the API adds/renames server-owned fields it doesn't
			// document (e.g. hostedBy -> tenancy).
			expect(createdActor?.actorStandby).to.deep.include({
				isEnabled: true,
				disableStandbyFieldsOverride: false,
				maxRequestsPerActorRun: 4,
				desiredRequestsPerActorRun: 3,
				idleTimeoutSecs: 300,
				build: 'latest',
				memoryMbytes: 1024,
				shouldPassActorInput: false,
			});

			if (createdActor) await createdActorClient.delete();
		},
		TEST_TIMEOUT,
	);

	it(
		'should sync standby mode on existing actor based on usesStandbyMode in actor.json',
		async () => {
			// Create an actor without standby mode first
			const testActor = await testUserClient
				.actors()
				.create({ ...TEST_ACTOR, name: useUniqueId('cli-push-standby-rewrite') });
			actorsForCleanup.add(testActor.id);
			const testActorClient = testUserClient.actor(testActor.id);

			// Verify standby is not enabled initially
			const initialActor = await testActorClient.get();
			expect(initialActor?.actorStandby?.isEnabled).to.not.be.eql(true);

			const actorJson = JSON.parse(readFileSync(joinPath(LOCAL_CONFIG_PATH), 'utf8'));

			// Enable standby in actor.json and push
			actorJson.usesStandbyMode = true;
			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
			await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
			});

			const enabledActor = await testActorClient.get();
			expect(enabledActor?.actorStandby?.isEnabled).to.be.eql(true);

			// Remove usesStandbyMode from actor.json and push again (should disable)
			delete actorJson.usesStandbyMode;
			writeFileSync(joinPath(LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
			resetCwdCaches();
			await testRunCommand(ActorsPushCommand, {
				args_actorId: testActor.id,
				flags_noPrompt: true,
				flags_force: true,
			});

			const disabledActor = await testActorClient.get();
			expect(disabledActor?.actorStandby?.isEnabled).to.be.eql(false);

			if (disabledActor) await testActorClient.delete();
		},
		TEST_TIMEOUT,
	);

	it(
		'should not push Actor when there are no files to push',
		async () => {
			toggleCwdBetweenFullAndParentPath();

			await mkdir(joinCwdPath('empty-dir'), { recursive: true });

			forceNewCwd('empty-dir');

			await testRunCommand(ActorsPushCommand, { flags_noPrompt: true });

			expect(lastErrorMessage()).to.include('You need to call this command from a folder that has an Actor in it');
		},
		TEST_TIMEOUT,
	);

	it(
		'should not push when the folder does not seem to have a valid Actor',
		async () => {
			toggleCwdBetweenFullAndParentPath();

			await mkdir(joinCwdPath('not-an-actor-i-promise'), { recursive: true });

			forceNewCwd('not-an-actor-i-promise');

			await writeFile(joinCwdPath('owo.txt'), 'Lorem ipsum');

			await testRunCommand(ActorsPushCommand, { flags_noPrompt: true });

			expect(lastErrorMessage()).to.include('A valid Actor could not be found in the current directory.');
		},
		TEST_TIMEOUT,
	);

	it(
		'should push every Actor below a root without an Actor of its own with --all',
		async () => {
			const rootName = useUniqueId('cli-push-all');
			const root = join(tmpPath, '..', rootName);
			const actorNames = [useUniqueId('cli-push-first'), useUniqueId('cli-push-second')];

			try {
				// Two copies of the created Actor, each with its own name, below a root that is not an Actor.
				for (const [index, dir] of ['actors/first', 'actors/second'].entries()) {
					await cp(tmpPath, join(root, dir), { recursive: true });
					const actorJson = JSON.parse(readFileSync(join(root, dir, LOCAL_CONFIG_PATH), 'utf8'));
					actorJson.name = actorNames[index];
					writeFileSync(join(root, dir, LOCAL_CONFIG_PATH), JSON.stringify(actorJson, null, '\t'), { flag: 'w' });
				}

				forceNewCwd(rootName);
				logMessages.log.length = 0;

				await testRunCommand(ActorsPushCommand, { flags_all: true, flags_json: true, flags_force: true });

				const userInfo = await getLocalUserInfo();
				for (const name of actorNames) {
					actorsForCleanup.add(`${userInfo.username}/${name}`);
				}

				const summary = JSON.parse(logMessages.log.at(-1)!);

				expect(summary).toMatchObject({ ok: true, operation: 'push', exitCode: 0 });
				expect(summary.results.map((entry: { dir: string }) => entry.dir)).toEqual(['actors/first', 'actors/second']);
				expect(summary.results.map((entry: { build: { status: string } }) => entry.build.status)).toEqual([
					'SUCCEEDED',
					'SUCCEEDED',
				]);
			} finally {
				await rm(root, { recursive: true, force: true });
			}
		},
		TEST_TIMEOUT,
	);
});
