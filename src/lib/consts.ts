/* eslint-disable @typescript-eslint/no-duplicate-enum-values */

import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import ciInfo from 'ci-info';

import { META_ORIGINS } from '@apify/consts';

import pkg from '../../package.json' with { type: 'json' };

export const DEFAULT_LOCAL_STORAGE_DIR = 'storage';

export const LEGACY_LOCAL_STORAGE_DIR = 'apify_storage';

export const ACTOR_SPECIFICATION_VERSION = 1;

export const EMPTY_LOCAL_CONFIG = {
	$schema: 'https://apify.com/schemas/v1/actor.ide.json',
	actorSpecification: ACTOR_SPECIFICATION_VERSION,
	name: null,
	version: '0.0',
	buildTag: 'latest',
};

export const CHECK_VERSION_EVERY_MILLIS = 24 * 60 * 60 * 1000; // Once a day

export const CHECK_RENTAL_ACTORS_EVERY_MILLIS = 24 * 60 * 60 * 1000; // Once a day

export const RENTAL_SUNSET_NOTICE_EVERY_MILLIS = 24 * 60 * 60 * 1000; // Once a day

/**
 * Rental Actors are fully retired on this date, so there is nothing left to warn about afterwards.
 * Old CLI versions keep running for a long time, so the notice expires on its own.
 */
export const RENTAL_SUNSET_NOTICE_UNTIL = Date.UTC(2026, 9, 1); // 2026-10-01

// Signals representing user-initiated interruption that long-running commands
// should react to (aborting platform jobs, forwarding to local subprocesses).
export const INTERRUPT_SIGNALS: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP'];

// Completes a sentence such as "Please report this issue: ...". Issues get a reply, `apify feedback` doesn't.
export const REPORT_PROBLEM_INSTRUCTION =
	'run `apify feedback "<what happened>"`, or open an issue at https://github.com/apify/apify-cli/issues/new if you want a reply';

export const GLOBAL_CONFIGS_FOLDER = () => {
	const base = join(homedir(), '.apify');

	if (process.env.__APIFY_INTERNAL_TEST_AUTH_PATH__) {
		return join(base, process.env.__APIFY_INTERNAL_TEST_AUTH_PATH__);
	}

	return base;
};

export const AUTH_FILE_PATH = () => join(GLOBAL_CONFIGS_FOLDER(), 'auth.json');

export const SECRETS_FILE_PATH = () => join(GLOBAL_CONFIGS_FOLDER(), 'secrets.json');

export const STATE_FILE_PATH = () => join(GLOBAL_CONFIGS_FOLDER(), 'state.json');

export const TELEMETRY_FILE_PATH = () => join(GLOBAL_CONFIGS_FOLDER(), 'telemetry.json');

export const ACTOR_RUNTIME_CONFIG_FILE_PATH = () => join(GLOBAL_CONFIGS_FOLDER(), 'actor-runtime', 'config.json');

export const DEPRECATED_LOCAL_CONFIG_NAME = 'apify.json';

export const ACTOR_SPECIFICATION_FOLDER = '.actor';

export const LOCAL_CONFIG_NAME = 'actor.json';

export const LOCAL_CONFIG_PATH = join(ACTOR_SPECIFICATION_FOLDER, LOCAL_CONFIG_NAME);

export const DOTENV_FILE_NAME = '.env';

export const SUPPORTED_NODEJS_VERSION = pkg.engines.node;

const githubActionsRunUrl = ciInfo.GITHUB_ACTIONS
	? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
	: undefined;

export const APIFY_CLIENT_DEFAULT_HEADERS: Record<string, string> = {
	'X-Apify-Request-Origin': ciInfo.isCI ? META_ORIGINS.CI : META_ORIGINS.CLI,
	...(githubActionsRunUrl && { 'X-Apify-Github-Actions-Run-Url': githubActionsRunUrl }),
};

export const MINIMUM_SUPPORTED_PYTHON_VERSION = '3.11.0';

export const PYTHON_VENV_PATH = '.venv';

export enum CommandExitCodes {
	BuildFailed = 1,
	RunFailed = 1,
	MissingAuth = 1,

	// `apify env diff` found a difference between .env and the platform.
	// It isn't 1, so a script can tell a difference from an error.
	EnvDiffFound = 2,
	BuildTimedOut = 2,
	RunTimedOut = 2,

	BuildAborted = 3,
	RunAborted = 3,

	NoFilesToPush = 4,

	InvalidInput = 5,
	InvalidActorJson = 5,

	// The client gave up waiting (--timeout elapsed) before the job reached a terminal status.
	// Distinct from BuildTimedOut/RunTimedOut, which mean the platform job itself timed out.
	WaitTimedOut = 6,

	NotFound = 250,
	NotImplemented = 255,
}
