import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { LOCAL_CONFIG_PATH } from './consts.js';
import { ACTOR_FILES_HARDCODED_IGNORE, getGitignoreMatcher, getJsonFileContent } from './utils.js';
import { cliDebugPrint } from './utils/cliDebugPrint.js';

const SKIPPED_DIRECTORY_NAMES = new Set(ACTOR_FILES_HARDCODED_IGNORE.map((pattern) => pattern.replace(/^\*\*\//, '')));

export interface FoundActorDir {
	/** Path of the Actor directory relative to the root, with `/` separators. */
	dir: string;
	/** The `name` from its `.actor/actor.json`, when the file could be read. */
	name: string | undefined;
	/** Whether .gitignore rules exclude the directory, judged from the root with the matcher the upload uses. */
	ignored: boolean;
}

/** Turns a directory below `root` into the `/`-separated relative path used to address it. */
export function toPosixRelative(root: string, dir: string): string {
	return relative(root, dir).split(sep).join('/');
}

function readActorName(dir: string): string | undefined {
	try {
		const name = getJsonFileContent(join(dir, LOCAL_CONFIG_PATH))?.name;

		return typeof name === 'string' ? name : undefined;
	} catch {
		return undefined;
	}
}

/** How far `findNearbyActorDirs` looks. */
export interface ActorDirSearchBounds {
	/** How many directory levels below the root to look at. */
	maxDepth: number;
	/** How many Actors to return. */
	limit: number;
}

const byDir = (a: { dir: string }, b: { dir: string }) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0);

async function walkActorDirs(root: string, bounds?: ActorDirSearchBounds): Promise<Omit<FoundActorDir, 'ignored'>[]> {
	const found: Omit<FoundActorDir, 'ignored'>[] = [];
	const maxDepth = bounds?.maxDepth ?? Infinity;
	const limit = bounds?.limit ?? Infinity;
	// Level by level, so a bounded search finds the nearest Actors first.
	let level = [root];

	for (let depth = 1; depth <= maxDepth && level.length; depth++) {
		const next: string[] = [];

		for (const dir of level) {
			if (found.length >= limit) {
				return found;
			}

			let entries;

			try {
				entries = await readdir(dir, { withFileTypes: true });
			} catch (err) {
				cliDebugPrint('findActorDirs', { event: 'unreadable-directory', dir, err });

				continue;
			}

			for (const entry of entries) {
				if (found.length >= limit) {
					return found;
				}

				if (!entry.isDirectory() || SKIPPED_DIRECTORY_NAMES.has(entry.name)) {
					continue;
				}

				const child = join(dir, entry.name);

				if (existsSync(join(child, LOCAL_CONFIG_PATH))) {
					found.push({ dir: toPosixRelative(root, child), name: readActorName(child) });
				} else {
					next.push(child);
				}
			}
		}

		level = next;
	}

	return found;
}

/**
 * Finds every directory below `root` with a `.actor/actor.json`, sorted by path. Skips the directory names
 * `getActorLocalFilePaths` always ignores (at any depth, not only at the root) and does not descend below a
 * found Actor. A directory that cannot be read is skipped; when that is the root, nothing is found.
 * An Actor in a directory .gitignore ignores is still found, marked `ignored`.
 */
export async function findActorDirs(root: string): Promise<FoundActorDir[]> {
	const found = await walkActorDirs(root);

	if (!found.length) {
		return [];
	}

	const isGitignored = await getGitignoreMatcher(
		root,
		found.map((actor) => `${actor.dir}/`),
	);

	return found.map((actor) => ({ ...actor, ignored: isGitignored(`${actor.dir}/`) })).sort(byDir);
}

/**
 * Searches below `root` as `findActorDirs` does, but only `bounds.maxDepth` levels deep, nearest first, and doesn't
 * check .gitignore, so it answers quickly even in a home folder. Returns the first `bounds.limit` Actors it finds,
 * sorted by path, and whether it found more. For hints.
 */
export async function findNearbyActorDirs(
	root: string,
	bounds: ActorDirSearchBounds,
): Promise<{ actorDirs: Omit<FoundActorDir, 'ignored'>[]; more: boolean }> {
	const found = await walkActorDirs(root, { ...bounds, limit: bounds.limit + 1 });

	return { actorDirs: found.slice(0, bounds.limit).sort(byDir), more: found.length > bounds.limit };
}
