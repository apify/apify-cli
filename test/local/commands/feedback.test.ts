import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

import type { Mock } from 'vitest';

import { FeedbackCommand } from '../../../src/commands/feedback.js';
import { upsertProfile, writeProfileSecret } from '../../../src/lib/auth-file.js';
import { testRunCommand } from '../../../src/lib/command-framework/apify-command.js';
import { TELEMETRY_FILE_PATH } from '../../../src/lib/consts.js';
import * as credentials from '../../../src/lib/credentials.js';
import { useAuthSetup } from '../../__setup__/hooks/useAuthSetup.js';
import { useConsoleSpy } from '../../__setup__/hooks/useConsoleSpy.js';

// Also isolates the telemetry state file: TELEMETRY_FILE_PATH resolves under the per-test config folder.
// Its afterEach restores the env vars stubbed below.
useAuthSetup();

const { logMessages, lastErrorMessage } = useConsoleSpy();

let fetchMock: Mock<typeof fetch>;

function writeTelemetryState(state: Record<string, unknown>) {
	mkdirSync(dirname(TELEMETRY_FILE_PATH()), { recursive: true });
	writeFileSync(
		TELEMETRY_FILE_PATH(),
		JSON.stringify({ version: 1, enabled: true, anonymousId: 'CLI:test-anonymous-id', ...state }),
	);
}

function sentRequests() {
	return fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(init!.body as string) }));
}

beforeEach(() => {
	fetchMock = vi.fn<typeof fetch>(async () => new Response('{"success":true}', { status: 200 }));
	vi.stubGlobal('fetch', fetchMock);

	writeTelemetryState({ lastCommand: 'actors push', lastCommandTimestamp: Date.now(), lastCommandExitCode: 2 });
});

afterEach(() => {
	vi.unstubAllGlobals();
	process.exitCode = undefined;
});

