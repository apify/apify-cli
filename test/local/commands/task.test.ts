import type { ApifyClient } from 'apify-client';

import { TaskCreateCommand } from '../../../src/commands/task/create.js';
import { TaskInfoCommand } from '../../../src/commands/task/info.js';
import { TaskLsCommand } from '../../../src/commands/task/ls.js';
import { TaskPublishCommand } from '../../../src/commands/task/publish.js';
import { TaskRmCommand } from '../../../src/commands/task/rm.js';
import { TaskRunCommand } from '../../../src/commands/task/run.js';
import { TaskUnpublishCommand } from '../../../src/commands/task/unpublish.js';
import { TaskUpdateCommand } from '../../../src/commands/task/update.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { readStdin } from '../../../src/lib/commands/read-stdin.js';
import { CommandExitCodes } from '../../../src/lib/consts.js';
import { useYesNoConfirm } from '../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';

const { mockGetLoggedClientOrThrow, mockGetCurrentUserInfo } = vitest.hoisted(() => ({
	mockGetLoggedClientOrThrow: vitest.fn(),
	mockGetCurrentUserInfo: vitest.fn(),
}));

vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	getLoggedClientOrThrow: mockGetLoggedClientOrThrow,
	getCurrentUserInfo: mockGetCurrentUserInfo,
}));

vitest.mock('../../../src/lib/commands/read-stdin.js', async (importOriginal) => ({
	...(await importOriginal()),
	readStdin: vitest.fn(),
}));

vitest.mock('../../../src/lib/hooks/user-confirmations/useYesNoConfirm.js', () => ({
	useYesNoConfirm: vitest.fn(),
}));

useAuthSetup();

const { logMessages } = useConsoleSpy();

const TASK_ID = 'aBcDeFgHiJkLmNoPq';

const storedTask = () => ({
	id: TASK_ID,
	userId: 'myUserId',
	actId: 'helloWorldActorId',
	name: 'my-task',
	username: 'me',
	title: 'My task',
	description: 'Says hello',
	createdAt: new Date('2026-01-01T00:00:00Z'),
	modifiedAt: new Date('2026-01-02T00:00:00Z'),
	stats: { totalRuns: 3 },
	options: { build: 'latest', timeoutSecs: 300, memoryMbytes: 1024 },
	input: { message: 'hello' },
	publicConfig: { publishedAt: null, inputSchemaFields: ['message'], datasetView: 'overview' },
});

const actor = { id: 'helloWorldActorId', username: 'apify', name: 'hello-world' };

class FakeApiError extends Error {}

function fakeClient({
	tasks = [storedTask()],
	failWith,
}: { tasks?: ReturnType<typeof storedTask>[]; failWith?: Error } = {}) {
	const calls = {
		create: [] as Record<string, unknown>[],
		update: [] as { id: string; data: Record<string, unknown> }[],
		delete: [] as string[],
		list: [] as Record<string, unknown>[],
		publish: [] as string[],
		unpublish: [] as string[],
		start: [] as string[],
	};

	const findTask = (idOrName: string) =>
		tasks.find((task) => task.id === idOrName || `${task.username}/${task.name}` === idOrName);

	const client = {
		task: (idOrName: string) => ({
			get: async () => findTask(idOrName),
			update: async (data: Record<string, unknown>) => {
				if (failWith) throw failWith;
				calls.update.push({ id: idOrName, data });
				return { ...findTask(idOrName), ...data };
			},
			delete: async () => {
				if (failWith) throw failWith;
				calls.delete.push(idOrName);
			},
			publish: async () => {
				calls.publish.push(idOrName);
				return findTask(idOrName);
			},
			unpublish: async () => {
				calls.unpublish.push(idOrName);
				return findTask(idOrName);
			},
			start: async () => {
				calls.start.push(idOrName);
				throw new FakeApiError('Not expected in these tests');
			},
		}),
		tasks: () => ({
			list: async (options: Record<string, unknown>) => {
				calls.list.push(options);
				const items = tasks.map(({ input, options: _, publicConfig, ...task }) => ({
					...task,
					actName: 'hello-world',
					actUsername: 'apify',
					isPublic: Boolean(publicConfig.publishedAt),
				}));
				return { items, count: items.length, total: items.length, offset: 0, limit: 20, desc: false };
			},
			create: async (data: Record<string, unknown>) => {
				if (failWith) throw failWith;
				calls.create.push(data);
				return { ...storedTask(), id: 'newTaskId12345678', ...data };
			},
		}),
		actor: (idOrName: string) => ({
			get: async () => (idOrName === actor.id || idOrName === `${actor.username}/${actor.name}` ? actor : undefined),
		}),
	} as unknown as ApifyClient;

	mockGetLoggedClientOrThrow.mockResolvedValue(client);

	return calls;
}

