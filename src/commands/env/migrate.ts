import { resolve } from 'node:path';
import process from 'node:process';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Flags, YesFlag } from '../../lib/command-framework/flags.js';
import { CommandExitCodes } from '../../lib/consts.js';
import { describeMalformedLines } from '../../lib/env-vars/dotenv.js';
import { envFail } from '../../lib/env-vars/errors.js';
import { envTargetFlags } from '../../lib/env-vars/flags.js';
import {
	applyEnvMigration,
	planEnvMigration,
	readActorJsonDocument,
	readEnvMigrationSource,
} from '../../lib/env-vars/migrate.js';
import { assertDirectory } from '../../lib/env-vars/target.js';
import { useYesNoConfirm } from '../../lib/hooks/user-confirmations/useYesNoConfirm.js';
import { info, simpleLog, warning } from '../../lib/outputs.js';

export class EnvMigrateCommand extends ApifyCommand<typeof EnvMigrateCommand> {
	static override name = 'migrate' as const;

	static override description =
		'Moves "environmentVariables" from .actor/actor.json into .env, resolving "@secret" references from the local secrets store. Keys already in .env keep their value. Then removes the block from actor.json.';

	static override examples = [
		{
			description: 'Move the env vars of the Actor in the current directory to its .env file.',
			command: 'apify env migrate',
		},
		{
			description: 'Migrate one Actor in a monorepo without a prompt, writing missing secrets as empty keys.',
			command: 'apify env migrate --dir actors/scraper --allow-missing-secrets --yes',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-env-migrate';

	static override interactive = true;

	static override interactiveNote = 'Shows what moves and asks before it changes files. Pass --yes to skip the prompt.';

	static override flags = {
		dir: envTargetFlags.dir,
		'allow-missing-secrets': Flags.boolean({
			description:
				"Write the keys of secrets that aren't in ~/.apify/secrets.json with an empty value instead of stopping.",
			default: false,
		}),
		...YesFlag(),
	};

	async run() {
		const { yes, allowMissingSecrets } = this.flags;

		const actorDir = resolve(process.cwd(), this.flags.dir ?? '.');
		assertDirectory(actorDir);

		const { config } = readActorJsonDocument(actorDir);
		if (!Object.hasOwn(config, 'environmentVariables')) {
			info({ message: 'Nothing to migrate: .actor/actor.json has no "environmentVariables".' });
			return;
		}

		const { environmentVariables } = config;
		if (!environmentVariables || typeof environmentVariables !== 'object' || Array.isArray(environmentVariables)) {
			envFail(
				`"environmentVariables" in .actor/actor.json isn't an object. Fix it or remove it, then run the command again.`,
				CommandExitCodes.InvalidActorJson,
			);
		}

		const source = readEnvMigrationSource(actorDir, environmentVariables as Record<string, unknown>, {
			allowMissingSecrets,
		});
		const malformedLinesWarning = describeMalformedLines(source.dotEnv);
		if (malformedLinesWarning) warning({ message: `${malformedLinesWarning} They stay in .env unchanged.` });

		const plan = await planEnvMigration(actorDir, source);

		simpleLog({ message: plan.description, stdout: true });

		if (plan.writtenEmpty.length) {
			warning({
				message: `These secrets aren't in the local secrets store, so their keys are written empty: ${plan.writtenEmpty.join(', ')}. Fill them in .env.`,
			});
		}

		const confirmed = await useYesNoConfirm({
			message: 'Migrate these variables?',
			default: false,
			preAnswered: yes || undefined,
			errorMessageForStdin: 'apify env migrate asks before it changes files. To migrate without a prompt, pass --yes.',
		});

		if (!confirmed) {
			info({ message: 'Nothing was changed.' });
			return;
		}

		await applyEnvMigration(actorDir, plan, { stdout: true });
	}
}
