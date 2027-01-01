/* eslint-disable max-classes-per-file */

import { appendFileSync } from 'node:fs';
import process from 'node:process';
import type { parseArgs, ParseArgsConfig, ParseArgsOptionDescriptor } from 'node:util';
import { inspect } from 'node:util';

import type { Awaitable } from '@crawlee/types';
import chalk from 'chalk';
import indentString from 'indent-string';
import widestLine from 'widest-line';
import wrapAnsi from 'wrap-ansi';

import { selectProfile } from '../auth.js';
import { readStdin } from '../commands/read-stdin.js';
import { keepStdoutClean } from '../exec.js';
import { detectAiAgent, detectCi, detectIsInteractive } from '../hooks/telemetry/detectEnvironment.js';
import type { TrackEventMap } from '../hooks/telemetry/trackEvent.js';
import { trackEvent } from '../hooks/telemetry/trackEvent.js';
import { checkAndUpdateLastCommand } from '../hooks/telemetry/useTelemetryState.js';
import { useCLIMetadata } from '../hooks/useCLIMetadata.js';
import { ProjectLanguage, useCwdProject } from '../hooks/useCwdProject.js';
import { useRentalSunsetNotice } from '../hooks/useRentalSunsetNotice.js';
import { error } from '../outputs.js';
import type { ArgTag, TaggedArgBuilder } from './args.js';
import { CommandError, CommandErrorCode } from './CommandError.js';
import type { FlagTag, TaggedFlagBuilder } from './flags.js';
import { registerCommandForHelpGeneration, renderHelpForCommand, selectiveRenderHelpForCommand } from './help.js';
import { getMaxLineWidth } from './help/consts.js';

export enum StdinMode {
	Raw = 1,
	Stringified = 2,
}

interface ArgTagToTSType {
	string: string;
}

interface FlagTagToTSType {
	string: string;
	boolean: boolean;
	integer: number;
}

type InferArgTypeFromArg<Builder extends TaggedArgBuilder<ArgTag, unknown>> =
	Builder extends TaggedArgBuilder<infer ReturnedType, infer Required>
		? If<Required, ArgTagToTSType[ReturnedType], ArgTagToTSType[ReturnedType] | undefined>
		: unknown;

type If<T, Y, N> = T extends true ? Y : N;
type IfNotUnknown<T, Y, N> = T extends unknown ? Y : N;

type InferFlagTypeFromFlag<
	Builder extends TaggedFlagBuilder<FlagTag, string[] | null, unknown, unknown>,
	OptionalIfHasDefault = false,
> =
	Builder extends TaggedFlagBuilder<infer ReturnedType, never, infer Required, infer HasDefault> // Handle special case where there can be no choices
		? If<
				// If we want to mark flags as optional if they have a default
				OptionalIfHasDefault,
				// If the flag actually has a default value, assert on that
				IfNotUnknown<
					HasDefault,
					FlagTagToTSType[ReturnedType] | undefined,
					// Otherwise fall back to required status
					If<Required, FlagTagToTSType[ReturnedType], FlagTagToTSType[ReturnedType] | undefined>
				>,
				// fallback to required status
				If<Required, FlagTagToTSType[ReturnedType], FlagTagToTSType[ReturnedType] | undefined>
			>
		: // Might have choices, in which case we branch based on that
			Builder extends TaggedFlagBuilder<infer ReturnedType, infer ChoiceType, infer Required, infer HasDefault>
			? // If choices is a valid array
				ChoiceType extends unknown[] | readonly unknown[]
				? // If we want optional flags to stay as optional
					If<
						OptionalIfHasDefault,
						ChoiceType[number] | undefined,
						// fallback to required status
						If<Required, ChoiceType[number], ChoiceType[number] | undefined>
					>
				: If<
						// If we want to mark flags as optional if they have a default
						OptionalIfHasDefault,
						// If the flag actually has a default value, assert on that
						IfNotUnknown<
							HasDefault,
							FlagTagToTSType[ReturnedType] | undefined,
							// Fallback to required status
							If<Required, FlagTagToTSType[ReturnedType], FlagTagToTSType[ReturnedType] | undefined>
						>,
						// fallback to required status
						If<Required, FlagTagToTSType[ReturnedType], FlagTagToTSType[ReturnedType] | undefined>
					>
			: unknown;

// Adapted from https://gist.github.com/kuroski/9a7ae8e5e5c9e22985364d1ddbf3389d to support kebab-case and "string a"
type CamelCase<S extends string> = S extends
	| `${infer P1}-${infer P2}${infer P3}`
	| `${infer P1}_${infer P2}${infer P3}`
	| `${infer P1} ${infer P2}${infer P3}`
	? `${P1}${Uppercase<P2>}${CamelCase<P3>}`
	: S;

