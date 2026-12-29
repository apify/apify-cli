import { EventEmitter } from 'node:events';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

import type { Mock } from 'vitest';

import { readEnvVarValue } from '../../../../src/lib/env-vars/value-input.js';

const state = vitest.hoisted(() => ({ isTTY: false, isCI: false, stream: undefined as unknown as EventEmitter }));
const readStdin = vitest.hoisted(() => vitest.fn());
const stdinWasCutShort = vitest.hoisted(() => vitest.fn());
const maskedInput = vitest.hoisted(() => vitest.fn());
const userInput = vitest.hoisted(() => vitest.fn());

vitest.mock('../../../../src/lib/hooks/useStdin.js', () => ({
	useStdin: async () => ({ isTTY: state.isTTY, hasData: !state.isTTY, waitDelay: 0, stream: state.stream }),
}));
vitest.mock('../../../../src/lib/commands/read-stdin.js', () => ({ readStdin, stdinWasCutShort }));
vitest.mock('../../../../src/lib/hooks/user-confirmations/useMaskedInput.js', () => ({ useMaskedInput: maskedInput }));
vitest.mock('../../../../src/lib/hooks/user-confirmations/useUserInput.js', () => ({ useUserInput: userInput }));
vitest.mock('ci-info', async (importOriginal) => ({
	...(await importOriginal<typeof import('ci-info')>()),
	get isCI() {
		return state.isCI;
	},
}));

const PIPE_COMMAND = 'apify env set API_KEY --plain --dir my-actor';

let originalExitCode: typeof process.exitCode;

beforeEach(() => {
	originalExitCode = process.exitCode;
	process.exitCode = undefined;
	state.isTTY = false;
	state.isCI = false;
	state.stream = new EventEmitter();
	readStdin.mockReset();
	stdinWasCutShort.mockReset().mockReturnValue(false);
	maskedInput.mockReset().mockResolvedValue('typed-masked');
	userInput.mockReset().mockResolvedValue('typed-plain');
});

afterEach(() => {
	process.exitCode = originalExitCode;
});

