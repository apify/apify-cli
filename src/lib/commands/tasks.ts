import process from 'node:process';

import type { ApifyClient, Task, TaskOptions, TaskUpdateData } from 'apify-client';

import { Flags } from '../command-framework/flags.js';
import { CommandExitCodes } from '../consts.js';
import { error } from '../outputs.js';
import { getCurrentUserInfo } from '../utils.js';

const APIFY_ID_REGEX = /^[a-zA-Z0-9]{17}$/;

/**
 * Finds a task by "username/name", by ID, or by name under the logged-in account.
 * A bare value that looks like an ID is tried as an ID first, then as a name.
 */
export async function resolveTask(client: ApifyClient, taskIdOrName: string): Promise<Task | undefined> {
	if (taskIdOrName.includes('/')) {
		return client.task(taskIdOrName).get();
	}

	if (APIFY_ID_REGEX.test(taskIdOrName)) {
		const task = await client.task(taskIdOrName).get();

		if (task) {
			return task;
		}
	}

	const userInfo = await getCurrentUserInfo();
	const usernameOrId = userInfo.username || (userInfo.id as string);

	return client.task(`${usernameOrId}/${taskIdOrName.toLowerCase()}`).get();
}

/** Like {@link resolveTask}, but prints an error and sets the exit code when the task doesn't exist. */
export async function resolveTaskOrReportMissing(client: ApifyClient, taskIdOrName: string) {
	const task = await resolveTask(client, taskIdOrName);

	if (!task) {
		error({ message: `Cannot find Task with name or ID '${taskIdOrName}' in your account.` });
		process.exitCode = CommandExitCodes.NotFound;
	}

	return task;
}

export function getTaskFullName(task: Pick<Task, 'name' | 'username'>) {
	return task.username ? `${task.username}/${task.name}` : task.name;
}

/** Flags shared by `task create` and `task update`, for the task's settings and its public page. */
export const TaskSettingsFlags = {
	title: Flags.string({
		description: 'Title of the task. Needed to publish the task.',
	}),
	description: Flags.string({
		description: 'Description of the task. Needed to publish the task.',
	}),
	input: Flags.string({
		char: 'i',
		description: 'Input of the task as a JSON string. To avoid shell parsing issues, wrap the JSON in quotes.',
		exclusive: ['input-file'],
	}),
	'input-file': Flags.string({
		char: 'f',
		description: 'Path to a JSON file with the input of the task. Use "-" to read it from standard input.',
		exclusive: ['input'],
	}),
	build: Flags.string({
		char: 'b',
		description: 'Tag or number of the Actor build the task runs (e.g. "latest" or "1.2.34").',
	}),
	timeout: Flags.integer({
		char: 't',
		description: 'Timeout for the task runs in seconds. Zero value means there is no timeout.',
	}),
	memory: Flags.integer({
		char: 'm',
		description: 'Amount of memory allocated for the task runs, in megabytes.',
	}),
	'input-schema-fields': Flags.string({
		description:
			'Comma-separated names of the input fields shown on the public task page (e.g. "startUrls,maxItems"). ' +
			'Needed to publish the task.',
	}),
	'dataset-view': Flags.string({
		description:
			"Key of the view from the Actor's dataset schema that the public task page shows. Needed to publish the task.",
	}),
	'dataset-name': Flags.string({
		description:
			"Name of the dataset from the Actor's dataset schema that the public task page shows. " +
			"If it isn't set, the page shows the Actor's default dataset.",
	}),
	'seo-title': Flags.string({
		description:
			"Title of the public task page for search engines, at most 60 characters. Defaults to the task's title.",
	}),
	'seo-description': Flags.string({
		description:
			"Description of the public task page for search engines, at most 160 characters. Defaults to the task's description.",
	}),
};

interface TaskSettingsFlagValues {
	title?: string;
	description?: string;
	build?: string;
	timeout?: number;
	memory?: number;
	inputSchemaFields?: string;
	datasetView?: string;
	datasetName?: string;
	seoTitle?: string;
	seoDescription?: string;
}

/**
 * Turns the passed {@link TaskSettingsFlags} into task fields. Flags that weren't passed are left out,
 * so an update changes only what the user asked for. Input isn't handled here.
 */
export function getTaskSettingsFromFlags(flags: TaskSettingsFlagValues) {
	const settings: Pick<TaskUpdateData, 'title' | 'description' | 'publicConfig'> & { options?: TaskOptions } = {};

	if (flags.title !== undefined) settings.title = flags.title;
	if (flags.description !== undefined) settings.description = flags.description;

	const options: TaskOptions = {};

	if (flags.build !== undefined) options.build = flags.build;
	if (flags.timeout !== undefined) options.timeoutSecs = flags.timeout;
	if (flags.memory !== undefined) options.memoryMbytes = flags.memory;

	if (Object.keys(options).length > 0) settings.options = options;

	const publicConfig: NonNullable<TaskUpdateData['publicConfig']> = {};

	if (flags.inputSchemaFields !== undefined) {
		publicConfig.inputSchemaFields = flags.inputSchemaFields
			.split(',')
			.map((field) => field.trim())
			.filter(Boolean);
	}

	if (flags.datasetView !== undefined) publicConfig.datasetView = flags.datasetView;
	if (flags.datasetName !== undefined) publicConfig.datasetName = flags.datasetName;
	if (flags.seoTitle !== undefined) publicConfig.seoTitle = flags.seoTitle;
	if (flags.seoDescription !== undefined) publicConfig.seoDescription = flags.seoDescription;

	if (Object.keys(publicConfig).length > 0) settings.publicConfig = publicConfig;

	return settings;
}
