import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { LOCAL_CONFIG_PATH } from '../../../src/lib/consts.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';
import { useTempPath } from '../../__setup__/hooks/useTempPath.js';

const template = vitest.hoisted(() => ({ files: {} as Record<string, string> }));

// Stands in for the template download: the archive holds `template.files`.
vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	downloadAndUnzip: async ({ pathTo }: { url: string; pathTo: string }) => {
		for (const [path, content] of Object.entries(template.files)) {
			await mkdir(dirname(join(pathTo, path)), { recursive: true });
			await writeFile(join(pathTo, path), content);
		}
	},
}));

// The template list and the README suffix come from the network, which nothing here needs.
vitest.mock('@apify/actor-templates', async (importOriginal) => ({
	...(await importOriginal<typeof import('@apify/actor-templates')>()),
	fetchManifest: async () => ({ templates: [] }),
}));
vitest.mock('../../../src/lib/create-utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/create-utils.js')>()),
	enhanceReadmeWithLocalSuffix: async () => {},
}));

const actorConfig = (fields: Record<string, unknown> = {}) =>
	JSON.stringify({ actorSpecification: 1, name: 'template', version: '0.0', buildTag: 'latest', ...fields }, null, 4);

const ORDINARY_TEMPLATE = {
	'.actor/actor.json': actorConfig({ dockerfile: './Dockerfile' }),
	'.actor/Dockerfile': 'FROM apify/actor-node:22\nCOPY . ./\nCMD npm start\n',
};

// Builds from the repository root, as the monorepo templates do; the platform's default Dockerfile lookup finds it.
const MONOREPO_TEMPLATE = {
	'.actor/actor.json': actorConfig(),
	Dockerfile:
		'FROM apify/actor-node:22\nARG ACTOR_PATH_IN_DOCKER_CONTEXT\nCOPY . ./\nWORKDIR /usr/src/app/${ACTOR_PATH_IN_DOCKER_CONTEXT}\nCMD npm start\n',
};

const actorName = 'into-actor';
const { beforeAllCalls, afterAllCalls, joinPath, tmpPath, forceNewCwd } = useTempPath('create-into', {
	create: true,
	remove: true,
	cwd: true,
	cwdParent: false,
});

const { lastErrorMessage, logMessages } = useConsoleSpy();

const { CreateCommand } = await import('../../../src/commands/create.js');

const create = (flags: { into?: string; source?: string; json?: boolean } = {}) =>
	testRunCommand(CreateCommand, {
		args_actorName: actorName,
		flags_templateArchiveUrl: 'https://example.com/template.zip',
		flags_skipDependencyInstall: true,
		flags_into: flags.into,
		flags_source: flags.source,
		flags_json: flags.json,
	});

const readActorConfig = (...actorPath: string[]) =>
	JSON.parse(readFileSync(joinPath(...actorPath, LOCAL_CONFIG_PATH), 'utf8')) as Record<string, unknown>;

// The temp folder lives in this repository's checkout, which git would otherwise find above it.
beforeAll(() => {
	vitest.stubEnv('GIT_CEILING_DIRECTORIES', dirname(tmpPath));
});

afterAll(() => {
	vitest.unstubAllEnvs();
});

beforeEach(async () => {
	await beforeAllCalls();
	template.files = ORDINARY_TEMPLATE;
});

afterEach(async () => {
	await afterAllCalls();
});

describe('apify create --into', () => {
	it('creates the Actor in <dir>/<name>, making the missing folders', async () => {
		await create({ into: join('nested', 'actors'), json: true });

		const output = JSON.parse(logMessages.log[0]);
		expect(output.dir).toBe(joinPath('nested', 'actors', actorName));
		expect(output.nextSteps[0]).toBe(`cd "${join('nested', 'actors', actorName)}"`);
		expect(readActorConfig('nested', 'actors', actorName).name).toBe(actorName);
		expect(existsSync(joinPath(actorName))).toBe(false);
	});

	it('accepts an absolute folder', async () => {
		await create({ into: joinPath('actors') });

		expect(readActorConfig('actors', actorName).name).toBe(actorName);
	});

	it('fails without writing anything when the folder is a file', async () => {
		await writeFile(joinPath('actors'), '');

		await create({ into: 'actors' });

		expect(lastErrorMessage()).toMatch(/isn't a directory/);
		await expect(readdir(tmpPath)).resolves.toEqual(['actors']);
	});

	it('fails without writing anything with a Git --source', async () => {
		await create({ into: 'actors', source: 'github' });

		expect(lastErrorMessage()).toMatch(/--into .* --source github creates a new repository/);
		await expect(readdir(tmpPath)).resolves.toEqual([]);
	});
});

describe('apify create inside a Git repository', () => {
	beforeEach(() => {
		execFileSync('git', ['init'], { cwd: tmpPath, stdio: 'ignore' });
	});

	it("doesn't initialize a repository in an Actor created with --into", async () => {
		await create({ into: 'actors' });

		expect(readActorConfig('actors', actorName).name).toBe(actorName);
		expect(existsSync(joinPath('actors', actorName, '.git'))).toBe(false);
		expect(logMessages.error.join('\n')).toContain(`inside the Git repository ${realpathSync.native(tmpPath)}`);
	});

	it("doesn't initialize a repository in an Actor created in a subfolder", async () => {
		await mkdir(joinPath('actors'));
		forceNewCwd('actors');

		await create();

		expect(readActorConfig('actors', actorName).name).toBe(actorName);
		expect(existsSync(joinPath('actors', actorName, '.git'))).toBe(false);
	});

	it('points dockerContextDir at the repository root for a template that builds from it', async () => {
		template.files = MONOREPO_TEMPLATE;

		await create({ into: 'actors' });

		expect(readActorConfig('actors', actorName)).toMatchObject({ name: actorName, dockerContextDir: '../../..' });
	});

	it('leaves dockerContextDir out for a template that builds from the Actor folder', async () => {
		await create({ into: 'actors' });

		expect(readActorConfig('actors', actorName)).not.toHaveProperty('dockerContextDir');
	});

	it('keeps the dockerContextDir a template sets', async () => {
		template.files = { ...MONOREPO_TEMPLATE, '.actor/actor.json': actorConfig({ dockerContextDir: '..' }) };

		await create({ into: 'actors' });

		expect(readActorConfig('actors', actorName).dockerContextDir).toBe('..');
	});
});

describe('apify create outside a Git repository', () => {
	it('initializes a repository in an Actor created with --into', async () => {
		await create({ into: 'actors' });

		expect(existsSync(joinPath('actors', actorName, '.git'))).toBe(true);
	});

	it('points dockerContextDir at the current directory for a template that builds from the repository root', async () => {
		template.files = MONOREPO_TEMPLATE;

		await create({ into: 'actors' });

		expect(readActorConfig('actors', actorName).dockerContextDir).toBe('../../..');
		// A repository in the Actor folder would leave out the folder it builds from.
		expect(existsSync(joinPath('actors', actorName, '.git'))).toBe(false);
	});
});
