import process from 'node:process';

import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { CommandExitCodes } from '../../lib/consts.js';
import type { EnvVarComparisonStatus } from '../../lib/env-vars/diff.js';
import { compareEnvVars } from '../../lib/env-vars/diff.js';
import { failOnMalformedLines, readDotEnv } from '../../lib/env-vars/dotenv.js';
import { envFail } from '../../lib/env-vars/errors.js';
import { envTargetFlags } from '../../lib/env-vars/flags.js';
import { describeTarget, skipInvalidDotEnvNames, targetJson } from '../../lib/env-vars/output.js';
import { listPlatformEnvVars } from '../../lib/env-vars/platform.js';
import { resolveEnvTarget } from '../../lib/env-vars/target.js';
import { simpleLog, success } from '../../lib/outputs.js';
import { printJsonToStdout } from '../../lib/utils.js';

// apify env push skips a key with an empty value, so a push doesn't clear its difference.
const EMPTY_IN_DOT_ENV_NOTE = ' (empty in .env, apify env push skips it)';

export class EnvDiffCommand extends ApifyCommand<typeof EnvDiffCommand> {
	static override name = 'diff' as const;

	static override description =
		"Compares .env with the env vars of an Actor version. Exits with 0 when they're in sync and with 2 on any difference, so it fits pre-commit hooks and CI. Any other exit code is an error. Secrets are compared by name only. Values are never printed.";

	static override examples = [
		{
			description: 'Check that .env and the Actor in the current directory are in sync.',
			command: 'apify env diff',
		},
		{
			description: 'Compare the .env of one Actor in a monorepo with its version 1.0.',
			command: 'apify env diff --dir actors/scraper --version 1.0',
		},
		{
			description: 'List the differences as JSON, for example in a CI job.',
			command: 'apify env diff --json',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-env-diff';

	static override enableJsonFlag = true;

	static override enableProfileFlag = true;

	static override args = {
		// Catches arguments, so the command can refuse them.
		extra: Args.string({
			catchAll: true,
			hidden: true,
		}),
	};

	static override flags = {
		...envTargetFlags,
	};

	async run() {
		if (this.args.extra !== undefined) {
			envFail(
				'apify env diff takes no arguments and compares all of .env, so nothing was compared. To pick the Actor, the version, or the folder, pass --actor, --version, or --dir.',
			);
		}

		const target = await resolveEnvTarget(this.flags);
		const dotEnv = readDotEnv(target.actorDir);

		if (!dotEnv.exists) {
			envFail(
				`No .env file in ${target.actorDir}. Create one with a NAME=value line per variable, or run apify env pull to start from the platform values.`,
			);
		}

		failOnMalformedLines(dotEnv, 'compare');

		const comparison = compareEnvVars(dotEnv.vars, skipInvalidDotEnvNames(await listPlatformEnvVars(target)));
		const namesWith = (status: EnvVarComparisonStatus) =>
			comparison.filter((entry) => entry.status === status).map(({ name }) => name);

		const onlyInDotEnv = namesWith('onlyLocal');
		const onlyOnPlatform = namesWith('onlyPlatform');
		const valuesDiffer = namesWith('differs');
		const inSync = !onlyInDotEnv.length && !onlyOnPlatform.length && !valuesDiffer.length;

		if (!inSync) process.exitCode = CommandExitCodes.EnvDiffFound;

		if (this.flags.json) {
			printJsonToStdout({
				ok: true,
				operation: 'env.diff',
				...targetJson(target),
				inSync,
				onlyInDotEnv,
				onlyOnPlatform,
				valuesDiffer,
			});
			return;
		}

		if (inSync) {
			// A secret's value can't be read, so for a secret "in sync" only means that .env has its key.
			const secretsNote = comparison.some(({ status }) => status === 'secret')
				? ' (secrets compared by name only)'
				: '';
			success({ message: `.env and ${describeTarget(target)} are in sync${secretsNote}.`, stdout: true });
			return;
		}

		const emptyInDotEnv = new Set(comparison.filter(({ localEmpty }) => localEmpty).map(({ name }) => name));

		const sections = [
			{ title: 'Only in .env:', names: onlyInDotEnv, mark: chalk.green('+') },
			{ title: 'Only on the platform:', names: onlyOnPlatform, mark: chalk.red('-') },
			{ title: 'Different values:', names: valuesDiffer, mark: chalk.yellow('~') },
		]
			.filter(({ names }) => names.length)
			.flatMap(({ title, names, mark }) => [
				`  ${title}`,
				...names.map((name) => `    ${mark} ${name}${emptyInDotEnv.has(name) ? EMPTY_IN_DOT_ENV_NOTE : ''}`),
			]);

		simpleLog({ message: [`.env and ${describeTarget(target)} differ:`, ...sections].join('\n'), stdout: true });
	}
}
