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

const CATEGORIES = ['bug', 'unclear_readme', 'unclear_input', 'suggest_improvement'] as const;
const SOURCES = ['user', 'model'] as const;
const SENDERS = ['human', 'agent'] as const;

function oneOf<const Value extends string>(values: readonly Value[], value: string | undefined): Value | undefined {
	return values.find((candidate) => candidate === value);
}

export class FeedbackCommand extends ApifyCommand<typeof FeedbackCommand> {
	static override name = 'feedback' as const;

	static override description =
		'Sends feedback about the Apify CLI to the Apify team: report a problem or suggest an improvement.\n' +
		"Use it when a command or an Actor run fails or is unclear. Don't use it to rate an Actor's data quality or price, or to send a message to the Actor's developer.\n" +
		"It's one-way, so you won't get a reply. For support, use https://apify.com/contact.\n" +
		"A flag value that isn't valid is left out, and the rest is sent. " +
		'If the message starts with -, put it after --. Flags go before --.\n' +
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
		}),
		'source': Flags.string({
			description:
				'Who decided to send it: user means the user asked to send it, model means the agent sent it on its own.',
		}),
		'expected': Flags.string({
			description: `What you expected to happen. Longer text is cut to ${MAX_TEXT_LENGTH} characters.`,
		}),
		'actual': Flags.string({
			description: `What actually happened. Longer text is cut to ${MAX_TEXT_LENGTH} characters.`,
		}),
		'sent-by': Flags.string({
			description:
				'Who ran this command: human or agent. Defaults to agent when the CLI detects an AI agent, otherwise human.',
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

		if (message.length > MAX_TEXT_LENGTH) {
			throw new Error(
				`The feedback message can be at most ${MAX_TEXT_LENGTH} characters long, but it's ${message.length}. Nothing was sent.`,
			);
		}

		// A bad optional value never stops the report: the message is worth more than its metadata.
		const notes: string[] = [];
		const dropped: string[] = [];
		const truncated: string[] = [];

		const oneOfOrDrop = <const Value extends string>(flag: string, values: readonly Value[], value?: string) => {
			const valid = oneOf(values, value);

			if (value !== undefined && !valid) {
				dropped.push(flag);
				notes.push(`${flag} was left out: its value isn't one of ${values.join(', ')}.`);
			}

			return valid;
		};

		const shortOrDrop = (flag: string, value: string | undefined, max: number) => {
			if (value === undefined || value.length <= max) return value;

			dropped.push(flag);
			notes.push(`${flag} was left out: it's longer than ${max} characters.`);
			return undefined;
		};

		const category = oneOfOrDrop('--category', CATEGORIES, this.flags.category);
		const source = oneOfOrDrop('--source', SOURCES, this.flags.source);
		const sentBy = oneOfOrDrop('--sent-by', SENDERS, this.flags.sentBy);

		const { fields, masked } = await maskCredentialsInFeedback({
			'message': message,
			'--actor-id': shortOrDrop('--actor-id', this.flags.actorId, MAX_ID_LENGTH),
			'--actor-run-id': shortOrDrop('--actor-run-id', this.flags.actorRunId, MAX_RUN_ID_LENGTH),
			'--expected': this.flags.expected,
			'--actual': this.flags.actual,
		});

		// Cut after masking, so a secret is never cut in half and sent as it is.
		for (const flag of ['--expected', '--actual'] as const) {
			const value = fields[flag];

			if (value !== undefined && value.length > MAX_TEXT_LENGTH) {
				fields[flag] = value.slice(0, MAX_TEXT_LENGTH);
				truncated.push(flag);
				notes.push(`${flag} was cut to ${MAX_TEXT_LENGTH} characters.`);
			}
		}

		const metadata = useCLIMetadata();
		const telemetryState = await useTelemetryState();
		const aiAgent = detectAiAgent();

		const sent = await sendEvent('CLI Reported Problem', {
			message: fields.message!,
			actor_id: fields['--actor-id'],
			actor_run_id: fields['--actor-run-id'],
			category,
			source,
			expected: fields['--expected'],
			actual: fields['--actual'],
			app_version: metadata.version,
			os: metadata.platform,
			os_arch: metadata.arch,
			install_method: metadata.installMethod,
			last_command: telemetryState.lastCommand,
			last_command_exit_code: telemetryState.lastCommandExitCode,
			sent_by: sentBy ?? (aiAgent ? 'agent' : 'human'),
			ai_agent: aiAgent,
		});

		// Before the failure too: the secret is in the shell history either way.
		if (masked.length) {
			warning({
				message:
					`A secret in ${masked.map((field) => (field === 'message' ? 'the message' : field)).join(', ')} ` +
					`${sent ? 'was replaced with *** before sending' : 'was found'}. ` +
					"It's still in your shell history, so rotate it if it's real.",
			});
		}

		if (!sent) {
			throw new Error(
				"Your feedback couldn't be sent. Try again, or open an issue at https://github.com/apify/apify-cli/issues/new." +
					(masked.length ? ' Remove the secret from the text before you open an issue.' : ''),
			);
		}

		if (notes.length) warning({ message: notes.join(' ') });

		if (this.flags.json) {
			printJsonToStdout({ sent: true, masked, dropped, truncated });
			return;
		}

		success({ message: 'Thanks for your feedback! It was sent to the Apify CLI team.' });
	}
}
