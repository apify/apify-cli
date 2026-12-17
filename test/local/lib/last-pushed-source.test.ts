import { rm } from 'node:fs/promises';

import { LAST_PUSHED_SOURCES_FILE_PATH } from '../../../src/lib/consts.js';
import {
	getLastPushedSourceHash,
	hashSourceFiles,
	setLastPushedSourceHash,
} from '../../../src/lib/last-pushed-source.js';
import { useIsolatedGit } from '../../__setup__/hooks/useIsolatedGit.js';

// A temp home, so the hashes these tests save to ~/.apify stay out of the developer's own.
useIsolatedGit('last-pushed-source-home');

const files = [
	{ name: 'src/main.js', format: 'TEXT' as const, content: 'console.log("hi")\n' },
	{ name: 'logo.png', format: 'BASE64' as const, content: Buffer.from([0, 1, 2, 255]).toString('base64') },
];

describe('hashSourceFiles', () => {
	const hash = hashSourceFiles(files);

	it('ignores order, folder entries, a missing format and whitespace around names and text', () => {
		expect(
			hashSourceFiles([
				{ name: 'src', folder: true },
				files[1],
				{ name: ' src/main.js', content: '\uFEFFconsole.log("hi")' } as never,
			]),
		).toBe(hash);
	});

	it('changes when a file is edited, renamed, added or removed', () => {
		expect(hashSourceFiles([{ ...files[0], content: 'console.log("bye")' }, files[1]])).not.toBe(hash);
		expect(hashSourceFiles([{ ...files[0], name: 'src/index.js' }, files[1]])).not.toBe(hash);
		expect(hashSourceFiles([...files, { name: 'README.md', format: 'TEXT', content: '' }])).not.toBe(hash);
		expect(hashSourceFiles([files[0]])).not.toBe(hash);
	});

	it('keeps file boundaries apart', () => {
		expect(
			hashSourceFiles([
				{ name: 'a', format: 'TEXT', content: 'bc' },
				{ name: 'd', format: 'TEXT', content: '' },
			]),
		).not.toBe(
			hashSourceFiles([
				{ name: 'a', format: 'TEXT', content: 'b' },
				{ name: 'cd', format: 'TEXT', content: '' },
			]),
		);
	});
});

describe('push hashes', () => {
	beforeEach(async () => rm(LAST_PUSHED_SOURCES_FILE_PATH(), { force: true }));

	it('keeps one hash per API, Actor and version, and forgets it when told to', () => {
		setLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.0', 'hash-a');
		setLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.1', 'hash-b');

		expect(getLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.0')).toBe('hash-a');
		expect(getLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.1')).toBe('hash-b');
		expect(getLastPushedSourceHash('http://localhost:3337/v2', 'actor1', '0.0')).toBeUndefined();

		setLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.0', undefined);

		expect(getLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.0')).toBeUndefined();
		expect(getLastPushedSourceHash('https://api.apify.com/v2', 'actor1', '0.1')).toBe('hash-b');
	});
});
