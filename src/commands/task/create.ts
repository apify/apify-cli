import process from 'node:process';

import type { ApifyApiError } from 'apify-client';
import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { resolveActorContext } from '../../lib/commands/resolve-actor-context.js';
import { getInputOverride } from '../../lib/commands/resolve-input.js';
import { getTaskFullName, getTaskSettingsFromFlags, TaskSettingsFlags } from '../../lib/commands/tasks.js';
import { CommandExitCodes, LOCAL_CONFIG_PATH } from '../../lib/consts.js';
import { error, success } from '../../lib/outputs.js';
import { getLoggedClientOrThrow, printJsonToStdout } from '../../lib/utils.js';

export class TaskCreateCommand extends ApifyCommand<typeof TaskCreateCommand> {
	static override name = 'create' as const;

	static override enableProfileFlag = true;

	static override description =
		'Creates a task for an Actor, with saved input and run options.\n' +
		'You can also set up the public task page here, so the task can be published with "apify task publish" ' +
		'(it needs --title, --description, --input-schema-fields and --dataset-view). ' +
		'Setting up the public task page requires write access to the Actor.';

	static override examples = [
		{
			description: 'Create a task for an Actor.',
			command: 'apify task create my-task --actor apify/hello-world',
		},
		{
			description: 'Create a task with saved input and more memory.',
			command: `apify task create my-task --actor my-username/my-actor --input '{"url":"https://example.com"}' --memory 2048`,
		},
		{
			description: 'Create a task that is ready to be published.',
			command:
				'apify task create my-task --actor my-username/my-actor --input-file input.json --title "My task" ' +
				'--description "Scrapes example.com" --input-schema-fields url --dataset-view overview',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-create';

	static override args = {
		taskName: Args.string({
			required: true,
			description: 'Name of the new task (e.g. "my-task").',
		}),
	};

	static override flags = {
		actor: Flags.string({
			description:
				'Name or ID of the Actor the task runs (e.g. "my-actor", "apify/hello-world" or "E2jjCZBezvAZnX8Rb"). ' +
				`If not provided, the command uses the remote Actor specified in the '${LOCAL_CONFIG_PATH}' file.`,
		}),
		...TaskSettingsFlags,
	};

	static override enableJsonFlag = true;

	async run() {
		const { taskName } = this.args;
		const { actor, input, inputFile, json } = this.flags;

		const client = await getLoggedClientOrThrow();

		const actorContext = await resolveActorContext({ providedActorNameOrId: actor, client });

		if (!actorContext.valid) {
			error({ message: `${actorContext.reason}.` });
			process.exitCode = CommandExitCodes.NotFound;
			return;
		}

		const inputOverride = await getInputOverride(process.cwd(), input, inputFile);

		if (inputOverride === false) {
			return;
		}

		try {
			const task = await client.tasks().create({
				actId: actorContext.id,
				name: taskName,
				...getTaskSettingsFromFlags(this.flags),
				...(inputOverride && { input: inputOverride.input }),
			});

			if (json) {
				printJsonToStdout(task);
				return;
			}

			success({
				message: `Task ${chalk.yellow(getTaskFullName(task))} (${chalk.gray(task.id)}) was created for Actor ${chalk.yellow(actorContext.userFriendlyId)}.`,
				stdout: true,
			});
		} catch (err) {
			const casted = err as ApifyApiError;

			error({ message: `Failed to create task ${chalk.yellow(taskName)}\n  ${casted.message || casted}` });
			process.exitCode = CommandExitCodes.RunFailed;
		}
	}
}
