import type {
	ActorResource,
	ActorChargeEvent,
	TaggedBuildInfo,
	ApifyApiError,
	ApifyClient,
	Build,
	UserPrivateInfo,
} from 'apify-client';
import chalk from 'chalk';

import { fetchActorListing, getActorListingLabel } from '../../lib/actor-listing.js';
import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { resolveActorContext } from '../../lib/commands/resolve-actor-context.js';
import { CompactMode, ResponsiveTable } from '../../lib/commands/responsive-table.js';
import { error, simpleLog } from '../../lib/outputs.js';
import { DurationFormatter, getLoggedClientOrThrow, printJsonToStdout, TimestampFormatter } from '../../lib/utils.js';

interface HydratedActorInfo extends Omit<ActorResource, 'taggedBuilds'> {
	taggedBuilds?: Record<string, TaggedBuildInfo & { build?: Build }>;
	actorMaker?: UserPrivateInfo;
}

// apify-client's ActorChargeEvent declares eventPriceUsd as required and is missing
// eventTieredPricingUsd. Tiered pay-per-event pricing shipped on the platform after the SDK type
// was last updated; remodel locally until upstream catches up: https://github.com/apify/apify-client-js
type ChargeEventShape = Omit<ActorChargeEvent, 'eventPriceUsd'> & {
	eventPriceUsd?: number;
	eventTieredPricingUsd?: Record<string, { tieredEventPriceUsd: number }>;
};

// Event prices are routinely sub-cent (e.g. $0.005, $0.00079) so plain toFixed(2) rounds them to
// "$0.00" and hides the real cost. Use 2 decimals at >= $0.01, otherwise 2 significant figures.
function formatEventPrice(price: number): string {
	if (price === 0) return '$0.00';
	if (price >= 0.01) return `$${price.toFixed(2)}`;
	return `$${Number(price.toPrecision(2))}`;
}

async function getDefaultBuild(client: ApifyClient, actorId: string, fallback?: Build) {
	try {
		const build = await client.actor(actorId).defaultBuild();
		return (await build.get()) ?? fallback;
	} catch (err) {
		if ((err as ApifyApiError).statusCode === 404) {
			return fallback;
		}

		throw err;
	}
}

const eventTitleColumn = '\u200b';
const eventPriceUsdColumn = '\u200b\u200b';

const payPerEventTable = new ResponsiveTable({
	allColumns: [eventTitleColumn, eventPriceUsdColumn],
	mandatoryColumns: [eventTitleColumn, eventPriceUsdColumn],
	columnAlignments: {
		[eventTitleColumn]: 'left',
		[eventPriceUsdColumn]: 'right',
	},
});

export class ActorsInfoCommand extends ApifyCommand<typeof ActorsInfoCommand> {
	static override name = 'info' as const;

	static override enableProfileFlag = true;

	static override description = 'Get information about an Actor.';

