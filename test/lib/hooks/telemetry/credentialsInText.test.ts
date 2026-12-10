import { maskCredentials } from '../../../../src/lib/hooks/telemetry/credentialsInText.js';

describe('maskCredentials', () => {
	it.each([
		// The password in URL userinfo
		[
			'proxy http://auto:p4ssw0rd@proxy.apify.com:8000 times out',
			'proxy http://auto:***@proxy.apify.com:8000 times out',
		],
		['socks5://groups-RESIDENTIAL:abc@10.0.0.1:1080', 'socks5://groups-RESIDENTIAL:***@10.0.0.1:1080'],
		// A short flag joined to its value
		['apify login -t=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5 fails', 'apify login -t=*** fails'],
		['apify login -t Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5 fails', 'apify login -t *** fails'],
		// A value with characters outside the token alphabet
		['password=p@ssw0rd!Secret#2026 is rejected', 'password=*** is rejected'],
		['password: abc+def/ghi=Jk12 is rejected', 'password: *** is rejected'],
		['{"token":"abc+def/ghi=Jk12mn"}', '{"token":"***"}'],
		['Authorization: Bearer abc+def/ghi=Jk12mn==', 'Authorization: Bearer ***'],
		['Authorization: Bearer dGhpcy9pcy9hK3Rva2VuLzEyMzQ1Njc4OTA=', 'Authorization: Bearer ***'],
		['Authorization: Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5/tailTAIL1234 fails', 'Authorization: Bearer *** fails'],
		// Text glued to a bearer token, or a token shaped like a file path
		['Authorization: Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5(https://api.apify.com/v2/acts)', 'Authorization: Bearer ***)'],
		['Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5&redirect=https://x.com', 'Bearer ***'],
		['Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5|https://api.apify.com', 'Bearer ***'],
		['Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5@https://api.apify.com', 'Bearer ***'],
		['Bearer Qq1Ww2Ee3Rr4Tt5Yy6Uu7/tail.Abc1 too', 'Bearer *** too'],
		['Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5/x.y', 'Bearer ***'],
		['Bearer org:Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5', 'Bearer ***'],
		// A key after a URL in the same run of text
		[
			'{"proxyUrl":"http://proxy.apify.com:8000","password":"Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5"}',
			'{"proxyUrl":"http://proxy.apify.com:8000","password":"***"}',
		],
		[
			'{"url":"https://api.apify.com","token":"Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5"}',
			'{"url":"https://api.apify.com","token":"***"}',
		],
		['url=https://api.apify.com&token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5', 'url=https://api.apify.com&token=***'],
		['redirect=myapp://callback&access_token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5', 'redirect=myapp://callback&access_token=***'],
		[
			'curl "https://api.example.com/v1?callback=https://my.app&api_key=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5"',
			'curl "https://api.example.com/v1?callback=https://my.app&api_key=***"',
		],
		// A secret inside a URL that follows a credential word
		[
			'invalid token: https://api.apify.com/v2/acts?token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5 returned 401',
			'invalid token: https://api.apify.com/v2/acts?token=*** returned 401',
		],
		// A quoted value runs to its closing quote
		['{"password":"p@ss,w0rd!Secret#2026"}', '{"password":"***"}'],
		['{"password":"Zx9Kq2Lm8;Vb4Nc6Hd1Jf3Gs5"} is rejected', '{"password":"***"} is rejected'],
		['password: "Zx9Kq2Lm8,Vb4Nc6Hd1Jf3Gs5" is rejected', 'password: "***" is rejected'],
		["password: 'Zx9Kq2Lm8}Vb4Nc6Hd1Jf3Gs5' is rejected", "password: '***' is rejected"],
		['--token "Zx9Kq2Lm8&Vb4Nc6Hd1Jf3Gs5" fails', '--token "***" fails'],
		['apify login --token Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5', 'apify login --token ***'],
		['curl -H "Authorization: Bearer Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5"', 'curl -H "Authorization: Bearer ***"'],
		// The text after the secret is kept
		[
			'GET /v2/acts?token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5&status=SUCCEEDED&limit=5',
			'GET /v2/acts?token=***&status=SUCCEEDED&limit=5',
		],
		['{token:Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5}', '{token:***}'],
		['token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5, then it fails', 'token=***, then it fails'],
		['call(token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5); retry', 'call(token=***); retry'],
		['[token=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5]', '[token=***]'],
		// The host stays when the user is named like a credential
		['http://token:Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5@proxy.apify.com:8000', 'http://token:***@proxy.apify.com:8000'],
		// A password with `@` in it, and an empty user
		['http://auto:p@ssw0rd-tail@proxy.apify.com:8000 fails', 'http://auto:***@proxy.apify.com:8000 fails'],
		['redis://:s3cretPw@cache.internal:6379', 'redis://:***@cache.internal:6379'],
	])('masks %s', (text, expected) => {
		expect(maskCredentials(text)).toBe(expected);
		expect(maskCredentials(expected)).toBe(expected);
	});

	it.each([
		// No password in the URL
		'http://proxy.apify.com:8000/path fails',
		'http://user@proxy.apify.com:8000 fails',
		'https://api.apify.com:443/v2/acts?email=me@example.com',
		'https://example.com:8080/users/me@example.com',
		'http://auto:<password>@proxy.apify.com:8000 fails',
		'http://auto:$APIFY_PROXY_PASSWORD@proxy.apify.com:8000 fails',
		'ssh://git@github.com:22/path',
		'http://localhost:3000 and user:pass1@host',
		'https://api.apify.com:443/v2/acts sent to me@example.com',
		'http://auto:${PW}@proxy.apify.com:8000 fails',
		'http://token:<password>@proxy.apify.com:8000 fails',
		// A URL, a path, or a variable after a credential word
		'token: https://api.apify.com/v2/acts',
		'invalid token: https://api.apify.com/v2/acts/abc123 returned 401',
		'token: (https://api.apify.com/v2/acts/abc123)',
		'secret: src/lib/foo/Bar.ts',
		'Bearer authentication1 fails',
		'password: /Users/me/.apify/auth.json',
		'secret: C:\\Users\\me\\AppData\\secret1.txt not found',
		'APIFY_TOKEN: ${{secrets.APIFY_TOKEN_V2}}',
		'--build-arg NPM_TOKEN=$NPM_TOKEN_READONLY1',
		'docker build -t my-registry.io/actor:1.0.0 . fails',
		// `-t` needs a separator and has to be its own word
		'apify login -tZx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5 fails',
		'my-t=Zx9Kq2Lm8Vb4Nc6Hd1Jf3Gs5',
		'apify create my-actor -t=python-crawlee-beautifulsoup fails',
		// Code and placeholders next to a credential word
		'const token = process.env.APIFY_TOKEN',
		'const token = process.env.APIFY_TOKEN;',
		'new ApifyClient({ token: process.env.APIFY_TOKEN })',
		'new ApifyClient({token:process.env.APIFY_TOKEN})',
		'Authorization: `Bearer ${process.env.APIFY_TOKEN}`',
		'token=${process.env.APIFY_TOKEN}',
		'Invalid token ApifyApiError401',
		'export APIFY_TOKEN=YOUR_APIFY_TOKEN_HERE, then run apify push',
		'apify login --token <your-apify-token>',
	])('leaves %s unchanged', (text) => {
		expect(maskCredentials(text)).toBe(text);
	});
});
