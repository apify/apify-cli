import process from 'node:process';

import type { ApifyApiError, TaskUpdateData } from 'apify-client';
import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { getInputOverride } from '../../lib/commands/resolve-input.js';
import {
	getTaskFullName,
	getTaskSettingsFromFlags,
	resolveTaskOrReportMissing,
	TaskSettingsFlags,
} from '../../lib/commands/tasks.js';
import { CommandExitCodes } from '../../lib/consts.js';
import { error, success } from '../../lib/outputs.js';
import { getLoggedClientOrThrow, printJsonToStdout } from '../../lib/utils.js';

export class TaskUpdateCommand extends ApifyCommand<typeof TaskUpdateCommand> {
	static override name = 'update' as const;

	static override enableProfileFlag = true;

	static override description =
		'Updates a task. Only the settings you pass change, the rest keep their values.\n' +
		"New input replaces the saved input, it isn't merged into it.\n" +
		'To publish the task with "apify task publish", it needs a title, a description, ' +
		'--input-schema-fields and --dataset-view. ' +
		'Changing the public task page requires write access to the Actor.';

	static override examples = [
		{
			description: 'Change the title of a task.',
			command: 'apify task update my-task --title "Nightly scrape"',
		},
		{
			description: 'Replace the saved input from a file and add memory.',
			command: 'apify task update my-task --input-file input.json --memory 4096',
		},
		{
			description: 'Set up the public task page, then publish the task.',
			command:
				'apify task update my-task --input-schema-fields startUrls,maxItems --dataset-view overview && apify task publish my-task',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-update';

	static override args = {
		taskId: Args.string({
			required: true,
			description: 'Name or ID of the task to update (e.g. "my-task" or "username/my-task").',
		}),
	};

	static override flags = {
		name: Flags.string({
			description: 'New name of the task.',
		}),
		...TaskSettingsFlags,
	};

	static override enableJsonFlag = true;

	async run() {
		const { taskId } = this.args;
		const { name, input, inputFile, json } = this.flags;

		const settings = getTaskSettingsFromFlags(this.flags);
		const hasInput = Boolean(input || inputFile);

		if (name === undefined && !hasInput && Object.keys(settings).length === 0) {
			error({ message: 'There is nothing to update. Pass at least one flag, for example --title or --input.' });
			process.exitCode = CommandExitCodes.InvalidInput;
			return;
		}

		const client = await getLoggedClientOrThrow();

		const task = await resolveTaskOrReportMissing(client, taskId);

		if (!task) {
			return;
		}

		// Only read input when it's asked for, so standard input inherited from a script can't replace the saved input.
		const inputOverride = hasInput ? await getInputOverride(process.cwd(), input, inputFile) : undefined;

		if (inputOverride === false) {
			return;
		}

		const update: TaskUpdateData = {
			...settings,
			...(name !== undefined && { name }),
			...(inputOverride && { input: inputOverride.input }),
			// The API replaces the stored options instead of merging them, so keep the ones that weren't passed.
			...(settings.options && { options: { ...task.options, ...settings.options } }),
		};

		try {
			const updatedTask = await client.task(task.id).update(update);

			if (json) {
				printJsonToStdout(updatedTask);
				return;
			}

			success({
				message: `Task ${chalk.yellow(getTaskFullName(updatedTask))} (${chalk.gray(updatedTask.id)}) was updated.`,
				stdout: true,
			});
		} catch (err) {
			const casted = err as ApifyApiError;

			error({ message: `Failed to update task ${chalk.yellow(task.name)}\n  ${casted.message || casted}` });
			process.exitCode = CommandExitCodes.RunFailed;
		}
	}
}
