import type { ApifyClient } from 'apify-client';

import { ActorsInfoCommand } from '../../../src/commands/actors/info.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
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
	pricingInfos,
}: {
	pricingInfos?: object[];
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
				pricingInfos,
				stats: {},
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

const tiers = (free: number, gold: number) => ({
	FREE: { tieredEventPriceUsd: free },
	GOLD: { tieredEventPriceUsd: gold },
});

const payPerEvent = (startedAt: string, actorChargeEvents: object) => ({
	pricingModel: 'PAY_PER_EVENT',
	startedAt,
	pricingPerEvent: { actorChargeEvents },
});

const currentPricing = payPerEvent('2020-01-01T00:00:00.000Z', {
	place: { eventTitle: 'Scraped place', eventTieredPricingUsd: tiers(0.004, 0.0015) },
	start: { eventTitle: 'Actor start', eventPriceUsd: 0.05 },
});

const scheduledPricing = payPerEvent('2999-01-01T00:00:00.000Z', {
	place: { eventTitle: 'Scheduled place', eventPriceUsd: 9 },
});

describe('apify actors info pricing', () => {
	const run = async ({ tier, json, pricingInfos }: { tier?: string; json?: boolean; pricingInfos: object[] }) => {
		mockGetCurrentUserInfo.mockResolvedValue({
			id: 'userId',
			username: 'someone-else',
			email: 'caller@example.com',
			proxy: { password: 'proxy-secret' },
			plan: tier ? { tier } : undefined,
		});
		mockGetLoggedClientOrThrow.mockResolvedValue(fakeClient({ taggedBuilds: {}, pricingInfos }));

		await testRunCommand(ActorsInfoCommand, { args_actorId: 'someone-else/some-actor', flags_json: json });

		expect(logMessages.error).toEqual([]);
		return logMessages.log.join('\n');
	};

	it.each([
		{ tier: 'FREE', price: '$0.004 (FREE tier)' },
		{ tier: 'GOLD', price: '$0.0015 (GOLD tier)' },
		{ tier: 'PLATINUM', price: '$0.004 (FREE tier)' },
		{ tier: undefined, price: '$0.004 (FREE tier)' },
	])("prints the price for a $tier caller, from the record that's in effect", async ({ tier, price }) => {
		const output = await run({ tier, pricingInfos: [currentPricing, scheduledPricing] });

		expect(output).toContain(price);
		expect(output).toContain('$0.05');
		expect(output).not.toContain('Scheduled place');
	});

	it("adds the caller's price to --json and leaves the history and account data alone", async () => {
		const output = await run({ tier: 'GOLD', json: true, pricingInfos: [currentPricing, scheduledPricing] });
		const { currentPricingInfo, pricingInfos } = JSON.parse(output);

		expect(currentPricingInfo.userTier).toBe('GOLD');
		expect(currentPricingInfo.pricingPerEvent.actorChargeEvents.place).toMatchObject({
			eventPriceUsd: 0.0015,
			eventPriceTier: 'GOLD',
		});
		expect(currentPricingInfo.pricingPerEvent.actorChargeEvents.start).not.toHaveProperty('eventPriceTier');
		expect(pricingInfos).toEqual([currentPricing, scheduledPricing]);
		expect(output).not.toContain('proxy-secret');
		expect(output).not.toContain('caller@example.com');
	});

	it("prints the caller's tiered price per 1,000 results", async () => {
		const output = await run({
			tier: 'GOLD',
			pricingInfos: [
				{
					pricingModel: 'PRICE_PER_DATASET_ITEM',
					startedAt: '2020-01-01T00:00:00.000Z',
					tieredPricing: { FREE: { tieredPricePerUnitUsd: 0.004 }, GOLD: { tieredPricePerUnitUsd: 0.002 } },
				},
			],
		});

		expect(output).toContain('$2.00 / 1,000 results (GOLD tier)');
	});

	it('prints N/A when a per-result record carries no price', async () => {
		const output = await run({
			tier: 'FREE',
			pricingInfos: [{ pricingModel: 'PRICE_PER_DATASET_ITEM', startedAt: '2020-01-01T00:00:00.000Z' }],
		});

		expect(output).toContain('N/A');
		expect(output).not.toContain('NaN');
	});

	it('reports pay for usage and no currentPricingInfo when no record has started', async () => {
		const output = await run({ tier: 'FREE', json: true, pricingInfos: [scheduledPricing] });

		expect(JSON.parse(output)).not.toHaveProperty('currentPricingInfo');
	});
});