const stdout = () => logMessages.log.join('\n');
const stderr = () => logMessages.error.join('\n');

beforeEach(() => {
	mockGetCurrentUserInfo.mockResolvedValue({ username: 'me', id: 'myUserId' });
	vitest.mocked(readStdin).mockResolvedValue(undefined);
	vitest.mocked(useYesNoConfirm).mockImplementation(async ({ preAnswered }) => preAnswered ?? false);
});

afterEach(() => {
	mockGetLoggedClientOrThrow.mockReset();
	mockGetCurrentUserInfo.mockReset();
	process.exitCode = undefined;
});

describe('apify task create', () => {
	it('creates a task with input, run options and the public page settings', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskCreateCommand, {
			args_taskName: 'new-task',
			flags_actor: 'apify/hello-world',
			flags_input: '{"message":"hi"}',
			flags_title: 'New task',
			flags_description: 'Says hi',
			flags_memory: 2048,
			flags_timeout: 0,
			flags_inputSchemaFields: 'message',
			flags_datasetView: 'overview',
		});

		expect(calls.create).toEqual([
			{
				actId: 'helloWorldActorId',
				name: 'new-task',
				title: 'New task',
				description: 'Says hi',
				input: { message: 'hi' },
				options: { timeoutSecs: 0, memoryMbytes: 2048 },
				publicConfig: { inputSchemaFields: ['message'], datasetView: 'overview' },
			},
		]);
		expect(stdout()).toContain('me/new-task');
		expect(stdout()).toContain('was created for Actor');
		expect(process.exitCode).toBeUndefined();
	});

	it('sends only the name and the Actor when no other flags are passed', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskCreateCommand, { args_taskName: 'new-task', flags_actor: 'apify/hello-world' });

		expect(calls.create).toEqual([{ actId: 'helloWorldActorId', name: 'new-task' }]);
	});

	it('reads the input from standard input when it is piped in', async () => {
		const calls = fakeClient();
		vitest.mocked(readStdin).mockResolvedValue(Buffer.from('{"message":"from stdin"}'));

		await testRunCommand(TaskCreateCommand, { args_taskName: 'new-task', flags_actor: 'apify/hello-world' });

		expect(calls.create[0].input).toEqual({ message: 'from stdin' });
	});

	it('prints the created task as JSON', async () => {
		fakeClient();

		await testRunCommand(TaskCreateCommand, {
			args_taskName: 'new-task',
			flags_actor: 'apify/hello-world',
			flags_json: true,
		});

		expect(JSON.parse(stdout())).toMatchObject({ id: 'newTaskId12345678', name: 'new-task' });
	});

	it('fails when the Actor does not exist', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskCreateCommand, { args_taskName: 'new-task', flags_actor: 'apify/missing-actor' });

		expect(calls.create).toEqual([]);
		expect(stderr()).toContain('Actor with ID "apify/missing-actor" was not found');
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('fails on input that is not valid JSON', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskCreateCommand, {
			args_taskName: 'new-task',
			flags_actor: 'apify/hello-world',
			flags_input: '{"message":',
		});

		expect(calls.create).toEqual([]);
		expect(stderr()).toContain('Cannot parse JSON input');
		expect(process.exitCode).toBe(CommandExitCodes.InvalidInput);
	});

	it('rejects --input together with --input-file', async () => {
		const calls = fakeClient();

		await expect(
			testRunCommand(TaskCreateCommand, {
				args_taskName: 'new-task',
				flags_actor: 'apify/hello-world',
				flags_input: '{}',
				flags_inputFile: 'input.json',
			}),
		).rejects.toThrow('APIFY_FLAG_IS_EXCLUSIVE_WITH_ANOTHER_FLAG');

		expect(calls.create).toEqual([]);
	});

	it('reports an API error, for example a name that is taken', async () => {
		fakeClient({ failWith: new FakeApiError('Actor task with this name already exists') });

		await testRunCommand(TaskCreateCommand, { args_taskName: 'my-task', flags_actor: 'apify/hello-world' });

		expect(stderr()).toContain('Failed to create task');
		expect(stderr()).toContain('Actor task with this name already exists');
		expect(process.exitCode).toBe(1);
	});
});

