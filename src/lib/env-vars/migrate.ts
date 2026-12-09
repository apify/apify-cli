import { accessSync, constants, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import chalk from 'chalk';
import jju from 'jju';

import { CommandExitCodes, LOCAL_CONFIG_PATH, SECRETS_FILE_PATH } from '../consts.js';
import { useYesNoConfirm } from '../hooks/user-confirmations/useYesNoConfirm.js';
import { info, success, warning } from '../outputs.js';
import {
	checkDotEnvWritable,
	describeMalformedLines,
	type DotEnvFile,
	ensureDotEnvGitignored,
	isDotEnvGitignored,
	isValidDotEnvName,
	readDotEnv,
	updateDotEnvContent,
	writeDotEnv,
} from './dotenv.js';
import { envFail } from './errors.js';
import {
	assertNoLegacyEnvVars,
	countLegacyEnvVars,
	hasLegacyEnvVars,
	LEGACY_ENV_VARS_NOTICE,
	SECRET_REF_PATTERN,
} from './legacy.js';

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const plural = (count: number) => `${count} ${count === 1 ? 'variable' : 'variables'}`;

export interface ActorJsonDocument {
	path: string;
	text: string;
	config: Record<string, unknown>;
}

/** Reads and parses `.actor/actor.json` in the Actor directory, comments included. */
export function readActorJsonDocument(actorDir: string): ActorJsonDocument {
	const path = join(actorDir, LOCAL_CONFIG_PATH);

	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch (err) {
		const { code, message } = err as NodeJS.ErrnoException;
		if (code === 'ENOENT') {
			envFail(`No .actor/actor.json in ${actorDir}. Run the command in an Actor directory, or pass --dir <path>.`);
		}
		envFail(`Couldn't read ${path} (${code ?? message}).`, CommandExitCodes.InvalidActorJson);
	}

	let config: unknown;
	try {
		config = jju.parse(text);
	} catch (err) {
		// jju's message ends with a code frame of the line, which may hold a value: keep only the position.
		const reason = (err as Error).message.split('\n')[0];
		envFail(`${path} isn't valid JSON: ${reason}`, CommandExitCodes.InvalidActorJson);
	}

	if (!config || typeof config !== 'object' || Array.isArray(config)) {
		envFail(`${path} doesn't hold a JSON object.`, CommandExitCodes.InvalidActorJson);
	}

	return { path, text, config: config as Record<string, unknown> };
}

/** Reads ~/.apify/secrets.json on its own, so `apify env migrate` keeps working once `apify secrets` is removed. */
export function readLegacySecrets(): Record<string, string> {
	const path = SECRETS_FILE_PATH();

	let content: string;
	try {
		content = readFileSync(path, 'utf8');
	} catch (err) {
		const { code, message } = err as NodeJS.ErrnoException;
		if (code === 'ENOENT') return {};
		envFail(`Couldn't read ${path} (${code ?? message}).`);
	}

	let secrets: unknown;
	try {
		secrets = JSON.parse(content);
	} catch {
		// JSON.parse quotes the content in its message, so it isn't passed on.
		secrets = undefined;
	}

	if (!secrets || typeof secrets !== 'object' || Array.isArray(secrets)) {
		envFail(`${path} isn't a valid JSON object. Fix it, then run the command again.`);
	}

	return Object.fromEntries(
		Object.entries(secrets).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
	);
}

/**
 * The values of `environmentVariables` with `@secret` references resolved. Other values are converted with String().
 * A reference to a secret that isn't stored (or is empty, as `apify run` treats it) is listed in `missingSecrets` and
 * its key gets an empty value.
 */
export function resolveLegacyEnvVars(
	env: Record<string, unknown>,
	secrets: Record<string, string>,
): { values: Record<string, string>; missingSecrets: { key: string; secretName: string }[] } {
	const values: Record<string, string> = {};
	const missingSecrets: { key: string; secretName: string }[] = [];

	for (const [key, value] of Object.entries(env)) {
		if (typeof value === 'string' && SECRET_REF_PATTERN.test(value)) {
			const secretName = value.slice(1);
			const secret = Object.hasOwn(secrets, secretName) ? secrets[secretName] : '';
			if (!secret) missingSecrets.push({ key, secretName });
			values[key] = secret;
		} else {
			values[key] = String(value);
		}
	}

	return { values, missingSecrets };
}

/** Removes `environmentVariables` from `.actor/actor.json` with jju, which keeps the comments and formatting. */
export function removeEnvironmentVariablesFromActorJson(actorDir: string): void {
	const { path, text, config } = readActorJsonDocument(actorDir);
	if (!Object.hasOwn(config, 'environmentVariables')) return;

	delete config.environmentVariables;
	try {
		writeFileSync(path, jju.update(text, config));
	} catch (err) {
		envFail(`Couldn't write ${path}: ${(err as Error).message}`, CommandExitCodes.InvalidActorJson);
	}
}

export interface EnvMigrationSource {
	/** `environmentVariables` as actor.json has it. */
	env: Record<string, unknown>;
	values: Record<string, string>;
	missingSecrets: { key: string; secretName: string }[];
	dotEnv: DotEnvFile;
}

/**
 * Resolves the values of `environmentVariables` and reads `.env`. Fails on a name that can't be in `.env`, on a secret
 * that isn't stored (unless `allowMissingSecrets`), and on a secrets store or a `.env` that can't be read.
 */
export function readEnvMigrationSource(
	actorDir: string,
	env: Record<string, unknown>,
	{ allowMissingSecrets }: { allowMissingSecrets: boolean },
): EnvMigrationSource {
	const invalidNames = Object.keys(env)
		.filter((name) => !isValidDotEnvName(name))
		.sort(byName);
	if (invalidNames.length) {
		envFail(
			`These names in .actor/actor.json can't be in .env: ${invalidNames.join(', ')}. A name in .env can only have letters, digits, and underscores, and can't start with a digit. Rename them, then run the command again.`,
		);
	}

	// Only read the secrets store when something refers to it, so a broken store doesn't stop a project without references.
	const secrets = countLegacyEnvVars(env).secretRefsCount > 0 ? readLegacySecrets() : {};
	const { values, missingSecrets } = resolveLegacyEnvVars(env, secrets);

	const missingNames = [...new Set(missingSecrets.map(({ secretName }) => secretName))].sort(byName);
	if (missingNames.length && !allowMissingSecrets) {
		envFail(
			`These secrets aren't in the local secrets store: ${missingNames.join(', ')}. Pass --allow-missing-secrets to write their keys empty, then fill in their values in .env.`,
		);
	}

	return { env, values, missingSecrets, dotEnv: readDotEnv(actorDir) };
}

export interface EnvMigrationPlan {
	/** What moves, by name only, and what else changes. It never holds a value. */
	description: string;
	/** The new content of `.env`, or undefined when no key lands in it. */
	content: string | undefined;
	names: string[];
	added: string[];
	conflicts: string[];
	/** Whether ignore rules cover `.env` already. */
	gitignored: boolean;
	/** The secrets that aren't stored and whose keys land in `.env` empty. */
	writtenEmpty: string[];
}

/** Plans the move without changing a file. Fails when `.env` can't take a value. */
export async function planEnvMigration(
	actorDir: string,
	{ env, values, missingSecrets, dotEnv }: EnvMigrationSource,
): Promise<EnvMigrationPlan> {
	// actor.json order, so new keys land in .env in the order the project had them.
	const newKeys = Object.keys(values).filter((name) => !Object.hasOwn(dotEnv.vars, name));
	const names = Object.keys(values).sort(byName);
	const added = [...newKeys].sort(byName);
	const conflicts = names.filter((name) => Object.hasOwn(dotEnv.vars, name) && dotEnv.vars[name] !== values[name]);
	const alreadyThere = names.filter((name) => Object.hasOwn(dotEnv.vars, name) && dotEnv.vars[name] === values[name]);

	// Built before the prompt, so a value that can't be written fails before anything changes.
	let content: string | undefined;
	if (newKeys.length) {
		checkDotEnvWritable(actorDir);
		content = updateDotEnvContent(dotEnv.content, Object.fromEntries(newKeys.map((name) => [name, values[name]])));
	}

	const missingByKey = new Map(missingSecrets.map(({ key, secretName }) => [key, secretName]));
	const describeSource = (name: string) => {
		const raw = env[name];
		if (missingByKey.has(name)) return ` (empty: secret ${missingByKey.get(name)} isn't in the local secrets store)`;
		return typeof raw === 'string' && SECRET_REF_PATTERN.test(raw) ? ` (from secret ${raw.slice(1)})` : '';
	};

	const lines = [
		...added.map((name) => `  ${chalk.green('+')} ${name}${describeSource(name)}`),
		...alreadyThere.map((name) => `  ${chalk.gray('=')} ${name} (already in .env)`),
		...conflicts.map((name) => `  ${chalk.yellow('~')} ${name} (.env keeps its value; actor.json has a different one)`),
	];
	const gitignored = await isDotEnvGitignored(actorDir);

	return {
		description: [
			names.length
				? `Moving "environmentVariables" from .actor/actor.json to ${dotEnv.path}:`
				: '"environmentVariables" in .actor/actor.json is empty, so no variables move to .env.',
			...lines,
			...(gitignored ? [] : [`Adding .env to .gitignore.`]),
			'Removing "environmentVariables" from .actor/actor.json.',
		].join('\n'),
		content,
		names,
		added,
		conflicts,
		gitignored,
		// Only keys that land in .env are written empty; a key already there keeps its value.
		writtenEmpty: [
			...new Set(missingSecrets.filter(({ key }) => newKeys.includes(key)).map(({ secretName }) => secretName)),
		].sort(byName),
	};
}

/**
 * Carries out the plan and says what it did. `stdout` sends the result line to stdout, as `apify env migrate` does; a
 * command with its own output on stdout keeps it on stderr.
 */
export async function applyEnvMigration(
	actorDir: string,
	{ content, names, added, conflicts }: EnvMigrationPlan,
	{ stdout }: { stdout: boolean },
): Promise<void> {
	// .gitignore first, so the resolved secrets never land in a .env that Git would pick up.
	const { added: gitignoreUpdated, tracked } = await ensureDotEnvGitignored(actorDir);
	if (gitignoreUpdated) info({ message: 'Added .env to .gitignore.' });
	if (tracked) {
		warning({
			message: ".env is tracked by Git, so .gitignore doesn't keep it out of commits. Run git rm --cached .env.",
		});
	}

	// .env before actor.json: a failure in between leaves the values in both files, never in neither.
	if (content !== undefined) writeDotEnv(actorDir, content);
	removeEnvironmentVariablesFromActorJson(actorDir);

	for (const name of conflicts) {
		warning({ message: `Kept the .env value of ${name}; actor.json had a different one.` });
	}

	success({ message: `Moved ${plural(added.length)} to .env.`, stdout });

	if (names.length) {
		info({ message: 'Next step: run apify env push to set these values on the platform.' });
	}
}

/** A file that exists has to be writable; one that doesn't needs a directory that is. */
const canWriteFile = (path: string) => {
	try {
		accessSync(existsSync(path) ? path : dirname(path), constants.W_OK);
		return true;
	} catch {
		return false;
	}
};

/**
 * The question for a migration that can run as it is: every secret is stored, every name fits `.env`, and the files can
 * be read and written. Undefined otherwise; `apify env migrate` then says what stops it.
 */
async function planOfferedEnvMigration(
	actorDir: string,
): Promise<{ plan: EnvMigrationPlan; message: string } | undefined> {
	try {
		const { path, config } = readActorJsonDocument(actorDir);
		if (!hasLegacyEnvVars(config)) return undefined;

		const source = readEnvMigrationSource(actorDir, config.environmentVariables as Record<string, unknown>, {
			allowMissingSecrets: false,
		});
		const plan = await planEnvMigration(actorDir, source);

		const written = [
			path,
			...(plan.content === undefined ? [] : [source.dotEnv.path]),
			...(plan.gitignored ? [] : [join(actorDir, '.gitignore')]),
		];
		if (!written.every(canWriteFile)) return undefined;

		const malformedLinesWarning = describeMalformedLines(source.dotEnv);
		return {
			plan,
			message: [
				LEGACY_ENV_VARS_NOTICE,
				...(malformedLinesWarning ? [`${malformedLinesWarning} They stay in .env unchanged.`] : []),
				plan.description,
				'Move them to .env now?',
			].join('\n'),
		};
	} catch {
		return undefined;
	}
}

/**
 * For `apify run` and `apify push`, which stop on a non-empty `environmentVariables` in actor.json: asks to run the
 * migration of `apify env migrate` first. On a yes, it migrates and returns true, so the command carries on. Without an
 * answer, on a no, and when the migration can't run as it is, it fails as `assertNoLegacyEnvVars` does and changes
 * nothing. Returns false when there is nothing to migrate.
 */
export async function offerEnvMigration(
	actorDir: string,
	config: Record<string, unknown> | undefined,
): Promise<boolean> {
	if (!config || !hasLegacyEnvVars(config)) return false;

	const offer = await planOfferedEnvMigration(actorDir);
	// The plan is part of the question, so nothing is printed when there is nobody to ask.
	const confirmed =
		offer && (await useYesNoConfirm({ message: offer.message, default: false, defaultWhenNonInteractive: false }));

	if (!confirmed) {
		assertNoLegacyEnvVars(config);
		return false;
	}

	// The result line stays off stdout, which holds the Actor's output or the --json result.
	await applyEnvMigration(actorDir, offer.plan, { stdout: false });
	// The config is the cached one, so it has to match the file.
	delete config.environmentVariables;
	return true;
}
