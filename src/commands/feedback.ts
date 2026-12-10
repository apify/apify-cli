import { ApifyCommand } from '../lib/command-framework/apify-command.js';
import { Args } from '../lib/command-framework/args.js';
import { Flags } from '../lib/command-framework/flags.js';
import { maskCredentialsInFeedback } from '../lib/hooks/telemetry/credentialsInText.js';
import { detectAiAgent } from '../lib/hooks/telemetry/detectEnvironment.js';
import { sendEvent } from '../lib/hooks/telemetry/trackEvent.js';
import { useTelemetryState } from '../lib/hooks/telemetry/useTelemetryState.js';
import { useCLIMetadata } from '../lib/hooks/useCLIMetadata.js';
import { success, warning } from '../lib/outputs.js';
import { printJsonToStdout } from '../lib/utils.js';

const MAX_TEXT_LENGTH = 2000;
const MAX_ID_LENGTH = 200;
// Same limit as the MCP server's send-feedback tool.
const MAX_RUN_ID_LENGTH = 17;

function assertMaxLength(name: string, value: string | undefined, max: number) {
	if (value !== undefined && value.length > max) {
		throw new Error(`${name} can be at most ${max} characters long, but it's ${value.length}. Nothing was sent.`);
	}
}

const FIELD_LABELS = {
	message: 'the message',
	actorId: '--actor-id',
	actorRunId: '--actor-run-id',
	expected: '--expected',
	actual: '--actual',
};

export class FeedbackCommand extends ApifyCommand<typeof FeedbackCommand> {
	static override name = 'feedback' as const;

	static override description =
		'Sends feedback about the Apify CLI to the Apify team: report a problem or suggest an improvement.\n' +
		"Use it when a command or an Actor run fails or is unclear. Don't use it to rate an Actor's data quality or price, or to send a message to the Actor's developer.\n" +
		"It's one-way, so you won't get a reply. For support, use https://apify.com/contact.\n" +
		"It's sent even when telemetry is disabled, because you asked to send it. Don't include personal data, credentials, or secrets.\n" +
		'An API token or another secret the CLI recognizes is replaced with *** before the feedback is sent.';

	static override group = 'Utilities';

	static override enableJsonFlag = true;

	static override examples = [
		{
			description: "Report a problem in plain words. Quote the message, so a flag it mentions isn't read as an option.",
			command: 'apify feedback "apify push hangs on Windows after the build finishes"',
		},
		{
			description: "Report a CLI error you couldn't act on, and name the Actor involved.",
			command:
				'apify feedback "apify call rejected my input, but the error doesn\'t name the wrong field" --category unclear_input --actor-id <actorId>',
		},
		{
			description: 'Report a problem as an agent, on its own initiative, with machine-readable output.',
			command:
				'apify feedback "apify runs ls --json returns an empty list right after a run starts" --category bug --source model --json',
		},
	];

	static override args = {
		message: Args.string({
			required: true,
			catchAll: true,
			description: `What happened: what you were doing and the result. At most ${MAX_TEXT_LENGTH} characters.`,
		}),
	};

	static override flags = {
		'actor-id': Flags.string({
			description: 'ID of the Actor involved.',
		}),
		'actor-run-id': Flags.string({
			description: `ID of the Actor run involved. At most ${MAX_RUN_ID_LENGTH} characters.`,
		}),
		'category': Flags.string({
			description:
				'What the feedback is about. bug: an error, crash, timeout, or wrong result. ' +
				"unclear_readme: a README or help text didn't explain how to use it. " +
				'unclear_input: an input schema, flag, or argument was unclear, or valid-looking input was rejected. ' +
				"suggest_improvement: a suggestion that isn't a bug.",
			choices: ['bug', 'unclear_readme', 'unclear_input', 'suggest_improvement'] as const,
		}),
		'source': Flags.string({
			description:
				'Who decided to send it: user means the user asked to send it, model means the agent sent it on its own.',
			choices: ['user', 'model'] as const,
		}),
		'expected': Flags.string({
			description: `What you expected to happen. At most ${MAX_TEXT_LENGTH} characters.`,
		}),
		'actual': Flags.string({
			description: `What actually happened. At most ${MAX_TEXT_LENGTH} characters.`,
		}),
		'sent-by': Flags.string({
			description:
				'Whether a human or an agent ran this command. Defaults to agent when the CLI detects an AI agent, otherwise human.',
			choices: ['human', 'agent'] as const,
		}),
	};

	static override docsUrl = 'https://docs.apify.com/cli/docs/reference#apify-feedback';

	// A retried or second report should still name the command it's about, not `feedback`.
	protected override recordAsLastCommand = false;

	async run() {
		const message = this.args.message.trim();

		if (!message) {
			throw new Error('The feedback message is empty. Describe what happened, then try again.');
		}

		assertMaxLength('The feedback message', message, MAX_TEXT_LENGTH);
		assertMaxLength('--actor-id', this.flags.actorId, MAX_ID_LENGTH);
		assertMaxLength('--actor-run-id', this.flags.actorRunId, MAX_RUN_ID_LENGTH);
		assertMaxLength('--expected', this.flags.expected, MAX_TEXT_LENGTH);
		assertMaxLength('--actual', this.flags.actual, MAX_TEXT_LENGTH);

		const { fields, masked } = await maskCredentialsInFeedback({
			message,
			actorId: this.flags.actorId,
			actorRunId: this.flags.actorRunId,
			expected: this.flags.expected,
			actual: this.flags.actual,
		});

		const metadata = useCLIMetadata();
		const telemetryState = await useTelemetryState();
		const aiAgent = detectAiAgent();

		const sent = await sendEvent('CLI Reported Problem', {
			message: fields.message!,
			actor_id: fields.actorId,
			actor_run_id: fields.actorRunId,
			category: this.flags.category,
			source: this.flags.source,
			expected: fields.expected,
			actual: fields.actual,
			app_version: metadata.version,
			os: metadata.platform,
			os_arch: metadata.arch,
			install_method: metadata.installMethod,
			last_command: telemetryState.lastCommand,
			last_command_exit_code: telemetryState.lastCommandExitCode,
			sent_by: this.flags.sentBy ?? (aiAgent ? 'agent' : 'human'),
			ai_agent: aiAgent,
		});

		if (!sent) {
			throw new Error(
				"Your feedback couldn't be sent. Try again, or open an issue at https://github.com/apify/apify-cli/issues/new.",
			);
		}

		if (masked.length) {
			warning({
				message:
					`A secret in ${masked.map((field) => FIELD_LABELS[field]).join(', ')} was replaced with *** before sending. ` +
					"It's still in your shell history, so rotate it if it's real.",
			});
		}

		if (this.flags.json) {
			printJsonToStdout({ sent: true, masked });
			return;
		}

		success({ message: 'Thanks for your feedback! It was sent to the Apify CLI team.' });
	}
}
