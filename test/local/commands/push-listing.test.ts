import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { ACTOR_JOB_STATUSES, ACTOR_SOURCE_TYPES } from '@apify/consts';

import type { ActorListing } from '../../../src/lib/actor-listing.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { cwdCache } from '../../../src/lib/hooks/useActorConfig.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';

const actName = 'push-listing-actor';
const ACTOR_ID = 'lIsT1234efGh';

const { mockFetchActorListing } = vitest.hoisted(() => ({ mockFetchActorListing: vitest.fn() }));

let isPublic = false;
let buildStatus: string = ACTOR_JOB_STATUSES.SUCCEEDED;

const actor = () => ({
	id: ACTOR_ID,
	name: actName,
	isPublic,
	modifiedAt: new Date(0),
	taggedBuilds: { latest: { buildId: 'build1' } },
});
const build = () => ({ id: 'build1', actId: ACTOR_ID, buildNumber: '0.0.1', status: buildStatus });
const currentVersion = { versionNumber: '0.0', sourceType: ACTOR_SOURCE_TYPES.SOURCE_FILES };

vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	getCurrentUserInfo: vitest.fn(async () => ({ id: 'userId', username: 'user' })),
	outputJobLog: vitest.fn(async () => {}),
	getLoggedClientOrThrow: vitest.fn(async () => ({
		baseUrl: 'https://api.apify.com/v2',
		actor: () => ({
			get: async () => actor(),
			version: () => ({ get: async () => currentVersion, update: async () => ({}) }),
			versions: () => ({ create: async (created: unknown) => created }),
			build: async () => build(),
		}),
		build: () => ({ get: async () => build() }),
		log: () => ({ get: async () => '' }),
	})),
}));

vitest.mock('../../../src/lib/actor-listing.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/actor-listing.js')>()),
	fetchActorListing: mockFetchActorListing,
}));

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

const { ActorsPushCommand } = await import('../../../src/commands/actors/push.js');
const { default: commandProcess } = await import('node:process');

const listedListing: ActorListing = {
	state: 'LISTED',
	listedAt: '2026-01-01T00:00:00.000Z',
	delistedAt: null,
	gates: [],
	meetsOtherRequirements: true,
};

// Warned about delisting with nothing failing yet: the platform clears the warning on its own pass,
// so this is what a creator sees right after fixing their Actor and pushing again.
const atRiskListing: ActorListing = {
	state: 'LISTED',
	listedAt: '2026-01-01T00:00:00.000Z',
	delistedAt: null,
	willBeDelistedAt: '2026-12-22T09:30:00.000Z',
	gates: [{ gateId: 'HAS_README', isSatisfied: null }],
	meetsOtherRequirements: true,
};

const notListedListing: ActorListing = {
	state: 'DELISTED',
	listedAt: null,
	delistedAt: '2026-01-01T00:00:00.000Z',
	gates: [
		{ gateId: 'HAS_README', isSatisfied: false },
		{ gateId: 'HAS_INPUT_SCHEMA', isSatisfied: false },
	],
	meetsOtherRequirements: true,
};

async function write(relativePath: string, content: string) {
	await mkdir(dirname(joinPath(relativePath)), { recursive: true });
	await writeFile(joinPath(relativePath), content);
}

let originalExitCode: typeof process.exitCode;
let originalGlobalExitCode: typeof process.exitCode;

beforeEach(async () => {
	originalExitCode = commandProcess.exitCode;
	originalGlobalExitCode = process.exitCode;
	isPublic = false;
	buildStatus = ACTOR_JOB_STATUSES.SUCCEEDED;
	mockFetchActorListing.mockReset();
	mockFetchActorListing.mockResolvedValue(null);
	cwdCache.clear();
	await beforeAllCalls();

	await write('.actor/INPUT_SCHEMA.json', '{}');
	await write('Dockerfile', 'FROM apify/actor-node:20\n');
	await write('src/main.js', 'console.log(1);\n');
	await write(
		'.actor/actor.json',
		JSON.stringify({ actorSpecification: 1, name: actName, version: '0.0', buildTag: 'latest' }),
	);
});

afterEach(async () => {
	commandProcess.exitCode = originalExitCode;
	process.exitCode = originalGlobalExitCode;
	await afterAllCalls();
});

