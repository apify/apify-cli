import process from 'node:process';

import type { ApifyApiError } from 'apify-client';
import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { YesFlag } from '../../lib/command-framework/flags.js';
import { getTaskFullName, resolveTaskOrReportMissing } from '../../lib/commands/tasks.js';
import { CommandExitCodes } from '../../lib/consts.js';
import { useYesNoConfirm } from '../../lib/hooks/user-confirmations/useYesNoConfirm.js';
import { error, info, success } from '../../lib/outputs.js';
import { getLoggedClientOrThrow } from '../../lib/utils.js';

export class TaskRmCommand extends ApifyCommand<typeof TaskRmCommand> {
	static override name = 'rm' as const;

	static override enableProfileFlag = true;

	static override description = 'Permanently removes a task from your account.';

	static override interactive = true;

	static override interactiveNote =
		'Prompts for confirmation before deleting. Pass --yes to confirm without prompting.';

	static override examples = [
		{
			description: 'Delete a task (prompts for confirmation).',
			command: 'apify task rm my-task',
		},
		{
			description: 'Delete a task without prompting.',
			command: 'apify task rm username/my-task --yes',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-rm';

	static override args = {
		taskId: Args.string({
			required: true,
			description: 'Name or ID of the task to delete (e.g. "my-task" or "username/my-task").',
		}),
	};

	static override flags = {
		...YesFlag(),
	};

	async run() {
		const { taskId } = this.args;
		const { yes } = this.flags;

		const client = await getLoggedClientOrThrow();

		const task = await resolveTaskOrReportMissing(client, taskId);

		if (!task) {
			return;
		}

		const fullName = getTaskFullName(task);

		const confirmedDelete = await useYesNoConfirm({
			message: `Are you sure you want to delete task "${fullName}"?`,
			preAnswered: yes || undefined,
		});

		if (!confirmedDelete) {
			info({ message: `Deletion of task "${fullName}" was canceled.` });
			return;
		}

		try {
			await client.task(task.id).delete();

			success({ message: `Task ${chalk.yellow(fullName)} was deleted.`, stdout: true });
		} catch (err) {
			const casted = err as ApifyApiError;

			error({ message: `Failed to delete task ${chalk.yellow(fullName)}\n  ${casted.message || casted}` });
			process.exitCode = CommandExitCodes.RunFailed;
		}
	}
}
