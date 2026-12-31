import process from 'node:process';

import chalk from 'chalk';
import { isCI } from 'ci-info';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags, YesFlag } from '../../lib/command-framework/flags.js';
import type { EnvPushAction, EnvPushStep } from '../../lib/env-vars/diff.js';
import { compareEnvVars, envPushWrites, planEnvPush } from '../../lib/env-vars/diff.js';
import { failOnMalformedLines, readDotEnv } from '../../lib/env-vars/dotenv.js';
import { describeWriteError, envFail } from '../../lib/env-vars/errors.js';
import { envTargetFlags } from '../../lib/env-vars/flags.js';
import {
	describeTarget,
	printRebuildReminder,
	renderEnvPushPlan,
	skipInvalidDotEnvNames,
	targetJson,
} from '../../lib/env-vars/output.js';
import {
	createPlatformEnvVar,
	deletePlatformEnvVar,
	listPlatformEnvVars,
	updatePlatformEnvVar,
	validateEnvVarName,
	validateEnvVarValue,
} from '../../lib/env-vars/platform.js';
import { keepLocalCopyCurrentForPush } from '../../lib/env-vars/push-time.js';
import type { EnvTarget } from '../../lib/env-vars/target.js';
import { resolveEnvTarget } from '../../lib/env-vars/target.js';
import { useYesNoConfirm } from '../../lib/hooks/user-confirmations/useYesNoConfirm.js';
import { useStdin } from '../../lib/hooks/useStdin.js';
import { error, info, simpleLog, success } from '../../lib/outputs.js';
import { printJsonToStdout } from '../../lib/utils.js';

const YES_REQUIRED = 'apify env push asks before it changes anything. To push without a prompt, pass --yes.';

interface EnvPushChange extends EnvPushStep {
	result?: 'done' | 'failed';
	error?: string;
}

const RESULT_TEXT: Partial<Record<EnvPushAction, { done: string; failed: string }>> = {
	'add': { done: 'Added', failed: 'add' },
	'update': { done: 'Updated', failed: 'update' },
	'replace-secret': { done: 'Replaced', failed: 'replace' },
	'remove': { done: 'Deleted', failed: 'delete' },
};

async function applyStep(target: EnvTarget, step: EnvPushStep, vars: Record<string, string>) {
	const { name, isSecret } = step;

	if (step.action === 'add') await createPlatformEnvVar(target, { name, value: vars[name], isSecret });
	else if (step.action === 'remove') await deletePlatformEnvVar(target, name);
	else await updatePlatformEnvVar(target, { name, value: vars[name], isSecret });
}

export class EnvPushCommand extends ApifyCommand<typeof EnvPushCommand> {
	static override name = 'push' as const;

	static override shortDescription = 'Uploads .env to an Actor version.';

	static override description =
		"Uploads .env to an Actor version. Shows the changes and asks before it makes them. Adds and updates env vars; --prune also deletes the ones that aren't in .env. New env vars are secrets unless --plain is passed. Keys with an empty value are skipped. Rebuild the Actor before runs see the change.";