type _InferArgsFromCommand<O extends Record<string, TaggedArgBuilder<ArgTag, unknown>>> = {
	[K in keyof O as CamelCase<string & K>]: InferArgTypeFromArg<O[K]>;
};

type _InferFlagsFromCommand<
	O extends Record<string, TaggedFlagBuilder<FlagTag, string[] | null, unknown, unknown>>,
	OptionalIfHasDefault = false,
> = {
	[K in keyof O as CamelCase<string & K>]: InferFlagTypeFromFlag<O[K], OptionalIfHasDefault>;
};

type InferArgsFromCommand<O extends Record<string, TaggedArgBuilder<ArgTag, unknown>> | undefined> = O extends undefined
	? Record<string, unknown>
	: _InferArgsFromCommand<Exclude<O, undefined>>;

type InferFlagsFromCommand<
	O extends Record<string, TaggedFlagBuilder<FlagTag, string[] | null, unknown, unknown>> | undefined,
	OptionalIfHasDefault = false,
> = (O extends undefined
	? Record<string, unknown>
	: _InferFlagsFromCommand<Exclude<O, undefined>, OptionalIfHasDefault>) & {
	json: boolean;
	profile?: string;
};

export function camelCaseString(str: string): string {
	return str.replace(/[-_\s](.)/g, (_, group1) => group1.toUpperCase());
}

export function kebabCaseString(str: string): string {
	return str.replace(/[\s_]+/g, '-');
}

export function camelCaseToKebabCase(str: string): string {
	return str.replace(/([A-Z])/g, '-$1').toLowerCase();
}

const helpFlagDefinition = {
	type: 'boolean',
	multiple: false,
	short: 'h',
} as const satisfies ParseArgsOptionDescriptor;

const jsonFlagDefinition = {
	type: 'boolean',
	multiple: false,
} as const satisfies ParseArgsOptionDescriptor;

const profileFlagDefinition = {
	type: 'string',
	multiple: false,
} as const satisfies ParseArgsOptionDescriptor;

const userAgentFlagDefinition = {
	type: 'string',
	multiple: false,
} as const satisfies ParseArgsOptionDescriptor;

export const USER_AGENT_FLAG_NAME = 'user-agent';
export const USER_AGENT_ENV_VAR = 'APIFY_CLI_USER_AGENT';
export const USER_AGENT_MAX_LENGTH = 256;
// Scope the caller-id flag to the public `apify` entrypoint. The `actor` entrypoint
// runs inside Actor Docker images where caller-identification is not meaningful.
const USER_AGENT_SUPPORTED_ENTRYPOINTS = new Set(['apify']);

function sanitizeUserAgentValue(value: string | undefined): string | undefined {
	if (typeof value !== 'string') {
		return undefined;
	}
	// Strip ASCII control chars (0x00-0x1F and 0x7F) to keep telemetry payloads clean.
	// eslint-disable-next-line no-control-regex
	const stripped = value.replace(/[\u0000-\u001f\u007f]/g, '');
	const trimmed = stripped.trim();
	if (!trimmed) {
		return undefined;
	}
	return trimmed.length > USER_AGENT_MAX_LENGTH ? trimmed.slice(0, USER_AGENT_MAX_LENGTH) : trimmed;
}

export function resolveUserAgentForTelemetry(
	flagValue: string | undefined,
	envValue: string | undefined,
): string | undefined {
	return sanitizeUserAgentValue(flagValue) ?? sanitizeUserAgentValue(envValue);
}

export const commandRegistry = new Map<string, typeof BuiltApifyCommand>();

type ParseResult = ReturnType<typeof parseArgs<ReturnType<ApifyCommand['_buildParseArgsOption']>>>;

const COMMANDS_WITHIN_ACTOR = [
	'init',
	'run',

	'push',
	'actors push',

	'pull',
	'actors pull',

	'call',
	'actors call',

	'actors start',
];

export abstract class ApifyCommand<T extends typeof BuiltApifyCommand = typeof BuiltApifyCommand> {
	static args?: Record<string, TaggedArgBuilder<ArgTag, unknown>> & {
		json?: 'Do not use json as the key of an argument, as it will prevent the --json flag from working';
	};

	static flags?: Record<string, TaggedFlagBuilder<FlagTag, string[] | null, unknown, unknown>> & {
		json?: 'Do not use json as the key of a flag, override the enableJsonFlag static property instead';
	};

