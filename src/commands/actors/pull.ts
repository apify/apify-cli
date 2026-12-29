import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';

import type { SourceCodeFile, SourceCodeFolder } from 'apify-client';
import { downloadTemplate } from 'giget';
import jju from 'jju';
import { gt } from 'semver';

import { ApifyCommand } from '../../lib/command-framework/apify-command.js';
import { Args } from '../../lib/command-framework/args.js';
import { Flags } from '../../lib/command-framework/flags.js';
import { CommandExitCodes, LOCAL_CONFIG_PATH } from '../../lib/consts.js';
import { hasGitMetadataSegment } from '../../lib/git-metadata-path.js';
import { parseGitRepoUrl, withAllowedGitProtocols } from '../../lib/git-repo-url.js';
import { useActorConfig } from '../../lib/hooks/useActorConfig.js';
import { hashSourceFiles, setLastPushedSourceHash } from '../../lib/last-pushed-source.js';
import { error, success } from '../../lib/outputs.js';
import { downloadZip, getCurrentUserInfo, getLoggedClientOrThrow } from '../../lib/utils.js';

const extractGitHubZip = async (url: string, directoryPath: string) => {
	const zipFile = await downloadZip(url);

	const entries = zipFile.getEntries();
	const gitEntry = entries.find((entry) => hasGitMetadataSegment(entry.entryName));

	if (gitEntry) {
		throw new Error(
			`Cannot pull Actor: archive entry "${gitEntry.entryName}" would be written to Git metadata in the target directory.`,
		);
	}

	zipFile.extractEntryTo(entries[0].entryName, directoryPath, false);
};

const isSourceFolder = (file: SourceCodeFile | SourceCodeFolder): file is SourceCodeFolder =>
	'folder' in file && file.folder;

export class ActorsPullCommand extends ApifyCommand<typeof ActorsPullCommand> {
	static override name = 'pull' as const;

	static override enableProfileFlag = true;

	static override description =
		'Download Actor code to current directory. ' +
		'Clones Git repositories or fetches Actor files based on the source type.';

	static override group = 'Local Actor Development';

	static override examples = [
		{
			description: 'Pull the Actor linked to the current directory from the Apify platform.',
			command: 'apify pull',
		},
		{
			description: 'Pull a specific Actor by its full name into a target directory.',
			command: 'apify pull apify/hello-world --dir ./hello-world',
		},
		{
			description: 'Pull a specific version of an Actor.',
			command: 'apify pull apify/hello-world --version 1.2',
		},
	];

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-pull';

	static override flags = {
		version: Flags.string({
			char: 'v',
			description: 'Actor version number which will be pulled, e.g. 1.2. Default: the highest version.',
			required: false,
		}),
		dir: Flags.string({
			description: 'Directory where the Actor should be pulled to.',
			required: false,
		}),
	};

	static override args = {
		actorId: Args.string({
			required: false,
			description:
				'Name or ID of the Actor to run (e.g. "apify/hello-world" or "E2jjCZBezvAZnX8Rb"). ' +
				'If not provided, the command will update the Actor in the current directory based on its name in ".actor/actor.json" file.',
		}),
	};

