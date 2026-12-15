import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { Ajv, ErrorObject } from 'ajv';

import { KEY_VALUE_STORE_KEYS } from '@apify/consts';
import { validateInputSchema } from '@apify/input_schema';
import {
	getDatasetSchemaValidator,
	getKeyValueStoreSchemaValidator,
	getOutputSchemaValidator,
} from '@apify/json_schemas';

import { ACTOR_SPECIFICATION_FOLDER, LOCAL_CONFIG_PATH } from './consts.js';
import { writeKvsRecord } from './kvs-metadata.js';
import { info, warning } from './outputs.js';
import { Ajv2019, getJsonFileContent, getLocalConfig, getLocalKeyValueStorePath } from './utils.js';

// Actor versions on the platform are MAJOR.MINOR with non-negative integers and no leading
// zeros. Three-part SemVer (e.g. "1.0.0") is a build-number format the platform rejects.
// TODO: replace with the shared export from @apify/consts once apify-shared-js #655 lands.
const ACTOR_VERSION_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const DEFAULT_INPUT_SCHEMA_PATHS = [
	'.actor/INPUT_SCHEMA.json',
	'./INPUT_SCHEMA.json',
	'.actor/input_schema.json',
	'./input_schema.json',
];

/**
 * Return the input schema from the default location.
 *
 * When the input schema does not exist, null is returned for schema.
 * In such a case, path would be set to the location
 * where the input schema would be expected to be found (and e.g. can be created there).
 */
export const readInputSchema = async ({
	forcePath,
	cwd,
	throwOnMissing = false,
}: {
	forcePath?: string;
	cwd: string;
	throwOnMissing?: boolean;
}) => {
	if (forcePath) {
		return {
			inputSchema: getJsonFileContent(forcePath),
			inputSchemaPath: forcePath,
		};
	}

	const localConfig = getLocalConfig(cwd);

	if (typeof localConfig?.input === 'object' && localConfig.input !== null) {
		return {
			inputSchema: localConfig.input as Record<string, unknown>,
			inputSchemaPath: null,
		};
	}

	if (typeof localConfig?.input === 'string') {
		const fullPath = join(cwd, ACTOR_SPECIFICATION_FOLDER, localConfig.input);
		const schema = getJsonFileContent(fullPath);

		if (!schema) {
			if (throwOnMissing) {
				throw new Error(`Input schema file not found at ${fullPath} (referenced in '${LOCAL_CONFIG_PATH}').`);
			}

			warning({
				message: `Input schema file not found at ${fullPath} (referenced in '${LOCAL_CONFIG_PATH}').`,
			});

			return {
				inputSchema: null,
				inputSchemaPath: fullPath,
			};
		}

		return {
			inputSchema: schema,
			inputSchemaPath: fullPath,
		};
	}

	for (const path of DEFAULT_INPUT_SCHEMA_PATHS) {
		const fullPath = join(cwd, path);
		if (existsSync(fullPath)) {
			return {
				inputSchema: getJsonFileContent(fullPath),
				inputSchemaPath: fullPath,
			};
		}
	}

	// If not input schema has been found so far, return the first default path
	// where the input schema would be expected.
	return {
		inputSchema: null,
		inputSchemaPath: join(cwd, DEFAULT_INPUT_SCHEMA_PATHS[0]),
	};
};

/**
 * Reads and validates input schema, logging appropriate info messages.
 * Throws an error if the schema is not found or invalid.
 *
 * @param options.forcePath - Optional path to force reading from
 * @param options.cwd - Current working directory
 * @param options.action - Action description for the info message (e.g., "Validating", "Generating types from")
 * @returns The validated input schema and its path
 */
export const readAndValidateInputSchema = async ({
	forcePath,
	cwd,
	getMessage,
}: {
	forcePath?: string;
	cwd: string;
	getMessage: (path: string | null) => string;
}): Promise<{ inputSchema: Record<string, unknown>; inputSchemaPath: string | null }> => {
	const { inputSchema, inputSchemaPath } = await readInputSchema({
		forcePath,
		cwd,
	});

	if (!inputSchema) {
		throw new Error(`Input schema has not been found at ${inputSchemaPath}.`);
	}

	info({ message: getMessage(inputSchemaPath) });

	const validator = new Ajv2019({ strict: false });
	validateInputSchema(validator, inputSchema);

	return { inputSchema, inputSchemaPath };
};