	static subcommands?: (typeof BuiltApifyCommand)[];

	static enableJsonFlag = false;

	/** Adds `--profile`, which picks the stored account this command authenticates with. */
	static enableProfileFlag = false;

	static name: string;

	static shortDescription?: string;

	static description?: string;

	static examples?: { description?: string; command: string }[];

	static docsUrl?: string;

	/**
	 * Marks the command as interactive, meaning it prompts the user for input by default.
	 * Help output surfaces this so AI agents and CI users can avoid the command or find
	 * the non-interactive alternative documented in `interactiveNote`.
	 */
	static interactive?: boolean;

	/**
	 * Additional note shown in help for interactive commands, explaining how to run
	 * non-interactively (e.g. which flags to pass).
	 */
	static interactiveNote?: string;

	/** Labels the command [EXPERIMENTAL] in help: it may change in any release. */
	static experimental?: boolean;

	/**
	 * Grouping label shown in the main help menu. Commands are grouped by this value
	 * and rendered as separate sections. Commands without a group fall into "OTHER".
	 */
	static group?: string;

	static aliases?: string[];

	static hidden?: boolean;

	static hiddenAliases?: string[];

	protected telemetryData: TrackEventMap['cli_command'] = {} as never;

	protected flags!: InferFlagsFromCommand<T['flags']>;

	protected args!: InferArgsFromCommand<T['args']>;

	protected entrypoint: string;

	protected commandString: string;

	protected aliasUsed: string;

	protected subcommandAliasUsed?: string;

	protected skipTelemetry = false;

	/** Set to false in a command that reports on or explains the command before it, so it doesn't take its place. */
	protected recordAsLastCommand = true;

	protected skipNotices = false;

	public constructor(entrypoint: string, commandString: string, aliasUsed: string, subcommandAliasUsed?: string) {
		this.entrypoint = entrypoint;
		this.commandString = commandString;

		this.aliasUsed = aliasUsed;
		this.subcommandAliasUsed = subcommandAliasUsed;

		const metadata = useCLIMetadata();

		this.telemetryData.installMethod = metadata.installMethod;
		this.telemetryData.osArch = metadata.arch;
		this.telemetryData.runtime = metadata.runtime.runtime;
		this.telemetryData.runtimeVersion = metadata.runtime.version;
		this.telemetryData.runtimeNodeVersion = metadata.runtime.nodeVersion ?? metadata.runtime.version;

		this.telemetryData.commandString = commandString;
		this.telemetryData.entrypoint = entrypoint;

		const ci = detectCi();
		this.telemetryData.aiAgent = detectAiAgent();
		this.telemetryData.isCi = ci.isCi;
		this.telemetryData.ciProvider = ci.ciProvider;
		this.telemetryData.isInteractive = detectIsInteractive();
	}

	abstract run(): Awaitable<void>;

	protected get ctor(): typeof BuiltApifyCommand {
		return this.constructor as typeof BuiltApifyCommand;
	}

	protected pluralString(amount: number, singular: string, plural: string): string {
		return amount === 1 ? singular : plural;
	}

	static printHelp(): never {
		console.log(renderHelpForCommand(this as typeof BuiltApifyCommand));

		process.exit(0);
	}

	protected printHelp() {
		return this.ctor.printHelp();
	}