describe('apify task update', () => {
	it('fails without calling the API when there is nothing to update', async () => {
		await testRunCommand(TaskUpdateCommand, { args_taskId: 'my-task' });

		expect(mockGetLoggedClientOrThrow).not.toHaveBeenCalled();
		expect(stderr()).toContain('There is nothing to update');
		expect(process.exitCode).toBe(CommandExitCodes.InvalidInput);
	});

	it('sends only the public page settings, so the API merges them into the stored ones', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUpdateCommand, {
			args_taskId: 'my-task',
			flags_inputSchemaFields: 'message,count',
			flags_datasetView: 'details',
			flags_seoDescription: 'Says hello on a schedule',
		});

		expect(calls.update).toEqual([
			{
				id: TASK_ID,
				data: {
					publicConfig: {
						inputSchemaFields: ['message', 'count'],
						datasetView: 'details',
						seoDescription: 'Says hello on a schedule',
					},
				},
			},
		]);
		expect(stdout()).toContain('was updated');
	});

	it('keeps the stored run options that were not passed', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUpdateCommand, { args_taskId: 'my-task', flags_memory: 4096, flags_timeout: 0 });

		expect(calls.update[0].data).toEqual({ options: { build: 'latest', timeoutSecs: 0, memoryMbytes: 4096 } });
	});

	it('renames the task and replaces its input', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUpdateCommand, {
			args_taskId: 'me/my-task',
			flags_name: 'renamed-task',
			flags_input: '{"message":"bye"}',
		});

		expect(calls.update[0].data).toEqual({ name: 'renamed-task', input: { message: 'bye' } });
		expect(stdout()).toContain('me/renamed-task');
	});

	it('does not read standard input when no input flag is passed', async () => {
		const calls = fakeClient();
		vitest.mocked(readStdin).mockResolvedValue(Buffer.from('{"message":"from stdin"}'));

		await testRunCommand(TaskUpdateCommand, { args_taskId: 'my-task', flags_title: 'New title' });

		expect(readStdin).not.toHaveBeenCalled();
		expect(calls.update[0].data).toEqual({ title: 'New title' });
	});

	it('fails on input that is not valid JSON', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUpdateCommand, { args_taskId: 'my-task', flags_input: 'not json' });

		expect(calls.update).toEqual([]);
		expect(process.exitCode).toBe(CommandExitCodes.InvalidInput);
	});

	it('fails when the task does not exist', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUpdateCommand, { args_taskId: 'missing-task', flags_title: 'New title' });

		expect(calls.update).toEqual([]);
		expect(stderr()).toContain("Cannot find Task with name or ID 'missing-task'");
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('reports an API error', async () => {
		fakeClient({ failWith: new FakeApiError("Dataset view doesn't exist") });

		await testRunCommand(TaskUpdateCommand, { args_taskId: 'my-task', flags_datasetView: 'nope' });

		expect(stderr()).toContain("Dataset view doesn't exist");
		expect(process.exitCode).toBe(1);
	});
});