describe('apify feedback', () => {
	it('sends the report with every field and thanks the user', async () => {
		vi.stubEnv('APIFY_CLI_DISABLE_TELEMETRY', '0');

		await testRunCommand(FeedbackCommand, {
			args_message: '  push hangs after the build finishes  ',
			flags_actorId: 'abc123',
			flags_actorRunId: 'run456',
			flags_category: 'bug',
			flags_source: 'user',
			flags_expected: 'The push finishes.',
			flags_actual: 'It hangs forever.',
		});

		const requests = sentRequests();
		expect(requests).toHaveLength(1);

		const [{ url, body }] = requests;
		expect(url).toBe('https://api.segment.io/v1/track');
		expect(body.event).toBe('CLI Reported Problem');
		expect(body.anonymousId).toBe('CLI:test-anonymous-id');
		expect(body.properties).toMatchObject({
			message: 'push hangs after the build finishes',
			actor_id: 'abc123',
			actor_run_id: 'run456',
			category: 'bug',
			source: 'user',
			expected: 'The push finishes.',
			actual: 'It hangs forever.',
			last_command: 'actors push',
			last_command_exit_code: 2,
			app: 'cli',
		});
		expect(body.properties.app_version).toEqual(expect.any(String));
		expect(body.properties.os).toEqual(expect.any(String));
		expect(body.properties.os_arch).toEqual(expect.any(String));
		expect(body.properties.install_method).toEqual(expect.any(String));

		expect(body.properties).not.toHaveProperty('sentiment');

		expect(process.exitCode).toBeFalsy();
		expect(logMessages.error.join('\n')).toMatch(/thanks for your feedback/i);
	});

	it('sends the report even when telemetry is disabled', async () => {
		vi.stubEnv('APIFY_CLI_DISABLE_TELEMETRY', '1');
		writeTelemetryState({ enabled: false });

		await testRunCommand(FeedbackCommand, { args_message: 'it worked' });

		const requests = sentRequests();
		expect(requests).toHaveLength(1);
		expect(requests[0].body.event).toBe('CLI Reported Problem');
		expect(requests[0].body.properties.message).toBe('it worked');
		// Options the user didn't pass are left out rather than sent empty.
		expect(requests[0].body.properties).not.toHaveProperty('actor_id');
		expect(requests[0].body.properties).not.toHaveProperty('category');
		expect(process.exitCode).toBeFalsy();
	});

	it.each([
		['the request fails', async () => Promise.reject(new TypeError('fetch failed'))],
		['Segment rejects the event', async () => new Response('bad request', { status: 400 })],
	])('fails with exit code 1 when %s', async (_, impl) => {
		fetchMock.mockImplementation(impl);

		await testRunCommand(FeedbackCommand, { args_message: 'push hangs' });

		expect(process.exitCode).toBe(1);
		expect(lastErrorMessage()).toMatch(/couldn't be sent/);
		expect(lastErrorMessage()).toContain('https://github.com/apify/apify-cli/issues');
		expect(logMessages.error.join('\n')).not.toMatch(/thanks for your feedback/i);
		expect(logMessages.log).toEqual([]);
	});

	it('prints a JSON result with --json', async () => {
		await testRunCommand(FeedbackCommand, { args_message: 'push hangs', flags_json: true });

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(JSON.parse(logMessages.log.join('\n'))).toEqual({ sent: true, masked: [], dropped: [], truncated: [] });
	});

	it('has no sentiment flag', () => {
		expect(FeedbackCommand.flags).not.toHaveProperty('sentiment');
	});

	it.each(['bug', 'unclear_readme', 'unclear_input', 'suggest_improvement'])(
		'sends the category %s',
		async (category) => {
			await testRunCommand(FeedbackCommand, { args_message: 'push hangs', flags_category: category });

			expect(sentRequests()[0].body.properties.category).toBe(category);
			expect(logMessages.error.join('\n')).not.toMatch(/left out/);
		},
	);

	describe('a bad optional value', () => {
		it.each([
			['--category', { flags_category: 'worked_well' }, 'category'],
			['--source', { flags_source: 'robot' }, 'source'],
			['--actor-id', { flags_actorId: 'a'.repeat(201) }, 'actor_id'],
			['--actor-run-id', { flags_actorRunId: 'a'.repeat(18) }, 'actor_run_id'],
		])('in %s is left out and the report is sent', async (flag, flags, property) => {
			await testRunCommand(FeedbackCommand, { args_message: 'push hangs', ...flags });

			expect(sentRequests()).toHaveLength(1);
			expect(sentRequests()[0].body.properties.message).toBe('push hangs');
			expect(sentRequests()[0].body.properties).not.toHaveProperty(property);
			expect(process.exitCode).toBeFalsy();
			expect(logMessages.error.join('\n')).toContain(`${flag} was left out`);
			expect(logMessages.error.join('\n')).not.toContain('a'.repeat(18));
		});

		it('in --sent-by falls back to the detected sender', async () => {
			vi.stubEnv('CLAUDECODE', '1');

			await testRunCommand(FeedbackCommand, { args_message: 'push hangs', flags_sentBy: 'robot' });

			expect(sentRequests()[0].body.properties.sent_by).toBe('agent');
			expect(logMessages.error.join('\n')).toContain('--sent-by was left out');
		});

		it('cuts a long --expected to 2000 characters after masking, so no part of a secret is sent', async () => {
			const token = 'Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5';
			vi.stubEnv('APIFY_TOKEN', token);

			// The token straddles character 2000 of the raw text.
			await testRunCommand(FeedbackCommand, {
				args_message: 'push hangs',
				flags_expected: `${'a'.repeat(1990)}${token}${'b'.repeat(50)}`,
			});

			const { expected } = sentRequests()[0].body.properties;
			expect(expected).toHaveLength(2000);
			expect(expected).toBe(`${'a'.repeat(1990)}***${'b'.repeat(7)}`);
			expect(JSON.stringify(sentRequests())).not.toContain(token.slice(0, 6));
			expect(logMessages.error.join('\n')).toContain('--expected was cut to 2000 characters');
		});

		it('lists what was left out and cut with --json and keeps stdout pure JSON', async () => {
			await testRunCommand(FeedbackCommand, {
				args_message: 'push hangs',
				flags_category: 'worked_well',
				flags_actorId: 'a'.repeat(201),
				flags_actual: 'c'.repeat(2001),
				flags_json: true,
			});

			expect(JSON.parse(logMessages.log.join('\n'))).toEqual({
				sent: true,
				masked: [],
				dropped: ['--category', '--actor-id'],
				truncated: ['--actual'],
			});
			expect(sentRequests()[0].body.properties.actual).toHaveLength(2000);
		});
	});

	it('rejects an empty message without sending anything', async () => {
		await testRunCommand(FeedbackCommand, { args_message: '   ' });

		expect(fetchMock).not.toHaveBeenCalled();
		expect(process.exitCode).toBe(1);
		expect(lastErrorMessage()).toMatch(/empty/);
	});

	it('rejects a message over 2000 characters without sending anything', async () => {
		await testRunCommand(FeedbackCommand, { args_message: 'a'.repeat(2001) });

		expect(fetchMock).not.toHaveBeenCalled();
		expect(process.exitCode).toBe(1);
		expect(lastErrorMessage()).toContain('2000');
		expect(lastErrorMessage()).toContain('2001');
	});

	describe('credentials', () => {
		const secret = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
		// A token from before tokens had a prefix: nothing about its shape gives it away.
		const unprefixedToken = 'Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5';

		function storeToken(userId: string, token: string) {
			upsertProfile(userId, {
				name: null,
				authMethod: 'token',
				expiresAt: null,
				hasRefreshToken: false,
				loggedInAt: null,
			});
			writeProfileSecret(userId, 'token', token);
		}

		function expectNoSecretLeft() {
			const everything = JSON.stringify(sentRequests()) + logMessages.error.join('\n') + logMessages.log.join('\n');
			expect(everything).not.toContain(secret);
			expect(everything).not.toContain(unprefixedToken);
		}

		it.each([
			[
				'an Apify API token in the message',
				{ args_message: `apify call my-actor --token apify_api_${secret} returns 401` },
				{ message: 'apify call my-actor --token apify_api_*** returns 401' },
				'the message',
			],
			[
				'an Apify API token in a URL in --actual',
				{ args_message: 'call fails', flags_actual: `https://api.apify.com/v2/acts?token=apify_api_${secret}` },
				{ actual: 'https://api.apify.com/v2/acts?token=apify_api_***' },
				'--actual',
			],
			[
				'a token in --expected',
				{ args_message: 'call fails', flags_expected: `apify_api_${secret} to work` },
				{ expected: 'apify_api_*** to work' },
				'--expected',
			],
			[
				'a token in --actor-id',
				{ args_message: 'call fails', flags_actorId: `apify_api_${secret}` },
				{ actor_id: 'apify_api_***' },
				'--actor-id',
			],
			[
				'an unprefixed token after --token',
				{ args_message: `apify login --token ${unprefixedToken} fails` },
				{ message: 'apify login --token *** fails' },
				'the message',
			],
			[
				'an unprefixed token after -t',
				{ args_message: `apify login -t ${unprefixedToken} fails` },
				{ message: 'apify login -t *** fails' },
				'the message',
			],
			[
				'an unprefixed token in a query string',
				{ args_message: `GET /v2/acts?token=${unprefixedToken} is 401` },
				{ message: 'GET /v2/acts?token=*** is 401' },
				'the message',
			],
			[
				'a bearer token',
				{ args_message: `curl -H "Authorization: Bearer ${unprefixedToken}" fails` },
				{ message: 'curl -H "Authorization: Bearer ***" fails' },
				'the message',
			],
			[
				'a password',
				{ args_message: `proxy rejects password: ${unprefixedToken}` },
				{ message: 'proxy rejects password: ***' },
				'the message',
			],
			[
				'a proxy password in a URL',
				{ args_message: `http://auto:${unprefixedToken}@proxy.apify.com:8000 times out` },
				{ message: 'http://auto:***@proxy.apify.com:8000 times out' },
				'the message',
			],
			[
				'an unprefixed token after -t=',
				{ args_message: `apify login -t=${unprefixedToken} fails` },
				{ message: 'apify login -t=*** fails' },
				'the message',
			],
			[
				'a password with special characters',
				{ args_message: 'call fails', flags_actual: 'password=p@ssw0rd!Secret#2026 is rejected' },
				{ actual: 'password=*** is rejected' },
				'--actual',
			],
			[
				'a quoted error that names a token',
				{ args_message: 'invalid token: user-or-token-not-found-401' },
				{ message: 'invalid token: ***' },
				'the message',
			],
		])('masks %s and sends the report', async (_, input, properties, field) => {
			await testRunCommand(FeedbackCommand, input);

			expect(sentRequests()).toHaveLength(1);
			expect(sentRequests()[0].body.properties).toMatchObject(properties);
			expect(process.exitCode).toBeFalsy();
			expect(logMessages.error.join('\n')).toContain(`A secret in ${field} was replaced with ***`);
			expect(logMessages.error.join('\n')).toMatch(/shell history/);
			expectNoSecretLeft();
		});

		it('warns about the secret when the send fails, and says to remove it before opening an issue', async () => {
			fetchMock.mockImplementation(async () => new Response('server error', { status: 500 }));

			await testRunCommand(FeedbackCommand, {
				args_message: `apify login --token ${unprefixedToken} fails`,
				flags_json: true,
			});

			expect(process.exitCode).toBe(1);
			expect(logMessages.error.join('\n')).toContain('A secret in the message was found');
			expect(logMessages.error.join('\n')).toMatch(/shell history/);
			expect(lastErrorMessage()).toMatch(/couldn't be sent/);
			expect(lastErrorMessage()).toContain('Remove the secret from the text before you open an issue');
			expect(logMessages.log).toEqual([]);
			expectNoSecretLeft();
		});

		it('masks the APIFY_TOKEN value even when nothing marks it as a token', async () => {
			vi.stubEnv('APIFY_TOKEN', unprefixedToken);

			await testRunCommand(FeedbackCommand, { args_message: `the run of ${unprefixedToken} never starts` });

			expect(sentRequests()[0].body.properties.message).toBe('the run of *** never starts');
			expectNoSecretLeft();
		});

		it.each([
			['the message', { args_message: `the run of ${unprefixedToken} never starts` }, 'message'],
			['--expected', { args_message: 'x', flags_expected: `the run of ${unprefixedToken} never starts` }, 'expected'],
			['--actual', { args_message: 'x', flags_actual: `the run of ${unprefixedToken} never starts` }, 'actual'],
			['--actor-id', { args_message: 'x', flags_actorId: `the run of ${unprefixedToken} never starts` }, 'actor_id'],
		])("masks a stored account's unprefixed token in %s", async (_, input, property) => {
			storeToken('uid', unprefixedToken);

			await testRunCommand(FeedbackCommand, input);

			expect(sentRequests()).toHaveLength(1);
			expect(sentRequests()[0].body.properties[property]).toBe('the run of *** never starts');
			expectNoSecretLeft();
		});

		it('still masks the other accounts when one stored secret is unreadable', async () => {
			storeToken('broken', 'Aa1Bb2Cc3Dd4Ee5Ff6Gg7Hh8');
			storeToken('uid', unprefixedToken);

			const { getSecret } = credentials;
			vi.spyOn(credentials, 'getSecret').mockImplementation(async (userId, kind) => {
				if (userId === 'broken') throw new Error('keyring is locked');
				return getSecret(userId, kind);
			});

			await testRunCommand(FeedbackCommand, { args_message: `the run of ${unprefixedToken} never starts` });

			expect(sentRequests()[0].body.properties.message).toBe('the run of *** never starts');
			expect(process.exitCode).toBeFalsy();
		});

		it('reads the stored credentials once for all fields', async () => {
			storeToken('uid', unprefixedToken);
			const getSecret = vi.spyOn(credentials, 'getSecret');

			await testRunCommand(FeedbackCommand, {
				args_message: 'push hangs',
				flags_actorId: 'abc123',
				flags_actorRunId: 'run456',
				flags_expected: 'The push finishes.',
				flags_actual: 'It hangs forever.',
			});

			expect(sentRequests()).toHaveLength(1);
			expect(getSecret.mock.calls.filter(([userId]) => userId === 'uid')).toHaveLength(credentials.SECRET_KINDS.length);
		});

		it('lists the masked fields with --json and keeps stdout pure JSON', async () => {
			await testRunCommand(FeedbackCommand, {
				args_message: `apify login -t ${unprefixedToken} fails`,
				flags_expected: `apify_api_${secret} to work`,
				flags_actual: 'It fails.',
				flags_json: true,
			});

			expect(JSON.parse(logMessages.log.join('\n'))).toEqual({
				sent: true,
				masked: ['message', '--expected'],
				dropped: [],
				truncated: [],
			});
			expectNoSecretLeft();
		});

		it.each([
			'apify login --token <token> fails with 401',
			'apify call --token $APIFY_TOKEN fails',
			'export APIFY_TOKEN=YOUR_APIFY_TOKEN_HERE, then run apify push',
			'the token misconfiguration message is confusing',
			'apify_proxy_groups is ignored by apify run',
			'apify push fails when actor.json has token: process.env.APIFY_TOKEN',
			'const token = process.env.APIFY_TOKEN is undefined in the run',
			'new ApifyClient({ token: process.env.APIFY_TOKEN }) throws',
			'http://proxy.apify.com:8000 rejects user@example.com',
			'Invalid token ApifyApiError401 shown after login',
			'the secret environmentVariables are not uploaded',
			'password: settings.proxyPassword is ignored',
			'API_KEY=process.env.MY_SERVICE_KEY is not passed to the run',
			'apify create my-actor -t python-crawlee-beautifulsoup fails',
			'the input-token-validator123 Actor fails',
		])('sends a report that only talks about tokens unchanged: %s', async (message) => {
			await testRunCommand(FeedbackCommand, { args_message: message });

			expect(sentRequests()).toHaveLength(1);
			expect(sentRequests()[0].body.properties.message).toBe(message);
			expect(logMessages.error.join('\n')).not.toMatch(/replaced with/);
		});
	});

	it('marks the report as sent by an agent when one is detected, unless --sent-by overrides it', async () => {
		vi.stubEnv('CLAUDECODE', '1');
		vi.stubEnv('CLAUDE_CODE_IS_COWORK', undefined);

		await testRunCommand(FeedbackCommand, { args_message: 'push hangs' });
		await testRunCommand(FeedbackCommand, { args_message: 'push hangs', flags_sentBy: 'human' });

		const [detected, overridden] = sentRequests();
		expect(detected.body.properties).toMatchObject({ sent_by: 'agent', ai_agent: 'claude_code' });
		expect(overridden.body.properties).toMatchObject({ sent_by: 'human', ai_agent: 'claude_code' });
	});

	describe('last command', () => {
		// testRunCommand skips the last-command bookkeeping, so run the command the way the entrypoint does.
		async function runLikeEntrypoint(args: string[]) {
			const instance = new FeedbackCommand('apify', 'feedback', 'feedback');
			const parsed = parseArgs({ ...instance['_buildParseArgsOption'](), args });

			await instance['_run'](parsed);
		}

		function recordedLastCommand() {
			const state = JSON.parse(readFileSync(TELEMETRY_FILE_PATH(), 'utf-8'));
			return { command: state.lastCommand, exitCode: state.lastCommandExitCode };
		}

		beforeEach(() => {
			vi.stubEnv('APIFY_CLI_DISABLE_TELEMETRY', '1');
		});

		it('sends everything after -- as the message, flag-like words included', async () => {
			await runLikeEntrypoint(['--', 'apify', 'push', '--force', 'hangs']);

			expect(sentRequests()).toHaveLength(1);
			expect(sentRequests()[0].body.properties.message).toBe('apify push --force hangs');
			expect(process.exitCode).toBeFalsy();
		});

		it('still names the reported command in a second report', async () => {
			await runLikeEntrypoint(['push hangs']);
			await runLikeEntrypoint(['push still hangs']);

			const [first, second] = sentRequests();
			expect(first.body.properties).toMatchObject({ last_command: 'actors push', last_command_exit_code: 2 });
			expect(second.body.properties).toMatchObject({ last_command: 'actors push', last_command_exit_code: 2 });
			expect(recordedLastCommand()).toEqual({ command: 'actors push', exitCode: 2 });
		});
	});
});
