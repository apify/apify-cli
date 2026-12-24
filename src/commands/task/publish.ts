import process from 'node:process';

import type { ApifyApiError } from 'apify-client';
import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { resolveTaskOrReportMissing } from '../../lib/commands/tasks.js';
import { CommandExitCodes } from '../../lib/consts.js';
import { error, success } from '../../lib/outputs.js';
import { getLoggedClientOrThrow } from '../../lib/utils.js';

export class TaskPublishCommand extends ApifyCommand<typeof TaskPublishCommand> {
	static override name = 'publish' as const;

	static override enableProfileFlag = true;

	static override description =
		'Publishes the task on its public landing page.\n' +
		'The task must belong to a public Actor and have a title, a description, and its public page set up. ' +
		'Set them with "apify task update" (--input-schema-fields and --dataset-view) or on the task Publication tab in Apify Console. ' +
		'Requires write access to the task and to its Actor.';

	static override examples = [
		{
			description: 'Publish a task by name.',
			command: 'apify task publish my-task',
		},
		{
			description: 'Publish a task by full name.',
			command: 'apify task publish username/my-task',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-publish';

	static override args = {
		taskId: Args.string({
			required: true,
			description: 'Name or ID of the task to publish. For example, "my-task" or "username/my-task".',
		}),
	};

	async run() {
		const apifyClient = await getLoggedClientOrThrow();

		const task = await resolveTaskOrReportMissing(apifyClient, this.args.taskId);

		if (!task) {
			return;
		}

		try {
			await apifyClient.task(task.id).publish();

			success({
				message: `Task ${chalk.yellow(task.name)} has been published.`,
				stdout: true,
			});
		} catch (err) {
			const casted = err as ApifyApiError;

			error({
				message: `Failed to publish task ${chalk.yellow(task.name)}\n  ${casted.message || casted}`,
			});
			process.exitCode = CommandExitCodes.RunFailed;
		}
	}
}
