import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { CompactMode, ResponsiveTable } from '../../lib/commands/responsive-table.js';
import { getTaskFullName } from '../../lib/commands/tasks.js';
import { info, simpleLog } from '../../lib/outputs.js';
import { getLoggedClientOrThrow, MultilineTimestampFormatter, printJsonToStdout } from '../../lib/utils.js';

const table = new ResponsiveTable({
	allColumns: ['Name', 'Actor', 'Runs', 'Public', 'Modified at'],
	mandatoryColumns: ['Name', 'Actor', 'Runs'],
	columnAlignments: {
		Name: 'left',
		Runs: 'right',
		Public: 'center',
	},
});

export class TaskLsCommand extends ApifyCommand<typeof TaskLsCommand> {
	static override name = 'ls' as const;

	static override enableProfileFlag = true;

	static override description = 'Prints a list of your tasks.';

	static override examples = [
		{
			description: 'List your tasks.',
			command: 'apify task ls',
		},
		{
			description: 'List your newest tasks first.',
			command: 'apify task ls --desc',
		},
		{
			description: 'List the next page of 50 tasks.',
			command: 'apify task ls --limit 50 --offset 50',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-ls';

	static override flags = {
		offset: Flags.integer({
			description: 'Number of tasks that will be skipped.',
			default: 0,
		}),
		limit: Flags.integer({
			description: 'Number of tasks that will be listed.',
			default: 20,
		}),
		desc: Flags.boolean({
			description: 'Sort tasks in descending order by creation date.',
			default: false,
		}),
	};

	static override enableJsonFlag = true;

	async run() {
		const { desc, limit, offset, json } = this.flags;

		const client = await getLoggedClientOrThrow();

		const taskList = await client.tasks().list({ desc, limit, offset });

		if (json) {
			printJsonToStdout(taskList);
			return;
		}

		if (taskList.items.length === 0) {
			info({
				message: offset > 0 ? 'There are no more tasks to list.' : "You don't have any tasks yet.",
				stdout: true,
			});
			return;
		}

		for (const task of taskList.items) {
			const fullName = getTaskFullName(task);

			table.pushRow({
				Name: task.title ? `${task.title}\n${chalk.gray(fullName)}` : fullName,
				Actor: task.actUsername && task.actName ? `${task.actUsername}/${task.actName}` : chalk.gray(task.actId),
				Runs: chalk.cyan(`${task.stats?.totalRuns ?? 0}`),
				Public: task.isPublic ? chalk.green('Yes') : chalk.gray('No'),
				'Modified at': MultilineTimestampFormatter.display(task.modifiedAt),
			});
		}

		simpleLog({
			message: table.render(CompactMode.WebLikeCompact),
			stdout: true,
		});
	}
}
