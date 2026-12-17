import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { SourceCodeFile, SourceCodeFolder } from 'apify-client';

import { LAST_PUSHED_SOURCES_FILE_PATH } from './consts.js';
import { atomicWriteJson } from './files.js';

/**
 * Hash of a version's source files that ignores what a save can change without an edit: the order, folder entries,
 * and whitespace around names and text, which Apify Console trims on every save.
 */
export function hashSourceFiles(files: (SourceCodeFile | SourceCodeFolder)[]) {
	const entries = files
		.filter((file): file is SourceCodeFile => !('folder' in file && file.folder))
		.map((file) => ({
			name: file.name.trim(),
			content:
				file.format === 'BASE64' ? Buffer.from(file.content ?? '', 'base64') : Buffer.from((file.content ?? '').trim()),
		}))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

	const hash = createHash('sha256');
	for (const { name, content } of entries) {
		hash.update(`${name}\0${content.length}\0`).update(content);
	}

	return hash.digest('hex');
}

const readHashes = (): Record<string, string> => {
	try {
		return JSON.parse(readFileSync(LAST_PUSHED_SOURCES_FILE_PATH(), 'utf8'));
	} catch {
		return {};
	}
};

const hashKey = (apiBaseUrl: string, actorId: string, versionNumber: string) =>
	`${apiBaseUrl}|${actorId}|${versionNumber}`;

/** Hash of the source files this machine last pushed or pulled for the Actor version, if any. */
export function getLastPushedSourceHash(
	apiBaseUrl: string,
	actorId: string,
	versionNumber: string,
): string | undefined {
	return readHashes()[hashKey(apiBaseUrl, actorId, versionNumber)];
}

/** Records the hash of the source files now on the platform, or forgets it when the version has none (zip, Git). */
export function setLastPushedSourceHash(
	apiBaseUrl: string,
	actorId: string,
	versionNumber: string,
	hash: string | undefined,
) {
	const hashes = readHashes();
	const key = hashKey(apiBaseUrl, actorId, versionNumber);

	if (hash) hashes[key] = hash;
	else if (key in hashes) delete hashes[key];
	else return;

	try {
		atomicWriteJson(LAST_PUSHED_SOURCES_FILE_PATH(), hashes);
	} catch {
		// Without a saved hash the next push falls back to timestamps, so a read-only home mustn't fail a push or pull.
	}
}