describe('apify task info', () => {
	it('prints the task with its public page settings', async () => {
		fakeClient();

		await testRunCommand(TaskInfoCommand, { args_taskId: 'my-task' });

		const output = stdout();
		expect(output).toContain('me/my-task');
		expect(output).toContain('apify/hello-world');
		expect(output).toContain('Says hello');
		expect(output).toContain('Not published');
		expect(output).toContain('Input fields: message');
		expect(output).toContain('Dataset view: overview');
		expect(process.exitCode).toBeUndefined();
	});

	it('shows when the task was published', async () => {
		const task = storedTask();
		fakeClient({
			tasks: [
				{ ...task, publicConfig: { ...task.publicConfig, publishedAt: new Date('2026-03-01T00:00:00Z') } as never },
			],
		});

		await testRunCommand(TaskInfoCommand, { args_taskId: TASK_ID });

		expect(stdout()).toContain('Published on 2026-03-01');
	});

	it('prints the task as JSON', async () => {
		fakeClient();

		await testRunCommand(TaskInfoCommand, { args_taskId: 'my-task', flags_json: true });

		expect(JSON.parse(stdout())).toMatchObject({ id: TASK_ID, input: { message: 'hello' } });
	});

	it('fails when the task does not exist', async () => {
		fakeClient();

		await testRunCommand(TaskInfoCommand, { args_taskId: 'missing-task', flags_json: true });

		expect(stdout()).toBe('');
		expect(stderr()).toContain("Cannot find Task with name or ID 'missing-task'");
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});
});

describe('apify task ls', () => {
	it('lists the tasks with their Actor', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskLsCommand, {});

		expect(calls.list).toEqual([{ desc: false, limit: 20, offset: 0 }]);
		expect(stdout()).toContain('me/my-task');
		expect(stdout()).toContain('apify/hello-world');
	});

	it('prints the list as JSON', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskLsCommand, { flags_json: true, flags_desc: true, flags_limit: 5, flags_offset: 10 });

		expect(calls.list).toEqual([{ desc: true, limit: 5, offset: 10 }]);
		expect(JSON.parse(stdout()).items[0]).toMatchObject({ id: TASK_ID, name: 'my-task' });
	});

	it('says when there are no tasks', async () => {
		fakeClient({ tasks: [] });

		await testRunCommand(TaskLsCommand, {});

		expect(stdout()).toContain("You don't have any tasks yet.");
	});
});

describe('apify task rm', () => {
	it('deletes the task with --yes', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskRmCommand, { args_taskId: 'my-task', flags_yes: true });

		expect(calls.delete).toEqual([TASK_ID]);
		expect(stdout()).toContain('Task me/my-task was deleted.');
	});

	it('does not delete the task when the prompt is declined', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskRmCommand, { args_taskId: 'my-task' });

		expect(calls.delete).toEqual([]);
		expect(stderr()).toContain('was canceled');
	});

	it('fails when the task does not exist', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskRmCommand, { args_taskId: 'missing-task', flags_yes: true });

		expect(calls.delete).toEqual([]);
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('reports a failed deletion', async () => {
		fakeClient({ failWith: new FakeApiError('Insufficient permissions') });

		await testRunCommand(TaskRmCommand, { args_taskId: 'my-task', flags_yes: true });

		expect(stderr()).toContain('Failed to delete task');
		expect(process.exitCode).toBe(1);
	});
});

describe('apify task run, publish and unpublish', () => {
	it('publishes a task given by its ID', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskPublishCommand, { args_taskId: TASK_ID });

		expect(calls.publish).toEqual([TASK_ID]);
		expect(stdout()).toContain('has been published');
	});

	it('unpublishes a task given by its name', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskUnpublishCommand, { args_taskId: 'my-task' });

		expect(calls.unpublish).toEqual([TASK_ID]);
	});

	it('fails to publish a task that does not exist', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskPublishCommand, { args_taskId: 'missing-task' });

		expect(calls.publish).toEqual([]);
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});

	it('fails to run a task that does not exist', async () => {
		const calls = fakeClient();

		await testRunCommand(TaskRunCommand, { args_taskId: 'missing-task' });

		expect(calls.start).toEqual([]);
		expect(stderr()).toContain("Cannot find Task with name or ID 'missing-task'");
		expect(process.exitCode).toBe(CommandExitCodes.NotFound);
	});
});
