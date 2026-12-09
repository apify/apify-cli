import { existsSync, renameSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import process from 'node:process';

import type { ExecaError } from 'execa';
import mime from 'mime';
import { minVersion } from 'semver';

import { ACTOR_ENV_VARS, APIFY_ENV_VARS, META_ORIGINS } from '@apify/consts';
import { validateInputSchema, validateInputUsingValidator } from '@apify/input_schema';

import { lookUpProfile } from '../lib/auth-file.js';
import { type ResolvedAuth, resolveAuth } from '../lib/auth.js';
import { ApifyCommand, StdinMode } from '../lib/command-framework/apify-command.js';
import { Flags } from '../lib/command-framework/flags.js';
import { getInputOverride } from '../lib/commands/resolve-input.js';
import {
	CommandExitCodes,
	DEFAULT_LOCAL_STORAGE_DIR,
	INTERRUPT_SIGNALS,
	LEGACY_LOCAL_STORAGE_DIR,
	MINIMUM_SUPPORTED_PYTHON_VERSION,
	SUPPORTED_NODEJS_VERSION,
} from '../lib/consts.js';
import { warnDeprecated } from '../lib/env-vars/deprecations.js';
import { describeMalformedLines, describeShellOverrides, readDotEnv } from '../lib/env-vars/dotenv.js';
import { hasLegacyEnvVars } from '../lib/env-vars/legacy.js';
import { execWithLog } from '../lib/exec.js';
import { useActorConfig } from '../lib/hooks/useActorConfig.js';
import { ProjectLanguage, useCwdProject } from '../lib/hooks/useCwdProject.js';
import { useModuleVersion } from '../lib/hooks/useModuleVersion.js';
import { CRAWLEE_INPUT_KEY_ENV, resolveInputKey, TEMP_INPUT_KEY_PREFIX } from '../lib/input-key.js';
import { getAjvValidator, getDefaultsFromInputSchema, readInputSchema } from '../lib/input_schema.js';
import { deleteKvsRecord, writeKvsRecord } from '../lib/kvs-metadata.js';
import { getAccessToken, OAuthSessionError } from '../lib/oauth/session.js';
import { error, info, warning } from '../lib/outputs.js';
import { replaceSecretsValue } from '../lib/secrets.js';
import { DEFAULT_LOCAL_SERVER_PORT, watchLocalServerReadiness } from '../lib/server-actor.js';
import type { AuthJSON } from '../lib/types.js';
import {
	Ajv2019,
	checkIfStorageIsEmpty,
	getLocalInput,
	getLocalKeyValueStorePath,
	getLocalStorageDir,
	getCurrentUserInfo,
	isNodeVersionSupported,
	isPythonVersionSupported,
	type LocalInput,
	purgeDefaultDataset,
	purgeDefaultKeyValueStore,
	purgeDefaultQueue,
} from '../lib/utils.js';
import { cliDebugPrint } from '../lib/utils/cliDebugPrint.js';

interface TempInputResult {
	tempInputKey: string;
	tempInputFilePath: string;
}

interface OverwrittenInputResult {
	existingInput: LocalInput | undefined;
	inputKey: string;
	inputFilePath: string;
	writtenAt: number;
}

type ValidateAndStoreInputResult = TempInputResult | OverwrittenInputResult;

/**
 * Write the input as a record, so a storage client resolves the bare key to `<key>.json`
 * through the sidecar instead of probing extensions.
 */
const writeInputRecord = async (storePath: string, key: string, input: Record<string, unknown>) =>
	writeKvsRecord({
		storePath,
		key,
		fileName: `${key}.json`,
		contentType: 'application/json; charset=utf-8',
		body: JSON.stringify(input, null, 2),
	});

enum RunType {
	DirectFile = 0,
	Module = 1,
	Script = 2,
}

// An OAuth-issued token lives for an hour. The Actor process gets a token with at least this much of it
// left; when a refresh cannot deliver that (e.g. offline), the user is told how long the run can rely on it.
const LOCAL_RUN_MIN_TOKEN_LIFETIME_MS = 45 * 60_000;

async function resolveTokenForLocalRun(auth: ResolvedAuth | undefined): Promise<string | undefined> {
	const userId = auth?.profile?.id;
	if (!userId || lookUpProfile(userId).profile?.authMethod !== 'oauth2') return auth?.token;

	const token = await getAccessToken(userId, { minRemainingMs: LOCAL_RUN_MIN_TOKEN_LIFETIME_MS });

	const remainingMs = Date.parse(lookUpProfile(userId).profile?.expiresAt ?? '') - Date.now();
	if (Number.isFinite(remainingMs) && remainingMs < LOCAL_RUN_MIN_TOKEN_LIFETIME_MS) {
		warning({
			message:
				`Your login session token expires in about ${Math.max(0, Math.round(remainingMs / 60_000))} minutes and could not be refreshed; ` +
				`a local run longer than that loses Apify API access. For long runs, set the APIFY_TOKEN environment variable to an API token from Apify Console.`,
		});
	}

	return token;
}

export class RunCommand extends ApifyCommand<typeof RunCommand> {
	static override name = 'run' as const;

	static override enableProfileFlag = true;

	static override description =
		`Executes Actor locally with simulated Apify environment variables.\n` +
		`Stores data in local '${DEFAULT_LOCAL_STORAGE_DIR}' directory.\n` +
		`Loads variables from a '.env' file in the Actor directory; they override the other sources.\n\n` +
		`NOTE: For Node.js Actors, customize behavior by modifying the 'start' script in package.json file.`;

	static override group = 'Local Actor Development';

	static override examples = [
		{
			description: 'Run the Actor in the current directory with the stored input.',
			command: 'apify run',
		},
		{
			description: 'Run and purge the default storage first (dataset, request queue, key-value store).',
			command: 'apify run --purge',
		},
		{
			description: 'Run with inline JSON input (overrides the stored INPUT).',
			command: `apify run --input '{"startUrls":[{"url":"https://example.com"}]}'`,
		},
		{
			description: 'Run with input from a file.',
			command: 'apify run --input-file ./input.json',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-run';

	static override flags = {
		purge: Flags.boolean({
			char: 'p',
			description:
				'Whether to purge the default request queue, dataset and key-value store before the run starts.\nFor crawlee projects, this is the default behavior, and the flag is optional.\nUse `--no-purge` to keep the storage folder intact.',
			required: false,
			default: true,
			exclusive: ['resurrect'],
		}),
		resurrect: Flags.boolean({
			description: 'Whether to keep the default request queue, dataset and key-value store before the run starts.',
			required: false,
			default: false,
			exclusive: ['purge'],
		}),
		entrypoint: Flags.string({
			description: [
				'Optional entrypoint for running with injected environment variables.',
				'\n',
				'For Python, it is the module name, or a path to a file.',
				'\n',
				'For Node.js, it is the npm script name, or a path to a JS/MJS file.',
				'You can also pass in a directory name, provided that directory contains an "index.js" file.',
			].join(' '),
			required: false,
		}),
		input: Flags.string({
			char: 'i',
			description: 'Optional JSON input to be given to the Actor.',
			required: false,
			stdin: StdinMode.Stringified,
			exclusive: ['input-file'],
		}),
		'input-file': Flags.string({
			aliases: ['if'],
			description:
				'Optional path to a JSON file with input for the Actor. To read from standard input and wait until all input arrives, use `-`. Without this flag or `--input`, the CLI still reads standard input, but stops waiting if input is slow to start or pauses.',
			required: false,
			stdin: StdinMode.Stringified,
			exclusive: ['input'],
		}),
		'allow-missing-secrets': Flags.boolean({
			description: 'Allow the command to continue even when secret values are not found in the local secrets storage.',
			required: false,
			default: false,
		}),
		server: Flags.boolean({
			aliases: ['standby'],
			description:
				'Run the Actor the way the platform starts it for its server interface: sets APIFY_META_ORIGIN=STANDBY ' +
				'and the web server port, then sends the readiness probe and prints the local URL.',
			required: false,
			default: false,
		}),
		port: Flags.integer({
			description: `The port the Actor's web server listens on. Use with --server. Defaults to ${DEFAULT_LOCAL_SERVER_PORT}.`,
			required: false,
		}),
	};

	async run() {
		const cwd = process.cwd();

		if (this.flags.port !== undefined && !this.flags.server) {
			throw new Error('The --port flag can only be used together with --server.');
		}

		let authFailure: string | undefined;
		const auth = await resolveAuth().catch((err): undefined => {
			// A dead login session must not stop a local run; the Actor just runs without Apify API access.
			if (!(err instanceof OAuthSessionError)) throw err;
			authFailure = err.message;
			return undefined;
		});
		const token = await resolveTokenForLocalRun(auth);
		// This only fills in two env vars for the child, so a failed lookup must not stop the run.
		const { proxy, id: userId } = await getCurrentUserInfo().catch((err): AuthJSON => {
			cliDebugPrint('[run] could not resolve the account behind the token', { error: err });
			return {};
		});

		const localConfigResult = await useActorConfig({ cwd });

		if (localConfigResult.isErr()) {
			const { message, cause } = localConfigResult.unwrapErr();

			error({ message: `${message}${cause ? `\n  ${cause.message}` : ''}` });
			process.exitCode = CommandExitCodes.InvalidActorJson;
			return;
		}

		const { config: localConfig } = localConfigResult.unwrap();

		if (hasLegacyEnvVars(localConfig)) warnDeprecated('environmentVariables', this.telemetryData);

		// Read .env before purging storage or writing input, so an unreadable file stops the run with nothing changed.
		const dotEnv = readDotEnv(cwd);
		const malformedLinesWarning = describeMalformedLines(dotEnv);
		if (malformedLinesWarning) warning({ message: malformedLinesWarning });
		const shellOverridesWarning = describeShellOverrides(dotEnv, process.env, process.platform);
		if (shellOverridesWarning) warning({ message: shellOverridesWarning });
		const dotEnvVars = dotEnv.vars;
		cliDebugPrint('[run] loaded .env', { keys: Object.keys(dotEnvVars).length });

		if (localConfig!.usesStandbyMode && !this.flags.server) {
			info({
				message:
					'This Actor has a server interface ("usesStandbyMode" in actor.json). ' +
					'Pass --server to run it the way the platform does for HTTP requests.',
			});
		}

		const actualStoragePath = getLocalStorageDir();
		const resolvedInputKey = resolveInputKey();

		const projectRuntimeResult = await useCwdProject({ cwd });

		if (projectRuntimeResult.isErr()) {
			error({ message: projectRuntimeResult.unwrapErr().message });
			process.exitCode = CommandExitCodes.InvalidActorJson;
			return;
		}

		const project = projectRuntimeResult.unwrap();
		const { type, entrypoint: cwdEntrypoint, runtime } = project;

		if (project.warnings?.length) {
			for (const w of project.warnings) {
				warning({ message: w });
			}
		}

		if (type === ProjectLanguage.Unknown) {
			throw new Error(
				'Actor is of an unknown format.' +
					` Make sure your project is supported by Apify CLI (either a package.json file is present, or a Python entrypoint could be found) or you are in a migrated Scrapy project.`,
			);
		}

		if (!runtime) {
			switch (type) {
				case ProjectLanguage.JavaScript:
					error({
						message: `No Node.js detected! Please install Node.js ${SUPPORTED_NODEJS_VERSION} (or higher) to be able to run Node.js Actors locally.`,
					});
					break;
				case ProjectLanguage.Scrapy:
				case ProjectLanguage.Python:
					error({
						message: `No Python detected! Please install Python ${MINIMUM_SUPPORTED_PYTHON_VERSION} (or higher) to be able to run Python Actors locally.`,
					});
					break;
				default:
					error({
						message: `No runtime detected! Make sure you have Python ${MINIMUM_SUPPORTED_PYTHON_VERSION} (or higher) or Node.js ${SUPPORTED_NODEJS_VERSION} (or higher) installed.`,
					});
			}

			return;
		}

		let runType: RunType;
		let entrypoint: string;

		if (this.flags.entrypoint) {
			entrypoint = this.flags.entrypoint;

			const entrypointPath = join(cwd, this.flags.entrypoint);

			const entrypointStat = await stat(entrypointPath).catch(() => null);

			if (entrypointStat?.isDirectory()) {
				// Directory -> We just try to run it as a module (in python, it needs to have a main.py file, in node.js, an index.(m)js file)
				runType = RunType.Module;
			}
			// File -> ./src/file for example (running custom scripts)
			else if (entrypointStat?.isFile()) {
				runType = RunType.DirectFile;
			}
			// If it's not a file, or a directory, we just let it be a script
			else {
				runType = RunType.Script;
			}
		} else if (cwdEntrypoint?.script) {
			runType = RunType.Script;
			entrypoint = cwdEntrypoint.script;
		} else if (cwdEntrypoint?.path) {
			runType = type !== ProjectLanguage.JavaScript ? RunType.Module : RunType.DirectFile;
			entrypoint = cwdEntrypoint.path;
		} else {
			error({
				message: `No entrypoint detected! Please provide an entrypoint using the --entrypoint flag, or make sure your project has an entrypoint.`,
			});

			return;
		}

		const legacyStoragePath = resolve(cwd, LEGACY_LOCAL_STORAGE_DIR);
		const resolvedStoragePath = resolve(cwd, actualStoragePath);

		if (existsSync(legacyStoragePath) && !existsSync(resolvedStoragePath)) {
			renameSync(legacyStoragePath, resolvedStoragePath);
			warning({
				message:
					`The legacy 'apify_storage' directory was renamed to '${actualStoragePath}' to align it with Apify SDK v3.` +
					' Contents were left intact.',
			});
		}

		const crawleeVersion = await useModuleVersion({
			moduleName: 'crawlee',
			project,
		});

		let CRAWLEE_PURGE_ON_START = '0';

		// Mark resurrect as a special case of --no-purge
		if (this.flags.resurrect) {
			this.flags.purge = false;
		}

		// Purge stores
		if (this.flags.purge) {
			CRAWLEE_PURGE_ON_START = '1';

			if (crawleeVersion.isNone()) {
				await Promise.all([purgeDefaultQueue(), purgeDefaultKeyValueStore(resolvedInputKey), purgeDefaultDataset()]);
				info({ message: 'All default local stores were purged.' });
			}
		}

		if (!this.flags.purge) {
			const isStorageEmpty = await checkIfStorageIsEmpty(resolvedInputKey);

			if (!isStorageEmpty && !this.flags.resurrect) {
				warning({
					message:
						'The storage directory contains a previous state, the Actor will continue where it left off. ' +
						'To start from the initial state, use --purge parameter to clean the storage directory.',
				});
			}
		}

		// Select correct input and validate it
		const inputOverride = await getInputOverride(cwd, this.flags.input, this.flags.inputFile);

		// Means we couldn't resolve input, so we should exit
		if (inputOverride === false) {
			return;
		}

		const storedInputResults = await this.validateAndStoreInput(inputOverride, resolvedInputKey);

		// When a temp input file was created, disable crawlee's purge so it doesn't
		// delete the temp file (its name doesn't match the input key regex that purge skips).
		// Also determine the effective input key for env vars (temp key overrides resolved key).
		let effectiveInputKey = resolvedInputKey;
		if (storedInputResults && 'tempInputKey' in storedInputResults) {
			if (this.flags.purge && crawleeVersion.isSome()) {
				// Crawlee would have purged on start, but we need to disable that to protect
				// the temp file. Purge from CLI side instead, preserving both input files.
				await Promise.all([
					purgeDefaultQueue(),
					purgeDefaultKeyValueStore(resolvedInputKey, storedInputResults.tempInputKey),
					purgeDefaultDataset(),
				]);
			}
			CRAWLEE_PURGE_ON_START = '0';
			effectiveInputKey = storedInputResults.tempInputKey;
		}

		// Attach env vars from local config files.
		// Set all three input key env vars so both Node.js and Python SDKs pick up the resolved key.
		const localEnvVars: Record<string, string> = {
			[APIFY_ENV_VARS.LOCAL_STORAGE_DIR]: actualStoragePath,
			CRAWLEE_STORAGE_DIR: actualStoragePath,
			CRAWLEE_PURGE_ON_START,
			[ACTOR_ENV_VARS.INPUT_KEY]: effectiveInputKey,
			[APIFY_ENV_VARS.INPUT_KEY]: effectiveInputKey,
			[CRAWLEE_INPUT_KEY_ENV]: effectiveInputKey,
		};

		const serverPort = this.flags.port ?? DEFAULT_LOCAL_SERVER_PORT;

		if (this.flags.server) {
			localEnvVars[APIFY_ENV_VARS.META_ORIGIN] = META_ORIGINS.STANDBY;
			localEnvVars[ACTOR_ENV_VARS.WEB_SERVER_PORT] = String(serverPort);
			// The platform still injects the legacy name, and older templates read it.
			localEnvVars[ACTOR_ENV_VARS.STANDBY_PORT] = String(serverPort);
			localEnvVars[ACTOR_ENV_VARS.STANDBY_URL] = `http://localhost:${serverPort}`;
		}

		if (proxy && proxy.password) localEnvVars[APIFY_ENV_VARS.PROXY_PASSWORD] = proxy.password;
		if (userId) localEnvVars[APIFY_ENV_VARS.USER_ID] = userId;
		if (token) localEnvVars[APIFY_ENV_VARS.TOKEN] = token;
		if (localConfig!.environmentVariables) {
			// .env wins over these names anyway, so a secret they reference doesn't need to be in the local secrets store.
			const environmentVariables = Object.fromEntries(
				Object.entries(localConfig!.environmentVariables as Record<string, string>).filter(
					([name]) => !Object.hasOwn(dotEnvVars, name),
				),
			);
			const updatedEnv = replaceSecretsValue(environmentVariables, undefined, {
				allowMissing: this.flags.allowMissingSecrets,
			});
			Object.assign(localEnvVars, updatedEnv);
		}

		Object.assign(localEnvVars, dotEnvVars);

		// localEnvVars must take priority so the CLI can redirect the SDK to temp input files
		const env = { ...process.env, ...localEnvVars };

		if (!auth) {
			warning({
				message:
					authFailure ??
					'You are not logged in with your Apify Account. Some features like Apify Proxy will not work. Call "apify login" to fix that.',
			});
		}

		const readinessProbe = new AbortController();

		if (this.flags.server) {
			void watchLocalServerReadiness(serverPort, readinessProbe.signal);
		}

		try {
			switch (type) {
				case ProjectLanguage.JavaScript: {
					const minimumSupportedNodeVersion = minVersion(SUPPORTED_NODEJS_VERSION);

					if (isNodeVersionSupported(runtime.version)) {
						// --max-http-header-size=80000
						// Increases default size of headers. The original limit was 80kb, but from node 10+ they decided to lower it to 8kb.
						// However they did not think about all the sites there with large headers,
						// so we put back the old limit of 80kb, which seems to work just fine.
						env.NODE_OPTIONS = env.NODE_OPTIONS
							? `${env.NODE_OPTIONS} --max-http-header-size=80000`
							: '--max-http-header-size=80000';
					} else {
						warning({
							message:
								`You are running Node.js version ${runtime.version}, which is no longer supported. ` +
								`Please upgrade to Node.js version ${minimumSupportedNodeVersion} or later.`,
						});
					}

					if (runType === RunType.DirectFile || runType === RunType.Module) {
						await execWithLog({
							cmd: runtime.executablePath,
							args: [entrypoint],
							opts: { env, cwd },
							forwardSignals: INTERRUPT_SIGNALS,
						});
					} else {
						// Assert the package.json content for scripts
						const packageJson = await readFile(join(cwd, 'package.json'), 'utf8').catch(() => '{}');
						const packageJsonObj = JSON.parse(packageJson);

						if (!packageJsonObj.scripts) {
							throw new Error(
								'No scripts were found in package.json. Please set it up for your project. ' +
									'For more information about that call "apify help run".',
							);
						}

						if (!packageJsonObj.scripts[entrypoint]) {
							throw new Error(
								`The script "${entrypoint}" was not found in package.json. Please set it up for your project. ` +
									'For more information about that call "apify help run".',
							);
						}

						if (!runtime.pmPath) {
							throw new Error(
								'No npm executable found! Please make sure your Node.js runtime has npm installed if you want to run package.json scripts locally.',
							);
						}

						await execWithLog({
							cmd: runtime.pmPath,
							args: ['run', entrypoint],
							opts: { env, cwd },
							overrideCommand: runtime.pmName,
							forwardSignals: INTERRUPT_SIGNALS,
						});
					}

					break;
				}
				case ProjectLanguage.Python:
				case ProjectLanguage.Scrapy: {
					if (!isPythonVersionSupported(runtime.version)) {
						error({
							message: `Python Actors require Python ${MINIMUM_SUPPORTED_PYTHON_VERSION} or higher, but you have Python ${runtime.version}!`,
						});
						error({
							message: `Please install Python ${MINIMUM_SUPPORTED_PYTHON_VERSION} or higher to be able to run Python Actors locally.`,
						});

						return;
					}

					if (runType === RunType.Module) {
						await execWithLog({
							cmd: runtime.executablePath,
							args: ['-m', entrypoint],
							opts: { env, cwd },
							forwardSignals: INTERRUPT_SIGNALS,
						});
					} else {
						await execWithLog({
							cmd: runtime.executablePath,
							args: [entrypoint],
							opts: { env, cwd },
							forwardSignals: INTERRUPT_SIGNALS,
						});
					}

					break;
				}
				default:
					error({
						message: `Failed to detect the language of your project. Please report this issue to the Apify team with your project structure over at https://github.com/apify/apify-cli/issues`,
					});
			}
		} catch (err) {
			// Propagate the child's failure so the CLI exits non-zero (e.g. for CI/shell chains).
			// The command framework only defaults exitCode to 1; preserve the Actor's own code when present.
			process.exitCode = (err as ExecaError).exitCode ?? 1;
		} finally {
			readinessProbe.abort();

			if (storedInputResults) {
				if ('tempInputKey' in storedInputResults) {
					// Temp input record: just delete it, user's INPUT.json was never touched
					await deleteKvsRecord(storedInputResults.tempInputFilePath, storedInputResults.tempInputKey);
				} else if (storedInputResults.existingInput) {
					// Check if the input file was modified since we modified it. If it was, we abort the re-overwrite and warn the user
					const stats = await stat(storedInputResults.inputFilePath);

					const mtime = Math.trunc(stats.mtimeMs);

					// If its in a 5ms range, we assume the file was modified (realistically impossible)
					if (mtime - storedInputResults.writtenAt >= 5) {
						warning({
							message: `The "${storedInputResults.inputFilePath}" file was overwritten during the run. The CLI will not undo the setting of missing default fields from your input schema.`,
						});

						// eslint-disable-next-line no-unsafe-finally -- we do not return anything in the commands anyways
						return;
					}

					// Overwrite with the original input
					await writeFile(storedInputResults.inputFilePath, storedInputResults.existingInput.body);
				} else {
					// No file -> we made it -> we delete it
					await deleteKvsRecord(storedInputResults.inputFilePath, storedInputResults.inputKey);
				}
			}
		}
	}

	/**
	 * Validates the input against the input schema and writes to disk only when necessary.
	 * When the user already has an input file and no override is provided, it writes the
	 * merged defaults to a separate temp file so the user's file is never touched.
	 * The caller redirects the SDK to the temp file via the ACTOR_INPUT_KEY env var.
	 * @param inputOverride Optional input received through command flags
	 * @param resolvedInputKey The input key resolved from env vars (default "INPUT")
	 */
	private async validateAndStoreInput(
		inputOverride?: { input: Record<string, unknown>; source: string },
		resolvedInputKey = 'INPUT',
	): Promise<ValidateAndStoreInputResult | null> {
		const { inputSchema } = await readInputSchema({ cwd: process.cwd() });
		const localStorePath = resolve(process.cwd(), getLocalKeyValueStorePath());

		if (!inputSchema) {
			if (!inputOverride) {
				return null;
			}

			// We cannot validate input schema if it is not found -> default to no validation and overriding if flags are given
			// Write the override to a temp file so the user's input file is never touched.
			await mkdir(localStorePath, { recursive: true });

			const tempInputKey = `${TEMP_INPUT_KEY_PREFIX}${resolvedInputKey}`;
			const tempInputFilePath = join(localStorePath, `${tempInputKey}.json`);

			await writeInputRecord(localStorePath, tempInputKey, inputOverride.input);

			return {
				tempInputKey,
				tempInputFilePath,
			};
		}

		// Step 1: validate the input schema
		const validator = new Ajv2019({ strict: false, unicodeRegExp: false });
		validateInputSchema(validator, inputSchema); // This one throws an error in a case of invalid schema.

		const defaults = getDefaultsFromInputSchema(inputSchema);
		const compiledInputSchema = getAjvValidator(inputSchema, validator);

		// Step 2: try to fetch the existing input from the local storage
		const existingInput = getLocalInput(process.cwd(), resolvedInputKey);

		// Prepare the file path for where we'll temporarily store the validated input
		const inputFilePath = join(localStorePath, existingInput?.fileName ?? `${resolvedInputKey}.json`);

		let errorHeader: string;

		switch (inputOverride?.source) {
			case 'stdin':
				errorHeader = 'The input provided through standard input is invalid. Please fix the following errors:\n';
				break;
			case 'input':
				errorHeader = 'The input provided through the --input flag is invalid. Please fix the following errors:\n';
				break;
			default:
				if (inputOverride) {
					errorHeader = `The input provided through the ${inputOverride.source} file is invalid. Please fix the following errors:\n`;
				} else {
					errorHeader = 'The input in your storage is invalid. Please fix the following errors:\n';
				}
				break;
		}

		// Step 2. If there is an input override, we validate it and store it
		if (inputOverride) {
			const fullInputOverride = {
				...defaults,
				...inputOverride.input,
			};

			const errors = validateInputUsingValidator(compiledInputSchema, inputSchema, fullInputOverride);

			if (errors.length > 0) {
				throw new Error(
					`${errorHeader}${errors.map((e) => `  - ${e.message.replace('Field input.', 'Field ')}`).join('\n')}`,
				);
			}

			// Write to a temp file so the user's input file is never touched.
			const tempInputKey = `${TEMP_INPUT_KEY_PREFIX}${resolvedInputKey}`;
			const tempInputFilePath = join(localStorePath, `${tempInputKey}.json`);

			await mkdir(localStorePath, { recursive: true });
			await writeInputRecord(localStorePath, tempInputKey, fullInputOverride);

			return {
				tempInputKey,
				tempInputFilePath,
			};
		}

		if (!existingInput) {
			await mkdir(localStorePath, { recursive: true });
			// No input -> use defaults for this run
			await writeInputRecord(localStorePath, resolvedInputKey, defaults);

			return {
				existingInput,
				inputKey: resolvedInputKey,
				inputFilePath,
				writtenAt: Date.now(),
			};
		}

		if (mime.getExtension(existingInput.contentType!) === 'json') {
			// Step 4: validate the input
			const inputJson = JSON.parse(existingInput.body.toString('utf-8'));

			if (Array.isArray(inputJson)) {
				throw new Error('The input in your storage is invalid. It should be an object, not an array.');
			}

			const fullInput = {
				...defaults,
				...inputJson,
			};

			const errors = validateInputUsingValidator(compiledInputSchema, inputSchema, fullInput);

			if (errors.length > 0) {
				throw new Error(
					`${errorHeader}${errors.map((e) => `  - ${e.message.replace('Field input.', 'Field ')}`).join('\n')}`,
				);
			}

			// Write merged input to a temp file so the user's INPUT.json is never touched.
			// The SDK is redirected to this file via the ACTOR_INPUT_KEY env var.
			const tempInputKey = `${TEMP_INPUT_KEY_PREFIX}${resolvedInputKey}`;
			const tempInputFilePath = join(localStorePath, `${tempInputKey}.json`);

			await writeInputRecord(localStorePath, tempInputKey, fullInput);

			return {
				tempInputKey,
				tempInputFilePath,
			};
		}

		return null;
	}
}
