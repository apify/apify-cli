import { existsSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';

import { LOCAL_CONFIG_PATH } from '../consts.js';
import { isLocalCopyOlder } from '../files.js';
import { getActorLocalFilePaths } from '../utils.js';
import { cliDebugPrint } from '../utils/cliDebugPrint.js';
import type { EnvTarget } from './target.js';

const doNothing = async () => {};

const debugPrint = (err: unknown) => cliDebugPrint('EnvVarsPushTime', (err as Error).message);

/**
 * An env var write moves the `modifiedAt` of the Actor, so the next `apify push` would see newer changes on the
 * platform and ask for --force. Call this before the first write; call what it returns after at least one write
 * succeeded. When the target is the Actor of a local folder and the local copy wasn't older than the platform before
 * the writes, that moves the modification time of `.actor/actor.json` up to the new `modifiedAt`. When the local copy
 * was already older, nothing changes, so push still protects an edit made elsewhere. Best effort: never throws and
 * prints nothing but a debug line.
 */
export async function keepLocalCopyCurrentForPush(target: EnvTarget): Promise<() => Promise<void>> {
	// With --actor, the files in the current directory aren't that Actor's.
	if (!target.actorConfig) return doNothing;

	const configPath = join(target.actorDir, LOCAL_CONFIG_PATH);
	// A legacy apify.json Actor has no file to touch.
	if (!existsSync(configPath)) return doNothing;

	const actorClient = target.client.actor(target.actor.id);

	try {
		const actor = await actorClient.get();
		const filePaths = await getActorLocalFilePaths(target.actorDir);
		if (!actor || isLocalCopyOlder(actor.modifiedAt, filePaths, target.actorDir)) return doNothing;
	} catch (err) {
		debugPrint(err);
		return doNothing;
	}

	return async () => {
		try {
			const modifiedMs = (await actorClient.get())?.modifiedAt?.valueOf();
			if (!modifiedMs) return;

			const { atime, mtimeMs } = statSync(configPath);

			// Whole seconds: a fraction can round down when written, and the file would still look older.
			if (mtimeMs < modifiedMs) utimesSync(configPath, atime, Math.ceil(modifiedMs / 1000));
		} catch (err) {
			debugPrint(err);
		}
	};
}
