import { readFileSync, statSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import { Separator } from '@inquirer/core';
import axios from 'axios';
import { satisfies, validRange } from 'semver';

import type { Manifest, Template } from '@apify/actor-templates';

import { DEFAULT_DOCKERFILE_PATHS } from './actor-paths.js';
import { ACTOR_SPECIFICATION_FOLDER } from './consts.js';
import { isOutside, realPath, toPosix } from './docker-context.js';
import type { AutomaticBuilds } from './git-source/gitSource.js';
import type { ChoicesType } from './hooks/user-confirmations/useSelectFromList.js';
import { useSelectFromList } from './hooks/user-confirmations/useSelectFromList.js';
import { useUserInput } from './hooks/user-confirmations/useUserInput.js';
import { info, warning } from './outputs.js';
import {
	ANY_TEMPLATE_LANGUAGE,
	ANY_TEMPLATE_USE_CASE,
	LANGUAGE_OPTIONS,
	languageFlagToTag,
	USE_CASE_OPTIONS,
	useCaseFlagToTag,
} from './templates/consts.js';
import { getTemplateRecommendation } from './templates/getTemplateRecommendation.js';
import { buildTemplateChoiceList, NON_EXACT_SEPARATOR_LABEL } from './templates/templateChoices.js';
import { validateActorName, validateActorNameForPrompt } from './utils.js';

/** Filters coming from the `--use-case` / `--language` flags. `undefined` means "not provided". */
export interface TemplateFilters {
	useCase?: string;
	language?: string;
}

export async function ensureValidActorName(maybeActorName?: string) {
	if (maybeActorName) {
		validateActorName(maybeActorName);
		return maybeActorName;
	}

	return promptActorName();
}

export async function getTemplateDefinition(
	maybeTemplateName: string | undefined,
	manifestPromise: Promise<Manifest | Error>,
	filters: TemplateFilters = {},
) {
	const manifest = await manifestPromise;
	// If the fetch failed earlier, the resolve value of
	// the promise will be the error from fetching the manifest.
	if (manifest instanceof Error) throw manifest;

	if (maybeTemplateName) {
		// Accept both the template name and its id — `--json` output and older docs reference the id.
		const templateDefinition = manifest.templates.find(
			(t) => t.name === maybeTemplateName || t.id === maybeTemplateName,
		);
		if (!templateDefinition) {
			throw new Error(`Could not find the selected template: ${maybeTemplateName} in the list of templates.`);
		}
		return templateDefinition;
	}

	return executePrompts(manifest, filters);
}

/**
 * Fetch local readme suffix from the manifest and append it to the readme.
 */
export async function enhanceReadmeWithLocalSuffix(readmePath: string, manifestPromise: Promise<Manifest | Error>) {
	const manifest = await manifestPromise;
	// If the fetch failed earlier, the resolve value of
	// the promise will be the error from fetching the manifest.
	if (manifest instanceof Error) throw manifest;

	try {
		const response = await axios.get<string>(manifest.localReadmeSuffixUrl!, { responseType: 'text' });

		await appendFile(readmePath, `\n\n${response.data}`);
	} catch (err) {
		warning({
			message: `Could not append local development instructions to README.md. Cause: ${(err as Error).message}`,
		});
	}
}

/** A Dockerfile that declares this build argument builds from the repository root, not from the Actor folder. */
const REPOSITORY_ROOT_BUILD_ARG = /^\s*ARG\s+ACTOR_PATH_IN_DOCKER_CONTEXT\b/m;

/**
 * The `dockerContextDir` a new Actor needs when its Dockerfile builds from the repository root: the POSIX path from
 * `.actor/` to `repositoryRoot`. Undefined when `actor.json` already sets one, when the Dockerfile builds from the Actor
 * folder, or when `repositoryRoot` is the Actor folder or doesn't hold it.
 */
export function getRepositoryDockerContextDir(
	actorDir: string,
	config: Record<string, unknown>,
	repositoryRoot: string,
): string | undefined {
	if ('dockerContextDir' in config) return undefined;

	const realActorDir = realPath(actorDir);
	const realRoot = realPath(repositoryRoot);
	const actorPath = relative(realRoot, realActorDir);
	if (actorPath === '' || isOutside(actorPath)) return undefined;

	const specificationDir = join(realActorDir, ACTOR_SPECIFICATION_FOLDER);
	const candidates =
		typeof config.dockerfile === 'string' && config.dockerfile ? [config.dockerfile] : DEFAULT_DOCKERFILE_PATHS;
	const dockerfile = candidates
		.map((candidate) => resolve(specificationDir, candidate))
		.find((path) => statSync(path, { throwIfNoEntry: false })?.isFile());
	if (!dockerfile || !REPOSITORY_ROOT_BUILD_ARG.test(readFileSync(dockerfile, 'utf-8'))) return undefined;

	return toPosix(relative(specificationDir, realRoot));
}

export function buildNextSteps(params: {
	actorName: string;
	/** Where to `cd`, relative to the current directory. The Actor name when left out. */
	actorPath?: string;
	dependenciesInstalled: boolean;
	installCommandSuggestion?: string | null;
	/** A Server Actor serves HTTP, so a plain `apify run` gives the wrong interface. */
	usesStandbyMode?: boolean;
}): string[] {
	const { actorName, actorPath, dependenciesInstalled, installCommandSuggestion, usesStandbyMode } = params;

	const steps = [`cd "${actorPath ?? actorName}"`];
	if (!dependenciesInstalled) {
		steps.push(installCommandSuggestion || 'install dependencies with your package manager');
	}
	steps.push(usesStandbyMode ? 'apify run --server' : 'apify run');

	return steps;
}

/** Warns when the `node` on PATH, which `apify run` uses, is outside the template's `engines.node`. */
export function checkNodeEngines(nodeVersion: string, enginesNode: unknown): string | null {
	if (
		typeof enginesNode !== 'string' ||
		!validRange(enginesNode) ||
		satisfies(nodeVersion, enginesNode, { includePrerelease: true })
	) {
		return null;
	}

	return (
		`This template requires Node.js ${enginesNode}, but you're running ${nodeVersion}. ` +
		'"apify run" will likely fail until you switch to a matching Node.js version.'
	);
}

/** Warns when npm's script-approval gate skipped install scripts, which leaves those packages broken. */
export function checkInstallScripts(npmOutput: string): string | null {
	// npm renamed the warning and its commands between releases (allow-scripts, install-scripts); this phrase stayed.
	if (!npmOutput.includes('not yet covered by allowScripts')) return null;

	return (
		"npm skipped install scripts that aren't approved yet, so the packages that need them may not work. " +
		'Approve them with the npm command printed above, in the Actor directory.'
	);
}

export function formatCreateSuccessMessage(params: {
	actorName: string;
	actorPath?: string;
	dependenciesInstalled: boolean;
	postCreate?: string | null;
	gitRepositoryInitialized?: boolean;
	installCommandSuggestion?: string | null;
	usesStandbyMode?: boolean;
	/** Set once the Actor is wired to a Git remote, which changes how it gets deployed. */
	gitRemote?: { remoteUrl: string; actorId: string; automaticBuilds: AutomaticBuilds } | null;
	hasWarnings?: boolean;
}) {
	const {
		actorName,
		actorPath,
		dependenciesInstalled,
		postCreate,
		gitRepositoryInitialized,
		installCommandSuggestion,
		usesStandbyMode,
		gitRemote,
		hasWarnings,
	} = params;

	let message = hasWarnings
		? `⚠️ Actor '${actorName}' created, but it may not run until you resolve the warnings above.`
		: `✅ Actor '${actorName}' created successfully!`;

	const nextSteps = buildNextSteps({
		actorName,
		actorPath,
		dependenciesInstalled,
		installCommandSuggestion,
		usesStandbyMode,
	});
	message += `\n\nNext steps:\n\n${nextSteps.join('\n')}`;

	if (gitRemote) {
		// A Git-sourced Actor builds from the repository, so `apify push` is the wrong advice. Only promise
		// that a push rebuilds it when the webhook actually landed.
		message += `\n\n🌱 Connected to ${gitRemote.remoteUrl} — Actor ${gitRemote.actorId} builds from this repository.`;
		if (gitRemote.automaticBuilds === 'on') {
			message += `\n🔁 Every push to this repository rebuilds the Actor.`;
		} else if (gitRemote.automaticBuilds === 'failed') {
			// Only worth a tip when it was asked for and refused; someone who passed --auto-build=off knows.
			message += `\n💡 Tip: Turn on Automatic builds in the Actor's Source settings to rebuild on every push.`;
		}
	} else {
		message += `\n\n💡 Tip: Use 'apify push' to deploy your Actor to the Apify platform`;

		if (gitRepositoryInitialized) {
			message += `\n🌱 Git repository initialized in '${actorName}'. You can now commit and push your Actor to Git.`;
		}
	}

	message += `\n📖 Docs: https://docs.apify.com/platform/actors/development`;

	if (postCreate) {
		message += `\n\n${postCreate}`;
	}

	return message;
}

/**
 * Guided wizard: ask what the user wants to build and in which language (unless supplied via
 * flags), then present the best-matching templates ordered by fit.
 */
async function executePrompts(manifest: Manifest, filters: TemplateFilters) {
	const useCaseId = filters.useCase
		? (useCaseFlagToTag(filters.useCase) ?? ANY_TEMPLATE_USE_CASE)
		: await promptUseCase();
	const languageId = filters.language
		? (languageFlagToTag(filters.language) ?? filters.language)
		: await promptLanguage();

	return promptTemplate(manifest, useCaseId, languageId);
}

async function promptActorName() {
	const answer = await useUserInput({
		message: 'Name of your new Actor:',
		validate: validateActorNameForPrompt,
	});

	return answer;
}

async function promptUseCase(): Promise<string> {
	const choices: ChoicesType<string> = [
		...USE_CASE_OPTIONS.map((option) => ({ name: option.label, value: option.templateTag })),
		new Separator(),
		// "Any use case" maps to the marker the algorithm reads as "no use-case filter".
		{ name: 'Any use case', value: ANY_TEMPLATE_USE_CASE },
	];

	return useSelectFromList<string>({
		message: 'What do you want to build?',
		choices,
		default: USE_CASE_OPTIONS[0].templateTag,
		loop: false,
	});
}

async function promptLanguage(): Promise<string> {
	const choices: ChoicesType<string> = [
		...LANGUAGE_OPTIONS.map((option) => ({ name: option.label, value: option.templateTag })),
		new Separator(),
		{ name: 'Any language', value: ANY_TEMPLATE_LANGUAGE },
	];

	return useSelectFromList<string>({
		message: 'Choose the programming language of your new Actor:',
		choices,
		default: LANGUAGE_OPTIONS[0].templateTag,
		loop: false,
	});
}

/**
 * Renders one scrollable list ordered by fit: exact matches first (top one preselected), then a
 * non-selectable separator, then the closest alternatives. When nothing matches exactly, an info
 * line explains that the closest alternatives are shown instead.
 */
async function promptTemplate(manifest: Manifest, useCaseId: string, languageId: string): Promise<Template> {
	const recommendations = getTemplateRecommendation(manifest.templates, useCaseId, languageId);
	const { rows, separatorIndex, noExactMatchHint } = buildTemplateChoiceList(recommendations, useCaseId, languageId);

	if (rows.length === 0) {
		throw new Error('No Actor templates are available right now. Please try again later.');
	}

	const choices: NonNullable<ChoicesType<Template>>[number][] = [];
	rows.forEach((row, index) => {
		if (index === separatorIndex) {
			choices.push(new Separator(NON_EXACT_SEPARATOR_LABEL));
		}

		choices.push({ name: row.label, value: row.template });
	});

	if (noExactMatchHint) {
		info({ message: noExactMatchHint, stdout: false });
	}

	return useSelectFromList<Template>({
		message: 'Choose a template for your new Actor. More info at https://apify.com/templates',
		choices,
		default: rows[0].template,
		loop: false,
		pageSize: 8,
	});
}
