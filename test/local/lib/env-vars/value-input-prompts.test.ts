import process from 'node:process';
import { PassThrough } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';

import stripAnsi from 'strip-ansi';

import { readEnvVarValue } from '../../../../src/lib/env-vars/value-input.js';

// The real prompts, on a stream that stands in for the terminal. Only the terminal itself is faked.
const terminal = vitest.hoisted(() => ({ stream: undefined as unknown as PassThrough }));

vitest.mock('../../../../src/lib/hooks/useStdin.js', () => ({
	useStdin: async () => ({ isTTY: true, hasData: false, waitDelay: 0, stream: terminal.stream }),
}));
vitest.mock('ci-info', async (importOriginal) => ({
	...(await importOriginal<typeof import('ci-info')>()),
	isCI: false,
}));

const PIPE_COMMAND = 'apify env set API_KEY';
const PASTE_ERROR = `More text followed the first line, so this looks like a pasted multi-line value. The prompt takes one line, so nothing was set. Read the value from a file: ${PIPE_COMMAND} < value.txt`;

let originalExitCode: typeof process.exitCode;
let screen: string;

beforeEach(() => {
	originalExitCode = process.exitCode;
	process.exitCode = undefined;
	screen = '';

	terminal.stream = Object.assign(new PassThrough(), { isTTY: true, setRawMode: vitest.fn() });
	// The prompts read `process.stdin` and draw on `process.stderr`.
	vitest.spyOn(process, 'stdin', 'get').mockReturnValue(terminal.stream as unknown as typeof process.stdin);
	vitest.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
		screen += String(chunk);
		return true;
	});
});

afterEach(() => {
	process.exitCode = originalExitCode;
});

describe.each([
	['masked', true],
	['visible', false],
])('readEnvVarValue with the real %s prompt', (_, masked) => {
	/** Starts the read and waits until the prompt is on the screen, which is when it takes keys. */
	const startPrompt = async () => {
		const read = readEnvVarValue({ name: 'API_KEY', masked, pipeCommand: PIPE_COMMAND });
		await vitest.waitFor(() => expect(screen).toContain('Value of API_KEY (one line):'), { interval: 5 });

		return { read };
	};

	it('takes a typed value and leaves later keys in the input', async () => {
		const { read } = await startPrompt();

		for (const key of 'typed') terminal.stream.write(key);
		terminal.stream.write('\r');

		await expect(read).resolves.toBe('typed');

		// Typed ahead for the shell, after the prompt is done.
		terminal.stream.write('ls\r');
		expect(String(terminal.stream.read())).toBe('ls\r');
	});

	it.each([
		['a line break', 'value\r'],
		['a CRLF', 'value\r\n'],
		['blank lines', 'value\r\r   \r'],
		// Sent by a terminal whose bracketed paste mode is on: a marker before the text and one after it.
		['the end marker of a bracketed paste', '\u001B[200~value\r\u001B[201~'],
	])('takes a pasted line that ends with %s', async (__, paste) => {
		const { read } = await startPrompt();

		terminal.stream.write(paste);

		await expect(read).resolves.toBe('value');
	});

	it('refuses a pasted value with more lines and shows none of the rest', async () => {
		const { read } = await startPrompt();

		terminal.stream.write('MARK-first\rMARK-second\rMARK-third\r');

		await expect(read).rejects.toHaveProperty('message', PASTE_ERROR);
		expect(process.exitCode).toBe(5);

		const shown = stripAnsi(screen);
		expect(shown).not.toContain('MARK-second');
		expect(shown).not.toContain('MARK-third');
		// The visible prompt shows the first line while it's typed, the masked one shows stars.
		expect(shown.includes('MARK-first')).toBe(!masked);
	});

	it('refuses a pasted value that arrives in parts', async () => {
		const { read } = await startPrompt();

		terminal.stream.write('MARK-first\r');
		await sleep(10);
		terminal.stream.write('MARK-second\r');
		await sleep(10);
		terminal.stream.write('MARK-third');

		await expect(read).rejects.toHaveProperty('message', PASTE_ERROR);
		expect(stripAnsi(screen)).not.toMatch(/MARK-(second|third)/);
		// Nothing of the paste is left in the input for the shell.
		expect(terminal.stream.read()).toBeNull();
	});

	it('keeps a slow paste out of the shell once it is refused', async () => {
		const { read } = await startPrompt();

		terminal.stream.write('MARK-first\rMARK');
		await sleep(120);
		terminal.stream.write('-second\r');

		await expect(read).rejects.toHaveProperty('message', PASTE_ERROR);
		expect(terminal.stream.read()).toBeNull();
	});
});