/**
 * Read a storage schema (Dataset or Key-Value Store) from the Actor config.
 *
 * Resolves `storages.<key>` from `.actor/actor.json`:
 * - If it's an object, uses it directly as the embedded schema.
 * - If it's a string, resolves the file path relative to `.actor/`.
 * - If it's missing, returns `null`.
 */
export const readStorageSchema = ({
	cwd,
	key,
	label,
	getRef,
	throwOnMissing = false,
}: {
	cwd: string;
	key: string;
	label: string;
	getRef?: (config: ReturnType<typeof getLocalConfig>) => unknown;
	throwOnMissing?: boolean;
}): { schema: Record<string, unknown>; schemaPath: string | null } | null => {
	const localConfig = getLocalConfig(cwd);

	const ref = getRef ? getRef(localConfig) : (localConfig?.storages as Record<string, unknown> | undefined)?.[key];

	if (typeof ref === 'object' && ref !== null) {
		return {
			schema: ref as Record<string, unknown>,
			schemaPath: null,
		};
	}

	if (typeof ref === 'string') {
		const fullPath = join(cwd, ACTOR_SPECIFICATION_FOLDER, ref);
		const schema = getJsonFileContent(fullPath);

		if (!schema) {
			if (throwOnMissing) {
				throw new Error(`${label} schema file not found at ${fullPath} (referenced in '${LOCAL_CONFIG_PATH}').`);
			}

			warning({
				message: `${label} schema file not found at ${fullPath} (referenced in '${LOCAL_CONFIG_PATH}').`,
			});
			return null;
		}

		return {
			schema,
			schemaPath: fullPath,
		};
	}

	return null;
};

/**
 * Read the Dataset schema from the Actor config.
 * Thin wrapper around `readStorageSchema` for backwards compatibility.
 */
export const readDatasetSchema = ({
	cwd,
}: {
	cwd: string;
}): { datasetSchema: Record<string, unknown>; datasetSchemaPath: string | null } | null => {
	const result = readStorageSchema({ cwd, key: 'dataset', label: 'Dataset' });

	if (!result) {
		return null;
	}

	return {
		datasetSchema: result.schema,
		datasetSchemaPath: result.schemaPath,
	};
};

/**
 * Read the Output schema from the Actor config.
 * Thin wrapper around `readStorageSchema` — reads `output` from the top-level config
 * rather than `storages.<key>`.
 */
export const readOutputSchema = ({
	cwd,
}: {
	cwd: string;
}): { outputSchema: Record<string, unknown>; outputSchemaPath: string | null } | null => {
	const result = readStorageSchema({ cwd, key: 'output', label: 'Output', getRef: (config) => config?.output });

	if (!result) {
		return null;
	}

	return {
		outputSchema: result.schema,
		outputSchemaPath: result.schemaPath,
	};
};

export function validateActorVersion(config: Record<string, unknown>): void {
	if (config.version === undefined) {
		return;
	}

	if (typeof config.version === 'string' && ACTOR_VERSION_REGEX.test(config.version)) {
		return;
	}

	const received = typeof config.version === 'string' ? `"${config.version}"` : JSON.stringify(config.version);

	throw new Error(
		`Actor version in '${LOCAL_CONFIG_PATH}' must be in MAJOR.MINOR format, for example "1.0". Received ${received}.`,
	);
}

/**
 * Goes to the Actor directory and creates INPUT.json file from the input schema prefills.

 */