	private async _run(parseResult: ParseResult) {
		const startTime = Date.now();
		const { values: rawFlags, positionals: rawArgs, tokens: rawTokens } = parseResult;

		if (rawFlags.help) {
			this.ctor.printHelp();
		}

		if (USER_AGENT_SUPPORTED_ENTRYPOINTS.has(this.entrypoint)) {
			const rawUserAgentFlag = rawFlags[USER_AGENT_FLAG_NAME];
			const resolvedUserAgent = resolveUserAgentForTelemetry(
				typeof rawUserAgentFlag === 'string' ? rawUserAgentFlag : undefined,
				process.env[USER_AGENT_ENV_VAR],
			);
			if (resolvedUserAgent) {
				this.telemetryData.userAgent = resolvedUserAgent;
			}
		}

		// Cheating a bit here with the types, but its fine

		this.args = {} as any;
		this.flags = {} as any;

		// If we have this set, we assume that the user wants only the flag
		if (this.ctor.enableJsonFlag) {
			if (typeof rawFlags.json === 'boolean') {
				this.flags.json = rawFlags.json;
			} else {
				this.flags.json = false;
			}

			if (this.flags.json) {
				keepStdoutClean();
			}
		}

		// Recorded before anything can wait on stdin, so a later `apify feedback` still names a command that hung or was killed.
		if (this._tracksLastCommand) {
			this.telemetryData.wasRetried = await checkAndUpdateLastCommand(this.commandString);
		}

		const missingRequiredArgs = new Map<string, TaggedArgBuilder<ArgTag, unknown>>();

		if (this.ctor.args) {
			let index = 0;
			for (const [userArgName, builderData] of Object.entries(this.ctor.args)) {
				if (typeof builderData === 'string') {
					throw new RangeError('Do not provide the string for the json arg! It is a type level assertion!');
				}

				const camelCasedName = camelCaseString(userArgName);

				const rawArg = rawArgs[index++];

				if (rawArg) {
					switch (builderData.argTag) {
						case 'string':
						default:
							this.args[camelCasedName] = String(rawArg);

							if (rawArg === '-' && builderData.stdin) {
								this.args[camelCasedName] = await this._handleStdin(builderData.stdin);
							}

							if (builderData.catchAll) {
								this.args[camelCasedName] = rawArgs.slice(index - 1).join(' ');
							}

							break;
					}
				} else if (builderData.required) {
					missingRequiredArgs.set(userArgName, builderData);
				}
			}
		}

		if (missingRequiredArgs.size) {
			process.exitCode = 1;
			this._printMissingRequiredArgs(missingRequiredArgs);
			await this._recordUsageError();
			return;
		}

		await this._parseFlags(rawFlags, rawTokens);

		try {
			if (this.ctor.enableProfileFlag && typeof rawFlags.profile === 'string') {
				this.flags.profile = rawFlags.profile;
				await selectProfile(rawFlags.profile);
			}

			await this.run();
		} catch (err: any) {
			// DEBUG ONLY, do not merge: vitest `silent` and console spies hide this error in CI.
			if (process.env.APIFY_CLI_DEBUG_ERROR_FILE) {
				try {
					appendFileSync(
						process.env.APIFY_CLI_DEBUG_ERROR_FILE,
						`[${new Date().toISOString()}] command=${this.commandString} cwd=${process.cwd()}\n${inspect(err, { depth: 6 })}\n\n`,
					);
				} catch {
					// ignore
				}
			}

			error({ message: err.message });
			process.exitCode ||= 1;
		} finally {
			// analytics
			if (!this.telemetryData.actorLanguage && COMMANDS_WITHIN_ACTOR.includes(this.commandString)) {
				const cwdProject = await useCwdProject();

				cwdProject.inspect((project) => {
					if (project.type === ProjectLanguage.JavaScript) {
						this.telemetryData.actorLanguage = 'javascript';
						this.telemetryData.actorRuntime = project.runtime!.runtimeShorthand || 'node';
						this.telemetryData.actorRuntimeVersion = project.runtime!.version;
					} else if (project.type === ProjectLanguage.Python || project.type === ProjectLanguage.Scrapy) {
						this.telemetryData.actorLanguage = 'python';
						this.telemetryData.actorRuntime = 'python';
						this.telemetryData.actorRuntimeVersion = project.runtime!.version;
					}
				});
			}

			if (!this.skipTelemetry) {
				this.telemetryData.flagsUsed = Object.keys(this.flags);
				const exitCode = typeof process.exitCode === 'number' ? process.exitCode : 0;
				this.telemetryData.exitCode = exitCode;
				this.telemetryData.durationMs = Date.now() - startTime;

				// Written again at the end, so the command also outranks any CLI command the Actor ran under `apify run`.
				if (this._tracksLastCommand) {
					await checkAndUpdateLastCommand(this.commandString, exitCode);
				}

				await trackEvent('cli_command', this.telemetryData);
			}

			// A notice stacked on top of an error message is noise the user did not ask for, and it
			// would also make an interrupted command wait on the Store lookup before exiting.
			if (!this.skipNotices && !process.exitCode) {
				await useRentalSunsetNotice();
			}
		}
	}

	/** A usage error never reaches `run()`, but it's still the command a later `apify feedback` is about. */
	private async _recordUsageError() {
		if (this._tracksLastCommand) {
			await checkAndUpdateLastCommand(this.commandString, 1);
		}
	}

	private get _tracksLastCommand() {
		return !this.skipTelemetry && this.recordAsLastCommand;
	}

