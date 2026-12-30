import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

import { DOTENV_FILE_NAME } from '../consts.js';
import { toPosixRelative } from '../find-actor-dirs.js';
import { ensureGitignoreEntries, getGitignoreMatcher, isTrackedByGit } from '../utils.js';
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
 * Here, a `#` in an unquoted value starts a comment only right after a space or a tab, as in a shell. Also unlike
 * `util.parseEnv`, a value of only spaces is empty instead of taking the next line, `export NAME=` sets `NAME`, and
 * an indented comment is always a comment. A line that isn't `NAME=value` with a valid env var name isn't in `vars`:
 * only its number is kept, so its content is never printed. Neither is a value with a NUL character, which a process
 * can't get in its environment.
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

// A value with `#` is always quoted: some other tools, such as Node.js, end an unquoted value at any `#`.
const dotEnvValueCandidates = (value: string) => [
	...(/^[^\s#'"`]*$/.test(value) ? [value] : []),
	...(value.includes("'") ? [] : [`'${value}'`]),
	...(value.includes('`') ? [] : [`\`${value}\``]),
	...(value.includes('"') ? [] : [`"${value}"`]),
];

const findDotEnvValue = (value: string) =>
	dotEnvValueCandidates(value).find((candidate) => parseDotEnv(`K=${candidate}`).vars.K === value);

/** Why .env can't hold the value so that it reads back the same, or undefined when it can. It never quotes the value. */
export function describeUnwritableDotEnvValue(value: string): string | undefined {
	if (findDotEnvValue(value) !== undefined) return undefined;

	if (value.includes('\r')) return "it has a carriage return, as in Windows line endings, which .env can't hold";
	if (value.includes('\0')) return "it has a NUL character, which .env can't hold";
	if (!dotEnvValueCandidates(value).length) return 'it contains every quote character';
	return "it can't be quoted so that it reads back the same";
}

/**
 * The value as it goes after `NAME=` in .env, so that parsing it gives the value back. Values that need it are quoted
 * with ' or `, which keep the value literal. Double quotes, which turn \n into a new line, are the last resort for a
 * value that contains both, and only when the value reads back the same. `name` only names the variable in the error.
 */
export function serializeDotEnvValue(name: string, value: string): string {
	const serialized = findDotEnvValue(value);
	if (serialized === undefined) {
		envFail(`The value of ${name} can't be written to .env: ${describeUnwritableDotEnvValue(value)}.`);
	}

	return serialized;
}

const ASSIGNMENT = /^(\s*(?:export\s+)?)([^\s=#]+)\s*=/;

/**
 * Sets `updates` in the content of a .env file. The last assignment of a key is replaced in place, and keys without one
 * are appended in the given order. Comment lines, blank lines, and the other lines stay as they are. A comment after a
 * replaced value goes away with its line.
 */
export function updateDotEnvContent(content: string, updates: Record<string, string>): string {
	const eol = content.includes('\r\n') ? '\r\n' : '\n';
	// Each line keeps its line ending.
	const lines = content.match(/[^\n]*\n|[^\n]+$/g) ?? [];

	// The lines of the last assignment of each key: a quoted value without its closing quote spans to the line with it.
	const assignments = new Map<string, { start: number; end: number; prefix: string }>();
	for (let i = 0; i < lines.length; i++) {
		const match = lines[i].match(ASSIGNMENT);
		if (!match) continue;

		const start = i;
		const quote = lines[i].slice(match[0].length).trimStart()[0];
		if (QUOTES.includes(quote) && !lines[i].slice(lines[i].indexOf(quote, match[0].length) + 1).includes(quote)) {
			// Searches from the next line on: a search from line 0 for every such value would be quadratic.
			let end = i + 1;
			while (end < lines.length && !lines[end].includes(quote)) end++;
			if (end < lines.length) i = end;
		}

		assignments.set(match[2], { start, end: i, prefix: match[1] });
	}

	const replaced = new Map<number, string>();
	const appended: string[] = [];
	for (const [name, value] of Object.entries(updates)) {
		const line = `${name}=${serializeDotEnvValue(name, value)}`;
		const assignment = assignments.get(name);
		if (!assignment) {
			appended.push(`${line}${eol}`);
			continue;
		}

		const lineEnding = lines[assignment.end].match(/\r?\n$/)?.[0] ?? '';
		replaced.set(assignment.start, `${assignment.prefix}${line}${lineEnding}`);
		for (let j = assignment.start + 1; j <= assignment.end; j++) replaced.set(j, '');
	}

	let result = lines.map((line, i) => replaced.get(i) ?? line).join('');
	if (appended.length) {
		if (result && !result.endsWith('\n')) result += eol;
		result += appended.join('');
	}

	const expected = { ...parseDotEnv(content).vars, ...updates };
	const actual = parseDotEnv(result).vars;
	const same =
		Object.keys(actual).length === Object.keys(expected).length &&
		Object.entries(expected).every(([name, value]) => Object.hasOwn(actual, name) && actual[name] === value);
	if (!same) {
		envFail("Couldn't update .env without changing other lines. Edit it by hand.");
	}

	return result;
}

/** Fails when `.env` in the Actor directory is a directory, such as a Python virtual environment. */
export function checkDotEnvWritable(actorDir: string): void {
	const path = getDotEnvPath(actorDir);
	if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
		envFail(
			`${path} is a directory, for example a Python virtual environment. Rename it, for example to .venv, to use a .env file.`,
		);
	}
}

/** Writes .env in the Actor directory. A new file is readable only by its owner; an existing one keeps its mode. */
export function writeDotEnv(actorDir: string, content: string): void {
	checkDotEnvWritable(actorDir);

	const path = getDotEnvPath(actorDir);
	try {
		writeFileSync(path, content, { mode: 0o600 });
	} catch (err) {
		envFail(`Couldn't write ${path}: ${(err as Error).message}`);
	}
}

/** The warning for a .env that Git tracks. Its command works from the current directory, also with --dir. */
export function describeTrackedDotEnv(actorDir: string): string {
	const dir = toPosixRelative(process.cwd(), actorDir);
	const inDir = dir && (/^[\w./-]+$/.test(dir) ? ` -C ${dir}` : ` -C "${dir}"`);
	return `.env is tracked by Git, so .gitignore doesn't keep it out of commits. Run git${inDir} rm --cached .env.`;
}

/**
 * Adds `.env` to the Actor directory's .gitignore unless ignore rules already cover it. Call it before writing .env, so
 * the written file is never left unignored. `tracked` says whether Git already tracks .env, which .gitignore doesn't
 * change.
 */
export async function ensureDotEnvGitignored(actorDir: string): Promise<{ added: boolean; tracked: boolean }> {
	// Naming .env makes the matcher ask git about it by name, so the answer holds for a .env that doesn't exist yet.
	const isIgnored = await getGitignoreMatcher(actorDir, [DOTENV_FILE_NAME]);
	const added = isIgnored(DOTENV_FILE_NAME) ? false : ensureGitignoreEntries(actorDir, [DOTENV_FILE_NAME]).length > 0;
	return { added, tracked: isTrackedByGit(actorDir, DOTENV_FILE_NAME) };
}
