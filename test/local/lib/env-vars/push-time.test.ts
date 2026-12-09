import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { keepLocalCopyCurrentForPush } from '../../../../src/lib/env-vars/push-time.js';
import type { EnvTarget } from '../../../../src/lib/env-vars/target.js';
import { actorJsonMtimeMs, HOUR_MS } from '../../../__setup__/env-push-time.js';

let actorDir: string;

beforeEach(() => {
	actorDir = mkdtempSync(join(tmpdir(), 'env-push-time-test-'));
	mkdirSync(join(actorDir, '.actor'));
	writeFileSync(join(actorDir, '.actor', 'actor.json'), JSON.stringify({ actorSpecification: 1, name: 'my-actor' }));
});

afterEach(() => {
	rmSync(actorDir, { recursive: true, force: true });
});

const targetWith = (get: () => Promise<unknown>, dir = actorDir) =>
	({
		client: { actor: () => ({ get }) },
		actorDir: dir,
		actor: { id: 'actor-1', username: 'tester', name: 'my-actor' },
		actorLabel: 'tester/my-actor',
		versionNumber: '0.0',
		versionSource: 'default',
		actorConfig: { name: 'my-actor' },
	}) as unknown as EnvTarget;

describe('keepLocalCopyCurrentForPush', () => {
	it('swallows an API error before the write', async () => {
		const afterWrite = await keepLocalCopyCurrentForPush(
			targetWith(async () => {
				throw new Error('Network down');
			}),
		);

		await expect(afterWrite()).resolves.toBeUndefined();
	});

	it('swallows an API error after the write and leaves the file alone', async () => {
		const get = vitest
			.fn()
			.mockResolvedValueOnce({ modifiedAt: new Date(Date.now() - HOUR_MS) })
			.mockRejectedValueOnce(new Error('Network down'));
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		const afterWrite = await keepLocalCopyCurrentForPush(targetWith(get));

		await expect(afterWrite()).resolves.toBeUndefined();
		expect(get).toHaveBeenCalledTimes(2);
		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
	});

	it('skips a folder without .actor/actor.json, before any API call', async () => {
		const get = vitest.fn().mockResolvedValue({ modifiedAt: new Date(Date.now() - HOUR_MS) });
		rmSync(join(actorDir, '.actor'), { recursive: true });
		writeFileSync(join(actorDir, 'apify.json'), JSON.stringify({ name: 'my-actor' }));

		const afterWrite = await keepLocalCopyCurrentForPush(targetWith(get));

		await expect(afterWrite()).resolves.toBeUndefined();
		expect(get).not.toHaveBeenCalled();
	});

	it('swallows a .actor/actor.json removed during the write', async () => {
		const get = vitest.fn().mockResolvedValue({ modifiedAt: new Date(Date.now() - HOUR_MS) });
		writeFileSync(join(actorDir, 'main.js'), '');

		const afterWrite = await keepLocalCopyCurrentForPush(targetWith(get));
		rmSync(join(actorDir, '.actor'), { recursive: true });
		get.mockResolvedValue({ modifiedAt: new Date(Date.now() + HOUR_MS) });

		await expect(afterWrite()).resolves.toBeUndefined();
		expect(get).toHaveBeenCalledTimes(2);
	});

	it("doesn't move the time of .actor/actor.json back", async () => {
		const get = vitest.fn().mockResolvedValue({ modifiedAt: new Date(Date.now() - HOUR_MS) });
		const mtimeBefore = actorJsonMtimeMs(actorDir);

		const afterWrite = await keepLocalCopyCurrentForPush(targetWith(get));
		await afterWrite();

		expect(actorJsonMtimeMs(actorDir)).toBe(mtimeBefore);
	});
});
