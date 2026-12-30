import { readFileSync } from 'node:fs';

import stripAnsi from 'strip-ansi';

import {
	ApifyCommand,
	type BuiltApifyCommand as _BuiltApifyCommand,
} from '../../../../src/lib/command-framework/apify-command.js';
import { Flags } from '../../../../src/lib/command-framework/flags.js';
import { TELEMETRY_FILE_PATH } from '../../../../src/lib/consts.js';
import { useAuthSetup } from '../../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../../__setup__/hooks/useConsoleSpy.js';
import { runApifyEntrypoint } from '../../../__setup__/run-entrypoint.js';

const BuiltApifyCommand = ApifyCommand as typeof _BuiltApifyCommand;

const hookCalls: { option: string; args: string[] }[] = [];

class HookedCommand extends BuiltApifyCommand {
	static override name = 'hooked' as const;
	static override description = 'Answers some unknown options itself.';
	static override flags = {
		known: Flags.boolean({ description: 'A flag the command knows.' }),
	};

	static override onUnknownOption(option: string, args: string[]) {
		hookCalls.push({ option, args });

		return option === '--refuse-me' ? 'Refused by the command.' : undefined;
	}

	override async run() {
		// no-op
	}
}

HookedCommand.registerCommand('apify');

// Made-up text in the shape of a private key: it starts with dashes, and has several lines.
const FAKE_KEY = [
	'-----BEGIN FAKE TEST KEY-----',
	'MARKkeyTUFSSy1rZXktNTogdGhpcyBpcyBub3QgYSBrZXkuIEl0IGlz',
	'MARKkeyIG5vdCBhIGtleS4=',
	'-----END FAKE TEST KEY-----',
].join('\n');
const FAKE_KEY_WITHOUT_EQUALS = FAKE_KEY.replace('=', '');

// A usage error writes the telemetry state file.
useAuthSetup();

const { logMessages } = useConsoleSpy();

/** Everything the command printed, to stdout and to stderr. */
const printed = () => stripAnsi([...logMessages.log, ...logMessages.error].join('\n'));

/** What the entrypoint recorded about the command in the telemetry state file. */
const recordedCommand = () => {
	const { lastCommand, lastCommandExitCode } = JSON.parse(readFileSync(TELEMETRY_FILE_PATH(), 'utf-8'));

	return { lastCommand, lastCommandExitCode };
};

beforeEach(() => {
	hookCalls.length = 0;
});

describe('an unknown option on a command without onUnknownOption', () => {
	it.each([
		{ line: 'validate-schema --bogus-flag', flag: '--bogus-flag', usage: '$ apify validate-schema' },
		{ line: 'env ls --MARK-me-2', flag: '--MARK-me-2', usage: '$ apify env ls' },
		{ line: 'env rm API_KEY -MARK-one-3', flag: '-M', usage: '$ apify env rm' },
	])('prints "Unknown flag provided" for: apify $line', async ({ line, flag, usage }) => {
		expect(await runApifyEntrypoint(line.split(' '))).toBe(1);

		expect(logMessages.log).toEqual([]);
		expect(printed()).toContain(`Error: Unknown flag provided: ${flag}\n`);
		expect(printed()).toContain(usage);
	});

	it.each([
		{ command: 'validate-schema', words: ['validate-schema', FAKE_KEY] },
		{ command: 'env ls', words: ['env', 'ls', FAKE_KEY_WITHOUT_EQUALS] },
	])("doesn't crash on a multi-line option: apify $command", async ({ words }) => {
		expect(await runApifyEntrypoint(words)).toBe(1);

		expect(printed()).toContain('Error: Unknown flag provided: -----BEGIN FAKE TEST KEY-----\nMARKkey');
		expect(printed()).toContain('USAGE');
		expect(printed()).not.toContain('Encountered unparsable error message');
	});
});

describe('onUnknownOption', () => {
	it('prints the message of the command alone, and exits with the code for invalid input', async () => {
		expect(await runApifyEntrypoint(['hooked', '--known', '--refuse-me'])).toBe(5);

		expect(logMessages.log).toEqual([]);
		expect(logMessages.error.map((line) => stripAnsi(line))).toEqual(['Error: Refused by the command.']);
		expect(hookCalls).toEqual([{ option: '--refuse-me', args: ['--known', '--refuse-me'] }]);
		expect(recordedCommand()).toEqual({ lastCommand: 'hooked', lastCommandExitCode: 5 });
	});

	it('keeps "Unknown flag provided" when the command returns nothing', async () => {
		expect(await runApifyEntrypoint(['hooked', '--other'])).toBe(1);

		expect(printed()).toContain('Error: Unknown flag provided: --other\n');
		expect(printed()).toContain('$ apify hooked');
		expect(recordedCommand()).toEqual({ lastCommand: 'hooked', lastCommandExitCode: 1 });
	});

	it.each([
		{ label: 'a long option with a value', word: '--name=MARK-value', option: '--name' },
		{ label: 'a group of short options', word: '-MARK', option: '-M' },
		{ label: 'a multi-line option', word: FAKE_KEY_WITHOUT_EQUALS, option: FAKE_KEY_WITHOUT_EQUALS },
	])('gets the option as the parser reports it, and the raw arguments: $label', async ({ word, option }) => {
		await runApifyEntrypoint(['hooked', word]);

		expect(hookCalls).toEqual([{ option, args: [word] }]);
	});

	it("isn't called for a valid command line or for another parse error", async () => {
		expect(await runApifyEntrypoint(['hooked', '--known'])).toBe(0);
		expect(await runApifyEntrypoint(['hooked', '--known=yes'])).toBe(1);

		expect(printed()).toContain('Flag --known does not take an argument');
		expect(hookCalls).toEqual([]);
	});
});