	private _userFlagNameToRegisteredName(
		userFlagName: string,
		builderData: TaggedFlagBuilder<FlagTag, string[] | null, unknown, unknown>,
	) {
		const rawBaseFlagName = kebabCaseString(camelCaseToKebabCase(userFlagName)).toLowerCase();

		let baseFlagName = rawBaseFlagName;

		if (rawBaseFlagName.startsWith('no-')) {
			baseFlagName = rawBaseFlagName.slice(3);
		}

		const allMatchers = new Set<string>();

		for (const alias of builderData.aliases ?? []) {
			allMatchers.add(kebabCaseString(camelCaseToKebabCase(alias)).toLowerCase());
		}

		return { baseFlagName, rawBaseFlagName, allMatchers: [baseFlagName, ...allMatchers] };
	}

	private _commandFlagKeyToKebabCaseRegisteredName(commandFlagKey: string) {
		let flagKey = kebabCaseString(camelCaseToKebabCase(commandFlagKey)).toLowerCase();

		if (flagKey.startsWith('no-')) {
			// node handles `no-` flags by negating the flag, so we need to handle that differently if we register a flag with a "no-" prefix
			flagKey = flagKey.slice(3);
		}

		return flagKey;
	}

	private async _parseFlags(rawFlags: ParseResult['values'], rawTokens: ParseResult['tokens']) {
		if (!this.ctor.flags) {
			return;
		}

		const exclusiveFlagMap = new Map<string, Set<string>>();

		let flagThatUsedStdin: string | undefined;

		for (const [commandFlagKey, builderData] of Object.entries(this.ctor.flags)) {
			if (typeof builderData === 'string') {
				throw new RangeError('Do not provide the string for the json arg! It is a type level assertion!');
			}

			const { allMatchers, baseFlagName, rawBaseFlagName } = this._userFlagNameToRegisteredName(
				commandFlagKey,
				builderData,
			);

			const camelCasedName = camelCaseString(rawBaseFlagName);

			const usedShortFormOfTheFlag = rawTokens.some((token) => token.kind === 'option' && token.name === baseFlagName);

			if (builderData.exclusive?.length) {
				const existingExclusiveFlags = exclusiveFlagMap.get(baseFlagName) ?? new Set();

				for (const exclusiveFlag of builderData.exclusive) {
					existingExclusiveFlags.add(this._commandFlagKeyToKebabCaseRegisteredName(exclusiveFlag));
				}

				exclusiveFlagMap.set(baseFlagName, existingExclusiveFlags);

				// Go through each exclusive flag for this one flag and also add it
				for (const exclusiveFlag of builderData.exclusive) {
					const exclusiveFlagKebabCasedName = this._commandFlagKeyToKebabCaseRegisteredName(exclusiveFlag);

					const exclusiveFlagExisting = exclusiveFlagMap.get(exclusiveFlagKebabCasedName) ?? new Set();

					exclusiveFlagExisting.add(baseFlagName);

					exclusiveFlagMap.set(exclusiveFlagKebabCasedName, exclusiveFlagExisting);
				}
			}

			// If you have a flag a, with alias b, and you pass --a and --b, it's not allowed
			const matchingFlags = allMatchers.filter((matcher) => Object.hasOwn(rawFlags, matcher));

			if (matchingFlags.length > 1) {
				throw new CommandError({
					code: CommandErrorCode.APIFY_FLAG_PROVIDED_MULTIPLE_TIMES,
					command: this.ctor,
					metadata: {
						flag: baseFlagName,
					},
				});
			}

			let rawFlag = rawFlags[matchingFlags[0]];

			if (typeof rawFlag === 'undefined' && builderData.required) {
				throw new CommandError({
					code: CommandErrorCode.APIFY_MISSING_FLAG,
					command: this.ctor,
					metadata: {
						flag: baseFlagName,
						matcher: matchingFlags[0],
					},
				});
			}

			// If you provide --a 1 --a 2, it's <currently> not allowed
			if (Array.isArray(rawFlag)) {
				if (rawFlag.length > 1) {
					throw new CommandError({
						code: CommandErrorCode.APIFY_FLAG_PROVIDED_MULTIPLE_TIMES,
						command: this.ctor,
						metadata: {
							flag: baseFlagName,
						},
					});
				}

				rawFlag = rawFlag[0]! as string | boolean;
			}

			// -i='{"foo":"bar"}'
			if (usedShortFormOfTheFlag && typeof rawFlag === 'string' && rawFlag.startsWith('=')) {
				rawFlag = rawFlag.slice(1);
			}

			if (typeof rawFlag !== 'undefined') {
				switch (builderData.flagTag) {
					case 'boolean': {
						this.flags[camelCasedName] = rawBaseFlagName.startsWith('no-') ? !rawFlag : rawFlag;

						break;
					}
					case 'integer': {
						const parsed = Number(rawFlag);

						if (Number.isNaN(parsed) || !Number.isInteger(parsed)) {
							throw new CommandError({
								code: CommandErrorCode.APIFY_INVALID_FLAG_INTEGER_VALUE,
								command: this.ctor,
								metadata: {
									flag: baseFlagName,
									value: String(rawFlag),
								},
							});
						}

						this.flags[camelCasedName] = parsed;

						break;
					}
					case 'string':
					default: {
						this.flags[camelCasedName] = rawFlag;

						if (rawFlag === '-' && builderData.stdin) {
							if (flagThatUsedStdin) {
								throw new CommandError({
									code: CommandErrorCode.APIFY_TOO_MANY_REQUESTERS_OF_STDIN,
									command: this.ctor,
									metadata: { firstUse: flagThatUsedStdin, secondUse: baseFlagName },
								});
							}

							flagThatUsedStdin = baseFlagName;

							this.flags[camelCasedName] = await this._handleStdin(builderData.stdin);
						}

						break;
					}
				}
			} else if (typeof builderData.hasDefault !== 'undefined') {
				this.flags[camelCasedName] = builderData.hasDefault;
			}

			// Validate choices
			if (
				// We have the flag
				this.flags[camelCasedName] != null &&
				// And we have a list of choices
				builderData.choices &&
				// And the flag is not one of the choices
				!builderData.choices.includes(this.flags[camelCasedName] as string)
			) {
				throw new CommandError({
					code: CommandErrorCode.APIFY_INVALID_CHOICE,
					command: this.ctor,
					metadata: {
						flag: baseFlagName,
						choices: builderData.choices.map((choice) => chalk.white.bold(choice)).join(', '),
					},
				});
			}

			// Re-validate required (we don't have the flag and it's either required or passed in)
			if (this.flags[camelCasedName] == null && (builderData.required || rawFlag != null)) {
				throw new CommandError({
					code: CommandErrorCode.APIFY_MISSING_FLAG,
					command: this.ctor,
					metadata: {
						flag: baseFlagName,
						matcher: matchingFlags[0],
						providedButReceivedNoValue: !!rawFlag,
					},
				});
			}
		}

		const exclusiveErrors: [flagA: string, flagB: string][] = [];

		for (const [flagA, flags] of exclusiveFlagMap) {
			// If the flag is not set, or is set to null, we can skip it
			if (rawFlags[flagA] == null) {
				continue;
			}

			for (const flagB of flags) {
				if (rawFlags[flagB] == null) {
					continue;
				}

				// At this point we know both are set
				const flagAValue = (rawFlags[flagA] as (string | boolean)[])[0];
				const flagBValue = (rawFlags[flagB] as (string | boolean)[])[0];

				const flagRepresentation = (kebabCasedFlag: string, value: unknown) => {
					if (typeof value === 'boolean') {
						return value ? `--${kebabCasedFlag}` : `--no-${kebabCasedFlag}`;
					}

					return `--${kebabCasedFlag}=${value}`;
				};

				exclusiveErrors.push([flagRepresentation(flagA, flagAValue), flagRepresentation(flagB, flagBValue)]);

				break;
			}
		}

		if (exclusiveErrors.length) {
			throw new CommandError({
				code: CommandErrorCode.APIFY_FLAG_IS_EXCLUSIVE_WITH_ANOTHER_FLAG,
				command: this.ctor,
				metadata: {
					flagPairs: exclusiveErrors,
				},
			});
		}
	}

