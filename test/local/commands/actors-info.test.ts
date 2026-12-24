import type { ApifyClient } from 'apify-client';
import stripAnsi from 'strip-ansi';

import { ActorsInfoCommand } from '../../../src/commands/actors/info.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';

const { mockGetLoggedClientOrThrow, mockGetCurrentUserInfo, mockFetchActorListing } = vitest.hoisted(() => ({
	mockGetLoggedClientOrThrow: vitest.fn(),
	mockGetCurrentUserInfo: vitest.fn(),
	mockFetchActorListing: vitest.fn(),
}));

vitest.mock('../../../src/lib/utils.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('../../../src/lib/utils.js')>();
	return {
		...original,
		getLoggedClientOrThrow: mockGetLoggedClientOrThrow,
		getCurrentUserInfo: mockGetCurrentUserInfo,
	};
});

vitest.mock('../../../src/lib/actor-listing.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('../../../src/lib/actor-listing.js')>();
	return {
		...original,
		fetchActorListing: mockFetchActorListing,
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
	actorOverrides,
}: {
	taggedBuilds: object;
	defaultBuildResult?: object;
	defaultBuildError?: Error;
	actorOverrides?: object;
}) =>
	({
		actor: () => ({
			get: async () => ({
				id: 'actorId',
				name: 'some-actor',
				username: 'someone-else',
				userId: 'userId',
				createdAt: new Date(0),
				modifiedAt: new Date(0),
				stats: { totalUsers: 3, totalUsers30Days: 2, totalRuns: 9 },
				taggedBuilds,
				defaultRunOptions: { build: 'version-1' },
				...actorOverrides,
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
	mockFetchActorListing.mockResolvedValue(null);
});

afterEach(() => {
	process.exitCode = originalExitCode;
	mockGetLoggedClientOrThrow.mockReset();
	mockGetCurrentUserInfo.mockReset();
	mockFetchActorListing.mockReset();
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
	describe('Store listing', () => {
		const listing = {
			state: 'LISTED' as const,
			listedAt: '2026-01-01T00:00:00.000Z',
			delistedAt: null,
			gates: [],
			meetsOtherRequirements: true,
		};

		const runInfo = async (actorOverrides: object) => {
			mockGetLoggedClientOrThrow.mockResolvedValue(
				fakeClient({ taggedBuilds: { latest: { buildId: 'b0', buildNumber: '0.0.32' } }, actorOverrides }),
			);

			await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor' });

			return stripAnsi(logMessages.log.join('\n'));
		};

		it('shows the listing label next to PUBLIC', async () => {
			mockFetchActorListing.mockResolvedValue(listing);

			const stdout = await runInfo({ isPublic: true });

			expect(mockFetchActorListing).toHaveBeenCalledWith('actorId');
			expect(stdout).toContain('Actor is PUBLIC | Listed');
		});

		it.each([
			['Listing pending', { ...listing, state: 'PENDING' as const, listedAt: null }],
			[
				'Not listed',
				{
					...listing,
					state: 'DELISTED' as const,
					listedAt: null,
					gates: [{ gateId: 'HAS_README', isSatisfied: false }],
				},
			],
			[
				'Delisting on 2026-12-22',
				{
					...listing,
					willBeDelistedAt: '2026-12-22T09:30:00.000Z',
					gates: [{ gateId: 'HAS_README', isSatisfied: null }],
				},
			],
		])('shows %s next to PUBLIC', async (label, state) => {
			mockFetchActorListing.mockResolvedValue(state);

			const stdout = await runInfo({ isPublic: true });

			expect(stdout).toContain(`Actor is PUBLIC | ${label}`);
		});

		it('prints PUBLIC alone when the listing cannot be read', async () => {
			mockFetchActorListing.mockResolvedValue(null);

			const stdout = await runInfo({ isPublic: true });

			expect(mockFetchActorListing).toHaveBeenCalledWith('actorId');
			const line = stdout.split('\n').find((it) => it.includes('Actor is'));
			expect(line).toBe('Actor is PUBLIC');
		});

		it('never looks up the listing of a private Actor', async () => {
			mockFetchActorListing.mockResolvedValue(listing);

			const stdout = await runInfo({ isPublic: false });

			expect(mockFetchActorListing).not.toHaveBeenCalled();
			const line = stdout.split('\n').find((it) => it.includes('Actor is'));
			expect(line).toBe('Actor is PRIVATE');
		});

		it('carries no listing in --json', async () => {
			mockFetchActorListing.mockResolvedValue(listing);

			mockGetLoggedClientOrThrow.mockResolvedValue(
				fakeClient({
					taggedBuilds: { latest: { buildId: 'b0', buildNumber: '0.0.32' } },
					actorOverrides: { isPublic: true },
				}),
			);

			await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_json: true });

			expect(mockFetchActorListing).not.toHaveBeenCalled();
			expect(JSON.parse(logMessages.log.join('\n'))).not.toHaveProperty('listing');
		});
	});
});
