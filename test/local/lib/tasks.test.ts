import type { ApifyClient } from 'apify-client';

import { getTaskSettingsFromFlags, resolveTask } from '../../../src/lib/commands/tasks.js';

const { mockGetCurrentUserInfo } = vitest.hoisted(() => ({
	mockGetCurrentUserInfo: vitest.fn(),
}));

vitest.mock('../../../src/lib/utils.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../src/lib/utils.js')>()),
	getCurrentUserInfo: mockGetCurrentUserInfo,
}));

// A name can be 17 letters and digits too, so it looks just like an ID.
const ID_SHAPED_NAME = 'nightlyscrape2026';

const tasks = [
	{ id: 'aBcDeFgHiJkLmNoPq', name: 'my-task', username: 'me' },
	{ id: 'zYxWvUtSrQpOnMlKj', name: ID_SHAPED_NAME, username: 'me' },
	{ id: 'qWeRtYuIoPaSdFgHj', name: 'their-task', username: 'someone-else' },
];

function fakeClient() {
	const lookups: string[] = [];

	const client = {
		task: (idOrName: string) => ({
			get: async () => {
				lookups.push(idOrName);
				return tasks.find((task) => task.id === idOrName || `${task.username}/${task.name}` === idOrName);
			},
		}),
	} as unknown as ApifyClient;

	return { client, lookups };
}

beforeEach(() => {
	mockGetCurrentUserInfo.mockResolvedValue({ username: 'me', id: 'myUserId' });
});

afterEach(() => {
	mockGetCurrentUserInfo.mockReset();
});

describe('resolveTask', () => {
	it('resolves "username/name" in one lookup', async () => {
		const { client, lookups } = fakeClient();

		const task = await resolveTask(client, 'someone-else/their-task');

		expect(task?.id).toBe('qWeRtYuIoPaSdFgHj');
		expect(lookups).toEqual(['someone-else/their-task']);
	});

	it('resolves an ID', async () => {
		const { client, lookups } = fakeClient();

		const task = await resolveTask(client, 'qWeRtYuIoPaSdFgHj');

		expect(task?.name).toBe('their-task');
		expect(lookups).toEqual(['qWeRtYuIoPaSdFgHj']);
	});

	it('resolves a name under the logged-in account without trying it as an ID', async () => {
		const { client, lookups } = fakeClient();

		const task = await resolveTask(client, 'My-Task');

		expect(task?.id).toBe('aBcDeFgHiJkLmNoPq');
		expect(lookups).toEqual(['me/my-task']);
	});

	it('falls back to the name when a value that looks like an ID is a name', async () => {
		const { client, lookups } = fakeClient();

		const task = await resolveTask(client, ID_SHAPED_NAME);

		expect(task?.id).toBe('zYxWvUtSrQpOnMlKj');
		expect(lookups).toEqual([ID_SHAPED_NAME, `me/${ID_SHAPED_NAME}`]);
	});

	it('uses the user ID when the account has no username', async () => {
		mockGetCurrentUserInfo.mockResolvedValue({ id: 'myUserId' });
		const { client, lookups } = fakeClient();

		await resolveTask(client, 'my-task');

		expect(lookups).toEqual(['myUserId/my-task']);
	});

	it('returns undefined when the task does not exist', async () => {
		const { client } = fakeClient();

		expect(await resolveTask(client, 'missing-task')).toBeUndefined();
	});
});

describe('getTaskSettingsFromFlags', () => {
	it('returns nothing when no flags were passed', () => {
		expect(getTaskSettingsFromFlags({})).toEqual({});
	});

	it('maps every flag to its task field', () => {
		expect(
			getTaskSettingsFromFlags({
				title: 'My task',
				description: 'Scrapes things',
				build: 'beta',
				timeout: 0,
				memory: 2048,
				inputSchemaFields: ' startUrls, maxItems ,,',
				datasetView: 'overview',
				datasetName: 'products',
				seoTitle: 'SEO title',
				seoDescription: 'SEO description',
			}),
		).toEqual({
			title: 'My task',
			description: 'Scrapes things',
			options: { build: 'beta', timeoutSecs: 0, memoryMbytes: 2048 },
			publicConfig: {
				inputSchemaFields: ['startUrls', 'maxItems'],
				datasetView: 'overview',
				datasetName: 'products',
				seoTitle: 'SEO title',
				seoDescription: 'SEO description',
			},
		});
	});

	it('clears the input fields when given an empty list', () => {
		expect(getTaskSettingsFromFlags({ inputSchemaFields: '' })).toEqual({ publicConfig: { inputSchemaFields: [] } });
	});
});