	async run() {
		const cwd = process.cwd();

		const actorConfigResult = await useActorConfig({ cwd });

		if (actorConfigResult.isErr()) {
			error({ message: actorConfigResult.unwrapErr().message });
			process.exitCode = CommandExitCodes.InvalidActorJson;
			return;
		}

		const { config: actorConfig } = actorConfigResult.unwrap();

		const apifyClient = await getLoggedClientOrThrow();
		const userInfo = await getCurrentUserInfo();

		const isActorAutomaticallyDetected = !this.args.actorId;
		const usernameOrId = userInfo.username || userInfo.id;

		const actorId =
			this.args?.actorId ||
			(actorConfig?.id as string | undefined) ||
			(actorConfig?.name ? `${usernameOrId}/${actorConfig.name}` : undefined);

		if (!actorId) throw new Error('Cannot find Actor in this directory.');

		let actor;
		try {
			actor = await apifyClient.actor(actorId).get();
		} catch {
			throw new Error(`Cannot find Actor with ID/name '${actorId}' in your account.`);
		}

		if (!actor) {
			throw new Error(`Cannot find Actor with ID/name '${actorId}' in your account.`);
		}

		const { name, versions } = actor;

		const throwMissingSourceCodeAccessError = () => {
			throw new Error(`You cannot pull source code of this Actor because you do not have permission to do so.`);
		};

		if (!actor.versions.length) {
			throw new Error(`Actor ${actorId} has no versions.`);
		}

		let correctVersion = null;
		if (this.flags.version) {
			correctVersion = versions.find((version) => version.versionNumber === this.flags.version);
			if (!correctVersion) {
				throw new Error(`Cannot find version ${this.flags.version} of Actor ${actorId}.`);
			}
		}

		if (!correctVersion) {
			correctVersion = versions.reduce((match, curr) => {
				if (gt(`${curr.versionNumber}.0`, `${match.versionNumber}.0`)) return curr;
				return match;
			});
		}

		const dirpath = isActorAutomaticallyDetected ? cwd : join(cwd, this.flags.dir ?? name);
		mkdirSync(dirpath, { recursive: true });

		if (!isActorAutomaticallyDetected && !(readdirSync(dirpath).length === 0)) {
			error({ message: `Directory ${dirpath} is not empty. Please empty it or choose another directory.` });
			return;
		}

		const { sourceType } = correctVersion;
		switch (sourceType) {
			case 'TARBALL': {
				if (!correctVersion.tarballUrl) {
					throwMissingSourceCodeAccessError();
				}

				await extractGitHubZip(correctVersion.tarballUrl, dirpath);

				break;
			}
			case 'SOURCE_FILES': {
				if (!correctVersion.sourceFiles) {
					throwMissingSourceCodeAccessError();
				}

				const root = resolve(dirpath);
				const { sourceFiles } = correctVersion;

				// Validate every name first, so a rejected Actor leaves no partial checkout.
				const files = sourceFiles.map((file) => {
					const target = resolve(root, file.name);
					const rel = relative(root, target);

					if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
						throw new Error(
							`Cannot pull Actor: source file "${file.name}" would be written outside the target directory.`,
						);
					}

					if (hasGitMetadataSegment(rel)) {
						throw new Error(
							`Cannot pull Actor: source file "${file.name}" would be written to Git metadata in the target directory.`,
						);
					}

					return { file, target };
				});

				for (const { file, target } of files) {
					mkdirSync(dirname(target), { recursive: true });

					if (!isSourceFolder(file)) {
						const content = file.content ?? '';
						const fileContent = file.format === 'BASE64' ? Buffer.from(content, 'base64').toString() : content;

						if (target === join(root, LOCAL_CONFIG_PATH)) {
							const actorJson = jju.parse(fileContent);
							actorJson.name = actor.name;
							writeFileSync(target, jju.update(fileContent, actorJson));
						} else {
							writeFileSync(target, fileContent);
						}
					}
				}

				setLastPushedSourceHash(
					apifyClient.baseUrl,
					actor.id,
					correctVersion.versionNumber,
					hashSourceFiles(sourceFiles),
				);

				break;
			}
			case 'GIT_REPO': {
				// e.g. https://github.com/jakubbalada/Datasety.git#master:RejstrikPolitickychStran
				if (!correctVersion.gitRepoUrl) {
					throwMissingSourceCodeAccessError();
				}

				const { gitRepoUrl } = correctVersion;

				parseGitRepoUrl(gitRepoUrl);

				// giget's git: provider parses `<url>#<branch>:<subdir>` natively, matching gitRepoUrl.
				try {
					await withAllowedGitProtocols(async () => downloadTemplate(`git:${gitRepoUrl}`, { dir: dirpath }));
				} catch (err) {
					throw new Error(`Failed to pull Actor from ${gitRepoUrl}. ${(err as Error).message}`);
				}

				break;
			}
			case 'GITHUB_GIST': {
				if (!correctVersion.gitHubGistUrl) {
					throwMissingSourceCodeAccessError();
				}

				await extractGitHubZip(`${correctVersion.gitHubGistUrl}/archive/master.zip`, dirpath);

				break;
			}
			default:
				throw new Error(`Unknown source type: ${sourceType}`);
		}

		success({
			message: isActorAutomaticallyDetected ? `Actor ${name} updated at ${dirpath}/` : `Pulled to ${dirpath}/`,
		});
	}
}
