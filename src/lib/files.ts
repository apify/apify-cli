import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';

import { cryptoRandomObjectId } from '@apify/utilities';

export const updateLocalJson = async (
	jsonFilePath: string,
	updateAttrs: Record<string, unknown> = {},
	nestedObjectAttr = null,
) => {
	const raw = await readFile(jsonFilePath, 'utf-8');

	const currentObject = JSON.parse(raw) as Record<string, any>;
	let newObject: Record<string, unknown>;

	if (nestedObjectAttr) {
		newObject = currentObject;
		newObject[nestedObjectAttr] = { ...currentObject[nestedObjectAttr], ...updateAttrs };
	} else {
		newObject = { ...currentObject, ...updateAttrs };
	}

	await writeFile(jsonFilePath, JSON.stringify(newObject, null, '\t'));
};

/**
 * If you pass /foo/bar as rootPath and /baz/raz as folderPath then it ensures that following folders exists:
 *
 * /foo/bar/baz
 * /foo/bar/baz/raz
 *
 * If you pass only one parameter then rootPath is considered to be '.'
 */
export const ensureFolderExistsSync = (rootPath: string, folderPath?: string) => {
	if (!folderPath) {
		folderPath = rootPath;
		rootPath = '.';
	}

	const parts = folderPath.split(sep);
	parts.reduce((currentPath, currentDir) => {
		currentPath = join(currentPath, currentDir);

		if (!existsSync(currentPath)) {
			mkdirSync(currentPath);
		}

		return currentPath;
	}, rootPath);
};

export const rimrafPromised = async (pathToBeRemoved: string | string[]) => {
	const paths = Array.isArray(pathToBeRemoved) ? pathToBeRemoved : [pathToBeRemoved];
	await Promise.all(
		paths.map(async (path) => rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })),
	);
};

export const deleteFile = async (filePath: string) => {
	const res = await stat(filePath);
	if (res.isFile()) {
		await unlink(filePath);
	}
};

/**
 * Ensures the Apify directory exists, as well as nested folders (for tests)
 */
export function ensureApifyDirectory(file: string) {
	const path = dirname(file);

	mkdirSync(path, { recursive: true });
}

/** Temp file then rename: two CLI processes can run at once, and a reader must never see a torn file. */
export function atomicWriteJson(path: string, data: unknown) {
	ensureApifyDirectory(path);

	const tempPath = `${path}.tmp-${cryptoRandomObjectId(8)}`;

	try {
		writeFileSync(tempPath, JSON.stringify(data, null, '\t'), { mode: 0o600 });
		renameSync(tempPath, path);
	} catch (err) {
		rmSync(tempPath, { force: true });
		throw err;
	}
}

export const sumFilesSizeInBytes = async (pathToFiles: string[], cwd: string) => {
	const filesStats = await Promise.all(pathToFiles.map(async (filePath) => stat(join(cwd, filePath))));

	const filesSizeBytes = filesStats.map((stats) => stats.size).reduce((sum, fileSize) => sum + fileSize, 0);

	return filesSizeBytes;
};

/**
 * Whether the Actor on the platform has changes newer than the local files, so `apify push` asks for --force. A file
 * counts with its later time of mtime and ctime: an mtime can be a bogus value, such as 2000-01-01 midnight.
 */
export const isLocalCopyOlder = (actorModifiedAt: Date | undefined, filePaths: string[], cwd: string) => {
	const actorModifiedMs = actorModifiedAt?.valueOf();
	if (!actorModifiedMs) return false;

	const newestFileMs = filePaths.reduce((newestMs, filePath) => {
		const { mtimeMs, ctimeMs } = statSync(join(cwd, filePath));
		return Math.max(newestMs, mtimeMs, ctimeMs);
	}, 0);

	return newestFileMs < actorModifiedMs;
};
