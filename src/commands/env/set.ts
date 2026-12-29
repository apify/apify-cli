import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { describeWriteError, envFail } from '../../lib/env-vars/errors.js';
import { envTargetFlags } from '../../lib/env-vars/flags.js';
import { describeTarget, escapeName, printRebuildReminder, targetJson } from '../../lib/env-vars/output.js';
import {
	createPlatformEnvVar,
	getPlatformEnvVar,
	updatePlatformEnvVar,
	validateEnvVarName,
	validateEnvVarValue,
} from '../../lib/env-vars/platform.js';
import { keepLocalCopyCurrentForPush } from '../../lib/env-vars/push-time.js';
import { resolveEnvTarget } from '../../lib/env-vars/target.js';
import { readEnvVarValue } from '../../lib/env-vars/value-input.js';
import { info, success } from '../../lib/outputs.js';
import { printJsonToStdout } from '../../lib/utils.js';

const typeName = (isSecret: boolean) => (isSecret ? 'secret' : 'plain');

/** Quotes a word for a POSIX shell unless it's safe as it is. A leading "=" or "-" isn't safe. */
const shellQuote = (word: string) =>
	/^[\w%+,./:@][\w%+,./:=@-]*$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;

/** The answer to a value on the command line: an extra argument, or a word that the parser reads as an option. */
const VALUE_ON_COMMAND_LINE =
	"apify env set doesn't read the value from the command line, so nothing was set. The extra argument may now be in your shell history; if it holds a secret, rotate it. Pass only the name, then type the value at the prompt or pipe it in.";

export class EnvSetCommand extends ApifyCommand<typeof EnvSetCommand> {
	static override name = 'set' as const;

	static override description =
		'Creates an env var on an Actor version, or updates it when it exists. A new env var is a secret unless --plain is passed, and an existing one keeps its type unless --plain or --secret is passed. The value comes from a prompt or from standard input, never from an argument, so it stays out of the shell history. Rebuild the Actor before runs see the change.';

	static override examples = [
		{
			description:
				'Set an env var on the Actor in the current directory. A new one is a secret. Prompts for the value.',
			command: 'apify env set API_KEY',
		},
		{
			description: 'Set a secret env var from standard input, for scripts and agents.',
			command: `printf '%s' "$API_KEY" | apify env set API_KEY --secret`,
		},
		{
			description: 'Set a multi-line value, such as a private key, from a file. The prompt takes only one line.',
			command: 'apify env set PRIVATE_KEY < key.pem',
		},
		{
			description: 'Set a plain env var on an Actor without a local project.',
			command: 'apify env set LOG_LEVEL --plain --actor username/my-actor',
		},
		{
			description: 'Turn an existing plain env var into a secret. Prompts for the value.',
			command: 'apify env set API_KEY --secret',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-env-set';

	static override enableJsonFlag = true;

	static override enableProfileFlag = true;

	static override interactive = true;

	static override interactiveNote =
		'Prompts for the value in a terminal. The prompt takes one line and cuts a pasted multi-line value at the first line, so redirect a multi-line value from a file: apify env set PRIVATE_KEY < key.pem. Without a terminal, or in CI, reads the value from standard input and drops one trailing line break.';

	static override args = {
		name: Args.string({
			required: true,
			description: 'Name of the env var.',
		}),
		// Catches a value passed as an argument, so the command can refuse it.
		value: Args.string({
			catchAll: true,
			hidden: true,
		}),
	};

	static override flags = {
		...envTargetFlags,
		secret: Flags.boolean({
			description:
				'Store the value as a secret, which the CLI and Apify Console never show. New env vars are secrets anyway, so use it to turn an existing plain env var into a secret.',
			required: false,
		}),
		plain: Flags.boolean({
			description:
				"Store the value as plain text, which apify env ls and Apify Console show. Without --plain or --secret, a new env var is a secret and an existing one keeps its type. Can't be combined with --secret.",
			required: false,
		}),
	};

	/**
	 * A value with a leading dash reaches the parser as an option. It gets the answer of any other value on the
	 * command line and is never echoed, unless it looks like a mistyped flag.
	 */
	static override onUnknownOption(option: string, args: string[]) {
		// The parser reports "-M" for "-MARK", so a short flag counts only as a word of its own.
		const looksLikeFlag = /^--[a-z\d-]{1,28}$/.test(option) || (/^-[a-z]$/i.test(option) && args.includes(option));

		return looksLikeFlag ? undefined : VALUE_ON_COMMAND_LINE;
	}

	async run() {
		const { name, value: valueArgument } = this.args;
		const { secret, plain } = this.flags;

		if (valueArgument === '-') {
			envFail(
				`apify env set reads standard input by itself, so nothing was set. Drop the "-": printf '%s' "$VALUE" | ${this.pipeCommand()}`,
			);
		}

		// Never echoed: it's probably the value.
		if (valueArgument !== undefined) {
			envFail(VALUE_ON_COMMAND_LINE);
		}

		if (secret === false) {
			envFail("apify env set doesn't take --no-secret. To store the value as plain text, pass --plain.");
		}

		if (plain === false) {
			envFail("apify env set doesn't take --no-plain. To store the value as a secret, pass --secret.");
		}

		if (secret && plain) {
			envFail('Pass either --secret or --plain, not both.');
		}

		validateEnvVarName(name, { takesValue: true });
		const shownName = escapeName(name);

		const target = await resolveEnvTarget(this.flags);
		const existing = await getPlatformEnvVar(target, name);
		const isSecret = plain ? false : (secret ?? existing?.isSecret ?? true);

		const value = await readEnvVarValue({ name: shownName, masked: isSecret, pipeCommand: this.pipeCommand() });
		validateEnvVarValue(shownName, value);

		const afterWrite = await keepLocalCopyCurrentForPush(target);

		try {
			if (existing) {
				await updatePlatformEnvVar(target, { name, value, isSecret });
			} else {
				await createPlatformEnvVar(target, { name, value, isSecret });
			}
		} catch (err) {
			envFail(`Couldn't set ${shownName} on ${describeTarget(target)}: ${describeWriteError(err)}`, 1);
		}

		await afterWrite();

		if (existing && existing.isSecret !== isSecret) {
			info({ message: `Changed ${shownName} from ${typeName(existing.isSecret)} to ${typeName(isSecret)}.` });
		}

		if (this.flags.json) {
			printJsonToStdout({
				ok: true,
				operation: 'env.set',
				...targetJson(target),
				name,
				isSecret,
				created: !existing,
			});
		} else {
			success({
				message: `${existing ? 'Updated' : 'Created'} ${shownName}${isSecret ? ' (secret)' : ''} on ${describeTarget(target)}.`,
				stdout: true,
			});
		}

		printRebuildReminder(target);
	}

	/** This invocation without the value, with the name and flag values quoted for the shell. */
	private pipeCommand(): string {
		const { plain, secret, dir, actor, version, profile } = this.flags;
		const { name } = this.args;
		// A name that starts with "-" would be read as a flag, so it goes last, after "--".
		const nameLooksLikeFlag = name.startsWith('-');
		const words = ['apify', 'env', 'set'];

		if (!nameLooksLikeFlag) words.push(shellQuote(name));

		if (plain) words.push('--plain');
		if (secret) words.push('--secret');

		for (const [flag, value] of Object.entries({ dir, actor, version, profile })) {
			if (value) words.push(`--${flag}`, shellQuote(value));
		}

		if (nameLooksLikeFlag) words.push('--', shellQuote(name));

		return escapeName(words.join(' '));
	}
}