	private _printMissingRequiredArgs(missingRequiredArgs: Map<string, TaggedArgBuilder<ArgTag, unknown>>) {
		let help: string | undefined;

		try {
			help = selectiveRenderHelpForCommand(this.ctor, {
				showUsageString: true,
			});
		} catch {
			// Help renderer may not be registered (e.g. in tests)
		}

		const widestArgNameLength = widestLine([...missingRequiredArgs.keys()].join('\n'));

		const missingArgsStrings: string[] = [];

		for (const [argName, arg] of missingRequiredArgs) {
			const fullString = `${argName.padEnd(widestArgNameLength)}  ${arg.description}`;

			const wrapped = wrapAnsi(fullString, getMaxLineWidth() - widestArgNameLength - 2);

			const indented = indentString(wrapped, widestArgNameLength + 2 + 2).trim();

			missingArgsStrings.push(`  ${chalk.red('>')}  ${indented}`);
		}

		const messageParts = [
			`Missing ${missingRequiredArgs.size} required ${this.pluralString(missingRequiredArgs.size, 'argument', 'arguments')}:`,
			...missingArgsStrings,
			chalk.gray('  See more help with --help'),
		];

		if (help) {
			messageParts.push('', help);
		}

		error({
			message: messageParts.join('\n'),
		});
	}

