import { getEffectivePricingInfo, resolvePricingForTier } from '../../../src/lib/actor-pricing.js';

const startedAt = '2020-01-01T00:00:00.000Z';

describe('getEffectivePricingInfo()', () => {
	it('returns the newest record that has started, whatever the order', () => {
		const records = [
			{ startedAt: '2999-01-01T00:00:00.000Z' },
			{ startedAt: '2021-01-01T00:00:00.000Z' },
			{ startedAt },
		];

		expect(getEffectivePricingInfo(records)).toBe(records[1]);
	});
});

describe('resolvePricingForTier()', () => {
	it('takes the first listed tier when neither the caller tier nor FREE has a price', () => {
		const resolved = resolvePricingForTier(
			{
				pricingModel: 'PRICE_PER_DATASET_ITEM',
				startedAt,
				tieredPricing: { SILVER: { tieredPricePerUnitUsd: 0.002 }, GOLD: { tieredPricePerUnitUsd: 0.001 } },
			},
			'BRONZE',
		);

		expect(resolved).toMatchObject({ userTier: 'BRONZE', pricePerUnitUsd: 0.002, pricePerUnitTier: 'SILVER' });
	});

	it('keeps a price of 0 and does not modify the input', () => {
		const info = {
			pricingModel: 'PAY_PER_EVENT',
			startedAt,
			pricingPerEvent: {
				actorChargeEvents: { a: { eventTitle: 'A', eventTieredPricingUsd: { FREE: { tieredEventPriceUsd: 0 } } } },
			},
		};
		const original = structuredClone(info);

		const resolved = resolvePricingForTier(info, 'FREE');

		expect(resolved.pricingPerEvent?.actorChargeEvents?.a.eventPriceUsd).toBe(0);
		expect(info).toEqual(original);
	});

	it('leaves an event with an empty tier map without a price', () => {
		const resolved = resolvePricingForTier(
			{
				pricingModel: 'PAY_PER_EVENT',
				startedAt,
				pricingPerEvent: { actorChargeEvents: { a: { eventTitle: 'A', eventTieredPricingUsd: {} } } },
			},
			'FREE',
		);

		expect(resolved.pricingPerEvent?.actorChargeEvents?.a).not.toHaveProperty('eventPriceUsd');
	});
});
