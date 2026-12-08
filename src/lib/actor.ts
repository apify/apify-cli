import process from 'node:process';
import { pipeline } from 'node:stream/promises';

import type { ApifyClientOptions } from 'apify-client';
import { ApifyClient } from 'apify-client';

import { ACTOR_ENV_VARS, APIFY_ENV_VARS, KEY_VALUE_STORE_KEYS, LOCAL_ACTOR_ENV_VARS } from '@apify/consts';

import { describeAuthFailure, getApifyClientOptionsForToken, resolveAuth } from './auth.js';
import { deleteLocalRecord, outputLocalRecord, pushLocalItems, setLocalRecord } from './local-storage.js';

export const APIFY_STORAGE_TYPES = {
	KEY_VALUE_STORE: 'KEY_VALUE_STORE',
	DATASET: 'DATASET',
	REQUEST_QUEUE: 'REQUEST_QUEUE',
} as const;

// On the platform the default storages are reached through the API; locally they are the SDK's files under `storage/`.
const isAtHome = () => Reflect.has(process.env, APIFY_ENV_VARS.IS_AT_HOME);

/**
 * Returns an ApifyClient authenticated with the logged-in user's token.
 * @param options - ApifyClient options
 */
export const getApifyStorageClient = async (options: ApifyClientOptions = {}) => {
	const auth = await resolveAuth();
	if (!auth) {
		throw new Error(describeAuthFailure(auth));
	}

	return new ApifyClient({
		...getApifyClientOptionsForToken(auth.token),
		...options,
	});
};

/**
 * Returns default storage id based on environment variables.
 * Throws error if not set and Actor running on platform.
 * @param storeType
 */
export const getDefaultStorageId = (storeType: (typeof APIFY_STORAGE_TYPES)[keyof typeof APIFY_STORAGE_TYPES]) => {
	const envVarName = ACTOR_ENV_VARS[`DEFAULT_${storeType}_ID`];

	return process.env[envVarName] || LOCAL_ACTOR_ENV_VARS[envVarName];
};

/**
 * Outputs value of record into standard output of the command.
 * @param key - Record key
 */
export const outputRecordFromDefaultStore = async (key: string) => {
	if (!isAtHome()) return outputLocalRecord(key);

	const apifyClient = await getApifyStorageClient();
	const defaultStoreId = getDefaultStorageId(APIFY_STORAGE_TYPES.KEY_VALUE_STORE);
	const record = await apifyClient.keyValueStore(defaultStoreId).getRecord(key, { stream: true });
	// If record does not exist return empty string.
	if (!record) return;

	await pipeline(record.value, process.stdout, { end: false });
};

export const setRecordInDefaultStore = async (key: string, value: string | Buffer, contentType: string) => {
	if (!isAtHome()) return setLocalRecord(key, value, contentType);

	const apifyClient = await getApifyStorageClient();
	await apifyClient
		.keyValueStore(getDefaultStorageId(APIFY_STORAGE_TYPES.KEY_VALUE_STORE))
		.setRecord({ key, value: value as string, contentType });
};

export const deleteRecordFromDefaultStore = async (key: string) => {
	if (!isAtHome()) return deleteLocalRecord(key);

	const apifyClient = await getApifyStorageClient();
	await apifyClient.keyValueStore(getDefaultStorageId(APIFY_STORAGE_TYPES.KEY_VALUE_STORE)).deleteRecord(key);
};

export const pushItemsToDefaultDataset = async (items: Record<string, unknown> | Record<string, unknown>[]) => {
	if (!isAtHome()) return pushLocalItems(items);

	const apifyClient = await getApifyStorageClient();
	await apifyClient.dataset(getDefaultStorageId(APIFY_STORAGE_TYPES.DATASET)).pushItems(items);
};

export const outputInputFromDefaultStore = async () => {
	return outputRecordFromDefaultStore(process.env[ACTOR_ENV_VARS.INPUT_KEY] || KEY_VALUE_STORE_KEYS.INPUT);
};