	private async _handleStdin(mode: StdinMode) {
		const input = await readStdin();

		switch (mode) {
			case StdinMode.Stringified:
				return (input?.toString('utf8') ?? '').trim();
			default:
				return input;
		}
	}

	protected _buildParseArgsOption() {
		const baseOptions: Record<string, ParseArgsOptionDescriptor> = {
			help: helpFlagDefinition,
		};

		if (USER_AGENT_SUPPORTED_ENTRYPOINTS.has(this.entrypoint)) {
			baseOptions[USER_AGENT_FLAG_NAME] = userAgentFlagDefinition;
		}

		const object = {
			allowNegative: true,
			allowPositionals: true,
			strict: true,
			tokens: true,
			options: baseOptions as {
				help: typeof helpFlagDefinition;
				json: typeof jsonFlagDefinition;
				[k: string]: ParseArgsOptionDescriptor;
			},
		} satisfies ParseArgsConfig;

		if (this.ctor.flags) {
			for (const [key, internalBuilderData] of Object.entries(this.ctor.flags)) {
				if (typeof internalBuilderData === 'string') {
					throw new RangeError('Do not provide the string for the json flag! It is a type level assertion!');
				}
				// Skip the "json" flag, as it is set by enableJsonFlag
				if (key.toLowerCase() === 'json') {
					continue;
				}

				let flagKey = kebabCaseString(camelCaseToKebabCase(key)).toLowerCase();

				// node handles `no-` flags by negating the flag, so we need to handle that differently if we register a flag with a "no-" prefix
				if (flagKey.startsWith('no-')) {
					flagKey = flagKey.slice(3);
				}

				const flagDefinitions = internalBuilderData.builder(flagKey);

				for (const { flagName, option } of flagDefinitions) {
					object.options![flagName] = option;
				}
			}
		}

		if (this.ctor.enableJsonFlag) {
			object.options!.json = jsonFlagDefinition;
		}

		if (this.ctor.enableProfileFlag) {
			object.options!.profile = profileFlagDefinition;
		}

		return object;
	}

