# Changelog

All notable changes to this project will be documented in this file.

## [1.15.0](https://github.com/apify/apify-cli/releases/tag/v1.15.0) (2026-12-10)

### 🚀 Features

- **feedback:** Add apify feedback command ([#1645](https://github.com/apify/apify-cli/pull/1645)) ([f92a877](https://github.com/apify/apify-cli/commit/f92a877b2c8db06c96d7d3d938a28358c7c37676)) by [@patrikbraborec](https://github.com/patrikbraborec)

### 🐛 Bug Fixes

- **pull:** Reject Git metadata paths in pulled Actor files ([#1639](https://github.com/apify/apify-cli/pull/1639)) ([22f43fa](https://github.com/apify/apify-cli/commit/22f43faa62ab955d6481806ea07e7fc1bd753170)) by [@l2ysho](https://github.com/l2ysho)
- Read and write local Actor storage in the default folders by removing memory-storage ([#1673](https://github.com/apify/apify-cli/pull/1673)) ([d01bf3d](https://github.com/apify/apify-cli/commit/d01bf3d16033fccdb8d9923e465c993b6d711651)) by [@ligockym](https://github.com/ligockym), closes [#1668](https://github.com/apify/apify-cli/issues/1668)
- Write CLI state files atomically ([#1667](https://github.com/apify/apify-cli/pull/1667)) ([fb043a5](https://github.com/apify/apify-cli/commit/fb043a512efb947da3e338fe66b9e8e73d09800a)) by [@ligockym](https://github.com/ligockym)
- **push:** Keep Apify Console env vars when environmentVariables is empty ([#1595](https://github.com/apify/apify-cli/pull/1595)) ([3311c9b](https://github.com/apify/apify-cli/commit/3311c9b24c6b66fb0c43ac2a239865a148fe8e47)) by [@kuntal1461](https://github.com/kuntal1461), closes [#1566](https://github.com/apify/apify-cli/issues/1566)
- Keep SDK 4 layout when the store only holds the CLI-written INPUT ([#1677](https://github.com/apify/apify-cli/pull/1677)) ([78efdac](https://github.com/apify/apify-cli/commit/78efdac0b7fd7239c74d2645befe673c6c3e198e)) by [@ligockym](https://github.com/ligockym)


## [1.14.0](https://github.com/apify/apify-cli/releases/tag/v1.14.0) (2026-11-23)

### 🚀 Features

- Add local Actor runtime (`apify runtime`) ([#1496](https://github.com/apify/apify-cli/pull/1496)) ([3960110](https://github.com/apify/apify-cli/commit/3960110082933d331d39b937fad6ae39660d0496)) by [@Pijukatel](https://github.com/Pijukatel)

### 🐛 Bug Fixes

- **pull:** Validate the Git repository URL before clone ([#1606](https://github.com/apify/apify-cli/pull/1606)) ([53e5255](https://github.com/apify/apify-cli/commit/53e5255ae4d7419562a9cd0e821f685da14dfa5a)) by [@l2ysho](https://github.com/l2ysho)
- Stop running child processes through a shell ([#1611](https://github.com/apify/apify-cli/pull/1611)) ([923ddb0](https://github.com/apify/apify-cli/commit/923ddb02eb3d1fb5a1485e0bb49742e90b228cb4)) by [@janbuchar](https://github.com/janbuchar)
- **upgrade:** Run the bundled upgrade.ps1 instead of fetching it from master ([#1612](https://github.com/apify/apify-cli/pull/1612)) ([f51538f](https://github.com/apify/apify-cli/commit/f51538f59e77b961e6de2f08583ea77c8499c2b9)) by [@janbuchar](https://github.com/janbuchar)
- Align uppercase short flags in help output ([#1562](https://github.com/apify/apify-cli/pull/1562)) ([b17cd86](https://github.com/apify/apify-cli/commit/b17cd86822378897e1fff7fe9bddf85d3e91b6c7)) by [@l2ysho](https://github.com/l2ysho)


## [1.13.0](https://github.com/apify/apify-cli/releases/tag/v1.13.0) (2026-11-18)

### 🚀 Features

- Add apify server commands for Server Actors  ([#1522](https://github.com/apify/apify-cli/pull/1522)) ([1253156](https://github.com/apify/apify-cli/commit/125315652f3741f3bc26f7106170e8e4cee097d4)) by [@l2ysho](https://github.com/l2ysho), closes [#1553](https://github.com/apify/apify-cli/issues/1553)
- **create:** Suggest apify run --server for Server Actors ([#1598](https://github.com/apify/apify-cli/pull/1598)) ([d2fb49c](https://github.com/apify/apify-cli/commit/d2fb49ccb359b782ea04ed8d162cd7c1c01aee20)) by [@l2ysho](https://github.com/l2ysho), closes [#1590](https://github.com/apify/apify-cli/issues/1590)

### 🐛 Bug Fixes

- **actors pull:** Reject source file names that escape the target directory ([#1589](https://github.com/apify/apify-cli/pull/1589)) ([e1c5f59](https://github.com/apify/apify-cli/commit/e1c5f59c50dfeca5e6e16fd4e4e6b16441a8f7bc)) by [@l2ysho](https://github.com/l2ysho), closes [#1191](https://github.com/apify/apify-cli/issues/1191)


## [1.12.0](https://github.com/apify/apify-cli/releases/tag/v1.12.0) (2026-11-12)

### 🚀 Features

- Validate `actor.json` paths before `apify push` uploads anything ([#1503](https://github.com/apify/apify-cli/pull/1503)) ([3bff862](https://github.com/apify/apify-cli/commit/3bff862dab81fc7bc6ba6228191f7e74e729da27)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1500](https://github.com/apify/apify-cli/issues/1500)
- Let `apify push` select which Actors to push in a repository with several ([#1504](https://github.com/apify/apify-cli/pull/1504)) ([85405bf](https://github.com/apify/apify-cli/commit/85405bf9e6c62caa684ba6aceaca8dc2a46c33b9)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1499](https://github.com/apify/apify-cli/issues/1499)
- Push monorepo Actors by uploading the repository root with `actorPath` ([#1505](https://github.com/apify/apify-cli/pull/1505)) ([13d2577](https://github.com/apify/apify-cli/commit/13d25778d9cb86fde5d790a9b8b35b445fc43bb1)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1525](https://github.com/apify/apify-cli/issues/1525)

### 🐛 Bug Fixes

- Isolate detectAiAgent test from ambient environment ([#1421](https://github.com/apify/apify-cli/pull/1421)) ([7e944ac](https://github.com/apify/apify-cli/commit/7e944aca9b7069c32b23ed617b23adcbbab580da)) by [@l2ysho](https://github.com/l2ysho)
- Leave out every gitignored file when apify push collects files ([#1537](https://github.com/apify/apify-cli/pull/1537)) ([1668bd5](https://github.com/apify/apify-cli/commit/1668bd534c86b1be06c8491d356c2428bc244aa2)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1536](https://github.com/apify/apify-cli/issues/1536)
- Zip symlinked files as their content and finish writing the zip before upload ([#1549](https://github.com/apify/apify-cli/pull/1549)) ([cd0dad4](https://github.com/apify/apify-cli/commit/cd0dad49de1870ae9bb174606c2bf16049a1fb59)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1548](https://github.com/apify/apify-cli/issues/1548)
- Settle the job log stream promise when the connection drops ([#1561](https://github.com/apify/apify-cli/pull/1561)) ([3f4a024](https://github.com/apify/apify-cli/commit/3f4a024c568c59b3f6c2a70a4618dacdf43c15d5)) by [@l2ysho](https://github.com/l2ysho)
- Make the Actor context fallback error generic and actionable ([#1563](https://github.com/apify/apify-cli/pull/1563)) ([9d3eee5](https://github.com/apify/apify-cli/commit/9d3eee55be8b2e79feddbe5404216dcdb4449202)) by [@l2ysho](https://github.com/l2ysho)
- Leave out .git at any depth when apify push collects files ([#1551](https://github.com/apify/apify-cli/pull/1551)) ([d72a751](https://github.com/apify/apify-cli/commit/d72a7510b204ca5ba7358b8a4be548de1af51f45)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1550](https://github.com/apify/apify-cli/issues/1550)
- Say personal token instead of long-lived in `apify mcp install` ([#1583](https://github.com/apify/apify-cli/pull/1583)) ([be03664](https://github.com/apify/apify-cli/commit/be03664bbcac00816a509fb5ef00f4e40e829b4f)) by [@l2ysho](https://github.com/l2ysho)

### ⚡ Performance

- Lazy-load actor-memory-expression ([#1541](https://github.com/apify/apify-cli/pull/1541)) ([9190b28](https://github.com/apify/apify-cli/commit/9190b28a2d0ec52dcda6a4560bf9dd680056d476)) by [@JuanGalilea](https://github.com/JuanGalilea)


## [1.11.0](https://github.com/apify/apify-cli/releases/tag/v1.11.0) (2026-10-29)

### 🚀 Features

- Require Node.js 22 or newer ([#1403](https://github.com/apify/apify-cli/pull/1403)) ([f26ca62](https://github.com/apify/apify-cli/commit/f26ca62569253eb62c39c011a00a8e9e7d95a705)) by [@l2ysho](https://github.com/l2ysho)
- Add --apply-env-vars-to-build flag to push (#734) ([#1345](https://github.com/apify/apify-cli/pull/1345)) ([216cc15](https://github.com/apify/apify-cli/commit/216cc155ecbcabcc750b124a9f56ff8a9f3fd930)) by [@MatousMarik](https://github.com/MatousMarik)
- Read applyEnvVarsToBuild from actor.json in push (#734) ([#1346](https://github.com/apify/apify-cli/pull/1346)) ([4e9f83d](https://github.com/apify/apify-cli/commit/4e9f83de3a13d00f36ecc8c9821f60a73261d1bf)) by [@MatousMarik](https://github.com/MatousMarik), closes [#734](https://github.com/apify/apify-cli/issues/734)
- One token resolution order across every command ([#1431](https://github.com/apify/apify-cli/pull/1431)) ([c01872b](https://github.com/apify/apify-cli/commit/c01872bdc3fa684197aadb4ff7035599d7498fcd)) by [@l2ysho](https://github.com/l2ysho), closes [#720](https://github.com/apify/apify-cli/issues/720), [#1418](https://github.com/apify/apify-cli/issues/1418)
- Auth.json v2 with profiles keyed by user ID ([#1434](https://github.com/apify/apify-cli/pull/1434)) ([56475cc](https://github.com/apify/apify-cli/commit/56475ccf0258a096e1742d06a9f6c16c65c4793c)) by [@l2ysho](https://github.com/l2ysho), closes [#1383](https://github.com/apify/apify-cli/issues/1383), [#1419](https://github.com/apify/apify-cli/issues/1419)
- Key secrets by user ID on both backends ([#1450](https://github.com/apify/apify-cli/pull/1450)) ([3cfddd5](https://github.com/apify/apify-cli/commit/3cfddd52e0db4f1fe5f7ea06b2ad4a78fba1e98e)) by [@l2ysho](https://github.com/l2ysho), closes [#1383](https://github.com/apify/apify-cli/issues/1383), [#1420](https://github.com/apify/apify-cli/issues/1420)
- Make token login additive across accounts ([#1458](https://github.com/apify/apify-cli/pull/1458)) ([4708c1c](https://github.com/apify/apify-cli/commit/4708c1cac78e327003287e11f74461b75a915252)) by [@l2ysho](https://github.com/l2ysho), closes [#1297](https://github.com/apify/apify-cli/issues/1297), [#1386](https://github.com/apify/apify-cli/issues/1386)
- Add --profile, auth switch, auth list and per-account logout ([#1459](https://github.com/apify/apify-cli/pull/1459)) ([22812c6](https://github.com/apify/apify-cli/commit/22812c6e276b6bc830fb85682c9fac5ee7cfddd3)) by [@l2ysho](https://github.com/l2ysho), closes [#1297](https://github.com/apify/apify-cli/issues/1297), [#1384](https://github.com/apify/apify-cli/issues/1384)
- Log in through OAuth 2.0 device code by default ([#1402](https://github.com/apify/apify-cli/pull/1402)) ([75603a8](https://github.com/apify/apify-cli/commit/75603a8e7d1241958e39ce432ffbaa3569a49fc8)) by [@vladfrangu](https://github.com/vladfrangu), closes [#1385](https://github.com/apify/apify-cli/issues/1385)
- Detect `dockerContextDir` in `apify push` and refuse monorepo Actors before any write ([#1502](https://github.com/apify/apify-cli/pull/1502)) ([bd0f69d](https://github.com/apify/apify-cli/commit/bd0f69d5bfeaa274a0e4b1689ab3574c80835d18)) by [@DaveHanns](https://github.com/DaveHanns), closes [#1524](https://github.com/apify/apify-cli/issues/1524)
- Warn before `apify mcp install` embeds an expiring OAuth token ([#1529](https://github.com/apify/apify-cli/pull/1529)) ([556263b](https://github.com/apify/apify-cli/commit/556263bf9775ba3b3253e4ca791f6caf7d701d21)) by [@l2ysho](https://github.com/l2ysho)

### 🐛 Bug Fixes

- **run:** Purge local stores from the correct directory ([#1404](https://github.com/apify/apify-cli/pull/1404)) ([d292f92](https://github.com/apify/apify-cli/commit/d292f92f76e4f523e8ccabd3308d2f5f54eaf1a5)) by [@l2ysho](https://github.com/l2ysho)
- Restore retry backoff when removing files ([#1394](https://github.com/apify/apify-cli/pull/1394)) ([7c97865](https://github.com/apify/apify-cli/commit/7c978655b2ab38f1265364bc830501a96ab15abe)) by [@roli-lpci](https://github.com/roli-lpci), closes [#1319](https://github.com/apify/apify-cli/issues/1319)
- **kvs:** Write record metadata sidecars for input files ([#1416](https://github.com/apify/apify-cli/pull/1416)) ([e9fb806](https://github.com/apify/apify-cli/commit/e9fb8068064acd1565afe1b5c41b84797ecbb3d8)) by [@janbuchar](https://github.com/janbuchar)
- **create:** Make the local-only source option say nothing is uploaded ([#1397](https://github.com/apify/apify-cli/pull/1397)) ([44ea854](https://github.com/apify/apify-cli/commit/44ea85470dc21df5481ee1978310b7721bde7406)) by [@l2ysho](https://github.com/l2ysho), closes [#1396](https://github.com/apify/apify-cli/issues/1396)
- **deps:** Align devEngines pnpm with packageManager to 11.11.0 ([#1412](https://github.com/apify/apify-cli/pull/1412)) ([05669c4](https://github.com/apify/apify-cli/commit/05669c4458e35762ba78c2a7ed2f895a6f01c85f)) by [@l2ysho](https://github.com/l2ysho)
- **actors ls:** Do not crash when an Actor record has no stats ([#1435](https://github.com/apify/apify-cli/pull/1435)) ([af22f50](https://github.com/apify/apify-cli/commit/af22f5009dd7ccf2a87d1e009f009785099a4256)) by [@l2ysho](https://github.com/l2ysho)
- Include $schema line in actor.json generated by `apify init` ([#1507](https://github.com/apify/apify-cli/pull/1507)) ([a97643d](https://github.com/apify/apify-cli/commit/a97643da127b1c7c87018a08681d3c3b7c7d6d7a)) by [@janbuchar](https://github.com/janbuchar)
- **actors info:** Follow the Actor&#x27;s default build for --input and --readme ([#1473](https://github.com/apify/apify-cli/pull/1473)) ([6cb3b29](https://github.com/apify/apify-cli/commit/6cb3b29e5402a53fdfd7b027aef903109bfd5443)) by [@l2ysho](https://github.com/l2ysho), closes [#1454](https://github.com/apify/apify-cli/issues/1454)
- **init:** Stop the name prompt looping when stdin is not a TTY ([#1479](https://github.com/apify/apify-cli/pull/1479)) ([23d6b54](https://github.com/apify/apify-cli/commit/23d6b543fd68c566fe0e7be57a084adcfedbbe4e)) by [@l2ysho](https://github.com/l2ysho)
- Report the real Actor name length limit ([#1484](https://github.com/apify/apify-cli/pull/1484)) ([9f312ec](https://github.com/apify/apify-cli/commit/9f312ece9dcf6db6909dc5f1dcd005ee5b4543bc)) by [@l2ysho](https://github.com/l2ysho)
- Stop `apify upgrade` reporting success after a failed binary write ([#1462](https://github.com/apify/apify-cli/pull/1462)) ([84e7fb0](https://github.com/apify/apify-cli/commit/84e7fb026d2e770135104754af1d09201eaa6455)) by [@l2ysho](https://github.com/l2ysho), closes [#1460](https://github.com/apify/apify-cli/issues/1460)
- Send --timeout 0 (no timeout) to the API in call, actors start and task run ([#1491](https://github.com/apify/apify-cli/pull/1491)) ([6a54259](https://github.com/apify/apify-cli/commit/6a5425998e7150344e07647a412328481ab83103)) by [@Pijukatel](https://github.com/Pijukatel)
- **cli:** Read stdin lazily so open pipes don&#x27;t hang the CLI ([#1330](https://github.com/apify/apify-cli/pull/1330)) ([b908820](https://github.com/apify/apify-cli/commit/b908820384318ef2eeda63f597213a22bf16ef5e)) by [@l2ysho](https://github.com/l2ysho), closes [#1206](https://github.com/apify/apify-cli/issues/1206)


## [1.10.0](https://github.com/apify/apify-cli/releases/tag/v1.10.0) (2026-09-02)

### 🚀 Features

- Re-prompt for a repository name when the provider rejects it ([#1373](https://github.com/apify/apify-cli/pull/1373)) ([e8b9d9b](https://github.com/apify/apify-cli/commit/e8b9d9b52dcced3bc4213c8a613dbbd80cfec6d1)) by [@l2ysho](https://github.com/l2ysho), closes [#1372](https://github.com/apify/apify-cli/issues/1372)
- Add GitLab and Bitbucket to `--source` ([#1356](https://github.com/apify/apify-cli/pull/1356)) ([fec0ea8](https://github.com/apify/apify-cli/commit/fec0ea89a92beac54d1eb7ba0df5c2fcbc5d47c2)) by [@l2ysho](https://github.com/l2ysho)
- Ask before `apify push` drops a Git source ([#1378](https://github.com/apify/apify-cli/pull/1378)) ([6667817](https://github.com/apify/apify-cli/commit/6667817c2cd42417f8349b269423ca838cd35390)) by [@l2ysho](https://github.com/l2ysho), closes [#1142](https://github.com/apify/apify-cli/issues/1142)
- Turn on automatic builds for a Git-sourced Actor ([#1377](https://github.com/apify/apify-cli/pull/1377)) ([5bb642e](https://github.com/apify/apify-cli/commit/5bb642ecd1028314f1958608487272848b1ffcd1)) by [@l2ysho](https://github.com/l2ysho), closes [#1355](https://github.com/apify/apify-cli/issues/1355)

### 🐛 Bug Fixes

- Connect the right Apify account in `apify create --source github` ([#1371](https://github.com/apify/apify-cli/pull/1371)) ([87dd140](https://github.com/apify/apify-cli/commit/87dd140f1666c78d548008b14c9bf349d3be5281)) by [@l2ysho](https://github.com/l2ysho), closes [#1370](https://github.com/apify/apify-cli/issues/1370)


## [1.9.0](https://github.com/apify/apify-cli/releases/tag/v1.9.0) (2026-08-27)

### 🚀 Features

- **install:** Single-bundle install&#x2F;upgrade scripts ([#1219](https://github.com/apify/apify-cli/pull/1219)) ([bb346ec](https://github.com/apify/apify-cli/commit/bb346ec0a538d4494ab39503d25685bd3a179f36)) by [@vladfrangu](https://github.com/vladfrangu)
- Add task publish and unpublish commands ([#1317](https://github.com/apify/apify-cli/pull/1317)) ([b5bbc08](https://github.com/apify/apify-cli/commit/b5bbc08407cea88d88aeeed728a89bef7810dbb4)) by [@Janjiran](https://github.com/Janjiran)
- **create:** Machine-readable --json output and hidden --origin flag ([#1280](https://github.com/apify/apify-cli/pull/1280)) ([1255d2f](https://github.com/apify/apify-cli/commit/1255d2f5fb3dc07127b7894f995e55925bf34f20)) by [@l2ysho](https://github.com/l2ysho), closes [#1238](https://github.com/apify/apify-cli/issues/1238)
- Warn rental Actor publishers about the rental model sunset ([#1347](https://github.com/apify/apify-cli/pull/1347)) ([ffc6605](https://github.com/apify/apify-cli/commit/ffc66050cc4fb4740d16c53059b51b89ac96149d)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1344](https://github.com/apify/apify-cli/issues/1344)
- Add `--source github` to create Git-sourced Actors ([#1348](https://github.com/apify/apify-cli/pull/1348)) ([4502c46](https://github.com/apify/apify-cli/commit/4502c468ecfe8d4e0282b28150291cf056792888)) by [@l2ysho](https://github.com/l2ysho), closes [#1237](https://github.com/apify/apify-cli/issues/1237)

### 🐛 Bug Fixes

- Validate actors search choice flags ([#1332](https://github.com/apify/apify-cli/pull/1332)) ([0e25909](https://github.com/apify/apify-cli/commit/0e25909488e495000a6a860fc96a48fc09f63fe2)) by [@kuntal1461](https://github.com/kuntal1461), closes [#1322](https://github.com/apify/apify-cli/issues/1322)
- Allow tilde in inline JSON input ([#1331](https://github.com/apify/apify-cli/pull/1331)) ([99f3cc1](https://github.com/apify/apify-cli/commit/99f3cc18f1cfa8d6ff22f91f6f3bb917cbdf3e4b)) by [@kuntal1461](https://github.com/kuntal1461), closes [#1281](https://github.com/apify/apify-cli/issues/1281)


## [1.8.0](https://github.com/apify/apify-cli/releases/tag/v1.8.0) (2026-08-11)

### 🚀 Features

- **cli:** Display actor usage stats in actors info command ([#1243](https://github.com/apify/apify-cli/pull/1243)) ([4d13d89](https://github.com/apify/apify-cli/commit/4d13d89f40ae4b87459fb9e134b6c7529a2e3f7b)) by [@MQ37](https://github.com/MQ37)
- Add `APIFY_CONSOLE_URL` env variable for local actor runtime ([#1276](https://github.com/apify/apify-cli/pull/1276)) ([79ad1a0](https://github.com/apify/apify-cli/commit/79ad1a0dd4631ca404462601ffea916eac204352)) by [@Pijukatel](https://github.com/Pijukatel)
- Support uv-managed Python Actors in apify create ([#1274](https://github.com/apify/apify-cli/pull/1274)) ([6deabe6](https://github.com/apify/apify-cli/commit/6deabe6ac91da6269136bd00fe6970062a5d9e6d)) by [@vdusek](https://github.com/vdusek)
- Surface `apify help --skill` in the main help menu ([#1302](https://github.com/apify/apify-cli/pull/1302)) ([d9d3807](https://github.com/apify/apify-cli/commit/d9d3807dd1e4ca30e527418acc93454eb867c975)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1301](https://github.com/apify/apify-cli/issues/1301)
- Reduce npm install size (69.4 → 57.9 MB) and report install size on releases ([#1304](https://github.com/apify/apify-cli/pull/1304)) ([5368bc7](https://github.com/apify/apify-cli/commit/5368bc7a034f8df6475dd0742fb84cdd00345f69)) by [@jancurn](https://github.com/jancurn), closes [#1306](https://github.com/apify/apify-cli/issues/1306)
- **create:** Guided wizard with use-case and language filters ([#1278](https://github.com/apify/apify-cli/pull/1278)) ([84647b9](https://github.com/apify/apify-cli/commit/84647b9022d1838232d050bad626e0b25db2bfa7)) by [@l2ysho](https://github.com/l2ysho), closes [#1236](https://github.com/apify/apify-cli/issues/1236)
- Single apify-cli bundle + native Windows ARM64 (supersedes #1057) ([#1169](https://github.com/apify/apify-cli/pull/1169)) ([aab5d58](https://github.com/apify/apify-cli/commit/aab5d584ceb2cf7f4568f3dcbfc47e2ade5adc18)) by [@vladfrangu](https://github.com/vladfrangu), closes [#1221](https://github.com/apify/apify-cli/issues/1221)

### 🐛 Bug Fixes

- **cli:** Exit cleanly when stdin is an open pipe that never closes ([#1294](https://github.com/apify/apify-cli/pull/1294)) ([8a3ef6b](https://github.com/apify/apify-cli/commit/8a3ef6b7ef36e198f5306ccb5902a12d8542a443)) by [@artogahr](https://github.com/artogahr)


## [1.7.1](https://github.com/apify/apify-cli/releases/tag/v1.7.1) (2026-07-09)

### 🐛 Bug Fixes

- **create:** Fail with actionable error when template download is not a zip  ([#1272](https://github.com/apify/apify-cli/pull/1272)) ([ea3223e](https://github.com/apify/apify-cli/commit/ea3223ecbc3ab6c8c62e92f30a059054b5fabf98)) by [@l2ysho](https://github.com/l2ysho), closes [#1271](https://github.com/apify/apify-cli/issues/1271)


## [1.7.0](https://github.com/apify/apify-cli/releases/tag/v1.7.0) (2026-07-02)

### 🚀 Features

- **auth:** Use os keyring for secure credential storage ([#1148](https://github.com/apify/apify-cli/pull/1148)) ([bbfea42](https://github.com/apify/apify-cli/commit/bbfea4286345aa5f15429d20d9d52013e7adc637)) by [@l2ysho](https://github.com/l2ysho), closes [#1115](https://github.com/apify/apify-cli/issues/1115)
- **mcp:** Add &#x27;apify mcp install &lt;client&gt;&#x27; command ([#1145](https://github.com/apify/apify-cli/pull/1145)) ([f7bcd58](https://github.com/apify/apify-cli/commit/f7bcd585c474be1cff6578802939adceced33c15)) by [@MQ37](https://github.com/MQ37)
- **push:** Add final status block and structured JSON output ([#1199](https://github.com/apify/apify-cli/pull/1199)) ([71560dd](https://github.com/apify/apify-cli/commit/71560dd8aa8de6bbb5e0c2db7a6b9e9d48abd4b8)) by [@l2ysho](https://github.com/l2ysho), closes [#1136](https://github.com/apify/apify-cli/issues/1136)
- **cli:** Add wait commands and enhance agentic output for builds and runs ([#1168](https://github.com/apify/apify-cli/pull/1168)) ([d3c3e5b](https://github.com/apify/apify-cli/commit/d3c3e5b16a29029acdbb3252622a56a587cf8829)) by [@l2ysho](https://github.com/l2ysho), closes [#1140](https://github.com/apify/apify-cli/issues/1140)
- **call:** Emit explicit final run status and JSON output (#1139) ([#1198](https://github.com/apify/apify-cli/pull/1198)) ([ce8c287](https://github.com/apify/apify-cli/commit/ce8c287c862d03b42e8fe3be77fca65aa03f438d)) by [@l2ysho](https://github.com/l2ysho), closes [#1139](https://github.com/apify/apify-cli/issues/1139)
- **auth:** Use OS keyring in bundle distributions ([#1197](https://github.com/apify/apify-cli/pull/1197)) ([7f4e4ae](https://github.com/apify/apify-cli/commit/7f4e4aec787053f06ed454303a2456915a33eace)) by [@l2ysho](https://github.com/l2ysho), closes [#1170](https://github.com/apify/apify-cli/issues/1170)

### 🐛 Bug Fixes

- **run:** Propagate the Actor&#x27;s non-zero exit code ([#1195](https://github.com/apify/apify-cli/pull/1195)) ([ca1c009](https://github.com/apify/apify-cli/commit/ca1c00987995a7495eb4f8c4bb74c6c010ec7ee9)) by [@l2ysho](https://github.com/l2ysho), closes [#1180](https://github.com/apify/apify-cli/issues/1180), [#1190](https://github.com/apify/apify-cli/issues/1190)
- **changelog:** Don&#x27;t write unreleased preview on pre-release ([#1231](https://github.com/apify/apify-cli/pull/1231)) ([bb5b454](https://github.com/apify/apify-cli/commit/bb5b454eb550cde0a59b6996e3f2a112bca03f1d)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1230](https://github.com/apify/apify-cli/issues/1230)


## [1.6.2](https://github.com/apify/apify-cli/releases/tag/v1.6.2) (2026-06-03)

### 🚀 Features

- **api:** Add search, describe, and intelligent suggestions ([#1128](https://github.com/apify/apify-cli/pull/1128)) ([216ede4](https://github.com/apify/apify-cli/commit/216ede40073b4715b1d6576e40870443ec0921bc)) by [@l2ysho](https://github.com/l2ysho), closes [#1094](https://github.com/apify/apify-cli/issues/1094)
- Surface approval URL when calling unapproved Actor ([#1111](https://github.com/apify/apify-cli/pull/1111)) ([53dc481](https://github.com/apify/apify-cli/commit/53dc481aa3a5023eada87dc7bde28704749194bd)) by [@raethlo](https://github.com/raethlo)
- Enrich cli_command_push telemetry with actorId and wasCreated ([#1152](https://github.com/apify/apify-cli/pull/1152)) ([a3931bf](https://github.com/apify/apify-cli/commit/a3931bf6fa840bff115955dddbccb9a949233c70)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1151](https://github.com/apify/apify-cli/issues/1151)

### 🐛 Bug Fixes

- Drop only-allow preinstall, enforce pnpm via devEngines ([#1129](https://github.com/apify/apify-cli/pull/1129)) ([19f0c2d](https://github.com/apify/apify-cli/commit/19f0c2d09d8c43b39187104bfea37f89d2b1f2f6)) by [@B4nan](https://github.com/B4nan)
- Send unified CLI telemetry events ([#1133](https://github.com/apify/apify-cli/pull/1133)) ([985bb18](https://github.com/apify/apify-cli/commit/985bb1852e83adb92e70e8274d50b25c5bacb533)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1132](https://github.com/apify/apify-cli/issues/1132)
- **actors info:** Handle tiered pay-per-event pricing ([#1173](https://github.com/apify/apify-cli/pull/1173)) ([8a2a064](https://github.com/apify/apify-cli/commit/8a2a06489e68ff0c8cbce59d48474196512f7448)) by [@l2ysho](https://github.com/l2ysho), closes [#1171](https://github.com/apify/apify-cli/issues/1171)
- **push:** Prevent hang and tag race in apify push (#1131) ([#1134](https://github.com/apify/apify-cli/pull/1134)) ([c68e963](https://github.com/apify/apify-cli/commit/c68e963dd6bf1bad716818cd1c08f121a5907098)) by [@l2ysho](https://github.com/l2ysho), closes [#1131](https://github.com/apify/apify-cli/issues/1131)



## [1.6.1](https://github.com/apify/apify-cli/releases/tag/v1.6.1) (2026-05-06)

### 🐛 Bug Fixes

- Remove preinstall script from the published package, fixing `npm install` for consumers ([#1125](https://github.com/apify/apify-cli/pull/1125)) ([4b569eb](https://github.com/apify/apify-cli/commit/4b569ebe1667eb47b3f440897e836b931ad54545)) by [@l2ysho](https://github.com/l2ysho)

## [1.6.0](https://github.com/apify/apify-cli/releases/tag/v1.6.0) (2026-05-05)

### 🚀 Features

- **generate-schema-types:** Change default output path to src&#x2F;**generated**&#x2F;actor&#x2F; ([#1104](https://github.com/apify/apify-cli/pull/1104)) ([9b44152](https://github.com/apify/apify-cli/commit/9b441522eae7c23ff0744e1a903b87664c66f36e)) by [@vladfrangu](https://github.com/vladfrangu)
- Forward user signals to builds&#x2F;runs ([#1088](https://github.com/apify/apify-cli/pull/1088)) ([ef4d375](https://github.com/apify/apify-cli/commit/ef4d3755ad725d8ac17b2dbee346391d0f8f547d)) by [@vladfrangu](https://github.com/vladfrangu), closes [#631](https://github.com/apify/apify-cli/issues/631), [#885](https://github.com/apify/apify-cli/issues/885)
- Support directory path as argument in `generate-schema-types` command ([#1069](https://github.com/apify/apify-cli/pull/1069)) ([a08b242](https://github.com/apify/apify-cli/commit/a08b242101ab82c13bf01162cf586e34169ebd40)) by [@l2ysho](https://github.com/l2ysho), closes [#1033](https://github.com/apify/apify-cli/issues/1033)
- Send CI origin and GitHub Actions run URL on API requests ([#1110](https://github.com/apify/apify-cli/pull/1110)) ([f274ea9](https://github.com/apify/apify-cli/commit/f274ea9b701fdb2df696efb4e2e8c591506804ca)) by [@lhotanok](https://github.com/lhotanok)

### 🐛 Bug Fixes

- Validate all schemas in actor.json ([#1071](https://github.com/apify/apify-cli/pull/1071)) ([313feae](https://github.com/apify/apify-cli/commit/313feaeeca40e7ce4705f85d5441f8dac8eb7e93)) by [@l2ysho](https://github.com/l2ysho), closes [#1036](https://github.com/apify/apify-cli/issues/1036)
- Prevent modifying local input.json file ([#1042](https://github.com/apify/apify-cli/pull/1042)) ([9a042f9](https://github.com/apify/apify-cli/commit/9a042f9cb42c399ba254526d08f37a85b4f7c5e4)) by [@l2ysho](https://github.com/l2ysho), closes [#960](https://github.com/apify/apify-cli/issues/960), [#1035](https://github.com/apify/apify-cli/issues/1035)
- Add release notes to pre-release GitHub releases and enable changelogFromRoot ([#1119](https://github.com/apify/apify-cli/pull/1119)) ([8e737ac](https://github.com/apify/apify-cli/commit/8e737ac03a5a0ca1c23e8f22e31aa41f04ac3981)) by [@l2ysho](https://github.com/l2ysho), closes [#1108](https://github.com/apify/apify-cli/issues/1108)

## [1.5.0](https://github.com/apify/apify-cli/releases/tag/v1.5.0) (2026-04-27)

### 🚀 Features

- Add execution context to telemetry events ([#1074](https://github.com/apify/apify-cli/pull/1074)) ([9288ff8](https://github.com/apify/apify-cli/commit/9288ff886864acd78b5e06b5ff13096774bd81f6)) by [@patrikbraborec](https://github.com/patrikbraborec)
- Improve --help output for AI agents and humans ([#1080](https://github.com/apify/apify-cli/pull/1080)) ([e9be7ee](https://github.com/apify/apify-cli/commit/e9be7eee232fe4627ee252dc48dc01f2413fbccf)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1060](https://github.com/apify/apify-cli/issues/1060)
- Add `apify api` subcommand for direct API access ([#1076](https://github.com/apify/apify-cli/pull/1076)) ([da15ae7](https://github.com/apify/apify-cli/commit/da15ae7bb48c353d1b62928b666fd634ee5c2832)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1075](https://github.com/apify/apify-cli/issues/1075)
- Add --yes flag to commands that prompt users ([#1105](https://github.com/apify/apify-cli/pull/1105)) ([3446b68](https://github.com/apify/apify-cli/commit/3446b688d550e95952c07360f8b5d30894fa83f9)) by [@l2ysho](https://github.com/l2ysho)
- Add --user-agent flag for caller-identified telemetry ([#1102](https://github.com/apify/apify-cli/pull/1102)) ([5d1fe06](https://github.com/apify/apify-cli/commit/5d1fe06771a5a60d68c6487de092c4f5bdcb5ef2)) by [@patrikbraborec](https://github.com/patrikbraborec), closes [#1100](https://github.com/apify/apify-cli/issues/1100)

## [1.4.1](https://github.com/apify/apify-cli/releases/tag/v1.4.1) (2026-04-02)

### 🐛 Bug Fixes

- Correct upgrade script URL for Windows ([#1055](https://github.com/apify/apify-cli/pull/1055)) ([0c5d1ec](https://github.com/apify/apify-cli/commit/0c5d1ec18be2711ed51cd90cc743ef869eb79465)) by [@vladfrangu](https://github.com/vladfrangu)

## [1.4.0](https://github.com/apify/apify-cli/releases/tag/v1.4.0) (2026-03-26)

### 🚀 Features

- Add `.actorignore` support ([#1038](https://github.com/apify/apify-cli/pull/1038)) ([cb77da8](https://github.com/apify/apify-cli/commit/cb77da8c012ab4c234a207e7d26858647ba0370b)) by [@l2ysho](https://github.com/l2ysho), closes [#706](https://github.com/apify/apify-cli/issues/706), [#982](https://github.com/apify/apify-cli/issues/982)
- Add `actors search` command to search Apify Store ([#1047](https://github.com/apify/apify-cli/pull/1047)) ([ada9674](https://github.com/apify/apify-cli/commit/ada967424619ed2c1f597bb80153d0b1c77ec009)) by [@patrikbraborec](https://github.com/patrikbraborec)

### 🐛 Bug Fixes

- Throw an error on missing secrets ([#1039](https://github.com/apify/apify-cli/pull/1039)) ([2ac7e3c](https://github.com/apify/apify-cli/commit/2ac7e3ca32d0fe35bfb6be9c2d38513518b16e61)) by [@janbuchar](https://github.com/janbuchar), closes [#921](https://github.com/apify/apify-cli/issues/921)
- **generate-schema-types:** Mark properties with defaults as always present in generated types ([#1048](https://github.com/apify/apify-cli/pull/1048)) ([0af4974](https://github.com/apify/apify-cli/commit/0af497418e32425b9d9235898f6447c553f4e810)) by [@JuanGalilea](https://github.com/JuanGalilea)

## [1.3.0](https://github.com/apify/apify-cli/releases/tag/v1.3.0) (2026-03-11)

### 🚀 Features

- Add `--dockerfile` flag to `apify init` ([#989](https://github.com/apify/apify-cli/pull/989)) ([3f2104e](https://github.com/apify/apify-cli/commit/3f2104ef3321728cca07c53b853f668e31c66648)) by [@janbuchar](https://github.com/janbuchar), closes [#76](https://github.com/apify/apify-cli/issues/76)
- Add secrets:ls command to list all secrets ([#990](https://github.com/apify/apify-cli/pull/990)) ([8256cf5](https://github.com/apify/apify-cli/commit/8256cf55995060c8ff845dede46fb1943c9ec179)) by [@janbuchar](https://github.com/janbuchar), closes [#80](https://github.com/apify/apify-cli/issues/80)
- **actors:** Propagates title&#x2F;description ([#992](https://github.com/apify/apify-cli/pull/992)) ([7285aec](https://github.com/apify/apify-cli/commit/7285aec39a1ecdcf6e21999ddf2195c427335da9)) by [@l2ysho](https://github.com/l2ysho), closes [#723](https://github.com/apify/apify-cli/issues/723)
- **auth:** Introduces auth commands ([#1002](https://github.com/apify/apify-cli/pull/1002)) ([f3e1460](https://github.com/apify/apify-cli/commit/f3e146065f489d0b0c85ff5356a9f070c1a279ab)) by [@l2ysho](https://github.com/l2ysho), closes [#898](https://github.com/apify/apify-cli/issues/898)
- **builds:** Adds build tag commands ([#1004](https://github.com/apify/apify-cli/pull/1004)) ([082f981](https://github.com/apify/apify-cli/commit/082f981a9161c745bbcfa5c89303ba381bff226c)) by [@l2ysho](https://github.com/l2ysho), closes [#997](https://github.com/apify/apify-cli/issues/997)
- **actors:** Enables standby mode via actor.json ([#991](https://github.com/apify/apify-cli/pull/991)) ([519aa43](https://github.com/apify/apify-cli/commit/519aa4327d92117d398fa47b819653012526ebdf)) by [@l2ysho](https://github.com/l2ysho), closes [#913](https://github.com/apify/apify-cli/issues/913)
- Add `--json` flag support to `apify push` ([#1025](https://github.com/apify/apify-cli/pull/1025)) ([baf39bb](https://github.com/apify/apify-cli/commit/baf39bb806ec8a552a1c34784d7bf1f0c76fcda4)) by [@Copilot](https://github.com/Copilot), closes [#1024](https://github.com/apify/apify-cli/issues/1024)
- **actor:** Adds actor types generation ([#1000](https://github.com/apify/apify-cli/pull/1000)) ([ed11261](https://github.com/apify/apify-cli/commit/ed11261f8cfdc1f7ca30d056c7da8411d4258b45)) by [@l2ysho](https://github.com/l2ysho), closes [#993](https://github.com/apify/apify-cli/issues/993)

### 🐛 Bug Fixes

- Improve Python project detection and entrypoint resolution ([#1010](https://github.com/apify/apify-cli/pull/1010)) ([f0704d3](https://github.com/apify/apify-cli/commit/f0704d3767c8e4cab883e3ba5d678f951a3fa378)) by [@vdusek](https://github.com/vdusek)
- Set correct exit code on incorect `apify secrets` usage ([#1021](https://github.com/apify/apify-cli/pull/1021)) ([083c909](https://github.com/apify/apify-cli/commit/083c909990185ca48e88be77dce12ac5a627cf37)) by [@janbuchar](https://github.com/janbuchar), closes [#953](https://github.com/apify/apify-cli/issues/953)
- Enable standby mode on actors during push when usesStandbyMode is set ([#1016](https://github.com/apify/apify-cli/pull/1016)) ([fca7c58](https://github.com/apify/apify-cli/commit/fca7c58ce4659e659e0dc7984467ff43ce8f0949)) by [@MQ37](https://github.com/MQ37)
- Install script TTY handling on Unix ([#1032](https://github.com/apify/apify-cli/pull/1032)) ([f149310](https://github.com/apify/apify-cli/commit/f14931001b4eaf708185e8106bec5e902ad8fd65)) by [@vladfrangu](https://github.com/vladfrangu), closes [#1027](https://github.com/apify/apify-cli/issues/1027)

### ⚡ Performance

- Speed up creating archives when pusing big codebases ([#1011](https://github.com/apify/apify-cli/pull/1011)) ([a873e0c](https://github.com/apify/apify-cli/commit/a873e0cb6c1c1f9e3bca61821de2b8373ec92744)) by [@matyascimbulka](https://github.com/matyascimbulka)

## [1.2.1](https://github.com/apify/apify-cli/releases/tag/v1.2.1) (2026-01-06)

### 🔧 CI/CD

- Fix release flow permissions ([#988](https://github.com/apify/apify-cli/pull/988)) ([a9d0d90](https://github.com/apify/apify-cli/commit/a9d0d9013f42e48bfcdddbc467e995b1655cf853)) by [@vladfrangu](https://github.com/vladfrangu)

## [1.2.0](https://github.com/apify/apify-cli/releases/tag/v1.2.0) (2026-01-06)

### 🚀 Features

- Add automatic git repository initialization to `apify create` command ([#919](https://github.com/apify/apify-cli/pull/919)) ([bd1f0a1](https://github.com/apify/apify-cli/commit/bd1f0a1f7be15d807fab1e74951641059783f117)) by [@Copilot](https://github.com/Copilot), closes [#918](https://github.com/apify/apify-cli/issues/918)
- Add calculate-memory command to actor ([#980](https://github.com/apify/apify-cli/pull/980)) ([78eeee7](https://github.com/apify/apify-cli/commit/78eeee79e61b7c300ef669c7c310925539683e90)) by [@danpoletaev](https://github.com/danpoletaev)

### 🐛 Bug Fixes

- Only run `git init` in new actors if not running from a git repository ([#925](https://github.com/apify/apify-cli/pull/925)) ([5c904bb](https://github.com/apify/apify-cli/commit/5c904bbc3819196bae59197729d67854034c0f4b)) by [@vladfrangu](https://github.com/vladfrangu)
- Handle unknown flags with random characters in name correctly ([#920](https://github.com/apify/apify-cli/pull/920)) ([958a3f2](https://github.com/apify/apify-cli/commit/958a3f22a8f714f651a39361c28d83f0fc2bba85)) by [@vladfrangu](https://github.com/vladfrangu)
- Alias `-f` for `--force` in `apify push` ([#940](https://github.com/apify/apify-cli/pull/940)) ([fea16ec](https://github.com/apify/apify-cli/commit/fea16ec6cf706a894d4e3e15165c8770911c1b16)) by [@vladfrangu](https://github.com/vladfrangu)
- **run:** Only match correct INPUT files, not any possible metadatas ([#951](https://github.com/apify/apify-cli/pull/951)) ([a07d513](https://github.com/apify/apify-cli/commit/a07d5130f6212f33f09e6c353875997fa15a8110)) by [@vladfrangu](https://github.com/vladfrangu), closes [#933](https://github.com/apify/apify-cli/issues/933)
- Calculate run memory min&#x2F;max memory clamping ([#986](https://github.com/apify/apify-cli/pull/986)) ([0101cb1](https://github.com/apify/apify-cli/commit/0101cb18742d3e349d782710ed9fcbaa709f4bc7)) by [@danpoletaev](https://github.com/danpoletaev)

## [1.1.1](https://github.com/apify/apify-cli/releases/tag/v1.1.1) (2025-08-18)

### 🐛 Bug Fixes

- Unknown errors from tracking ([#895](https://github.com/apify/apify-cli/pull/895)) ([3485f36](https://github.com/apify/apify-cli/commit/3485f366f3a62117ac833e78157c230206c3c60e)) by [@vladfrangu](https://github.com/vladfrangu), closes [#894](https://github.com/apify/apify-cli/issues/894)
- Upgrade command should always check when manually ran ([#897](https://github.com/apify/apify-cli/pull/897)) ([5e0ea9f](https://github.com/apify/apify-cli/commit/5e0ea9ff84012732ca7117d1f68207b5170ffeed)) by [@vladfrangu](https://github.com/vladfrangu)

## [1.1.0](https://github.com/apify/apify-cli/releases/tag/v1.1.0) (2025-08-13)

### 🚀 Features

- Upgrade command, install shell script ([#810](https://github.com/apify/apify-cli/pull/810)) ([51ef00a](https://github.com/apify/apify-cli/commit/51ef00ad32a6835c48781b99c6233113cf58d8a4)) by [@vladfrangu](https://github.com/vladfrangu)
- [**breaking**] Make storage purging default, add `--resurrect` ([#729](https://github.com/apify/apify-cli/pull/729)) ([8dff93a](https://github.com/apify/apify-cli/commit/8dff93a2d769997a96d4a7750fb36c2770b9a61c)) by [@vladfrangu](https://github.com/vladfrangu), closes [#590](https://github.com/apify/apify-cli/issues/590)
- Handle sub-schema validation ([#853](https://github.com/apify/apify-cli/pull/853)) ([5fc2a2f](https://github.com/apify/apify-cli/commit/5fc2a2f6b780a86a250b69375455f3bb2e9a8983)) by [@MFori](https://github.com/MFori)
- Upgrade command upgrading CLI + install command ([#856](https://github.com/apify/apify-cli/pull/856)) ([4252e6c](https://github.com/apify/apify-cli/commit/4252e6cb681deb5f92c654520d0ed03b70e426c3)) by [@vladfrangu](https://github.com/vladfrangu)
- Add signature to KV store URLs where required ([#875](https://github.com/apify/apify-cli/pull/875)) ([a1e9982](https://github.com/apify/apify-cli/commit/a1e998270b5c05cd91280efa144325e2d7a7de0e)) by [@danpoletaev](https://github.com/danpoletaev)

### 🐛 Bug Fixes

- Pretty message for invalid choices ([#805](https://github.com/apify/apify-cli/pull/805)) ([57bd5de](https://github.com/apify/apify-cli/commit/57bd5de9bc5289f151a9083533dc3d2c71f8b9ab)) by [@vladfrangu](https://github.com/vladfrangu)
- Shebangs ([#806](https://github.com/apify/apify-cli/pull/806)) ([1cdc101](https://github.com/apify/apify-cli/commit/1cdc1011f36974708ab91a25d4d6c6a5dc43d989)) by [@vladfrangu](https://github.com/vladfrangu)
- Recognize sh files as text files ([#813](https://github.com/apify/apify-cli/pull/813)) ([ef3e9b0](https://github.com/apify/apify-cli/commit/ef3e9b064483c04cd7bef2143a19e1a6992ddcff)) by [@DaveHanns](https://github.com/DaveHanns)
- **init:** Prompt for a name if an old config does not exist ([#836](https://github.com/apify/apify-cli/pull/836)) ([26fcd66](https://github.com/apify/apify-cli/commit/26fcd660a0f7b4adb4e1a3329705a8ff6d8f43b2)) by [@vladfrangu](https://github.com/vladfrangu), closes [#835](https://github.com/apify/apify-cli/issues/835)
- Pass apify client down to output job log wherever possible ([#839](https://github.com/apify/apify-cli/pull/839)) ([5cdb06c](https://github.com/apify/apify-cli/commit/5cdb06c0e24c2501b2034dbb7339798985b269cc)) by [@vladfrangu](https://github.com/vladfrangu)
- **pull:** Handle private actors correctly ([#865](https://github.com/apify/apify-cli/pull/865)) ([efd7308](https://github.com/apify/apify-cli/commit/efd730855f99a36091ce51d501e5755b5ad79ffb)) by [@vladfrangu](https://github.com/vladfrangu), closes [#855](https://github.com/apify/apify-cli/issues/855)

### Chore

- [**breaking**] Move from yargs to node:util ([#871](https://github.com/apify/apify-cli/pull/871)) ([482d0b2](https://github.com/apify/apify-cli/commit/482d0b29f285c020320f1f2e3f0fd08a362d57cc)) by [@vladfrangu](https://github.com/vladfrangu), closes [#833](https://github.com/apify/apify-cli/issues/833)
- [**breaking**] Make opening the actor build results in push opt-in ([#881](https://github.com/apify/apify-cli/pull/881)) ([d842424](https://github.com/apify/apify-cli/commit/d84242421387a9487eef5c07183dd0b8ac7ae67b)) by [@vladfrangu](https://github.com/vladfrangu)

## [0.21.9](https://github.com/apify/apify-cli/releases/tag/v0.21.9) (2025-07-17)

### 🚀 Features

- Handle sub-schema validation (#853) ([51cc733](https://github.com/apify/apify-cli/commit/51cc7333ca665a6e0dfab8a6dc296a396b3e40ff))

## [0.21.8](https://github.com/apify/apify-cli/releases/tag/v0.21.8) (2025-06-24)

### 🐛 Bug Fixes

- Recognize sh files as text files (#813) ([9c514be](https://github.com/apify/apify-cli/commit/9c514bef27cded91d0d737077e01d8ddb471effb))
- **init:** Prompt for a name if an old config does not exist (#836) ([4817c1c](https://github.com/apify/apify-cli/commit/4817c1c95ee6ca5d3078add283dd7c54c1444b48))
- Pass apify client down to output job log wherever possible (#839) ([96ba05f](https://github.com/apify/apify-cli/commit/96ba05fdacf30131ef9173e24359bc98e805f1b1))

## [0.21.7](https://github.com/apify/apify-cli/releases/tag/v0.21.7) (2025-05-15)

### 🐛 Bug Fixes

- Pick the start script for node projects before main property ([#787](https://github.com/apify/apify-cli/pull/787)) ([0e2a9d3](https://github.com/apify/apify-cli/commit/0e2a9d375f3b977b6f1a588fe5bbce5527b7505b)) by [@vladfrangu](https://github.com/vladfrangu)
- Non-&quot;migrated&quot; scrapy not working anymore ([#800](https://github.com/apify/apify-cli/pull/800)) ([9eaf76c](https://github.com/apify/apify-cli/commit/9eaf76cfe455c08b93511e985419182a6549d37e)) by [@vladfrangu](https://github.com/vladfrangu), closes [#796](https://github.com/apify/apify-cli/issues/796)

## [0.21.6](https://github.com/apify/apify-cli/releases/tag/v0.21.6) (2025-04-24)

### 🐛 Bug Fixes

- Windows and python compatibility ([#786](https://github.com/apify/apify-cli/pull/786)) ([eeca37d](https://github.com/apify/apify-cli/commit/eeca37df62461a0ca1fa6f2f72386b18eb65a077)) by [@vladfrangu](https://github.com/vladfrangu)

## [0.21.5](https://github.com/apify/apify-cli/releases/tag/v0.21.5) (2025-04-23)

### 🐛 Bug Fixes

- Runtime detection on Windows ([#785](https://github.com/apify/apify-cli/pull/785)) ([579d303](https://github.com/apify/apify-cli/commit/579d3036ac5062420abe6c17f478a24ca5da9e93)) by [@vladfrangu](https://github.com/vladfrangu)

## [0.21.4](https://github.com/apify/apify-cli/releases/tag/v0.21.4) (2025-04-22)

### 🐛 Bug Fixes

- Python project detection and project detection ([#774](https://github.com/apify/apify-cli/pull/774)) ([09a42e4](https://github.com/apify/apify-cli/commit/09a42e48b26793578ce845639f7ca921a94d41ff)) by [@vladfrangu](https://github.com/vladfrangu)

## [0.21.3](https://github.com/apify/apify-cli/releases/tag/v0.21.3) (2025-03-31)

### 🚀 Features

- Add signature to actor get-public-url ([#767](https://github.com/apify/apify-cli/pull/767)) ([4641053](https://github.com/apify/apify-cli/commit/464105310d52bb78dbf979cc6d7d31c3ee30003d)) by [@danpoletaev](https://github.com/danpoletaev)

## [0.21.2](https://github.com/apify/apify-cli/releases/tag/v0.21.2) (2025-02-26)

### 🚀 Features

- Actor charge command ([#748](https://github.com/apify/apify-cli/pull/748)) ([766c647](https://github.com/apify/apify-cli/commit/766c6470fe8c84fa1be663ee3251b48830f3cc27)) by [@mhamas](https://github.com/mhamas)
- Add get-public-url command ([#756](https://github.com/apify/apify-cli/pull/756)) ([88aadee](https://github.com/apify/apify-cli/commit/88aadee4621438b5df180a27f0ffc2a6b6bee946)) by [@janbuchar](https://github.com/janbuchar)

### 🐛 Bug Fixes

- `actor set-value` with stdin input ([#755](https://github.com/apify/apify-cli/pull/755)) ([14bf6c5](https://github.com/apify/apify-cli/commit/14bf6c50a9e576700a60e1620a73b2e07c9b801e)) by [@vladfrangu](https://github.com/vladfrangu)

## [0.21.1](https://github.com/apify/apify-cli/releases/tag/v0.21.1) (2025-02-05)

### 🐛 Bug Fixes

- Emit logs to stderr when actors are started with `--json` flag ([#741](https://github.com/apify/apify-cli/pull/741)) ([a50b80e](https://github.com/apify/apify-cli/commit/a50b80e1e8f636b6878de8f8c30032c14daf8105)) by [@vladfrangu](https://github.com/vladfrangu), closes [#740](https://github.com/apify/apify-cli/issues/740)

## [0.21.0](https://github.com/apify/apify-cli/releases/tag/v0.21.0) (2025-01-16)

### 🚀 Features

- Builds namespace ([#620](https://github.com/apify/apify-cli/pull/620)) ([6345162](https://github.com/apify/apify-cli/commit/6345162e44a00b404b4f95c2c80c2e437eff1d62)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs ls` ([#640](https://github.com/apify/apify-cli/pull/640)) ([dd84d37](https://github.com/apify/apify-cli/commit/dd84d37c6ea89c64db712c7c94709f3181a7bd1f)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs abort` ([#643](https://github.com/apify/apify-cli/pull/643)) ([96e5a34](https://github.com/apify/apify-cli/commit/96e5a3435cca08d87dc8d39659a7a6524f18be0e)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs resurrect` ([#644](https://github.com/apify/apify-cli/pull/644)) ([7dbf4fb](https://github.com/apify/apify-cli/commit/7dbf4fb06c657246563c1c64e76ad83f283ea275)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs log` ([#645](https://github.com/apify/apify-cli/pull/645)) ([dd6af5e](https://github.com/apify/apify-cli/commit/dd6af5ece79f4399fc5065483b650c71c61114cf)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs rm` &amp; `builds rm` &amp; `actors rm` ([#648](https://github.com/apify/apify-cli/pull/648)) ([566f8c5](https://github.com/apify/apify-cli/commit/566f8c5d1482f150f4d61229524c7672c2af666d)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs info` ([#657](https://github.com/apify/apify-cli/pull/657)) ([827767c](https://github.com/apify/apify-cli/commit/827767cfc988b7d587adceb825765e553deeed77)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors build` ([#661](https://github.com/apify/apify-cli/pull/661)) ([4605cda](https://github.com/apify/apify-cli/commit/4605cda7f3a4f5a35160ba69bf4a454c889dd813)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors pull` ([#662](https://github.com/apify/apify-cli/pull/662)) ([26d5cb3](https://github.com/apify/apify-cli/commit/26d5cb356fbb38a789e9b88f4d4b01468e38bd26)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors call` ([#663](https://github.com/apify/apify-cli/pull/663)) ([a472300](https://github.com/apify/apify-cli/commit/a4723007e65bde8db6eb121a0dc38e2c7bc6caec)) by [@vladfrangu](https://github.com/vladfrangu)
- Check if cli was installed using volta when checking for updates ([#667](https://github.com/apify/apify-cli/pull/667)) ([aee0233](https://github.com/apify/apify-cli/commit/aee023336768e59fd4ff8d6c957f804d315e7bf3)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors start` ([#669](https://github.com/apify/apify-cli/pull/669)) ([45956e2](https://github.com/apify/apify-cli/commit/45956e224305dd040b607d1fc3ff5cbbc8b28f32)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors push` ([#671](https://github.com/apify/apify-cli/pull/671)) ([d77c531](https://github.com/apify/apify-cli/commit/d77c5314d4252a6bbf30718436dd84467aa35d7f)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors ls` ([#675](https://github.com/apify/apify-cli/pull/675)) ([de258cb](https://github.com/apify/apify-cli/commit/de258cb8872857aa559afb4b16ed5a52f4fb2094)) by [@vladfrangu](https://github.com/vladfrangu)
- `key-value-stores get-value` ([#678](https://github.com/apify/apify-cli/pull/678)) ([67cfefe](https://github.com/apify/apify-cli/commit/67cfefef88fac220a1c959aaaecf3d051e482236)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets get-items` ([#679](https://github.com/apify/apify-cli/pull/679)) ([b521546](https://github.com/apify/apify-cli/commit/b521546df195bab7bedf5534167b6edae6a5e69e)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets` &#x2F; `key-value-stores` commands ([#685](https://github.com/apify/apify-cli/pull/685)) ([c7d77e1](https://github.com/apify/apify-cli/commit/c7d77e1cec711edd9996cbb1249e489fbf3db547)) by [@vladfrangu](https://github.com/vladfrangu)
- Key-value-store commands ([#700](https://github.com/apify/apify-cli/pull/700)) ([eb8ff3b](https://github.com/apify/apify-cli/commit/eb8ff3b9c7f1319d0937543f7b0b97cb25d6390a)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors info` ([#701](https://github.com/apify/apify-cli/pull/701)) ([0f4b3f0](https://github.com/apify/apify-cli/commit/0f4b3f08dd5937ca6664342c2510a9f4f3fa52f6)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets info` &#x2F; `key-value-stores info` ([#726](https://github.com/apify/apify-cli/pull/726)) ([56e8ffa](https://github.com/apify/apify-cli/commit/56e8ffaf7a7e03dcdd73e4e5472b106b31b0f543)) by [@vladfrangu](https://github.com/vladfrangu)
- Rewrite command descriptions ([#727](https://github.com/apify/apify-cli/pull/727)) ([3eb21d6](https://github.com/apify/apify-cli/commit/3eb21d6ab74ca66f59da2432aadcb40f7ea42440)) by [@TC-MO](https://github.com/TC-MO)

### 🐛 Bug Fixes

- Look for lowercase input schema in default paths ([#647](https://github.com/apify/apify-cli/pull/647)) ([68456e6](https://github.com/apify/apify-cli/commit/68456e63eee3c28e7c0ee7464a2cbc1a00ba9dfa)) by [@mvolfik](https://github.com/mvolfik)
- Emit warning if input.json is modified during run and prefilled with defaults ([#672](https://github.com/apify/apify-cli/pull/672)) ([8a6fd3f](https://github.com/apify/apify-cli/commit/8a6fd3f60523380041309db830a62f52cc60e4d4)) by [@vladfrangu](https://github.com/vladfrangu), closes [#670](https://github.com/apify/apify-cli/issues/670)
- Scrapy wrapping being broken due to ESM migration ([#686](https://github.com/apify/apify-cli/pull/686)) ([e2a7591](https://github.com/apify/apify-cli/commit/e2a7591070a284394643e8dbb03bc020939ff61f)) by [@vladfrangu](https://github.com/vladfrangu)
- **ci:** Make it work + publish with provenances ([#694](https://github.com/apify/apify-cli/pull/694)) ([e41ea72](https://github.com/apify/apify-cli/commit/e41ea728a9177dcec4ea73c25128cddebc00dd79)) by [@vladfrangu](https://github.com/vladfrangu)
- Handle stdin correctly from slower stdout emitting ([#704](https://github.com/apify/apify-cli/pull/704)) ([a5b53de](https://github.com/apify/apify-cli/commit/a5b53de480aad3caf80e1a9439cd5e64648fe312)) by [@vladfrangu](https://github.com/vladfrangu)
- Running commands with spaces on windows ([#715](https://github.com/apify/apify-cli/pull/715)) ([d1c207a](https://github.com/apify/apify-cli/commit/d1c207a703a6948e7b3a6cfe82c5cfa6a3b9222d)) by [@vladfrangu](https://github.com/vladfrangu), closes [#692](https://github.com/apify/apify-cli/issues/692)

## [0.21.0](https://github.com/apify/apify-cli/releases/tag/v0.21.0) (2025-01-16)

### 🚀 Features

- Builds namespace ([#620](https://github.com/apify/apify-cli/pull/620)) ([6345162](https://github.com/apify/apify-cli/commit/6345162e44a00b404b4f95c2c80c2e437eff1d62)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs ls` ([#640](https://github.com/apify/apify-cli/pull/640)) ([dd84d37](https://github.com/apify/apify-cli/commit/dd84d37c6ea89c64db712c7c94709f3181a7bd1f)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs abort` ([#643](https://github.com/apify/apify-cli/pull/643)) ([96e5a34](https://github.com/apify/apify-cli/commit/96e5a3435cca08d87dc8d39659a7a6524f18be0e)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs resurrect` ([#644](https://github.com/apify/apify-cli/pull/644)) ([7dbf4fb](https://github.com/apify/apify-cli/commit/7dbf4fb06c657246563c1c64e76ad83f283ea275)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs log` ([#645](https://github.com/apify/apify-cli/pull/645)) ([dd6af5e](https://github.com/apify/apify-cli/commit/dd6af5ece79f4399fc5065483b650c71c61114cf)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs rm` &amp; `builds rm` &amp; `actors rm` ([#648](https://github.com/apify/apify-cli/pull/648)) ([566f8c5](https://github.com/apify/apify-cli/commit/566f8c5d1482f150f4d61229524c7672c2af666d)) by [@vladfrangu](https://github.com/vladfrangu)
- `runs info` ([#657](https://github.com/apify/apify-cli/pull/657)) ([827767c](https://github.com/apify/apify-cli/commit/827767cfc988b7d587adceb825765e553deeed77)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors build` ([#661](https://github.com/apify/apify-cli/pull/661)) ([4605cda](https://github.com/apify/apify-cli/commit/4605cda7f3a4f5a35160ba69bf4a454c889dd813)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors pull` ([#662](https://github.com/apify/apify-cli/pull/662)) ([26d5cb3](https://github.com/apify/apify-cli/commit/26d5cb356fbb38a789e9b88f4d4b01468e38bd26)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors call` ([#663](https://github.com/apify/apify-cli/pull/663)) ([a472300](https://github.com/apify/apify-cli/commit/a4723007e65bde8db6eb121a0dc38e2c7bc6caec)) by [@vladfrangu](https://github.com/vladfrangu)
- Check if cli was installed using volta when checking for updates ([#667](https://github.com/apify/apify-cli/pull/667)) ([aee0233](https://github.com/apify/apify-cli/commit/aee023336768e59fd4ff8d6c957f804d315e7bf3)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors start` ([#669](https://github.com/apify/apify-cli/pull/669)) ([45956e2](https://github.com/apify/apify-cli/commit/45956e224305dd040b607d1fc3ff5cbbc8b28f32)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors push` ([#671](https://github.com/apify/apify-cli/pull/671)) ([d77c531](https://github.com/apify/apify-cli/commit/d77c5314d4252a6bbf30718436dd84467aa35d7f)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors ls` ([#675](https://github.com/apify/apify-cli/pull/675)) ([de258cb](https://github.com/apify/apify-cli/commit/de258cb8872857aa559afb4b16ed5a52f4fb2094)) by [@vladfrangu](https://github.com/vladfrangu)
- `key-value-stores get-value` ([#678](https://github.com/apify/apify-cli/pull/678)) ([67cfefe](https://github.com/apify/apify-cli/commit/67cfefef88fac220a1c959aaaecf3d051e482236)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets get-items` ([#679](https://github.com/apify/apify-cli/pull/679)) ([b521546](https://github.com/apify/apify-cli/commit/b521546df195bab7bedf5534167b6edae6a5e69e)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets` &#x2F; `key-value-stores` commands ([#685](https://github.com/apify/apify-cli/pull/685)) ([c7d77e1](https://github.com/apify/apify-cli/commit/c7d77e1cec711edd9996cbb1249e489fbf3db547)) by [@vladfrangu](https://github.com/vladfrangu)
- Key-value-store commands ([#700](https://github.com/apify/apify-cli/pull/700)) ([eb8ff3b](https://github.com/apify/apify-cli/commit/eb8ff3b9c7f1319d0937543f7b0b97cb25d6390a)) by [@vladfrangu](https://github.com/vladfrangu)
- `actors info` ([#701](https://github.com/apify/apify-cli/pull/701)) ([0f4b3f0](https://github.com/apify/apify-cli/commit/0f4b3f08dd5937ca6664342c2510a9f4f3fa52f6)) by [@vladfrangu](https://github.com/vladfrangu)
- `datasets info` &#x2F; `key-value-stores info` ([#726](https://github.com/apify/apify-cli/pull/726)) ([56e8ffa](https://github.com/apify/apify-cli/commit/56e8ffaf7a7e03dcdd73e4e5472b106b31b0f543)) by [@vladfrangu](https://github.com/vladfrangu)
- Rewrite command descriptions ([#727](https://github.com/apify/apify-cli/pull/727)) ([3eb21d6](https://github.com/apify/apify-cli/commit/3eb21d6ab74ca66f59da2432aadcb40f7ea42440)) by [@TC-MO](https://github.com/TC-MO)

### 🐛 Bug Fixes

- Look for lowercase input schema in default paths ([#647](https://github.com/apify/apify-cli/pull/647)) ([68456e6](https://github.com/apify/apify-cli/commit/68456e63eee3c28e7c0ee7464a2cbc1a00ba9dfa)) by [@mvolfik](https://github.com/mvolfik)
- Emit warning if input.json is modified during run and prefilled with defaults ([#672](https://github.com/apify/apify-cli/pull/672)) ([8a6fd3f](https://github.com/apify/apify-cli/commit/8a6fd3f60523380041309db830a62f52cc60e4d4)) by [@vladfrangu](https://github.com/vladfrangu), closes [#670](https://github.com/apify/apify-cli/issues/670)
- Scrapy wrapping being broken due to ESM migration ([#686](https://github.com/apify/apify-cli/pull/686)) ([e2a7591](https://github.com/apify/apify-cli/commit/e2a7591070a284394643e8dbb03bc020939ff61f)) by [@vladfrangu](https://github.com/vladfrangu)
- **ci:** Make it work + publish with provenances ([#694](https://github.com/apify/apify-cli/pull/694)) ([e41ea72](https://github.com/apify/apify-cli/commit/e41ea728a9177dcec4ea73c25128cddebc00dd79)) by [@vladfrangu](https://github.com/vladfrangu)
- Handle stdin correctly from slower stdout emitting ([#704](https://github.com/apify/apify-cli/pull/704)) ([a5b53de](https://github.com/apify/apify-cli/commit/a5b53de480aad3caf80e1a9439cd5e64648fe312)) by [@vladfrangu](https://github.com/vladfrangu)
- Running commands with spaces on windows ([#715](https://github.com/apify/apify-cli/pull/715)) ([d1c207a](https://github.com/apify/apify-cli/commit/d1c207a703a6948e7b3a6cfe82c5cfa6a3b9222d)) by [@vladfrangu](https://github.com/vladfrangu), closes [#692](https://github.com/apify/apify-cli/issues/692)

# 0.6.1 / 2020-05-18

- **BREAKING:** Templates are now fully decoupled from this project and
  the [templates repository](https://github.com/apify/actor-templates)
  serves as the single source of truth. Some templates were replaced
  and others were renamed to better clarify their purpose.
- **BREAKING:** Providing an invalid template in `apify.json` no longer
  throws, but rather silently uses a reasonable default configuration.
  This is to support regular changes to templates without breaking older
  versions of the CLI.

  # 0.5.3 / 2020-03-03

- Moved templates to separate repository
- Fixed: creating `apify_storage` in root folder after `apify create` command

  # 0.5.2 / 2020-01-22

- Added bot(dependabot.com) to check latest Apify SDK version in all templates
- Updated apify package in all templates
- Updated npm packages and fixed all npm audit issues

  # 0.5.1 / 2019-12-19

- Added warning about outdated node.js version
- Fixed infinite push, when the previous one was interrupted
- Fixed calling public actors with `apify call`
- `apify init` create empty INPUT.json file

  # 0.5.0 / 2019-11-27

- Drop support for node 8 and 9
- Fix: Pass the --max-http-header-size=80000 to the nodeJs process

  # 0.4.1 / 2019-10-02

- New actor template for Apify projects, you can create it with `apify create --template apify_project`
- `apify vis` - Using improved schema validator

  # 0.4.0 / 2019-09-23

- Breaking Change - `apify push`: Pushes source code as a "Multiple source files" in case source code is less that 3 MB

  # 0.3.12 / 2019-09-18

  Bug fixes:

- `apify create`: Added validation for actor name
- `apify init` skips creation of apify.json if already exists
- `apify run -p` runs actor, if apify_storage doesn't exist
- Updated packages
- Additional minor fixes

  # 0.3.11 / 2019-07-26

- Updated packages
- Updated Cheerio Crawler template
- Updated Apify package version in all templates

  # 0.3.10 / 2019-06-03

- Updated packages

  # 0.3.9 / 2019-05-15

- Improved the templates and texts

  # 0.3.8 / 2019-03-29

- Updated all templates regarding the last version of apify SDK.

  # 0.3.7 / 2019-03-18

- Fixed templates to use Apify.getInput(), replaced deprecated function and options,
  added debug fields, added .idea to .gitignore
- Updated packages
- Fixed bug: Users without username can use push/call command

  # 0.3.6 / 2019-01-29

- Added command `apify vis` that validates actor input schema.

  # 0.3.5 / 2019-01-25

- Upgraded to apify@0.11 in templates

  # 0.3.3 / 2018-12-12

- Omitted CMD command in all templates Dockerfile.

  # 0.3.2 / 2018-12-05

- Updated apify-client package. It fixed bug, when user can not push actor, whe he changed version in apify.json.

  # 0.3.1 / 2018-11-29

- :tada: New commands to manage secret environment variables: `apify secrets:add`, `apify secrets:rm`.
- New documentation how to set environment variable in `apify.json`, see [documentation](https://github.com/apify/apify-cli/blob/master/README.md#environment-variables).
- **BREAKING CHANGES**: Simplified `apify.json` structure. It will be updated automatically before execution apify run and push command.
- Command `apify create` now shows progress bar of npm install.
- Small bugs fixes

  # 0.2.7 / 2018-11-27

- Updated all templates to latest apify packages

  # 0.2.6 / 2018-11-09

- Added warning if `apify run` reuse old state in storage
- Fixed issues #70 #65 #68

  # 0.2.5 / 2018-10-31

- Updated NPM dependencies
- Upgraded to apify-shared@0.1.6
- Fixed templates to use apify/actor-node-chrome Docker image instead of outdated apify/actor-node-puppeteer

  # 0.2.3 / 2018-09-17

- Updated all templates to apify version 0.8.\*
- Added template named hello_word

  # 0.2.1 / 2018-09-17

- **BREAKING CHANGES**: The local storage directories have been renamed and package.json files needs a new `start` command.
  See [migration guide](https://github.com/apify/apify-cli/blob/master/MIGRATIONS.md) for existing projects if you are upgrading from 0.1._ to 0.2._.
- You can specified another file that main.js for `apify run` command using npm start script.

  # 0.2.0 / 2018-09-12

- **BREAKING CHANGES**: Version 0.2.0 of Apify CLI supports only version 0.7.0 of API SDK or newer as management of environment variables
  has been changed according to Apify SDK version 0.7.0.
- Dropped support for Node 7

  # 0.1.18 / 2018-09-12

- Updated NPM dependencies, npm-shrinkwrap.json replaced with package-lock.json
- Updated NPM dependencies in code templates

  # 0.1.15 / 2018-07-23

- Rename act to actor

  # 0.1.13 / 2018-07-12

- Add environment variables for enable live view for local actors.

  # 0.1.12 / 2018-06-28

- From now `apify call` and `apify push` commands stream live logs from run and build to your terminal
- Add options -p, --purge, --purge-dataset, --purge-key-value-store, --purge-queue in `apify run` to clean stores before runs actor locally
- Add option -w, --wait-for-finish=wait-for-finish in `apify push` and `apify call` - command waits x seconds to finish run or build on Apify
- Fixes #26, #33, #34, #36, #38, #39, #37, #35

  # 0.1.11 / 2018-05-30

- Use npm-shrinkwrap.json instead of package-lock.json for published module
- Update template, where we using proxy
- Fix #30

  # 0.1.9 / 2018-04-18

- apify run takes APIFY_USER_ID and APIFY_TOKEN as environments variables, if client is logged locally
- apify call takes input from default local key-value-store
- Fix: duplicates new lines in log

  # 0.1.8 / 2018-04-17

- Print warning if you have old version of cli
- apify run - kills all sub processes for SIGINT signal (ctrl+c) - It kills all related browsers in apify run command, related issue:
  https://github.com/apify/apify-js/issues/72

  # 0.1.7 / 2018-04-12

- Readme and templates updates

  # 0.1.6 / 2018-04-11

- Add support for request queue

  # 0.1.5 / 2018-04-09

- Works for windows
- New command apify info

  # 0.1.x / 2018-04-01

- The first public release

  # 0.0.x / 2018-03-01

- Initial development, lot of new stuff