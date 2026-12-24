import { randomBytes } from 'node:crypto';

import { ApifyClient } from 'apify-client';

import { getApifyClientOptionsForToken } from '../../../../src/lib/auth.js';
import { runCli } from '../../__helpers__/run-cli.js';

describe('[e2e][api] task namespace', () => {
	let authEnv: Record<string, string>;
	let client: ApifyClient;
	let taskId = '';
	const taskName = `e2e-task-${randomBytes(6).toString('hex')}`;
	const renamedTaskName = `e2e-task-renamed-${randomBytes(6).toString('hex')}`;

	beforeAll(async () => {
		const token = process.env.TEST_USER_TOKEN;
		if (!token) throw new Error('TEST_USER_TOKEN env var is required for task tests');

		const authPath = `e2e-task-${randomBytes(6).toString('hex')}`;
		authEnv = { __APIFY_INTERNAL_TEST_AUTH_PATH__: authPath };

		const loginResult = await runCli('apify', ['login', '--token', token], { env: authEnv });
		if (loginResult.exitCode !== 0) {
			throw new Error(`Failed to login:\n${loginResult.stderr}`);
		}

		client = new ApifyClient(getApifyClientOptionsForToken(token));
	});

	afterAll(async () => {
		if (taskId && client) {
			try {
				await client.task(taskId).delete();
			} catch {
				// Do nothing
			}
		}
	});

	it('creates a task', async () => {
		const result = await runCli(
			'apify',
			[
				'task',
				'create',
				taskName,
				'--actor',
				'apify/hello-world',
				'--input',
				'{"message":"Hello from the CLI"}',
				'--title',
				'E2E task',
				'--memory',
				'256',
				'--json',
			],
			{ env: authEnv },
		);
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);

		const task = JSON.parse(result.stdout);
		taskId = task.id;
		expect(task.name).toBe(taskName);
		expect(task.title).toBe('E2E task');
		expect(task.input).toEqual({ message: 'Hello from the CLI' });
		expect(task.options.memoryMbytes).toBe(256);
	});

	it('fails to create a task with a name that is taken', async () => {
		const result = await runCli('apify', ['task', 'create', taskName, '--actor', 'apify/hello-world'], {
			env: authEnv,
		});
		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain('Failed to create task');
	});

	it('shows task info (--json)', async () => {
		const result = await runCli('apify', ['task', 'info', taskName, '--json'], { env: authEnv });
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);
		expect(JSON.parse(result.stdout).id).toBe(taskId);
	});

	it('shows task info by ID (non-json)', async () => {
		const result = await runCli('apify', ['task', 'info', taskId], { env: authEnv });
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);
		expect(result.stdout).toContain(taskId);
		expect(result.stdout).toContain('Not published');
	});

	it('lists tasks (--json)', async () => {
		const result = await runCli('apify', ['task', 'ls', '--json', '--desc'], { env: authEnv });
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);

		const list = JSON.parse(result.stdout);
		const returnedIds = list.items.map((task: { id: string }) => task.id);
		expect(returnedIds, `Task ${taskId} not found in listed IDs: ${returnedIds.join(', ')}`).toContain(taskId);
	});

	it('updates the task and keeps the options that were not passed', async () => {
		const result = await runCli(
			'apify',
			[
				'task',
				'update',
				taskName,
				'--name',
				renamedTaskName,
				'--input',
				'{"message":"Updated"}',
				'--timeout',
				'120',
				'--json',
			],
			{ env: authEnv },
		);
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);

		const task = JSON.parse(result.stdout);
		expect(task.name).toBe(renamedTaskName);
		expect(task.input).toEqual({ message: 'Updated' });
		expect(task.options.timeoutSecs).toBe(120);
		expect(task.options.memoryMbytes).toBe(256);
	});

	it('deletes the task', async () => {
		const result = await runCli('apify', ['task', 'rm', renamedTaskName, '--yes'], { env: authEnv });
		expect(result.exitCode, `stderr: ${result.stderr}`).toBe(0);
		expect(result.stdout).toContain('was deleted');
		taskId = '';
	});

	it('fails to show a deleted task', async () => {
		const result = await runCli('apify', ['task', 'info', renamedTaskName], { env: authEnv });
		expect(result.exitCode).toBe(250);
		expect(result.stderr).toContain('Cannot find Task');
	});
});