	static registerCommand(entrypoint: string) {
		registerCommandForHelpGeneration(entrypoint, this as typeof BuiltApifyCommand);

		// Register the command itself
		commandRegistry.set(this.name, this as typeof BuiltApifyCommand);

		// Register all aliases
		if (this.aliases?.length) {
			for (const alias of this.aliases) {
				commandRegistry.set(alias, this as typeof BuiltApifyCommand);
			}
		}

		if (this.hiddenAliases?.length) {
			for (const alias of this.hiddenAliases) {
				commandRegistry.set(alias, this as typeof BuiltApifyCommand);
			}
		}

		// For each subcommand, register it and all its aliases
		if (this.subcommands?.length) {
			for (const subcommand of this.subcommands) {
				// Base name + subcommand name
				commandRegistry.set(`${this.name} ${subcommand.name}`, subcommand as typeof BuiltApifyCommand);

				// All aliases of the base command + subcommand name
				if (this.aliases?.length) {
					for (const alias of this.aliases) {
						commandRegistry.set(`${alias} ${subcommand.name}`, subcommand as typeof BuiltApifyCommand);
					}
				}

				// All hidden aliases of the base command + subcommand name
				if (this.hiddenAliases?.length) {
					for (const alias of this.hiddenAliases) {
						commandRegistry.set(`${alias} ${subcommand.name}`, subcommand as typeof BuiltApifyCommand);
					}
				}

				// For each subcommand, register all its aliases
				if (subcommand.aliases?.length) {
					for (const subcommandAlias of subcommand.aliases) {
						// Base name + subcommand alias
						commandRegistry.set(`${this.name} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);

						// All aliases of the base command + subcommand alias
						if (this.aliases?.length) {
							for (const alias of this.aliases) {
								commandRegistry.set(`${alias} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);
							}
						}

						// All hidden aliases of the base command + subcommand alias
						if (this.hiddenAliases?.length) {
							for (const alias of this.hiddenAliases) {
								commandRegistry.set(`${alias} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);
							}
						}
					}
				}

				// For each subcommand, register all its hidden aliases
				if (subcommand.hiddenAliases?.length) {
					for (const subcommandAlias of subcommand.hiddenAliases) {
						// Base name + subcommand hidden alias
						commandRegistry.set(`${this.name} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);

						// All aliases of the base command + subcommand hidden alias
						if (this.aliases?.length) {
							for (const alias of this.aliases) {
								commandRegistry.set(`${alias} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);
							}
						}

						// All hidden aliases of the base command + subcommand hidden alias
						if (this.hiddenAliases?.length) {
							for (const alias of this.hiddenAliases) {
								commandRegistry.set(`${alias} ${subcommandAlias}`, subcommand as typeof BuiltApifyCommand);
							}
						}
					}
				}
			}
		}
	}
}

// Utility type to extract only the keys that are optional
type ExtractOptionalFlagKeys<Cmd extends typeof BuiltApifyCommand> = {
	[K in keyof InferFlagsFromCommand<Cmd['flags'], true>]: [undefined] extends [
		InferFlagsFromCommand<Cmd['flags'], true>[K],
	]
		? K
		: never;
}[keyof InferFlagsFromCommand<Cmd['flags'], true>];

type ExtractOptionalArgKeys<Cmd extends typeof BuiltApifyCommand> = {
	[K in keyof InferArgsFromCommand<Cmd['args']>]: [undefined] extends [InferArgsFromCommand<Cmd['args']>[K]]
		? K
		: never;
}[keyof InferArgsFromCommand<Cmd['args']>];

// Messy type...
type StaticArgsFlagsInput<Cmd extends typeof BuiltApifyCommand> = Omit<
	{
		// This ensures we only get the required args
		[
			K in Exclude<keyof InferArgsFromCommand<Cmd['args']>, ExtractOptionalArgKeys<Cmd>> as `args_${string & K}`
		]: InferArgsFromCommand<Cmd['args']>[K];
	},
	// Omit args_json as it is used only to throw an error if the user provides it
	'args_json'
> &
	Omit<
		{
			// Fill in the rest of the args, this will not override what the code above does
			[K in keyof InferArgsFromCommand<Cmd['args']> as `args_${string & K}`]?: InferArgsFromCommand<Cmd['args']>[K];
		},
		'args_json'
	> &
	Omit<
		{
			// This ensures we only ever get the required flags into this object, as `key?: type` and `key: type | undefined` are not the same (one is optionally present, the other is mandatory)
			[
				K in Exclude<
					keyof InferFlagsFromCommand<Cmd['flags'], true>,
					ExtractOptionalFlagKeys<Cmd>
				> as `flags_${string & K}`
			]: InferFlagsFromCommand<Cmd['flags'], true>[K];
		},
		// Omit flags_json as it is used only to throw an error if the user provides it
		'flags_json'
	> &
	Omit<
		{
			// Fill in the rest of the flags, this will not override what the code above does
			[K in keyof InferFlagsFromCommand<Cmd['flags'], true> as `flags_${string & K}`]?: InferFlagsFromCommand<
				Cmd['flags'],
				true
			>[K];
		},
		// Omit flags_json as it is used only to throw an error if the user provides it
		'flags_json'
	> & {
		// Define it at the end exactly like it is
		flags_json?: boolean;
	};

export async function testRunCommand<Cmd extends typeof BuiltApifyCommand>(
	command: Cmd,
	argsFlags: StaticArgsFlagsInput<Cmd>,
) {
	return internalRunCommand('test-cli', command, argsFlags);
}

export async function internalRunCommand<Cmd extends typeof BuiltApifyCommand>(
	entrypoint: string,
	command: Cmd,
	argsFlags: StaticArgsFlagsInput<Cmd>,
) {
	// This is very much yolo'd in, but its purpose is for testing only
	const rawObject: ParseResult = {
		positionals: [],
		values: {},
		tokens: [],
	};

	let positionalIndex = 0;

	for (const [key, value] of Object.entries(argsFlags)) {
		const [type, rawKey] = key.split('_');

		if (type === 'args') {
			rawObject.positionals[positionalIndex++] = value as unknown as string;
		} else {
			const yargsFlagName = kebabCaseString(camelCaseToKebabCase(rawKey)).toLowerCase();

			// We handle "no-" flags differently, as yargs handles them by negating the base flag name (no-prompt -> prompt=false)
			if (yargsFlagName.startsWith('no-')) {
				rawObject.values[yargsFlagName.slice(3)] = !value;
			} else {
				rawObject.values[yargsFlagName] = value;
			}
		}
	}

	const instance = new (command as typeof BuiltApifyCommand)(entrypoint, command.name, command.name);

	// eslint-disable-next-line dot-notation
	instance['skipTelemetry'] = true;

	// eslint-disable-next-line dot-notation
	instance['skipNotices'] = true;

	// eslint-disable-next-line dot-notation
	await instance['_run'](rawObject);

	return instance;
}

export declare class BuiltApifyCommand extends ApifyCommand {
	override run(): Awaitable<void>;
}
