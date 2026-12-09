import { statSync } from 'node:fs';
import { join } from 'node:path';

import { isLocalCopyOlder } from '../../src/lib/files.js';
import { getActorLocalFilePaths } from '../../src/lib/utils.js';

export const HOUR_MS = 3_600_000;

/** The modification time of `.actor/actor.json` in the Actor folder. */
export const actorJsonMtimeMs = (actorDir: string) => statSync(join(actorDir, '.actor', 'actor.json')).mtimeMs;

/** Whether `apify push` from the Actor folder would see newer changes on the platform and ask for --force. */
export const pushWouldAskForForce = async (actorDir: string, actorModifiedAt: Date | undefined) =>
	isLocalCopyOlder(actorModifiedAt, await getActorLocalFilePaths(actorDir), actorDir);
