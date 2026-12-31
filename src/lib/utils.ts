import { execSync } from 'node:child_process';
import {
	createWriteStream,
	existsSync,
	readdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';

import { DurationFormatter as SapphireDurationFormatter, TimeTypes } from '@sapphire/duration';
import { Timestamp } from '@sapphire/timestamp';
import AdmZip from 'adm-zip';
import _Ajv2019 from 'ajv/dist/2019.js';
import type { ApifyClient, Build, Run } from 'apify-client';
import { ZipArchive } from 'archiver';
import axios from 'axios';
import escapeStringRegexp from 'escape-string-regexp';
import ignoreModule, { type Ignore } from 'ignore';
import { getEncoding } from 'istextorbinary';
import { Mime } from 'mime';
import otherMimes from 'mime/types/other.js';
import standardMimes from 'mime/types/standard.js';
import { gte, minVersion, satisfies } from 'semver';
import { glob } from 'tinyglobby';

import {
	ACTOR_ENV_VARS,
	ACTOR_JOB_TERMINAL_STATUSES,
	ACTOR_NAME,
	APIFY_ENV_VARS,
	KEY_VALUE_STORE_KEYS,
	LOCAL_ACTOR_ENV_VARS,
	LOCAL_STORAGE_SUBDIRS,
	SOURCE_FILE_FORMATS,
} from '@apify/consts';

import { lookUpActiveProfile, lookUpProfile } from './auth-file.js';
import {
	createApifyClient,
	describeAuthFailure,
	getAnonymousApifyClientOptions,
	getApifyClientOptionsForToken,
	resolveAuth,
	type ResolvedAuth,
} from './auth.js';
import {
	AUTH_FILE_PATH,
	CommandExitCodes,
	DEFAULT_LOCAL_STORAGE_DIR,
	LOCAL_CONFIG_PATH,
	MINIMUM_SUPPORTED_PYTHON_VERSION,
	SUPPORTED_NODEJS_VERSION,
} from './consts.js';
import { ensureCredentialsCurrent, getSecret } from './credentials.js';
import { deleteFile, ensureFolderExistsSync, rimrafPromised } from './files.js';
import { useCLIMetadata } from './hooks/useCLIMetadata.js';
import { inputFileRegExp, TEMP_INPUT_KEY_PREFIX } from './input-key.js';
import { encodeRecordKey, readKvsRecordMetadata, recordMetadataFileName } from './kvs-metadata.js';
import { getAccessToken } from './oauth/session.js';
import type { AuthJSON } from './types.js';
import { cliDebugPrint } from './utils/cliDebugPrint.js';

// `ignore` is a CJS package; TypeScript sees its default import as the module
// object rather than the callable factory, so we cast through unknown.
const makeIg = ignoreModule as unknown as () => Ignore;

// Export AJV properly: https://github.com/ajv-validator/ajv/issues/2132
// Welcome to the state of JavaScript/TypeScript and CJS/ESM interop.
export const Ajv2019 = _Ajv2019 as unknown as typeof import('ajv/dist/2019.js').default;

export const getLocalStorageDir = () => {
	const envVar = APIFY_ENV_VARS.LOCAL_STORAGE_DIR;

	return process.env[envVar] || process.env.CRAWLEE_STORAGE_DIR || DEFAULT_LOCAL_STORAGE_DIR;
};

export const getLocalKeyValueStorePath = (storeId?: string) => {
	const envVar = ACTOR_ENV_VARS.DEFAULT_KEY_VALUE_STORE_ID;
	const storeDir = storeId || process.env[envVar] || LOCAL_ACTOR_ENV_VARS[envVar];

	return join(getLocalStorageDir(), LOCAL_STORAGE_SUBDIRS.keyValueStores, storeDir);
};

export const getLocalDatasetPath = (storeId?: string) => {
	const envVar = ACTOR_ENV_VARS.DEFAULT_DATASET_ID;
	const storeDir = storeId || process.env[envVar] || LOCAL_ACTOR_ENV_VARS[envVar];

	return join(getLocalStorageDir(), LOCAL_STORAGE_SUBDIRS.datasets, storeDir);
};

export const getLocalRequestQueuePath = (storeId?: string) => {
	const envVar = ACTOR_ENV_VARS.DEFAULT_REQUEST_QUEUE_ID;
	const storeDir = storeId || process.env[envVar] || LOCAL_ACTOR_ENV_VARS[envVar];

	return join(getLocalStorageDir(), LOCAL_STORAGE_SUBDIRS.requestQueues, storeDir);
};

/**
 * The given profile, or the active one, in the flat shape the CLI consumes, or an empty object when nothing is
 * stored. Secrets come from whichever backend holds them; the metadata comes from auth.json.
 */
export const getLocalUserInfo = async (userId?: string): Promise<AuthJSON> => {
	await ensureCredentialsCurrent();

	const { profile, missingProfile } = userId ? lookUpProfile(userId) : lookUpActiveProfile();

	// Reported rather than swallowed: the commands that build `<username>/<name>` lookups would
	// otherwise fail with a misleading "not found".
	if (missingProfile) {
		throw new Error(
			`Your ${userId ? '' : 'active '}profile "${missingProfile}" is missing from ${AUTH_FILE_PATH()}. Run "apify login" to log in again.`,
		);
	}

	if (!profile) return {};

	const result: AuthJSON = { id: profile.id };
	if (profile.username) result.username = profile.username;
	if (profile.organizationOwnerUserId) result.organizationOwnerUserId = profile.organizationOwnerUserId;

	// Refreshes an OAuth-issued token when it is about to expire; a plain API token passes through.
	const token = await getAccessToken(profile.id);
	if (token) result.token = token;

	const proxyPassword = await getSecret(profile.id, 'proxy-password');
	if (proxyPassword) result.proxy = { password: proxyPassword };

	return result;
};

/**
 * Gets instance of ApifyClient for user otherwise throws error
 */
export async function getLoggedClientOrThrow() {
	const { client, auth, error } = await getLoggedClient();

	if (!client) {
		process.exitCode = CommandExitCodes.MissingAuth;
		throw new Error(describeAuthFailure(auth, error));
	}
	return client;
}

let cachedUserInfo: { token: string; userInfo: AuthJSON } | undefined;

/** Test-only: drop the in-memory account metadata so each test starts fresh. */
export function __resetUserInfoCacheForTests() {
	cachedUserInfo = undefined;
}

/**
 * `client` is `null` when no token is available or the lookup failed; `error` carries that
 * failure, so the caller can tell a rejected token from an API it could not reach.
 *
 * Read-only: the resolved token is never persisted.
 */
async function getLoggedClient(): Promise<{ client: ApifyClient | null; auth?: ResolvedAuth; error?: unknown }> {
	const auth = await resolveAuth();
	if (!auth) return { client: null };

	const apifyClient = createApifyClient(getApifyClientOptionsForToken(auth.token));

	try {
		const userInfo = (await apifyClient.user('me').get()) as AuthJSON;
		cachedUserInfo = { token: auth.token, userInfo };
	} catch (err) {
		cliDebugPrint('[getLoggedClient] error getting user info', { error: err });
		return { client: null, auth, error: err };
	}

	return { client: apifyClient, auth };
}

/**
 * Account metadata for the resolved token. An env token has no auth.json entry, so it needs an API
 * call — kept short because `apify run` waits on this and the client defaults retry for minutes.
 */
export async function getCurrentUserInfo(): Promise<AuthJSON> {
	const auth = await resolveAuth();
	if (!auth) return getLocalUserInfo();

	if (cachedUserInfo?.token === auth.token) return cachedUserInfo.userInfo;
	if (auth.source !== 'env') return getLocalUserInfo(auth.profile?.id);

	const apifyClient = createApifyClient({
		...getApifyClientOptionsForToken(auth.token),
		maxRetries: 1,
		timeoutShortSecs: 10,
		timeoutMaxSecs: 10,
	});
	const userInfo = (await apifyClient.user('me').get()) as AuthJSON;
	cachedUserInfo = { token: auth.token, userInfo };

	return userInfo;
}

export const getLocalConfigPath = (cwd: string) => join(cwd, LOCAL_CONFIG_PATH);

export const getJsonFileContent = <T = Record<string, unknown>>(filePath: string) => {
	if (!existsSync(filePath)) {
		return;
	}

	return JSON.parse(readFileSync(filePath, { encoding: 'utf-8' })) as T;
};

export const getLocalConfig = (cwd: string) => getJsonFileContent(getLocalConfigPath(cwd));

export const setLocalConfig = async (localConfig: Record<string, unknown>, actDir?: string) => {
	const fullPath = join(actDir || process.cwd(), LOCAL_CONFIG_PATH);

	await mkdir(dirname(fullPath), { recursive: true });

	writeFileSync(fullPath, JSON.stringify(localConfig, null, '\t'));
};

const GITIGNORE_REQUIRED_CONTENTS = [getLocalStorageDir(), 'node_modules', '.venv', '.env'];

/**
 * Appends the entries that aren't a line of `dir`'s .gitignore yet, and creates the file when it's missing. Returns the
 * entries it added.
 */
export const ensureGitignoreEntries = (dir: string, entries: string[]): string[] => {
	const gitignorePath = join(dir, '.gitignore');
	let gitignoreContents = '';
	if (existsSync(gitignorePath)) {
		gitignoreContents = readFileSync(gitignorePath, { encoding: 'utf-8' });
	}

	const gitignoreAdditions = entries.filter(
		(entry) => !RegExp(`^${escapeStringRegexp(entry)}$`, 'mg').test(gitignoreContents),
	);

	if (gitignoreAdditions.length > 0) {
		if (gitignoreContents.length > 0) {
			writeFileSync(gitignorePath, `\n${['# Added by Apify CLI', ...gitignoreAdditions].join('\n')}\n`, {
				flag: 'a',
			});
		} else {
			writeFileSync(gitignorePath, `${gitignoreAdditions.join('\n')}\n`, {
				flag: 'w',
			});
		}
	}

	return gitignoreAdditions;
};

export const setLocalEnv = async (actDir: string) => {
	// Create folders for emulation Apify stores
	const keyValueStorePath = getLocalKeyValueStorePath();
	ensureFolderExistsSync(actDir, getLocalDatasetPath());
	ensureFolderExistsSync(actDir, getLocalRequestQueuePath());
	ensureFolderExistsSync(actDir, keyValueStorePath);

	ensureGitignoreEntries(actDir, GITIGNORE_REQUIRED_CONTENTS);
};

const mime = new Mime(standardMimes, otherMimes).define(
	{
		// .tgz files don't have a MIME type defined, this fixes it
		'application/gzip': ['tgz'],
		// Default mime-type for .ts(x) files is video/mp2t. But in our usecases they're almost always TypeScript, which we want to treat as text
		'text/typescript': ['ts', 'tsx', 'mts'],
	},
	true,
);

// Detect whether file is binary from its MIME type, or if not available, contents
const getSourceFileFormat = (filePath: string, fileContent: Buffer) => {
	// Try to detect the MIME type from the file path
	const contentType = mime.getType(filePath);
	if (contentType) {
		const format =
			contentType.startsWith('text/') ||
			contentType.includes('javascript') ||
			contentType.includes('json') ||
			contentType.includes('xml') ||
			contentType.includes('application/node') || // .cjs files
			contentType.includes('application/toml') || // for example pyproject.toml files
			contentType.includes('application/x-sh') || // .sh files
			contentType.includes('application/x-httpd-php') // .php files
				? SOURCE_FILE_FORMATS.TEXT
				: SOURCE_FILE_FORMATS.BASE64;

		return format;
	}

	// If the MIME type detection failed, try to detect the file encoding from the file content
	const encoding = getEncoding(fileContent);
	return encoding === 'binary' ? SOURCE_FILE_FORMATS.BASE64 : SOURCE_FILE_FORMATS.TEXT;
};

export const createSourceFiles = async (paths: string[], cwd: string) => {
	return paths.map((filePath) => {
		const file = readFileSync(join(cwd, filePath));
		const format = getSourceFileFormat(filePath, file);
		return {
			name: filePath,
			format,
			content: format === SOURCE_FILE_FORMATS.TEXT ? file.toString('utf8') : file.toString('base64'),
		};
	});
};

/**
 * Output of a git command run in `cwd`, or `null` when git fails (not installed, not a repository, refuses to run) or
 * exits with an error code.
 */
const gitOutput = (args: string, cwd: string, input?: string): string | null => {
	try {
		return execSync(`git ${args}`, {
			cwd,
			input,
			encoding: 'utf-8',
			stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'],
		});
	} catch {
		return null;
	}
};

/**
 * True when git tracks `relPath` in `dir`. False outside a Git repository or when git fails. A .gitignore line doesn't
 * untrack a committed file.
 */
export const isTrackedByGit = (dir: string, relPath: string): boolean =>
	Boolean(gitOutput(`ls-files -z -- "${relPath}"`, dir)?.split('\0').some(Boolean));

const readFileOrEmpty = async (path: string) => readFile(path, 'utf-8').catch(() => '');

/** `to` relative to `from`, with `/` separators, as ignore rules and the paths they match use. */
const posixRelative = (from: string, to: string) => relative(from, to).split(sep).join('/');

/**
 * Lines of an ignore file in a directory above `cwd`, where `cwdPath` leads from that directory to `cwd`. When they
 * ignore `cwd` or a directory between, the lines that do are dropped, so the files inside still get the other rules.
 * Pushing an ignored directory is explicit, as `apify push --dir` is.
 */
const keepLinesForCwd = (content: string, cwdPath: string): string[] => {
	// In NFC, as the final matcher compares them, so a line in another Unicode form than the path still counts.
	const lines = content.normalize('NFC').split(/\r?\n/);
	const cwdDir = `${cwdPath}/`.normalize('NFC');
	if (!cwdPath || !makeIg().add(lines).ignores(cwdDir)) {
		return lines;
	}

	return lines.filter((line) => !makeIg().add(line).ignores(cwdDir));
};

/**
 * Rewrites the lines of an ignore file in the directory `dir` to match paths relative to the directory `dir` is relative
 * to, as git scopes them: a pattern with a slash before its end is anchored to `dir`, one without matches at any depth
 * below it.
 */
const scopeLines = (lines: string[], dir: string): string[] => {
	if (!dir) {
		return lines;
	}

	// The directory starts every rewritten pattern, so its glob characters, and a leading ! or #, are escaped.
	const base = dir.replace(/[\\*?[\]]/g, '\\$&').replace(/^[!#]/, '\\$&');
	return lines.flatMap((line) => {
		// Git drops trailing spaces unless a backslash escapes them.
		const rule = line.replace(/(?<!\\) +$/, '');
		const negation = rule.startsWith('!') ? '!' : '';
		const pattern = rule.slice(negation.length);
		if (!pattern || rule.startsWith('#')) {
			return [];
		}

		const anchored = pattern.slice(0, -1).includes('/');
		return [`${negation}${base}/${anchored ? pattern.replace(/^\//, '') : `**/${pattern}`}`];
	});
};

/**
 * Paths of the global excludes file (core.excludesFile, by default $XDG_CONFIG_HOME/git/ignore) and .git/info/exclude,
 * whose rules apply from the repository root `root`. Empty when git fails.
 */
const getGitExcludeFilePaths = (cwd: string, root: string): string[] => {
	const infoExclude = gitOutput('rev-parse --git-path info/exclude', cwd)?.trim();
	if (!infoExclude) {
		return [];
	}

	// An empty core.excludesFile turns the global excludes file off.
	const globalExcludes =
		gitOutput('config --path --get core.excludesFile', cwd)?.trim() ??
		join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'git', 'ignore');

	return [...(globalExcludes ? [resolve(root, globalExcludes)] : []), resolve(cwd, infoExclude)];
};

/**
 * Reads the ignore rules itself, for when git can't answer: git fails, or `cwd` is itself ignored. Applies every
 * .gitignore inside `cwd` and every one above it up to and including the repository root, the first directory with a
 * .git, so an outer repository's rules don't apply. When git names them, also applies .git/info/exclude and the global
 * excludes file, as `git ls-files --exclude-standard` does. In the files above `cwd`, the lines that ignore `cwd` are
 * dropped.
 *
 * The rules rank as git ranks them. A deeper .gitignore wins over a shallower one, so its `!` lines re-include files.
 * Every .gitignore wins over .git/info/exclude, which wins over the global excludes file. A file below an ignored
 * directory stays ignored.
 */
const getGitignoreRulesMatcher = async (typedCwd: string): Promise<(path: string) => boolean> => {
	// Git applies the rules by the real path, so a directory pushed through a symlink gets the ancestors and the
	// .git/info/exclude path git uses. A directory that doesn't exist holds no files, and the push says so.
	const cwd = existsSync(typedCwd) ? realpathSync(typedCwd) : typedCwd;

	// Directories above cwd from the top down: the repository root, or the filesystem root when there's none.
	const ancestors: string[] = [];
	let root = cwd;
	while (!existsSync(join(root, '.git')) && root !== dirname(root)) {
		root = dirname(root);
		ancestors.unshift(root);
	}

	const gitignoreFiles = await glob('**/.gitignore', {
		dot: true,
		cwd,
		ignore: ['.git/**'],
		expandDirectories: false,
	});
	gitignoreFiles.sort((a, b) => a.split('/').length - b.split('/').length);

	// One `ignore` instance holds every line, scoped to match paths relative to root. The last matching line wins, so
	// the files go in from the lowest rank to the highest.
	const cwdPath = posixRelative(root, cwd);
	const lines: string[] = [];
	for (const excludeFile of getGitExcludeFilePaths(cwd, root)) {
		lines.push(...keepLinesForCwd(await readFileOrEmpty(excludeFile), cwdPath));
	}

	for (const dir of ancestors) {
		const content = await readFileOrEmpty(join(dir, '.gitignore'));
		lines.push(...scopeLines(keepLinesForCwd(content, posixRelative(dir, cwd)), posixRelative(root, dir)));
	}

	// Git skips a .gitignore it can't read, with a warning.
	for (const gitignoreFile of gitignoreFiles) {
		const content = await readFileOrEmpty(join(cwd, gitignoreFile));
		lines.push(...scopeLines(content.split(/\r?\n/), posixRelative(root, join(cwd, dirname(gitignoreFile)))));
	}

	// Names are compared in NFC, as git on macOS prints them, whatever form they have on disk.
	const ig = makeIg().add(lines.map((line) => line.normalize('NFC')));
	return (path) => ig.ignores((cwdPath ? `${cwdPath}/${path}` : path).normalize('NFC'));
};

/**
 * Returns a function that says whether ignore rules exclude a path relative to `cwd`. A directory path needs a trailing
 * slash. Asks `git ls-files`, which applies ancestor and nested .gitignore files, .git/info/exclude, and the global
 * excludes file. When git fails, or the rules ignore `cwd` itself, reads the rules itself.
 * `getActorLocalFilePaths` and the Actor discovery of `apify push` both use it. Discovery asks from the root it
 * searches, the upload from the Actor directory. Discovery names the directories it asks about in `dirs`, with a
 * trailing slash: git lists a directory that holds tracked files file by file, even when the rules ignore it, so the
 * rules decide about those directories directly.
 */
export const getGitignoreMatcher = async (cwd: string, dirs: string[] = []): Promise<(path: string) => boolean> => {
	// Git can't re-include files below an ignored directory, so it can't say which files the rules inside an ignored cwd
	// exclude. Asked from inside, it lists only `./`, or each untracked file when cwd holds tracked ones.
	const cwdIgnored = gitOutput('check-ignore -q --no-index ./', cwd) !== null;
	// -z prints names as they are. Without it, git quotes names with special characters.
	const listed = cwdIgnored
		? null
		: gitOutput('ls-files -z --others --ignored --exclude-standard --directory', cwd)?.split('\0').filter(Boolean);

	if (!listed || listed.includes('./')) {
		return getGitignoreRulesMatcher(cwd);
	}

	// The rules decide about the directories the caller names. Exit code 1 means they ignore none of them.
	const ignoredDirs = dirs.length
		? (gitOutput('check-ignore --no-index -z --stdin', cwd, dirs.join('\0'))?.split('\0') ?? [])
		: [];

	// Each entry is an exact path, not a pattern, and covers everything below it. A directory entry ends with `/`, but a
	// symlink to a directory doesn't. Names are compared in NFC, as git on macOS prints them.
	const ignored = new Set([...listed, ...ignoredDirs].map((entry) => entry.normalize('NFC')));
	const prefixes = listed.map((entry) => (entry.endsWith('/') ? entry : `${entry}/`).normalize('NFC'));
	return (path) => {
		const name = path.normalize('NFC');
		return ignored.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
	};
};

interface ActorIgnoreResult {
	/** Filter that removes paths matching non-negated .actorignore patterns */
	excludeFilter: ((paths: string[]) => string[]) | null;
	/** Patterns from negation lines (with `!` stripped) — files matching these should be force-included even if git-ignored */
	forceIncludePatterns: string[];
}

const parseActorIgnore = async (cwd: string): Promise<ActorIgnoreResult> => {
	const actorignorePath = join(cwd, '.actorignore');
	if (!existsSync(actorignorePath)) {
		return { excludeFilter: null, forceIncludePatterns: [] };
	}

	const content = await readFile(actorignorePath, 'utf-8');
	const lines = content.split('\n');

	const excludeLines: string[] = [];
	const forceIncludePatterns: string[] = [];

	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		if (trimmed.startsWith('!')) {
			forceIncludePatterns.push(trimmed.slice(1));
		} else {
			excludeLines.push(trimmed);
		}
	}

	const excludeFilter =
		excludeLines.length > 0
			? (paths: string[]) => {
					const ig = makeIg().add(excludeLines);
					return paths.filter((filePath) => !ig.ignores(filePath));
				}
			: null;

	return { excludeFilter, forceIncludePatterns };
};

// `**/.git` matches at any depth, both the .git directory of a nested repository and the .git file of a submodule or
// linked worktree. The .gitignore rules don't exclude either.
export const ACTOR_FILES_HARDCODED_IGNORE = ['**/.git', 'apify_storage', 'node_modules', 'storage', 'crawlee_storage'];

/**
 * True for `.env` and `.env.<anything>` at any depth and in any letter case, as macOS and Windows read `.ENV` as `.env`,
 * except `.env.example`. These are never uploaded. Not in ACTOR_FILES_HARDCODED_IGNORE: find-actor-dirs.ts reads that
 * list as folder names to skip, and its glob ignore would also drop a `.env` folder (a Python venv) and can't keep
 * `.env.example`.
 */
export const isDotEnvFile = (filePath: string): boolean => {
	const name = filePath.slice(filePath.lastIndexOf('/') + 1).toLowerCase();
	return name === '.env' || (name.startsWith('.env.') && name !== '.env.example');
};

/**
 * Get Actor local files, omit files defined in .gitignore, .actorignore and .git folder
 * All dot files(.file) and folders(.folder/) are included, except local .env files (isDotEnvFile).
 */
export const getActorLocalFilePaths = async (cwd?: string) => {
	const resolvedCwd = cwd ?? process.cwd();

	const hardcodedIgnore = ACTOR_FILES_HARDCODED_IGNORE;

	// Parse .actorignore early to get both exclude filter and force-include patterns
	const { excludeFilter: actorignoreFilter, forceIncludePatterns } = await parseActorIgnore(resolvedCwd);

	const isGitignored = await getGitignoreMatcher(resolvedCwd);

	const allFiles = await glob(['*', '**/**'], {
		ignore: hardcodedIgnore,
		dot: true,
		expandDirectories: false,
		cwd: resolvedCwd,
	});

	let paths = allFiles.filter((filePath) => !isGitignored(filePath));

	if (actorignoreFilter) {
		paths = actorignoreFilter(paths);
	}

	// Force-include: negation patterns in .actorignore (e.g. !dist/) override gitignore,
	// allowing git-ignored files to be included in the push
	if (forceIncludePatterns.length > 0) {
		const forceIncludeIg = makeIg().add(forceIncludePatterns);
		const forceIncluded = allFiles.filter((filePath) => forceIncludeIg.ignores(filePath));
		const pathSet = new Set(paths);
		for (const file of forceIncluded) {
			pathSet.add(file);
		}
		paths = [...pathSet];
	}

	// .actor/ is the Actor specification folder — always include it regardless of gitignore/actorignore
	const actorSpecFiles = allFiles.filter((p) => p === '.actor' || p.startsWith('.actor/'));
	if (actorSpecFiles.length > 0) {
		const pathSet = new Set(paths);
		for (const file of actorSpecFiles) {
			pathSet.add(file);
		}
		paths = [...pathSet];
	}

	// Last, so neither .actor/ nor an .actorignore negation brings a .env file back.
	return paths.filter((filePath) => !isDotEnvFile(filePath));
};

/**
 * Create zip file with all Actor files specified with pathsToZip
 */
export const createActZip = async (zipName: string, pathsToZip: string[], cwd: string) => {
	// NOTE: There can be a zip from a previous unfinished operation.
	if (existsSync(zipName)) {
		await deleteFile(zipName);
	}

	const writeStream = createWriteStream(zipName);
	// Use compression level 6 for better balance between speed and compression ratio (default is 9)
	const archive = new ZipArchive({
		zlib: { level: 6 },
	});
	archive.pipe(writeStream);

	pathsToZip.forEach((filePath) => {
		const absolutePath = join(cwd, filePath);
		// The platform unzips links as links; send a linked file as its content, as the multi-file upload does.
		archive.file(absolutePath, { name: filePath, stats: statSync(absolutePath) });
	});

	await archive.finalize();
	// The archive ends before the file stream has written all of it, and push reads the file right away.
	await finished(writeStream);
};

export interface LocalInput {
	body: Buffer;
	/** Null when the input file is a bare, sidecar-less file with no telling extension. */
	contentType: string | null;
	fileName: string;
}

/**
 * Get Actor input from local store
 */
export const getLocalInput = (cwd: string, inputKey?: string): LocalInput | undefined => {
	const key = inputKey ?? KEY_VALUE_STORE_KEYS.INPUT;
	const storePath = resolve(cwd, getLocalKeyValueStorePath());

	if (!existsSync(storePath)) return;

	// A tracked record: the sidecar names the file the value lives in, so a key like `INPUT`
	// resolves to `INPUT.json` without guessing extensions.
	const metadata = readKvsRecordMetadata(storePath, key);

	if (metadata) {
		const fileName = metadata.filename ?? encodeRecordKey(key);

		if (existsSync(join(storePath, fileName))) {
			return { body: readFileSync(join(storePath, fileName)), contentType: metadata.contentType, fileName };
		}
	}

	const files = readdirSync(storePath);
	const inputName = files.find((file) => !!file.match(inputFileRegExp(key)));

	// No input file
	if (!inputName) return;

	const input = readFileSync(join(storePath, inputName));
	const contentType = mime.getType(inputName);
	return { body: input, contentType, fileName: inputName };
};

export const purgeDefaultQueue = async () => {
	await rimrafPromised(resolve(process.cwd(), getLocalRequestQueuePath()));
};

export const purgeDefaultDataset = async () => {
	await rimrafPromised(resolve(process.cwd(), getLocalDatasetPath()));
};

/**
 * Deletes every record from the default key-value store, except the ones
 * belonging to the given input keys. Defaults to preserving `INPUT.*`.
 */
export const purgeDefaultKeyValueStore = async (...inputKeys: string[]) => {
	const defaultKeyValueStorePath = resolve(process.cwd(), getLocalKeyValueStorePath());
	if (!existsSync(defaultKeyValueStorePath)) {
		return;
	}
	const filesToDelete = readdirSync(defaultKeyValueStorePath);
	const keys = inputKeys.length > 0 ? inputKeys : [KEY_VALUE_STORE_KEYS.INPUT];
	const preserveRegExps = keys.map(inputFileRegExp);
	// The value file may be bound to a name the regexps don't cover, and the sidecar itself
	// never matches them, yet dropping it would strip the input of its metadata.
	const preserveNames = new Set(
		keys.flatMap((key) => [
			recordMetadataFileName(key),
			readKvsRecordMetadata(defaultKeyValueStorePath, key)?.filename,
		]),
	);

	const deletePromises: Promise<void>[] = [];
	filesToDelete.forEach((file) => {
		if (!preserveNames.has(file) && !preserveRegExps.some((re) => re.test(file))) {
			deletePromises.push(deleteFile(join(defaultKeyValueStorePath, file)));
		}
	});

	await Promise.all(deletePromises);
};

export const outputJobLog = async ({
	job,
	timeoutMillis,
	apifyClient,
}: {
	job: Run | Build;
	timeoutMillis?: number;
	apifyClient?: ApifyClient;
}) => {
	const { id: logId, status } = job;
	const client = apifyClient || createApifyClient(getAnonymousApifyClientOptions());

	// In case job was already done just output log
	if (ACTOR_JOB_TERMINAL_STATUSES.includes(status as never)) {
		if (process.env.APIFY_NO_LOGS_IN_TESTS) {
			return;
		}

		// Undefined when the job failed before its container started.
		const log = await client.log(logId).get();
		if (log) process.stderr.write(log);
		return;
	}

	// In other case stream it to stderr
	const webStream = await client.log(logId).stream();

	if (!webStream) {
		return 'no-logs';
	}

	const stream = Readable.fromWeb(webStream);

	return new Promise<'no-logs' | 'finished' | 'timeouts'>((resolve, reject) => {
		let nodeTimeout: NodeJS.Timeout | null = null;

		const clearPendingTimeout = () => {
			if (nodeTimeout) {
				clearTimeout(nodeTimeout);
			}
		};

		stream.on('data', (chunk) => {
			// In tests, writing to process.stderr directly messes with vitest's output
			// With that said, we still NEED to wait for this stream to end, as otherwise tests become flaky.
			if (process.env.APIFY_NO_LOGS_IN_TESTS) {
				return;
			}

			process.stderr.write(chunk.toString());
		});

		stream.once('end', () => {
			clearPendingTimeout();
			resolve('finished');
		});

		// A dropped connection emits `close`, and sometimes `error`, without ever emitting `end`.
		// Unhandled, those leave this promise pending, which empties the event loop and exits
		// Node with code 13 in the middle of the command.
		stream.once('close', () => {
			clearPendingTimeout();
			resolve('finished');
		});

		stream.once('error', (err) => {
			clearPendingTimeout();
			reject(err);
		});

		if (timeoutMillis !== undefined) {
			nodeTimeout = setTimeout(() => {
				stream.destroy();
				resolve('timeouts');
			}, timeoutMillis);
		}
	});
};

/**
 * Returns true if the local storage holds nothing but the input record, either
 * the user's own `<inputKey>` / `<inputKey>.*` or the temporary copy the CLI writes next to it.
 */
export const checkIfStorageIsEmpty = async (inputKey?: string) => {
	const key = inputKey || KEY_VALUE_STORE_KEYS.INPUT;
	// Storage paths use backslashes on Windows, which glob reads as escape characters.
	const storageDir = getLocalStorageDir().replaceAll('\\', '/');
	const keyValueStoreDir = getLocalKeyValueStorePath().replaceAll('\\', '/');

	const filesWithoutInput = await glob(
		[
			`${storageDir}/**`,
			// `<key>.*` also covers the record's `<key>.__metadata__.json` sidecar.
			...[key, `${TEMP_INPUT_KEY_PREFIX}${key}`].flatMap((inputName) => [
				`!${keyValueStoreDir}/${inputName}`,
				`!${keyValueStoreDir}/${inputName}.*`,
			]),
		],
		{ cwd: process.cwd() },
	);

	return filesWithoutInput.length === 0;
};

/**
 * Validates Actor name, if finds issue throws error.
 * @param actorName
 */
export const validateActorName = (actorName: string) => {
	if (!ACTOR_NAME.REGEX.test(actorName)) {
		throw new Error('The Actor name must be a DNS hostname-friendly string (e.g. my-newest-actor).');
	}
	if (actorName.length < ACTOR_NAME.MIN_LENGTH) {
		throw new Error(`The Actor name must be at least ${ACTOR_NAME.MIN_LENGTH} characters long.`);
	}
	if (actorName.length > ACTOR_NAME.MAX_LENGTH) {
		throw new Error(`The Actor name must be at most ${ACTOR_NAME.MAX_LENGTH} characters long.`);
	}
};

/** Adapts {@link validateActorName} to the `validate` contract of the inquirer prompts. */
export const validateActorNameForPrompt = (actorName: string) => {
	try {
		validateActorName(actorName);
	} catch (err) {
		return (err as Error).message;
	}

	return true;
};

export const sanitizeActorName = (actorName: string) => {
	let sanitizedName = actorName.replaceAll(/[^a-zA-Z0-9-]/g, '-');

	if (sanitizedName.length < ACTOR_NAME.MIN_LENGTH) {
		sanitizedName = `${sanitizedName}-apify-actor`;
	}

	sanitizedName = sanitizedName.replaceAll(/^-+/g, '').replaceAll(/-+$/g, '');

	return sanitizedName.slice(0, ACTOR_NAME.MAX_LENGTH);
};

export const isPythonVersionSupported = (installedPythonVersion: string) => {
	return satisfies(installedPythonVersion, `^${MINIMUM_SUPPORTED_PYTHON_VERSION}`);
};

export const isNodeVersionSupported = (installedNodeVersion: string) => {
	// SUPPORTED_NODEJS_VERSION can be a version range,
	// we need to get the minimum supported version from that range to be able to compare them
	const minimumSupportedNodeVersion = minVersion(SUPPORTED_NODEJS_VERSION)!;
	return gte(installedNodeVersion, minimumSupportedNodeVersion);
};

export const downloadZip = async (url: string) => {
	const response = await axios.get(url, {
		responseType: 'arraybuffer',
		validateStatus: () => true,
		headers: { 'User-Agent': `Apify CLI/${useCLIMetadata().version} (https://github.com/apify/apify-cli)` },
	});

	if (response.status < 200 || response.status >= 300) {
		const body = Buffer.from(response.data).toString('utf8').trim().slice(0, 500);
		throw new Error(
			`Failed to download the archive from ${url} (HTTP ${response.status}).${body ? `\nServer response: ${body}` : ''}`,
		);
	}

	const data = Buffer.from(response.data);

	// Zip magic bytes - anything else is a block page or error body served instead of the archive
	if (data.subarray(0, 2).toString() !== 'PK') {
		throw new Error(
			`The file downloaded from ${url} is not a valid zip archive - ` +
				`a proxy or firewall likely intercepted the download. Check your network or try a different one.`,
		);
	}

	return new AdmZip(data);
};

export const downloadAndUnzip = async ({ url, pathTo }: { url: string; pathTo: string }) => {
	const zip = await downloadZip(url);
	zip.extractAllTo(pathTo, true);
};

export const TimestampFormatter = new Timestamp('YYYY-MM-DD [at] HH:mm:ss');

export const MultilineTimestampFormatter = new Timestamp(`YYYY-MM-DD[\n]HH:mm:ss`);

export const DateOnlyTimestampFormatter = new Timestamp('YYYY-MM-DD');

export const DurationFormatter = new SapphireDurationFormatter();

export const ShortDurationFormatter = new SapphireDurationFormatter({
	[TimeTypes.Day]: {
		DEFAULT: 'd',
	},
	[TimeTypes.Hour]: {
		DEFAULT: 'h',
	},
	[TimeTypes.Minute]: {
		DEFAULT: 'm',
	},
	[TimeTypes.Month]: {
		DEFAULT: 'M',
	},
	[TimeTypes.Second]: {
		DEFAULT: 's',
	},
	[TimeTypes.Week]: {
		DEFAULT: 'w',
	},
	[TimeTypes.Year]: {
		DEFAULT: 'y',
	},
});

/**
 * A "polyfill" for Object.groupBy
 */
export function objectGroupBy<K extends PropertyKey, T>(
	items: Iterable<T>,
	keySelector: (item: T, index: number) => K,
): Partial<Record<K, T[]>> {
	if ('groupBy' in Object) {
		return (Object.groupBy as typeof objectGroupBy)(items, keySelector);
	}

	const result: Partial<Record<K, T[]>> = {};

	let i = 0;

	for (const item of items) {
		const key = keySelector(item, i++);
		if (!result[key]) {
			result[key] = [];
		}

		result[key].push(item);
	}

	return result;
}

export function printJsonToStdout(object: unknown) {
	console.log(JSON.stringify(object, null, 2));
}

/** Like `os.homedir()` but honors an explicit `$HOME` override on Windows (where `homedir()` reads `USERPROFILE` instead). */
export const userHomeDir = () => process.env.HOME ?? homedir();

export const tildify = (path: string) => {
	const home = userHomeDir();
	if (home && path.startsWith(home)) {
		return path.replace(home, '~');
	}

	return path;
};

export function detectShell() {
	const shell = process.env.SHELL ?? '';

	if (shell.includes('zsh')) {
		return 'zsh';
	}

	if (shell.includes('bash')) {
		return 'bash';
	}

	if (shell.includes('fish')) {
		return 'fish';
	}

	return 'unknown';
}

export function shellConfigFile(userHomeDirectory: string, shell: ReturnType<typeof detectShell>): string | null {
	// eslint-disable-next-line default-case -- We do not want to add a shell and it fall through to default case
	switch (shell) {
		case 'bash': {
			const configFiles = [join(userHomeDirectory, '.bashrc'), join(userHomeDirectory, '.bash_profile')];

			if (process.env.XDG_CONFIG_HOME) {
				configFiles.push(
					join(process.env.XDG_CONFIG_HOME, '.bashrc'),
					join(process.env.XDG_CONFIG_HOME, '.bash_profile'),
					join(process.env.XDG_CONFIG_HOME, 'bashrc'),
					join(process.env.XDG_CONFIG_HOME, 'bash_profile'),
				);
			}

			for (const maybeConfigFile of configFiles) {
				if (existsSync(maybeConfigFile)) {
					return maybeConfigFile;
				}
			}

			return null;
		}
		case 'zsh': {
			// Honor explicit $HOME (via userHomeDir) for ~ consistency with other shells and MCP paths.
			const zshBaseDir = process.env.ZDOTDIR || userHomeDirectory || userHomeDir();
			return join(zshBaseDir, '.zshrc');
		}
		case 'fish': {
			return join(userHomeDirectory, '.config', 'fish', 'config.fish');
		}
		case 'unknown': {
			return null;
		}
	}
}

export function parseWaitForFinishMillis(flag: string | undefined): number | undefined {
	if (flag === undefined) return undefined;
	const parsed = Number.parseInt(flag, 10);
	if (!Number.isFinite(parsed) || parsed < 0) return undefined;
	return parsed * 1000;
}
