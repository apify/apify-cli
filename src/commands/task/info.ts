import chalk from 'chalk';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { CompactMode, ResponsiveTable } from '../../lib/commands/responsive-table.js';
import { getTaskFullName, resolveTaskOrReportMissing } from '../../lib/commands/tasks.js';
import { simpleLog } from '../../lib/outputs.js';
import { getLoggedClientOrThrow, printJsonToStdout, TimestampFormatter } from '../../lib/utils.js';

const consoleLikeTable = new ResponsiveTable({
	allColumns: ['Row1', 'Row2'],
	mandatoryColumns: ['Row1', 'Row2'],
});

const notSet = chalk.italic(chalk.gray('Not set'));

export class TaskInfoCommand extends ApifyCommand<typeof TaskInfoCommand> {
	static override name = 'info' as const;

	static override enableProfileFlag = true;

	static override description = 'Prints information about a task, including its public page settings.';

	static override examples = [
		{
			description: 'Print information about a task.',
			command: 'apify task info my-task',
		},
		{
			description: 'Print the task as JSON, including its saved input.',
			command: 'apify task info username/my-task --json',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-task-info';

	static override args = {
		taskId: Args.string({
			required: true,
			description: 'Name or ID of the task (e.g. "my-task" or "username/my-task").',
		}),
	};

	static override enableJsonFlag = true;

	async run() {
		const { taskId } = this.args;

		const client = await getLoggedClientOrThrow();

		const task = await resolveTaskOrReportMissing(client, taskId);

		if (!task) {
			return;
		}

		if (this.flags.json) {
			printJsonToStdout(task);
			return;
		}

		const actor = await client.actor(task.actId).get();

		const { build, timeoutSecs, memoryMbytes } = task.options ?? {};

		const optionsParts = [
			build ? `${chalk.gray('build')} ${chalk.bold(build)}` : chalk.gray('default build'),
			memoryMbytes ? `${chalk.bold(memoryMbytes)} ${chalk.gray('MB')}` : chalk.gray('default memory'),
			typeof timeoutSecs === 'number'
				? `${chalk.bold(timeoutSecs)} ${chalk.gray(this.pluralString(timeoutSecs, 'second', 'seconds'))}`
				: chalk.gray('default timeout'),
		];

		const row1 = [
			`Task ID: ${chalk.bgGray(task.id)}`,
			`Name: ${chalk.bgGray(task.name)}`,
			`Title: ${task.title ? chalk.bold(task.title) : notSet}`,
			`Created: ${chalk.bold(TimestampFormatter.display(task.createdAt))}`,
			`Modified: ${chalk.bold(TimestampFormatter.display(task.modifiedAt))}`,
		].join('\n');

		const row2 = [
			`Actor: ${actor ? chalk.blue(`${actor.username}/${actor.name}`) : chalk.gray(task.actId)}`,
			`Runs: ${chalk.cyan(task.stats?.totalRuns ?? 0)}`,
			`Options: ${optionsParts.join(' / ')}`,
		].join('\n');

		consoleLikeTable.pushRow({
			Row1: row1,
			Row2: row2,
		});

		const rendered = consoleLikeTable.render(CompactMode.NoLines);

		const rows = rendered.split('\n').map((row) => row.trim());

		// Remove the first row
		rows.shift();

		const publicConfig = task.publicConfig ?? {};
		const publishedAt = publicConfig.publishedAt ? new Date(publicConfig.publishedAt) : undefined;

		const publicPage = [
			chalk.bold('Public page'),
			`Status: ${publishedAt ? chalk.green(`Published on ${TimestampFormatter.display(publishedAt)}`) : chalk.gray('Not published')}`,
			`Input fields: ${publicConfig.inputSchemaFields?.length ? publicConfig.inputSchemaFields.join(', ') : notSet}`,
			`Dataset view: ${publicConfig.datasetView || notSet}`,
			`Dataset name: ${publicConfig.datasetName || chalk.gray("Actor's default dataset")}`,
			`SEO title: ${publicConfig.seoTitle || notSet}`,
			`SEO description: ${publicConfig.seoDescription || notSet}`,
		];

		const message = [
			chalk.bold(task.title || task.name),
			chalk.gray(getTaskFullName(task)),
			'',
			rows.join('\n'),
			'',
			chalk.bold('Description'),
			task.description?.trim() || notSet,
			'',
			...publicPage,
		].join('\n');

		simpleLog({ message, stdout: true });
	}
}
