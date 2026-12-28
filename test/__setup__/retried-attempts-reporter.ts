import process from 'node:process';

import type { Reporter, TestCase } from 'vitest/node';

// The default reporter prints only `(retry xN)` for a test that passed after a retry, so the error is lost.
export default class RetriedAttemptsReporter implements Reporter {
	onTestCaseResult(testCase: TestCase) {
		if (testCase.result().state !== 'passed') return;

		const attempts = testCase.attempts();
		const failed = attempts.filter((attempt) => attempt.state === 'failed');
		if (failed.length === 0) return;

		const lines: string[] = [];

		for (const attempt of failed) {
			lines.push(
				`\n RETRIED  ${testCase.module.relativeModuleId} > ${testCase.fullName}`,
				`  attempt ${attempt.retryIndex + 1} of ${attempts.length} failed after ${Math.round(attempt.duration)}ms`,
			);

			for (const err of attempt.errors ?? []) {
				lines.push(indent(err.stack || `${err.name ?? 'Error'}: ${err.message}`));
			}
		}

		process.stdout.write(`${lines.join('\n')}\n\n`);
	}
}

function indent(text: string) {
	return text
		.split('\n')
		.filter((line) => !line.includes('/node_modules/'))
		.map((line) => `  ${line}`)
		.join('\n');
}