describe('apify push Store listing', () => {
	it('appends the listing block for a public Actor whose build succeeded', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(notListedListing);

		await testRunCommand(ActorsPushCommand, {});

		expect(mockFetchActorListing).toHaveBeenCalledWith(ACTOR_ID);
		expect(logMessages.log.join('\n')).toContain(
			[
				'Store listing: Not listed',
				"Your Actor is published, but it isn't listed in Apify Store yet because it fails 2 checks:",
				'  - README is missing',
				'  - Input schema is missing',
				`Publication tab: https://console.apify.com/actors/${ACTOR_ID}/publication`,
			].join('\n'),
		);
	});

	it('reports a listed Actor without naming any check', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(listedListing);

		await testRunCommand(ActorsPushCommand, {});

		expect(logMessages.log.join('\n')).toContain(
			['Store listing: Listed', `Publication tab: https://console.apify.com/actors/${ACTOR_ID}/publication`].join('\n'),
		);
	});

	it('gives the delisting date of a warned Actor, naming no check', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(atRiskListing);

		await testRunCommand(ActorsPushCommand, {});

		expect(logMessages.log.join('\n')).toContain(
			[
				'Store listing: Delisting on 2026-12-22',
				'Your Actor is at risk of being delisted from Apify Store.',
				`Publication tab: https://console.apify.com/actors/${ACTOR_ID}/publication`,
			].join('\n'),
		);
	});

	it('carries the delisting date of a warned Actor in --json', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(atRiskListing);

		await testRunCommand(ActorsPushCommand, { flags_json: true });

		const result = JSON.parse(logMessages.log.join('\n'));
		expect(result.listing).toMatchObject({
			state: 'LISTED',
			status: 'atRisk',
			willBeDelistedAt: '2026-12-22T09:30:00.000Z',
			failedChecks: [],
		});
	});

	it('carries the listing in --json', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(notListedListing);

		await testRunCommand(ActorsPushCommand, { flags_json: true });

		const result = JSON.parse(logMessages.log.join('\n'));
		expect(result.listing).toMatchObject({
			state: 'DELISTED',
			status: 'notListed',
			failedChecks: [
				{ id: 'HAS_README', title: 'README is missing' },
				{ id: 'HAS_INPUT_SCHEMA', title: 'Input schema is missing' },
			],
			url: `https://console.apify.com/actors/${ACTOR_ID}/publication`,
		});
	});

	it('never looks up the listing of a private Actor', async () => {
		mockFetchActorListing.mockResolvedValue(listedListing);

		await testRunCommand(ActorsPushCommand, { flags_json: true });

		expect(mockFetchActorListing).not.toHaveBeenCalled();
		const stdout = logMessages.log.join('\n');
		expect(JSON.parse(stdout)).not.toHaveProperty('listing');
		expect(stdout).not.toContain('Store listing');
	});

	it('prints no listing block when the lookup fails', async () => {
		isPublic = true;
		mockFetchActorListing.mockResolvedValue(null);

		await testRunCommand(ActorsPushCommand, {});

		expect(mockFetchActorListing).toHaveBeenCalledWith(ACTOR_ID);
		const stdout = logMessages.log.join('\n');
		expect(stdout).toContain('Apify push result: SUCCEEDED');
		expect(stdout).not.toContain('Store listing');
	});

	it('never looks up the listing when the build did not succeed', async () => {
		isPublic = true;
		buildStatus = ACTOR_JOB_STATUSES.FAILED;
		mockFetchActorListing.mockResolvedValue(listedListing);

		await testRunCommand(ActorsPushCommand, {});

		expect(mockFetchActorListing).not.toHaveBeenCalled();
		expect(logMessages.log.join('\n')).not.toContain('Store listing');
	});

	it('never looks up the listing of a build still running', async () => {
		isPublic = true;
		buildStatus = ACTOR_JOB_STATUSES.RUNNING;
		mockFetchActorListing.mockResolvedValue(listedListing);

		await testRunCommand(ActorsPushCommand, { flags_waitForFinish: '0' });

		expect(mockFetchActorListing).not.toHaveBeenCalled();
		const stdout = logMessages.log.join('\n');
		expect(stdout).toContain('Apify push result: RUNNING');
		expect(stdout).not.toContain('Store listing');
	});
});
