import type { ApifyClient } from 'apify-client';

import { ActorsInfoCommand } from '../../../src/commands/actors/info.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { CommandExitCodes } from '../../../src/lib/consts.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';

const { mockGetLoggedClientOrThrow, mockGetCurrentUserInfo } = vitest.hoisted(() => ({
	mockGetLoggedClientOrThrow: vitest.fn(),
	mockGetCurrentUserInfo: vitest.fn(),
}));

vitest.mock('../../../src/lib/utils.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('../../../src/lib/utils.js')>();
	return {
		...original,
		getLoggedClientOrThrow: mockGetLoggedClientOrThrow,
		getCurrentUserInfo: mockGetCurrentUserInfo,
	};
});

useAuthSetup();

const { logMessages } = useConsoleSpy();

const defaultBuild = {
	buildNumber: '1.0.30',
	readme: 'default build readme',
	inputSchema: '{"title":"default build schema"}',
};

const fakeClient = ({
	taggedBuilds,
	defaultBuildResult,
	defaultBuildError,
}: {
	taggedBuilds: object;
	defaultBuildResult?: object;
	defaultBuildError?: Error;
}) =>
	({
		actor: () => ({
			get: async () => ({
				id: 'actorId',
				name: 'some-actor',
				username: 'someone-else',
				userId: 'userId',
				taggedBuilds,
				defaultRunOptions: { build: 'version-1' },
			}),
			defaultBuild: async () => {
				if (defaultBuildError) throw defaultBuildError;
				if (!defaultBuildResult) throw Object.assign(new Error('Default build not found'), { statusCode: 404 });
				return { get: async () => defaultBuildResult };
			},
		}),
		user: () => ({ get: async () => ({ username: 'someone-else', profile: {} }) }),
		build: () => ({ get: async () => ({ readme: 'tagged build readme', inputSchema: '{"title":"tagged"}' }) }),
	}) as unknown as ApifyClient;

// The command framework records a thrown error on the real `process`; put it back so it cannot leak.
let originalExitCode: typeof process.exitCode;

beforeEach(() => {
	originalExitCode = process.exitCode;
	mockGetCurrentUserInfo.mockResolvedValue({ id: 'userId', username: 'someone-else' });
});

afterEach(() => {
	process.exitCode = originalExitCode;
	mockGetLoggedClientOrThrow.mockReset();
	mockGetCurrentUserInfo.mockReset();
});

describe('apify actors info', () => {
	it('prints the default build input schema when the Actor has no latest tag', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(
			fakeClient({
				taggedBuilds: { 'version-1': { buildId: 'b1', buildNumber: '1.0.30' } },
				defaultBuildResult: defaultBuild,
			}),
		);

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_input: true });

		expect(logMessages.error).toEqual([]);
		expect(logMessages.log.join('\n')).toBe(defaultBuild.inputSchema);
	});

	it('prints only the input schema with --input --json', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(fakeClient({ taggedBuilds: {}, defaultBuildResult: defaultBuild }));

		await testRunCommand(ActorsInfoCommand, {
			args_actorId: 'someone-else/some-actor',
			flags_input: true,
			flags_json: true,
		});

		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({ title: 'default build schema' });
	});

	it('prints only the README wrapped in JSON with --readme --json', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(fakeClient({ taggedBuilds: {}, defaultBuildResult: defaultBuild }));

		await testRunCommand(ActorsInfoCommand, {
			args_actorId: 'someone-else/some-actor',
			flags_readme: true,
			flags_json: true,
		});

		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({ readme: defaultBuild.readme });
	});

	it.each([
		{ flag: 'flags_readme', build: { inputSchema: defaultBuild.inputSchema }, message: /No README found/ },
		{ flag: 'flags_input', build: { readme: defaultBuild.readme }, message: /No input schema found/ },
	])('keeps stdout clean and fails with $flag --json when the build lacks it', async ({ flag, build, message }) => {
		mockGetLoggedClientOrThrow.mockResolvedValue(fakeClient({ taggedBuilds: {}, defaultBuildResult: build }));

		await testRunCommand(ActorsInfoCommand, {
			args_actorId: 'someone-else/some-actor',
			[flag]: true,
			flags_json: true,
		});

		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.join('\n')).toMatch(message);
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('keeps stdout clean and fails with --json when the Actor does not exist', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue({ actor: () => ({ get: async () => undefined }) });

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/missing', flags_json: true });

		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.join('\n')).toMatch(/was not found/);
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('prefers the default build README over the latest tag', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(
			fakeClient({
				taggedBuilds: {
					latest: { buildId: 'b0', buildNumber: '0.0.32' },
					'version-1': { buildId: 'b1', buildNumber: '1.0.30' },
				},
				defaultBuildResult: defaultBuild,
			}),
		);

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_readme: true });

		expect(logMessages.log.join('\n')).toBe(defaultBuild.readme);
	});

	it('falls back to the latest tag when the default build cannot be resolved', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(
			fakeClient({ taggedBuilds: { latest: { buildId: 'b0', buildNumber: '0.0.32' } } }),
		);

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_input: true });

		expect(logMessages.log.join('\n')).toBe('{"title":"tagged"}');
	});

	it('does not fall back to the latest tag when the default build lookup fails with a non-404 error', async () => {
		mockGetLoggedClientOrThrow.mockResolvedValue(
			fakeClient({
				taggedBuilds: { latest: { buildId: 'b0', buildNumber: '0.0.32' } },
				defaultBuildError: Object.assign(new Error('Internal error'), { statusCode: 500 }),
			}),
		);

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_input: true });

		expect(process.exitCode).toBe(1);
		expect(logMessages.error.join('\n')).toContain('Internal error');
		expect(logMessages.log.join('\n')).not.toContain('tagged');
	});
});
