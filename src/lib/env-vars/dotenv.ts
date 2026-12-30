import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOTENV_FILE_NAME } from '../consts.js';
import { envFail } from './errors.js';

export interface DotEnvFile {
	path: string;
	exists: boolean;
	/** Empty when the file doesn't exist. */
	content: string;
	vars: Record<string, string>;
	/**
	 * 1-based numbers of the lines that aren't a `NAME=value` assignment with a valid name and a value without a NUL
	 * character. They aren't in `vars`.
	 */
	malformedLines: number[];
}

// Setting __proto__ on an object does nothing, so the vars could never hold it.
const VALID_NAME = /^(?!__proto__$)[A-Za-z_][A-Za-z0-9_]*$/;

/** Whether a variable with this name can be in .env: only letters, digits, and underscores, not starting with a digit. */
export const isValidDotEnvName = (name: string) => VALID_NAME.test(name);
const QUOTES = ['"', "'", '`'];

const isSpace = (char: string) => char === ' ' || char === '\t';

/** Trims spaces and tabs with a loop: a regex for the end retries every run of spaces inside the text, which is quadratic. */
const trimSpaces = (text: string) => {
	let start = 0;
	let end = text.length;
	while (start < end && isSpace(text[start])) start++;
	while (end > start && isSpace(text[end - 1])) end--;
	return text.slice(start, end);
};

/** Where the comment after an unquoted value starts: at the first `#` right after a space or a tab. -1 without one. */
const findInlineComment = (text: string) => {
	for (let hash = text.indexOf('#'); hash !== -1; hash = text.indexOf('#', hash + 1)) {
		if (isSpace(text[hash - 1])) return hash;
	}
	return -1;
};

/**
 * Parses .env content like `util.parseEnv` on Node.js 22.16 and later, with the differences below, on every Node.js
 * version: on 22.1 to 22.15 and 23, `util.parseEnv` turns a line without `=`, an indented comment, or `=` in a
 * last-line value into wrong variables. The CLI has its own parser because `engines` (>=22) still allows those
 * versions, because `util.parseEnv` can't report malformed lines by number, and because it ends an unquoted value at
 * any `#`: it reads `PASSWORD=abc#123` as `abc`.
 * Here, a `#` in an unquoted value starts a comment only right after a space or a tab, as in a shell and in Docker
 * Compose. Also unlike `util.parseEnv`, a value of only spaces is empty instead of taking the next line,
 * `export NAME=` sets `NAME`, and an indented comment is always a comment. A line that isn't `NAME=value` with a valid
 * env var name isn't in `vars`: only its number is kept, so its content is never printed. Neither is a value with a
 * NUL character, which a process can't get in its environment.
 */
export function parseDotEnv(content: string): Pick<DotEnvFile, 'vars' | 'malformedLines'> {
	const lines = content.replaceAll('\r', '').split('\n');
	const vars: Record<string, string> = {};
	const malformedLines: number[] = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const trimmed = trimSpaces(line);
		if (!trimmed || trimmed.startsWith('#')) continue;

		const lineNumber = i + 1;
		const equals = line.indexOf('=');
		if (equals === -1) {
			malformedLines.push(lineNumber);
			continue;
		}

		const name = trimSpaces(line.slice(0, equals)).replace(/^export[ \t]+/, '');
		const afterEquals = line.slice(equals + 1);
		const raw = afterEquals.replace(/^[ \t]+/, '');
		const quote = raw[0];

		const comment = findInlineComment(afterEquals);
		let value = trimSpaces(comment === -1 ? afterEquals : afterEquals.slice(0, comment));
		if (QUOTES.includes(quote)) {
			// A quoted value runs to the closing quote, also on a later line, and the rest of that line is ignored.
			// Without a closing quote, the value is the rest of the line, quote included.
			const valueLines = [raw.slice(1)];
			let end = valueLines[0].indexOf(quote);
			for (let next = i + 1; end === -1 && next < lines.length; next++) {
				valueLines.push(lines[next]);
				end = lines[next].indexOf(quote);
			}
			if (end === -1) {
				value = trimSpaces(raw);
			} else {
				const last = valueLines.length - 1;
				valueLines[last] = valueLines[last].slice(0, end);
				value = valueLines.join('\n');
				i += valueLines.length - 1;
				if (quote === '"') value = value.replaceAll('\\n', '\n');
			}
		}

		if (VALID_NAME.test(name) && !value.includes('\0')) vars[name] = value;
		else malformedLines.push(lineNumber);
	}

	return { vars, malformedLines };
}

