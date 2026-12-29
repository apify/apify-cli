import process from 'node:process';

import { apifyCommands } from '../../src/commands/_register.js';
import { runCLI } from '../../src/entrypoints/_shared.js';

class ProcessExit extends Error {
	constructor(readonly code: number) {
		super(`process.exit(${code})`);
	}
}

for (const CommandClass of apifyCommands) {
	CommandClass.registerCommand('apify');
}

/**
 * Runs `apify <args>` in this process the way the entrypoint does: the real parser reads the raw words, and a parse
 * error goes through the entrypoint's own handling. Resolves to the exit code. Not for a command that calls
 * `process.exit` from `run()`, such as `--help`.
 *
 * The entrypoint records the command in the telemetry state file, so call `useAuthSetup()` in the test file.
 */
export async function runApifyEntrypoint(args: string[]): Promise<number> {
	const originalArgv = process.argv;
	const originalExitCode = process.exitCode;
	const exit = vitest.spyOn(process, 'exit').mockImplementation((code) => {
		throw new ProcessExit(Number(code ?? 0));
	});

	process.argv = [...originalArgv.slice(0, 2), ...args];
	process.exitCode = undefined;

	try {
		await runCLI('apify');

		return Number(process.exitCode ?? 0);
	} catch (err) {
		if (err instanceof ProcessExit) {
			return err.code;
		}

		throw err;
	} finally {
		process.argv = originalArgv;
		process.exitCode = originalExitCode;
		exit.mockRestore();
	}
}