	static override examples = [
		{
			description: 'Upload .env to the Actor in the current directory. Shows the changes and asks first.',
			command: 'apify env push',
		},
		{
			description: "Upload .env without a prompt, and delete the env vars that aren't in .env.",
			command: 'apify env push --prune --yes',
		},
		{
			description: 'Upload the .env of one Actor in a monorepo, creating new env vars as plain text.',
			command: 'apify env push --dir actors/scraper --plain',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-env-push';

	static override enableJsonFlag = true;

	static override enableProfileFlag = true;

	static override interactive = true;

	static override interactiveNote =
		'Shows the changes and asks before it makes them. Pass --yes to skip the prompt. Without a terminal, or in CI, --yes is required.';

	static override args = {
		// Catches arguments, so the command can refuse them.
		extra: Args.string({
			catchAll: true,
			hidden: true,
		}),
	};

	static override flags = {
		...envTargetFlags,
		prune: Flags.boolean({
			description: "Also delete env vars on the platform that aren't in .env.",
			default: false,
		}),
		secret: Flags.boolean({
			description:
				'Create new env vars as secrets. This is the default, so the flag only says it out loud. Existing env vars keep their type.',
			required: false,
		}),
		plain: Flags.boolean({
			description: 'Create new env vars as plain text instead of secrets. Existing env vars keep their type.',
			required: false,
		}),
		...YesFlag(),
	};

	async run() {
		const { json, prune, secret, plain, yes } = this.flags;

		// Never echoed: it can be a value.
		if (this.args.extra !== undefined) {
			envFail(
				'apify env push takes no arguments and uploads all of .env, so nothing was pushed. To pick another folder, pass --dir.',
			);
		}

		if (secret === false) {
			envFail("apify env push doesn't take --no-secret. To create new env vars as plain text, pass --plain.");
		}

		if (plain === false) {
			envFail("apify env push doesn't take --no-plain. To create new env vars as secrets, pass --secret.");
		}

		if (secret && plain) {
			envFail('Pass either --secret or --plain, not both.');
		}

		// Nobody can answer the prompt without a terminal or in CI, so the command stops before any request.
		if (!yes && (isCI || !(await useStdin()).isTTY)) {
			envFail(YES_REQUIRED);
		}

		const target = await resolveEnvTarget(this.flags);
		const dotEnv = readDotEnv(target.actorDir);

		if (!dotEnv.exists) {
			envFail(
				`No .env file in ${target.actorDir}. Create one with a NAME=value line per variable, or run apify env pull to start from the platform values.`,
			);
		}

		failOnMalformedLines(dotEnv, 'push');

		if (prune && !Object.keys(dotEnv.vars).length) {
			envFail(
				'The .env file defines no variables, so --prune would delete every variable. Add variables to .env, or delete them with apify env rm.',
			);
		}

		for (const [name, value] of Object.entries(dotEnv.vars)) {
			validateEnvVarName(name);
			if (value) validateEnvVarValue(name, value);
		}

		const platform = skipInvalidDotEnvNames(await listPlatformEnvVars(target));
		const steps = planEnvPush(compareEnvVars(dotEnv.vars, platform), { prune, plain: Boolean(plain) });
		const writes = envPushWrites(steps);

		const printJson = (confirmed: boolean, changes: EnvPushChange[] = steps) => {
			if (!json) return;
			printJsonToStdout({
				ok: changes.every((change) => change.result !== 'failed'),
				operation: 'env.push',
				...targetJson(target),
				prune,
				confirmed,
				changes,
			});
		};

		if (!writes.length) {
			if (!json) simpleLog({ message: renderEnvPushPlan(target, steps), stdout: true });
			info({ message: 'Nothing to push.' });
			printJson(false);
			return;
		}

		if (!json || !yes) simpleLog({ message: renderEnvPushPlan(target, steps), stdout: !json });

		const confirmed = await useYesNoConfirm({
			message: `Push these changes to ${describeTarget(target)}?`,
			default: false,
			preAnswered: yes || undefined,
			errorMessageForStdin: YES_REQUIRED,
		});

		if (!confirmed) {
			info({ message: 'Nothing was pushed.' });
			printJson(false);
			return;
		}

		const afterWrites = await keepLocalCopyCurrentForPush(target);
		const results = new Map<string, EnvPushChange>();
		for (const step of writes) {
			const text = RESULT_TEXT[step.action]!;
			try {
				await applyStep(target, step, dotEnv.vars);
				results.set(step.name, { ...step, result: 'done' });
				simpleLog({
					message: `${chalk.green('✔')} ${text.done} ${step.name}${step.isSecret ? ' (secret)' : ''}`,
					stdout: !json,
				});
			} catch (err) {
				// A delete sends no value, so its error can't repeat one.
				const message = step.action === 'remove' ? (err as Error).message : describeWriteError(err);
				results.set(step.name, { ...step, result: 'failed', error: message });
				simpleLog({ message: `${chalk.red('✘')} Couldn't ${text.failed} ${step.name}: ${message}`, stdout: !json });
			}
		}

		const done = [...results.values()].filter((change) => change.result === 'done').length;
		if (done) await afterWrites();
		const summary = `Pushed ${done} of ${writes.length} changes.`;

		if (done === writes.length) {
			success({ message: summary, stdout: !json });
		} else {
			process.exitCode = 1;
			error({ message: summary, stdout: !json });
		}

		printJson(
			true,
			steps.map((step) => results.get(step.name) ?? step),
		);

		if (done) printRebuildReminder(target);
	}
}
