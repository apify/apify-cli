/** The pricing record in effect now; the API returns past and scheduled records together. */
export function getEffectivePricingInfo<T extends { startedAt: Date | string }>(
	pricingInfos: T[] | undefined,
	now = Date.now(),
): T | undefined {
	let effective: { info: T; startedAt: number } | undefined;

	for (const info of pricingInfos ?? []) {
		const startedAt = new Date(info.startedAt).getTime();

		if (Number.isNaN(startedAt) || startedAt > now) {
			continue;
		}

		if (!effective || startedAt > effective.startedAt) {
			effective = { info, startedAt };
		}
	}

	return effective?.info;
}

export interface ChargeEvent {
	eventTitle: string;
	eventPriceUsd?: number;
	eventTieredPricingUsd?: Record<string, { tieredEventPriceUsd: number }>;
	/** Set when `eventPriceUsd` was taken from `eventTieredPricingUsd`. */
	eventPriceTier?: string;
}

// apify-client's pricing types predate tiered pricing, so the shape is declared here.
export interface PricingInfo {
	pricingModel: string;
	startedAt: Date | string;
	pricePerUnitUsd?: number;
	tieredPricing?: Record<string, { tieredPricePerUnitUsd: number }>;
	/** Set when `pricePerUnitUsd` was taken from `tieredPricing`. */
	pricePerUnitTier?: string;
	trialMinutes?: number;
	pricingPerEvent?: { actorChargeEvents?: Record<string, ChargeEvent> };
	userTier?: string;
}

// The platform doesn't document what an account pays when its tier has no price, so assume the FREE one.
function pickTier<T>(prices: Record<string, T> | undefined, userTier: string | undefined) {
	const tiers = Object.keys(prices ?? {});

	if (!tiers.length) {
		return undefined;
	}

	const tier = [userTier, 'FREE'].find((candidate) => candidate && tiers.includes(candidate)) ?? tiers[0];

	return { tier, price: prices![tier] };
}

/** Copy of a pricing record with the prices the given tier pays filled in next to the tier maps. */
export function resolvePricingForTier(info: PricingInfo, userTier: string | undefined): PricingInfo {
	const resolved: PricingInfo = { ...info, userTier };

	const unit = pickTier(info.tieredPricing, userTier);

	if (unit) {
		resolved.pricePerUnitUsd = unit.price.tieredPricePerUnitUsd;
		resolved.pricePerUnitTier = unit.tier;
	}

	const events = info.pricingPerEvent?.actorChargeEvents;

	if (events) {
		resolved.pricingPerEvent = {
			...info.pricingPerEvent,
			actorChargeEvents: Object.fromEntries(
				Object.entries(events).map(([name, event]) => {
					const picked = pickTier(event.eventTieredPricingUsd, userTier);

					if (!picked) {
						return [name, event];
					}

					return [name, { ...event, eventPriceUsd: picked.price.tieredEventPriceUsd, eventPriceTier: picked.tier }];
				}),
			),
		};
	}

	return resolved;
}
