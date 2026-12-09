/**
 * The default key-value store and dataset of a locally running Actor, read and written as the files the SDKs use.
 *
 * Two on-disk layouts exist. JS SDK 4 and the Python SDK write a store `__metadata__.json`, extensionless record files
 * with a `KEY.__metadata__.json` sidecar, and number dataset items from the count in the dataset's metadata. That is
 * the current layout, and the one an empty store gets. JS SDK 3 wrote no metadata and named records `KEY.<extension>`;
 * the `sdk3` helpers below keep those projects working.
 */
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { pipeline } from 'node:stream/promises';

import mime from 'mime';

import {
	deleteKvsRecord,
	encodeRecordKey,
	readKvsRecordMetadata,
	readKvsSidecar,
	RECORD_METADATA_SUFFIX,
	writeKvsRecord,
} from './kvs-metadata.js';
import { getLocalDatasetPath, getLocalKeyValueStorePath } from './utils.js';

const METADATA_FILE = '__metadata__.json';

// The CLI binds INPUT to `INPUT.json` through the sidecar's `filename`, so the sidecar name alone doesn't tell.
const sidecarValueFile = (storePath: string, sidecar: string) =>
	readKvsSidecar(storePath, sidecar)?.filename ?? sidecar.slice(0, -RECORD_METADATA_SUFFIX.length);

// shortcut: JS SDK 3 layout support; remove once JS SDK 3 Actors no longer need to be supported.
/** A JS SDK 3 store has no `__metadata__.json` and at least one record without a sidecar. */
const isSdk3Store = (storePath: string) => {
	const files = existsSync(storePath) ? readdirSync(storePath) : [];
	if (files.includes(METADATA_FILE)) return false;
	const bound = new Set(
		files
			.filter((file) => file.endsWith(RECORD_METADATA_SUFFIX))
			.map((sidecar) => sidecarValueFile(storePath, sidecar)),
	);
	return files.some((file) => !file.endsWith(METADATA_FILE) && !bound.has(file));
};

const isSdk3RecordFile = (file: string, encoded: string) =>
	file.includes('.') && file.slice(0, file.lastIndexOf('.')) === encoded;

const findRecordFile = (storePath: string, key: string) => {
	const encoded = encodeRecordKey(key);
	const bound = readKvsRecordMetadata(storePath, key)?.filename;

	for (const name of bound ? [bound, encoded] : [encoded]) {
		if (statSync(join(storePath, name), { throwIfNoEntry: false })?.isFile()) return name;
	}

	// In SDK 4 and Python stores `KEY.json` is a different record.
	if (!isSdk3Store(storePath)) return undefined;

	return readdirSync(storePath).find((file) => !file.endsWith(METADATA_FILE) && isSdk3RecordFile(file, encoded));
};

const assertValidKey = (key: string) => {
	const encoded = encodeRecordKey(key);

	if (['', '.', '..'].includes(encoded) || encoded.endsWith(METADATA_FILE)) {
		throw new Error(`Invalid record key: ${JSON.stringify(key)}`);
	}
};

const writeSdk3Record = async (storePath: string, key: string, value: string | Buffer, contentType: string) => {
	const encoded = encodeRecordKey(key);
	// SDK 3 reads a record from `KEY.<extension of its content type>`.
	const fileName = `${encoded}.${mime.getExtension(contentType) ?? 'bin'}`;
	const stale = readdirSync(storePath).filter(
		(file) => file !== fileName && (file === encoded || isSdk3RecordFile(file, encoded)),
	);
	await Promise.all(stale.map(async (file) => rm(join(storePath, file))));
	await writeFile(join(storePath, fileName), value);
};

export const outputLocalRecord = async (key: string) => {
	const storePath = getLocalKeyValueStorePath();
	const fileName = findRecordFile(storePath, key);
	if (!fileName) return;

	await pipeline(createReadStream(join(storePath, fileName)), process.stdout, { end: false });
};

export const setLocalRecord = async (key: string, value: string | Buffer, contentType: string) => {
	assertValidKey(key);

	const storePath = getLocalKeyValueStorePath();
	await mkdir(storePath, { recursive: true });

	if (isSdk3Store(storePath)) {
		await writeSdk3Record(storePath, key, value, contentType);
		return;
	}

	const encoded = encodeRecordKey(key);
	const previous = readKvsRecordMetadata(storePath, key)?.filename;
	if (previous && previous !== encoded) await rm(join(storePath, previous), { force: true });
	await writeKvsRecord({ storePath, key, fileName: encoded, contentType, body: value });
};

export const deleteLocalRecord = async (key: string) => {
	assertValidKey(key);

	const storePath = getLocalKeyValueStorePath();
	const fileName = findRecordFile(storePath, key);
	await deleteKvsRecord(join(storePath, fileName ?? encodeRecordKey(key)), key);
};

export const pushLocalItems = async (items: Record<string, unknown> | Record<string, unknown>[]) => {
	const datasetPath = getLocalDatasetPath();
	const metadataPath = join(datasetPath, METADATA_FILE);
	await mkdir(datasetPath, { recursive: true });

	const toPush = Array.isArray(items) ? items : [items];
	const metadata: Record<string, unknown> | undefined = existsSync(metadataPath)
		? JSON.parse(await readFile(metadataPath, 'utf8'))
		: undefined;
	// JS SDK 4 uses camelCase, Python snake_case.
	const countKey = metadata && 'item_count' in metadata ? 'item_count' : 'itemCount';
	const itemFiles = readdirSync(datasetPath).filter((file) => /^\d+\.json$/.test(file));

	// SDK 4 and Python number new items from the count, not the files. JS SDK 3 has no metadata and counts the files.
	const count =
		typeof metadata?.[countKey] === 'number'
			? metadata[countKey]
			: Math.max(0, ...itemFiles.map((file) => Number.parseInt(file, 10)));

	await Promise.all(
		toPush.map(async (item, index) =>
			writeFile(join(datasetPath, `${String(count + index + 1).padStart(9, '0')}.json`), JSON.stringify(item, null, 2)),
		),
	);

	if (metadata) {
		await writeFile(metadataPath, JSON.stringify({ ...metadata, [countKey]: count + toPush.length }, null, 2));
	}
};