	static override examples = [
		{
			description: 'Print summary information about an Actor.',
			command: 'apify actors info apify/hello-world',
		},
		{
			description: 'Print the Actor README only.',
			command: 'apify actors info apify/hello-world --readme',
		},
		{
			description: 'Print the Actor input schema as JSON.',
			command: 'apify actors info apify/hello-world --input',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-actors-info';

	static override flags = {
		readme: Flags.boolean({
			description: 'Return the Actor README.',
			exclusive: ['input'],
		}),
		input: Flags.boolean({
			description: 'Return the Actor input schema.',
			exclusive: ['readme'],
		}),
	};

	static override args = {
		actorId: Args.string({
			description: 'The ID of the Actor to return information about.',
			required: true,
		}),
	};

	static override enableJsonFlag = true;

	async run() {
		const { actorId } = this.args;
		const { readme, input, json } = this.flags;

		const client = await getLoggedClientOrThrow();
		const ctx = await resolveActorContext({ providedActorNameOrId: actorId, client });

		if (!ctx.valid) {
			error({
				message: `${ctx.reason}.`,
				stdout: true,
			});

			return;
		}

		const actorInfo = (await client.actor(ctx.id).get())! as HydratedActorInfo;
		const actorMaker = await client.user(actorInfo.userId).get();

		actorInfo.actorMaker = actorMaker;

		// Hydrate builds
		for (const taggedBuild of Object.values(actorInfo.taggedBuilds ?? {})) {
			if (!taggedBuild.buildId) {
				continue;
			}

			const buildData = await client.build(taggedBuild.buildId).get();

			taggedBuild.build = buildData;
		}

		if (json) {
			printJsonToStdout(actorInfo);
			return;
		}

		if (readme || input) {
			const build = await getDefaultBuild(client, ctx.id, actorInfo.taggedBuilds?.latest?.build);

			if (readme) {
				if (!build?.readme) {
					error({
						message: 'No README found for this Actor.',
						stdout: true,
					});

					return;
				}

				simpleLog({ message: build.readme, stdout: true });
				return;
			}

			if (!build?.inputSchema) {
				error({
					message: 'No input schema found for this Actor.',
					stdout: true,
				});

				return;
			}

			simpleLog({ message: build.inputSchema, stdout: true });
			return;
		}

		const message = [
			`Information about Actor ${chalk.yellow(`${actorInfo.username}/${actorInfo.name}`)} (${chalk.gray(actorInfo.id)})`,
			'',
		];

		if (actorInfo.title) {
			message.push(`${chalk.yellow('Title:')} ${chalk.bold(actorInfo.title)}`);
		}

		if (actorInfo.description) {
			message.push(`${chalk.yellow('Description:')} ${actorInfo.description}`);
		}

		message.push(
			`${chalk.yellow('Created at:')} ${chalk.cyan(TimestampFormatter.display(actorInfo.createdAt))} ${chalk.gray('|')} ${chalk.yellow('Updated at:')} ${chalk.cyan(
				TimestampFormatter.display(actorInfo.modifiedAt),
			)}`,
		);

		if (actorInfo.actorMaker) {
			message.push(
				'',
				`${chalk.yellow('Made by:')} ${chalk.cyan(actorInfo.actorMaker.profile?.name ?? actorInfo.actorMaker.username)}`,
			);

			// Missing types who?
			if (Reflect.get(actorInfo, 'isCritical')) {
				message[message.length - 1] += ` ${chalk.bgGray('Maintained by Apify')}`;
			}
		}

		if (actorInfo.isPublic) {
			// Only an account that may write the Actor can read its listing; for anyone else it stays unknown.
			const listing = await fetchActorListing(ctx.id);
			const listingLabel = listing ? ` ${chalk.gray('|')} ${chalk.cyan(getActorListingLabel(listing))}` : '';

			message.push('', `${chalk.yellow('Actor is')} ${chalk.green('PUBLIC')}${listingLabel}`);
		} else {
			message.push('', `${chalk.yellow('Actor is')} ${chalk.cyan('PRIVATE')}`);
		}

		if (actorInfo.isDeprecated) {
			message.push('', `${chalk.yellow('Actor is')} ${chalk.red('DEPRECATED')}`);
		}

		// Pricing info
		const pricingInfo = actorInfo.pricingInfos;

		if (pricingInfo?.length) {
			// We only print the latest pricing info
			const latestPricingInfo = pricingInfo.at(-1)!;

			switch (latestPricingInfo.pricingModel) {
				case 'FLAT_PRICE_PER_MONTH': {
					message.push(
						`${chalk.yellow('Pricing information:')} ${chalk.bgGray(`$${latestPricingInfo.pricePerUnitUsd}/month + usage`)}`,
					);

					if (latestPricingInfo.trialMinutes) {
						const minutesToMs = latestPricingInfo.trialMinutes * 60 * 1000;
						const duration = DurationFormatter.format(minutesToMs);

						message.push(`     ${chalk.yellow('Trial duration:')} ${chalk.bold(duration)}`);
					}

					break;
				}
				case 'PRICE_PER_DATASET_ITEM': {
					const pricePerOneKItems = (latestPricingInfo.pricePerUnitUsd ?? 0) * 1000;

					message.push(
						`${chalk.yellow('Pricing information:')} ${chalk.bgGray(`$${pricePerOneKItems.toFixed(2)} / 1,000 results`)}`,
					);

					break;
				}
				case 'PAY_PER_EVENT': {
					message.push(`${chalk.yellow('Pricing information:')} ${chalk.bgGray('Pay per event')}`);

					const events = Object.values(latestPricingInfo.pricingPerEvent?.actorChargeEvents ?? {});

					for (const eventInfo of events as ChargeEventShape[]) {
						const flat = eventInfo.eventPriceUsd;
						const tiered = eventInfo.eventTieredPricingUsd;
						let priceLabel: string;
						if (typeof flat === 'number') {
							priceLabel = formatEventPrice(flat);
						} else if (tiered && Object.keys(tiered).length > 0) {
							const minPrice = Math.min(...Object.values(tiered).map((t) => t.tieredEventPriceUsd));
							priceLabel = `from ${formatEventPrice(minPrice)} (tiered)`;
						} else {
							priceLabel = 'N/A';
						}
						payPerEventTable.pushRow({
							[eventTitleColumn]: eventInfo.eventTitle,
							[eventPriceUsdColumn]: chalk.bold(priceLabel),
						});
					}

					const rendered = payPerEventTable.render(CompactMode.VeryCompact);
					const split = rendered.split('\n');

					// Remove the second line
					split.splice(1, 1);

					message.push(split.join('\n'));

					break;
				}

				case 'FREE': {
					message.push(`${chalk.yellow('Pricing information:')} ${chalk.bgGray('Pay for usage')}`);
					break;
				}

				default: {
					// Runtime fallback for pricing models the SDK union doesn't know about yet.
					const unknownModel = (latestPricingInfo as { pricingModel: string }).pricingModel;
					message.push(
						`${chalk.yellow('Pricing information:')} ${chalk.bgGray(`Unknown pricing model (${chalk.yellow(unknownModel)})`)}`,
					);
				}
			}
		} else {
			message.push(`${chalk.yellow('Pricing information:')} ${chalk.bgGray('Pay for usage')}`);
		}

		// TODO: do we care about this information?
		if (actorInfo.seoTitle || actorInfo.seoDescription) {
			message.push('', chalk.yellow('SEO information:'));

			if (actorInfo.seoTitle) {
				message.push(`  ${chalk.yellow('Title:')} ${actorInfo.seoTitle}`);
			}

			if (actorInfo.seoDescription) {
				message.push(`  ${chalk.yellow('Description:')} ${actorInfo.seoDescription}`);
			}
		}

		// Usage stats. The actor GET response already carries `stats`, so this mirrors the
		// popularity numbers `apify actors search` surfaces without an extra API call.
		const { stats } = actorInfo;

		message.push(
			'',
			chalk.yellow('Actor stats:'),
			`  ${chalk.yellow('Total users:')} ${chalk.cyan(`${stats.totalUsers}`)}`,
			`  ${chalk.yellow('Users (30d):')} ${chalk.cyan(`${stats.totalUsers30Days}`)}`,
			`  ${chalk.yellow('Total runs:')} ${chalk.cyan(`${stats.totalRuns}`)}`,
		);

		if (actorInfo.taggedBuilds) {
			message.push('', chalk.yellow('Builds:'));

			// Handle latest first
			const latestBuild = actorInfo.taggedBuilds.latest;

			if (latestBuild) {
				message.push(
					`  ${chalk.yellow('-')} ${chalk.cyan(latestBuild.buildNumber)} ${chalk.gray('/')} ${chalk.yellow('latest')}`,
				);
			}

			for (const [buildTag, build] of Object.entries(actorInfo.taggedBuilds)) {
				if (buildTag === 'latest') {
					continue;
				}

				message.push(
					`  ${chalk.yellow('-')} ${chalk.cyan(build.buildNumber)} ${chalk.gray('/')} ${chalk.yellow(buildTag)}`,
				);
			}
		}

		simpleLog({ message: message.join('\n'), stdout: true });
	}
}