export const createPrefilledInputFileFromInputSchema = async (actorFolderDir: string) => {
	let inputFile = {};
	try {
		const { inputSchema } = await readInputSchema({ cwd: actorFolderDir });

		if (inputSchema) {
			/**
			 * TODO: The logic is copied from @apify-packages/actor -> getPrefillFromInputSchema
			 * It is not possible to install the package here because it is private
			 * We should move it to @apify/input_schema and use it from there.
			 */
			const validator = new Ajv2019({ strict: false });
			validateInputSchema(validator, inputSchema);

			// inputFile = _.mapObject(inputSchema.properties as any, (fieldSchema) =>
			// 	fieldSchema.type === 'boolean' || fieldSchema.editor === 'hidden'
			// 		? fieldSchema.default
			// 		: fieldSchema.prefill,
			// );
			inputFile = Object.entries(inputSchema.properties as any).reduce(
				(acc, [key, fieldSchema]: [string, any]) => {
					acc[key] =
						fieldSchema.type === 'boolean' || fieldSchema.editor === 'hidden'
							? fieldSchema.default
							: fieldSchema.prefill;

					return acc;
				},
				{} as Record<string, any>,
			);
		}
	} catch (err) {
		warning({
			message: `Could not create default input based on input schema, creating empty input instead. Cause: ${
				(err as Error).message
			}`,
		});
	} finally {
		await writeKvsRecord({
			storePath: join(actorFolderDir, getLocalKeyValueStorePath()),
			key: KEY_VALUE_STORE_KEYS.INPUT,
			fileName: `${KEY_VALUE_STORE_KEYS.INPUT}.json`,
			contentType: 'application/json; charset=utf-8',
			body: JSON.stringify(inputFile, null, '\t'),
		});
	}
};

export const getDefaultsFromInputSchema = (inputSchema: any) => {
	const defaults: Record<string, unknown> = {};

	for (const [key, fieldSchema] of Object.entries<any>(inputSchema.properties)) {
		if (fieldSchema.default !== undefined) {
			defaults[key] = fieldSchema.default;
		}
	}

	return defaults;
};

function formatSchemaValidationErrors(errors: ErrorObject[], schemaName: string): string {
	const details = errors
		.map((err) => {
			const path = err.instancePath ? ` at ${err.instancePath}` : '';
			return `  - ${err.message}${path}`;
		})
		.join('\n');

	return `${schemaName} schema is not valid:\n${details}`;
}

export function validateDatasetSchema(schema: Record<string, unknown>): void {
	const validate = getDatasetSchemaValidator();
	if (!validate(schema)) {
		throw new Error(formatSchemaValidationErrors(validate.errors!, 'Dataset'));
	}
}

export function validateOutputSchema(schema: Record<string, unknown>): void {
	const validate = getOutputSchemaValidator();
	if (!validate(schema)) {
		throw new Error(formatSchemaValidationErrors(validate.errors!, 'Output'));
	}
}

export function validateKvsSchema(schema: Record<string, unknown>): void {
	const validate = getKeyValueStoreSchemaValidator();
	if (!validate(schema)) {
		throw new Error(formatSchemaValidationErrors(validate.errors!, 'Key-Value Store'));
	}
}

// Lots of code copied from @apify-packages/actor, this really should be moved to the shared input_schema package
export const getAjvValidator = (inputSchema: any, ajvInstance: Ajv) => {
	const copyOfSchema = structuredClone(inputSchema);
	copyOfSchema.required = [];

	for (const [inputSchemaFieldKey, inputSchemaField] of Object.entries<any>(copyOfSchema.properties)) {
		// `required` field doesn't need to be present in input schema
		const isRequired = inputSchema.required?.includes(inputSchemaFieldKey);
		const hasDefault = inputSchemaField.default !== undefined;

		if (isRequired && !hasDefault) {
			// If field is required but has default, we act like it's optional because we always have value to use
			copyOfSchema.required.push(inputSchemaFieldKey);
			if (inputSchemaField.type === 'array') {
				// If array is required, it has to have at least 1 item.
				inputSchemaField.minItems = Math.max(1, inputSchemaField.minItems || 0);
			}
		}
	}

	delete copyOfSchema.$schema;

	return ajvInstance.compile(copyOfSchema);
};