/** A warning that names the malformed lines of .env by number, or undefined when there are none. */
export function describeMalformedLines({
	path,
	malformedLines,
}: Pick<DotEnvFile, 'path' | 'malformedLines'>): string | undefined {
	if (!malformedLines.length) return undefined;

	const lines = malformedLines.length === 1 ? 'line' : 'lines';
	return `Skipped ${malformedLines.length} malformed ${lines} in ${path} (${lines} ${malformedLines.join(', ')}).`;
}

/**
 * Fails with exit code 5 when .env has malformed lines, and names them by number only. The lines of an unquoted
 * multi-line value can read as `NAME=value`, so a command that sends or prints the names stops instead of skipping them.
 */
export function failOnMalformedLines(
	{ path, malformedLines }: Pick<DotEnvFile, 'path' | 'malformedLines'>,
	action: string,
): void {
	if (!malformedLines.length) return;

	const lines = malformedLines.length === 1 ? `line ${malformedLines[0]} is` : `lines ${malformedLines.join(', ')} are`;
	envFail(
		`Can't ${action} ${path}: ${lines} malformed. Quote values that span several lines, and fix or remove the other lines.`,
	);
}

/**
 * A warning that names the variables of .env whose value differs from the one in `shellEnv`, sorted, or undefined
 * when there are none. It never includes a value. Env var names aren't case-sensitive on Windows (`platform` "win32").
 */
export function describeShellOverrides(
	{ path, vars }: Pick<DotEnvFile, 'path' | 'vars'>,
	shellEnv: Record<string, string | undefined>,
	platform: NodeJS.Platform,
): string | undefined {
	const normalize = platform === 'win32' ? (name: string) => name.toUpperCase() : (name: string) => name;
	const shellValues = new Map(Object.entries(shellEnv).map(([name, value]) => [normalize(name), value]));
	const names = Object.keys(vars)
		.filter((name) => {
			const shellValue = shellValues.get(normalize(name));
			return shellValue !== undefined && shellValue !== vars[name];
		})
		.sort();
	if (!names.length) return undefined;

	const variables = names.length === 1 ? 'variable' : 'variables';
	return `${path} overrides ${names.length} shell ${variables}: ${names.join(', ')}.`;
}

export function getDotEnvPath(actorDir: string): string {
	return join(actorDir, DOTENV_FILE_NAME);
}

/**
 * Reads `.env` from the Actor directory. Values are literal: `@secret` references aren't resolved.
 * A missing file, or a directory named `.env` (some Python projects use it for their virtual environment), counts as no `.env`.
 */
export function readDotEnv(actorDir: string): DotEnvFile {
	const path = getDotEnvPath(actorDir);

	let content: string;
	try {
		content = readFileSync(path, 'utf8');
	} catch (err) {
		const { code, message } = err as NodeJS.ErrnoException;
		if (code === 'ENOENT' || code === 'EISDIR')
			return { path, exists: false, content: '', vars: {}, malformedLines: [] };
		envFail(`Couldn't read ${path} (${code ?? message}).`);
	}

	// Editors on Windows can save a UTF-8 byte order mark, which would otherwise become part of the first name.
	content = content.replace(/^\uFEFF/, '');

	return { path, exists: true, content, ...parseDotEnv(content) };
}