describe('readEnvVarValue', () => {
	it('uses the masked prompt in a terminal when masked', async () => {
		state.isTTY = true;

		await expect(readEnvVarValue({ name: 'API_KEY', masked: true, pipeCommand: PIPE_COMMAND })).resolves.toBe(
			'typed-masked',
		);
		expect(maskedInput).toHaveBeenCalledWith({
			message: 'Value of API_KEY (one line):',
			validate: expect.any(Function),
		});
		expect(userInput).not.toHaveBeenCalled();
		expect(readStdin).not.toHaveBeenCalled();
	});

	it('uses the plain prompt in a terminal when not masked', async () => {
		state.isTTY = true;

		await expect(readEnvVarValue({ name: 'LOG_LEVEL', masked: false, pipeCommand: PIPE_COMMAND })).resolves.toBe(
			'typed-plain',
		);
		expect(userInput).toHaveBeenCalledWith({
			message: 'Value of LOG_LEVEL (one line):',
			validate: expect.any(Function),
		});
		expect(maskedInput).not.toHaveBeenCalled();
	});

	it('reads stdin instead of prompting in CI, even with a terminal', async () => {
		state.isTTY = true;
		state.isCI = true;
		readStdin.mockResolvedValue(Buffer.from('from-stdin'));

		await expect(readEnvVarValue({ name: 'API_KEY', masked: true, pipeCommand: PIPE_COMMAND })).resolves.toBe(
			'from-stdin',
		);
		expect(maskedInput).not.toHaveBeenCalled();
	});

	it('reads stdin implicitly without a terminal', async () => {
		readStdin.mockResolvedValue(Buffer.from('value'));

		await expect(readEnvVarValue({ name: 'API_KEY', masked: true, pipeCommand: PIPE_COMMAND })).resolves.toBe('value');
		expect(readStdin).toHaveBeenCalledWith({ implicit: true });
	});

	it.each([
		['one trailing LF', 'value\n', 'value'],
		['one trailing CRLF', 'value\r\n', 'value'],
		['only the last of two newlines', 'value\n\n', 'value\n'],
		['inner newlines and spaces', ' multi\nline \n', ' multi\nline '],
	])('strips %s', async (_, input, expected) => {
		readStdin.mockResolvedValue(Buffer.from(input));

		await expect(readEnvVarValue({ name: 'API_KEY', masked: false, pipeCommand: PIPE_COMMAND })).resolves.toBe(
			expected,
		);
	});

	it('fails with the "No value" message when stdin has no data', async () => {
		readStdin.mockResolvedValue(undefined);

		await expect(readEnvVarValue({ name: 'API_KEY', masked: false, pipeCommand: PIPE_COMMAND })).rejects.toThrow(
			`No value for API_KEY. Run the command in a terminal to type it, or pipe it: printf '%s' "$VALUE" | apify env set API_KEY --plain --dir my-actor`,
		);
		expect(process.exitCode).toBe(5);
	});

	it('fails with the "No value" message when a silent pipe was cut short', async () => {
		readStdin.mockResolvedValue(undefined);
		stdinWasCutShort.mockReturnValue(true);

		await expect(readEnvVarValue({ name: 'API_KEY', masked: false, pipeCommand: PIPE_COMMAND })).rejects.toThrow(
			'No value for API_KEY.',
		);
	});

	it('fails when stdin paused before it ended', async () => {
		readStdin.mockResolvedValue(Buffer.from('partial'));
		stdinWasCutShort.mockReturnValue(true);

		const promise = readEnvVarValue({ name: 'API_KEY', masked: false, pipeCommand: PIPE_COMMAND });
		await expect(promise).rejects.toThrow('Standard input paused before it ended');
		await expect(promise).rejects.not.toThrow('partial');
		expect(process.exitCode).toBe(5);
	});

	describe('at the prompt', () => {
		const PASTE_ERROR = `More text followed the first line, so this looks like a pasted multi-line value. The prompt takes one line, so nothing was set. Read the value from a file: ${PIPE_COMMAND} < value.txt`;

		/** Text, the way readline reports it on the terminal's stream: one event per character. */
		const type = (text: string) => {
			for (const char of text) state.stream.emit('keypress', char, { sequence: char });
		};

		/**
		 * Stands in for both prompts: they take the text up to the first Enter, call `validate` at that Enter, and keep
		 * the terminal until it returns. `afterEnter` plays what arrives meanwhile.
		 */
		const answerPrompt = (prompt: Mock, value: string, afterEnter: () => unknown = () => {}) =>
			prompt.mockImplementation(async ({ validate }) => {
				type(`${value}\r`);
				const valid = validate(value);
				await afterEnter();
				if ((await valid) !== true) throw new Error('The prompt would stay open.');
				return value;
			});

		const readMasked = async () => readEnvVarValue({ name: 'API_KEY', masked: true, pipeCommand: PIPE_COMMAND });

		beforeEach(() => {
			state.isTTY = true;
		});

		describe.each([
			['masked', true, maskedInput],
			['visible', false, userInput],
		])('with the %s prompt', (_, masked, prompt) => {
			const read = async () => readEnvVarValue({ name: 'API_KEY', masked, pipeCommand: PIPE_COMMAND });

			it('takes a typed value', async () => {
				answerPrompt(prompt, 'typed');

				await expect(read()).resolves.toBe('typed');
				expect(state.stream.listenerCount('keypress')).toBe(0);
			});

			it('refuses a paste with more lines', async () => {
				answerPrompt(prompt, 'line 1', () => type('line 2\r'));

				await expect(read()).rejects.toHaveProperty('message', PASTE_ERROR);
				expect(process.exitCode).toBe(5);
				expect(state.stream.listenerCount('keypress')).toBe(0);
			});
		});

		it('keeps the prompt open until the paste is over', async () => {
			const events: string[] = [];
			const arrowKey = () => state.stream.emit('keypress', undefined, { name: 'up', sequence: '\u001B[A' });
			maskedInput.mockImplementation(async ({ validate }) => {
				type('\r');
				const valid = validate('').then(() => events.push('prompt closed'));

				// The parts come closer together than the quiet time. A blank line and a key without text are input, too.
				for (const part of [() => type(' \r'), arrowKey, () => type('x')]) {
					await sleep(40);
					part();
					events.push('part');
				}

				await valid;
				return '';
			});

			await expect(readMasked()).rejects.toHaveProperty('message', PASTE_ERROR);
			expect(events).toEqual(['part', 'part', 'part', 'prompt closed']);
		});

		it('refuses a paste whose rest waits while the event loop is busy', async () => {
			// The event loop is busy for longer than the quiet time while the rest of the paste waits. The late timer
			// then runs before the waiting input is read, as it can with input on a terminal.
			const { stream } = state;
			answerPrompt(maskedInput, 'line 1', () => {
				setImmediate(() => {
					setImmediate(() => stream.emit('keypress', 'x', { sequence: 'x' }));

					const busyUntil = Date.now() + 80;
					while (Date.now() < busyUntil);
				});
			});

			await expect(readMasked()).rejects.toHaveProperty('message', PASTE_ERROR);
		});

		it('takes a value that only blank lines follow', async () => {
			// The line feed of a CRLF, an empty line, and a line of spaces.
			answerPrompt(maskedInput, 'value', () => type('\n\r \t \r'));

			await expect(readMasked()).resolves.toBe('value');
		});

		it('takes a value that only keys without text follow', async () => {
			// An arrow key, and the marker that ends a bracketed paste. Readline reports both without text.
			answerPrompt(maskedInput, 'value', () => {
				state.stream.emit('keypress', undefined, { name: 'up', sequence: '\u001B[A' });
				state.stream.emit('keypress', undefined, { name: 'paste-end', sequence: '\u001B[201~' });
			});

			await expect(readMasked()).resolves.toBe('value');
		});

		it('stops listening when the prompt fails', async () => {
			maskedInput.mockRejectedValue(new Error('User force closed the prompt with SIGINT'));

			await expect(readMasked()).rejects.toThrow('User force closed the prompt with SIGINT');
			expect(state.stream.listenerCount('keypress')).toBe(0);
		});
	});
});
