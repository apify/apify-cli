import { setImmediate as nextTurn, setTimeout as sleep } from 'node:timers/promises';

import { isCI } from 'ci-info';

import { readStdin, stdinWasCutShort } from '../commands/read-stdin.js';
import { useMaskedInput } from '../hooks/user-confirmations/useMaskedInput.js';
import { useUserInput } from '../hooks/user-confirmations/useUserInput.js';
import { useStdin } from '../hooks/useStdin.js';
import { envFail } from './errors.js';

/** The quiet time after Enter. The parts of a paste come closer together than this, a person's next key later. */
const PASTE_QUIET_MILLIS = 50;

/** The same once text has followed the Enter. The value is refused then, so a slow paste can get more time. */
const REFUSED_PASTE_QUIET_MILLIS = 300;

/**
 * The value for `apify env set`: a prompt in a terminal, otherwise stdin. Never from an argument. `pipeCommand` is the
 * command to pipe or redirect the value into, which the errors suggest.
 */
export async function readEnvVarValue({
	name,
	masked,
	pipeCommand,
}: {
	name: string;
	masked: boolean;
	pipeCommand: string;
}): Promise<string> {
	const { isTTY, stream } = await useStdin();

	if (isTTY && !isCI) {
		const message = `Value of ${name} (one line):`;

		// The prompt ends at the first Enter, and a pasted line break is an Enter. So text that follows it at once is
		// the rest of a pasted multi-line value. Blank lines aren't.
		let entered = false;
		let keysAfterEnter = 0;
		let textAfterEnter = false;
		const onKeypress = (char?: string) => {
			if (!entered) return;
			keysAfterEnter++;
			if (char?.trim()) textAfterEnter = true;
		};

		// The prompt runs this at Enter and keeps the terminal until it returns, so what arrives meanwhile is neither
		// echoed nor left for the shell. It returns once the input is quiet.
		const validate = async () => {
			entered = true;
			let seen: number;

			do {
				seen = keysAfterEnter;
				await sleep(textAfterEnter ? REFUSED_PASTE_QUIET_MILLIS : PASTE_QUIET_MILLIS);
				// A turn of the event loop, so input that already waits is read before the check, even when the
				// timer is late.
				await nextTurn();
			} while (keysAfterEnter !== seen);

			return true;
		};

		stream.on('keypress', onKeypress);

		try {
			const value = await (masked ? useMaskedInput({ message, validate }) : useUserInput({ message, validate }));

			if (textAfterEnter) {
				envFail(
					`More text followed the first line, so this looks like a pasted multi-line value. The prompt takes one line, so nothing was set. Read the value from a file: ${pipeCommand} < value.txt`,
				);
			}

			return value;
		} finally {
			stream.off('keypress', onKeypress);
		}
	}

	// Implicit, so an inherited pipe that never closes can't hang an agent.
	const data = await readStdin({ implicit: true });

	// Checked first: a silent pipe also counts as cut short.
	if (!data) {
		envFail(
			`No value for ${name}. Run the command in a terminal to type it, or pipe it: printf '%s' "$VALUE" | ${pipeCommand}`,
		);
	}

	if (stdinWasCutShort()) {
		envFail(
			'Standard input paused before it ended, so the value may be incomplete. Pipe the whole value and close the pipe.',
		);
	}

	return data.toString('utf8').replace(/\r?\n$/, '');
}
