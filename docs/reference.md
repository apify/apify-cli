---
title: Command reference
sidebar_label: Command reference
toc_max_heading_level: 5
---

The Apify CLI provides tools for managing your Apify projects and resources from the command line. Use these commands to develop Actors locally, deploy them to Apify platform, manage storage, orchestrate runs, and handle account configuration.

This reference guide documents available commands, their options, and common usage patterns, to efficiently work with Apify platform.

### General

The general commands provide basic functionality for getting help and information about the Apify CLI.

<!-- prettier-ignore-start -->
<!-- general-commands-start -->
##### `apify help`

```sh
DESCRIPTION
  Prints out help about a command, or all available commands.

USAGE
  $ apify help [commandString] [--skill]

ARGUMENTS
  commandString  The command to get help for.

FLAGS
      --skill  Print the Apify CLI agent skill (guidance for driving
               `apify` from agents).
```

##### `apify upgrade`

```sh
DESCRIPTION
  Checks that installed Apify CLI version is up to date.

USAGE
  $ apify upgrade [-f] [--version <value>]

FLAGS
  -f, --force            [DEPRECATED] This flag is now
                         ignored, as running the command manually will always check
                         for the latest version.
      --version=<value>  The version of the CLI to upgrade to. If
                         not provided, the latest version will be used.
```

##### `apify api`

```sh
DESCRIPTION
  Makes an authenticated HTTP request to the Apify API and prints the response.
  The endpoint can be a relative path (e.g. "acts", "v2/acts", or "/v2/acts"); 
  the "v2/" prefix is added automatically if omitted.

  Use --list-endpoints to see all available API endpoints.

USAGE
  $ apify api [methodOrEndpoint] [endpoint] [-d <value>]
              [--describe <value> | -l | -s <value>] [-H <value>]
              [-X GET|POST|PUT|PATCH|DELETE] [-p <value>] [--profile <value>]

ARGUMENTS
  methodOrEndpoint  The API endpoint path (e.g. "acts",
                    "v2/acts", "/v2/users/me"), or an HTTP method followed by the
                    endpoint (e.g. "GET /v2/users/me").
  endpoint          The API endpoint path when the first
                    argument is an HTTP method.

FLAGS
  -d, --body=<value>      The request body (JSON string).
                          Use "-" to read from stdin.
      --describe=<value>  Print a reference for an endpoint
                          path: its HTTP methods, summary, and path parameters.
                          Leading slashes and a version prefix in the path are
                          optional. For example, "actor-runs/{runId}" and
                          "/v2/actor-runs/{runId}" are both accepted.
  -H, --header=<value>    Additional HTTP header(s). Pass a
                          single "key:value" string, or a JSON object like
                          '{"X-Foo": "bar", "X-Baz": "qux"}' to send multiple
                          headers. The flag can only be used once; use the JSON form
                          for multiple headers.
  -l, --list-endpoints    List all available Apify API
                          endpoints.
  -X, --method=<option>   The HTTP method to use. Defaults
                          to GET.
                          <options: GET|POST|PUT|PATCH|DELETE>
  -p, --params=<value>    Query parameters as a JSON object,
                          e.g. '{"limit": 1, "desc": true}'.
      --profile=<value>   The stored account to use for this
                          command, by name or user ID. See "apify auth list".
  -s, --search=<value>    Filter results returned by
                          --list-endpoints. The query is case-insensitive and split
                          into tokens by spaces. For an endpoint to be returned,
                          every token must appear in that endpoint's method, path,
                          or summary.
```

##### `apify telemetry`

```sh
DESCRIPTION
  Enable or disable anonymous telemetry. We use this data to improve the CLI and
   the Apify platform.

SUBCOMMANDS
  telemetry enable   Enables telemetry.
  telemetry disable  Disables telemetry.
```

##### `apify telemetry enable`

```sh
DESCRIPTION
  Enables telemetry.

USAGE
  $ apify telemetry enable
```

##### `apify telemetry disable`

```sh
DESCRIPTION
  Disables telemetry.

USAGE
  $ apify telemetry disable
```

##### `apify feedback`

```sh
DESCRIPTION
  Sends feedback about the CLI to the Apify team.
  Use this command to report a problem with the CLI or suggest an improvement. 
  Don't use it to rate an Actor or to contact its developer.
  You won't get a reply to your feedback. For support, go to 
  https://apify.com/contact.
  Apify gets your feedback even if telemetry is disabled.
  Don't include your personal data or secrets in the message.

USAGE
  $ apify feedback <message> [--actor-id <value>]
                   [--actor-run-id <value>] [--actual <value>]
                   [--category <value>] [--expected <value>] [--json]
                   [--sent-by <value>] [--source <value>]

ARGUMENTS
  message  What you were doing and what went wrong. At most 2000
           characters. If the message starts with -, put -- before it.

FLAGS
      --actor-id=<value>      ID of the Actor that the
                              feedback is about.
      --actor-run-id=<value>  ID of the Actor run that the
                              feedback is about. At most 17 characters.
      --actual=<value>        What actually happened. At
                              most 2000 characters.
      --category=<value>      Type of feedback, one of: bug
                              (an error, crash, timeout, or wrong result),
                              unclear_readme (a README or help text that isn't
                              helpful), unclear_input (an unclear input schema,
                              flag, or argument, or valid input that was rejected),
                              suggest_improvement (a suggestion that isn't a bug).
      --expected=<value>      What you expected to happen.
                              At most 2000 characters.
      --json                  Format the command output as
                              JSON.
      --sent-by=<value>       Who ran this command: human or
                              agent. Defaults to agent when the CLI detects an AI
                              agent, otherwise human.
      --source=<value>        Who decided to send the
                              feedback: user if a person, model if an AI agent.
```
<!-- general-commands-end -->
<!-- prettier-ignore-end -->

### Authentication & Account management

Use these commands to manage your Apify account authentication, access tokens, and configuration settings. These commands control how you interact with Apify platform and manage sensitive information.

<!-- prettier-ignore-start -->
<!-- auth-commands-start -->
##### `apify auth`

```sh
DESCRIPTION
  Log in, log out, switch between stored accounts, and inspect your stored Apify
   API token. Also available as `apify login` and `apify logout`.

SUBCOMMANDS
  auth login   Authenticates your Apify account and saves credentials
               to '~/.apify/auth.json'.
  auth logout  Logs out of the active account by deleting its API
               token and account information from '~/.apify/auth.json'.
  auth list    Lists the stored Apify accounts and marks the active
               one. Reads only the local login, so it works offline and doesn't
               check that the tokens are still valid.
  auth switch  Sets the stored account that commands use. Without an
               argument, prompts you to pick one of the stored accounts.
  auth token   Prints the API token the CLI authenticates with,
               resolved from APIFY_TOKEN or the token from 'apify login'.
```

##### `apify auth login` / `apify login`

```sh
DESCRIPTION
  Authenticates your Apify account and saves credentials to 
  '~/.apify/auth.json'.
  All other commands use these stored credentials.

  By default, you confirm logging in to Apify Console in your browser by 
  entering a code. To remove authentication, run 'apify logout'.

USAGE
  $ apify auth login [-m oauth2|console|manual] [-t <value>]

FLAGS
  -m, --method=<option>  Method of logging in to Apify. The
                         default method ('oauth2') confirms the login when you enter
                         a code. The 'manual' method prompts for an API token. The
                         'console' method uses the legacy Console hand-off, which is
                         deprecated.
                         <options: oauth2|console|manual>
  -t, --token=<value>    Apify API token to log in with and
                         save to your OS keyring.
```

##### `apify auth logout` / `apify logout`

```sh
DESCRIPTION
  Logs out of the active account by deleting its API token and account 
  information from '~/.apify/auth.json'.
  If other accounts are stored, the most recently logged-in one becomes active.
  Run 'apify login' to authenticate again.

USAGE
  $ apify auth logout [--all | --profile <value>] [-y]

FLAGS
      --all              Log out of every stored account.
      --profile=<value>  The stored account to log out of, by
                         name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify auth list`

```sh
DESCRIPTION
  Lists the stored Apify accounts and marks the active one. Reads only the local
   login, so it works offline and doesn't check that the tokens are still valid.

USAGE
  $ apify auth list [--json]

FLAGS
      --json  Format the command output as JSON.
```

##### `apify auth switch`

```sh
DESCRIPTION
  Sets the stored account that commands use. Without an argument, prompts you to
   pick one of the stored accounts.

USAGE
  $ apify auth switch [profile]

ARGUMENTS
  profile  The stored account to make active, by name or user ID. See
           "apify auth list".
```

##### `apify auth token`

```sh
DESCRIPTION
  Prints the API token the CLI authenticates with, resolved from APIFY_TOKEN or 
  the token from 'apify login'.
  Tokens from an OAuth login expire after about an hour. The command prints the 
  expiry time to stderr.

USAGE
  $ apify auth token [--profile <value>]

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify info`

```sh
DESCRIPTION
  Prints details about your currently authenticated Apify account.

USAGE
  $ apify info [--profile <value>]

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify secrets`

```sh
DESCRIPTION
  Manage locally stored secrets that can be referenced from '.actor/actor.json' 
  environment variables using the "@" prefix (e.g. "@mySecret"). Secrets are 
  uploaded alongside the Actor and stored encrypted on the Apify platform.

SUBCOMMANDS
  secrets add  Adds a new secret to '~/.apify' for use in Actor
               environment variables.
  secrets ls   Lists all secret keys stored in your local
               configuration.
  secrets rm   Permanently deletes a secret from your stored
               credentials.
```

##### `apify secrets add`

```sh
DESCRIPTION
  Adds a new secret to '~/.apify' for use in Actor environment variables.

USAGE
  $ apify secrets add <name> <value>

ARGUMENTS
  name   Name of the secret.
  value  Value of the secret.
```

##### `apify secrets ls`

```sh
DESCRIPTION
  Lists all secret keys stored in your local configuration.

USAGE
  $ apify secrets ls [--json]

FLAGS
      --json  Format the command output as JSON.
```

##### `apify secrets rm`

```sh
DESCRIPTION
  Permanently deletes a secret from your stored credentials.

USAGE
  $ apify secrets rm <name>

ARGUMENTS
  name  Name of the secret.
```
<!-- auth-commands-end -->
<!-- prettier-ignore-end -->

### Actor development

These commands help you develop Actors locally. Use them to create new Actor projects, initialize configurations, run Actors in development mode, and validate input schemas. This section also includes commands used within running Actors to interact with the Apify platform, such as reading input, storing values, and pushing data.

<!-- prettier-ignore-start -->
<!-- actor-dev-commands-start -->
##### `apify create`

```sh
DESCRIPTION
  Creates an Actor project from a template in a new directory. The command 
  automatically initializes a git repository in the newly created Actor 
  directory.

USAGE
  $ apify create [actorName] [--auto-build on|off]
                 [--git-repo <value>] [--json]
                 [-l javascript|js|typescript|ts|python|py]
                 [--omit-optional-deps] [--profile <value>]
                 [--skip-dependency-install] [--skip-git-init]
                 [--source apify|github|gitlab|bitbucket] [-t <value>]
                 [-u web-scraper|ai-agent|data-pipeline|browser-automation]

ARGUMENTS
  actorName  Name of the Actor and its directory.

FLAGS
      --auto-build=<option>      Whether a push to the
                                 repository rebuilds the Actor. On by default.
                                 Turning it on registers a push webhook on the new
                                 repository, which needs admin rights on it. Only
                                 used when --source is a Git provider.
                                 <options: on|off>
      --git-repo=<value>         Repository to create, as
                                 "workspace/name" — a workspace being an account or
                                 organization you have given Apify access to. A bare
                                 value is read as the name, not the workspace. The
                                 name defaults to the Actor name, and the workspace
                                 is asked for when you have more than one. List
                                 yours with "apify api integrations/git". Only used
                                 when --source is a Git provider.
      --json                     Format the command
                                 output as JSON.
  -l, --language=<option>        Filter templates by
                                 programming language. Ignored when --template is
                                 provided.
                                 <options: javascript|js|typescript|ts|python|py>
      --omit-optional-deps       Skip installing optional
                                 dependencies.
      --profile=<value>          The stored account to
                                 use for this command, by name or user ID. See
                                 "apify auth list".
      --skip-dependency-install  Skip installing Actor
                                 dependencies.
      --skip-git-init            Skip initializing a git
                                 repository in the Actor directory.
      --source=<option>          Where the Actor source
                                 code lives. With "apify", the code stays on your
                                 machine and nothing is uploaded. You can still
                                 deploy your Actor with "apify push". With a Git
                                 provider, Apify creates a private repository from
                                 the template on your connected account, clones the
                                 repository into the Actor directory, and builds the
                                 Actor from it.
                                 <options: apify|github|gitlab|bitbucket>
  -t, --template=<value>         Template for the
                                 Actor. If not provided, the command will prompt for
                                 it. Visit
                                 https://raw.githubusercontent.com/apify/actor-templates/master/templates/manifest.json
                                 to find available template names.
  -u, --use-case=<option>        Filter templates by
                                 use case. Ignored when --template is provided. To
                                 see the use cases each template supports, run
                                 "apify templates ls".
                                 <options:
                                 web-scraper|ai-agent|data-pipeline|browser-automation>
```

##### `apify templates`

```sh
DESCRIPTION
  Explore the Actor templates used by "apify create".

SUBCOMMANDS
  templates ls  Prints all available Actor templates, including the
                use cases and language each one supports.
```

##### `apify templates ls`

```sh
DESCRIPTION
  Prints all available Actor templates, including the use cases and language 
  each one supports.

USAGE
  $ apify templates ls [--json]

FLAGS
      --json  Format the command output as JSON.
```

##### `apify init`

```sh
DESCRIPTION
  Sets up an Actor project in your current directory by creating actor.json and 
  storage files.
  If the directory contains a Scrapy project in Python, the command 
  automatically creates wrappers so that you can run your scrapers without 
  changes.
  Creates the '.actor/actor.json' file and the 'storage' directory in the 
  current directory, but does not touch any other existing files or directories.

  WARNING: Overwrites existing 'storage' directory.

USAGE
  $ apify init [actorName] [--dockerfile <value>] [-y]

ARGUMENTS
  actorName  Name of the Actor. If not provided, you will be prompted
             for it.

FLAGS
      --dockerfile=<value>  Path to a Dockerfile to use for
                            the Actor (e.g., "./Dockerfile" or
                            "./docker/Dockerfile").
  -y, --yes                 Answer "yes" to all prompts.
```

##### `apify run`

```sh
DESCRIPTION
  Executes Actor locally with simulated Apify environment variables.
  Stores data in local 'storage' directory.
  Loads variables from a '.env' file in the Actor directory; they override the 
  other sources.

  NOTE: For Node.js Actors, customize behavior by modifying the 'start' script 
  in package.json file.

USAGE
  $ apify run [--allow-missing-secrets] [--entrypoint <value>]
              [-i <value> | --input-file <value>] [--port <value>]
              [--profile <value>] [-p | --resurrect] [--server]

FLAGS
      --allow-missing-secrets  Allow the command to
                               continue even when secret values are not found in the
                               local secrets storage.
      --entrypoint=<value>     Optional entrypoint for
                               running with injected environment variables.
                               For Python, it is the module name, or a path to a
                               file.
                               For Node.js, it is the npm script name, or a path to
                               a JS/MJS file. You can also pass in a directory name,
                               provided that directory contains an "index.js" file.
  -i, --input=<value>          Optional JSON input to
                               be given to the Actor.
      --input-file=<value>     Optional path to a JSON file
                               with input for the Actor. To read from standard input
                               and wait until all input arrives, use `-`. Without
                               this flag or `--input`, the CLI still reads standard
                               input, but stops waiting if input is slow to start or
                               pauses.
      --port=<value>           The port the Actor's web
                               server listens on. Use with --server. Defaults to
                               4321.
      --profile=<value>        The stored account to use
                               for this command, by name or user ID. See "apify auth
                               list".
  -p, --purge                  Whether to purge the
                               default request queue, dataset and key-value store
                               before the run starts.
                               For crawlee projects, this is the default behavior,
                               and the flag is optional.
                               Use `--no-purge` to keep the storage folder intact.
      --resurrect              Whether to keep the default
                               request queue, dataset and key-value store before the
                               run starts.
      --server                 Run the Actor the way the
                               platform starts it for its server interface: sets
                               APIFY_META_ORIGIN=STANDBY and the web server port,
                               then sends the readiness probe and prints the local
                               URL.
```

##### `apify validate-schema`

```sh
DESCRIPTION
  Validates Actor schemas.

  When a path argument is provided, validates only the input schema at that 
  path.

  When no path is provided, validates all schemas found in '.actor/actor.json':
    - Input schema (from "input" key or default locations)
    - Dataset schema (from "storages.dataset")
    - Output schema (from "output")
    - Key-Value Store schema (from "storages.keyValueStore")

USAGE
  $ apify validate-schema [path]

ARGUMENTS
  path  Optional path to your INPUT_SCHEMA.json file. If not provided,
        validates all schemas in '.actor/actor.json'.
```

##### `apify runtime`

```sh
DESCRIPTION
  Manages the Actor runtime, a self-contained local Apify platform running as a 
  container on Docker or Podman.
  For setup and usage, see 
  https://docs.apify.com/actors/development/test-and-debug/actor-runtime.

  NOTE: This command is experimental and might change in future releases.

SUBCOMMANDS
  runtime install     Installs the Actor runtime: verifies
                      your machine has a working container engine (Docker or
                      Podman) and downloads the Actor runtime image.
  runtime start       Starts the Actor runtime, a local Apify
                      platform running as a container on Docker or Podman.
  runtime stop        Stops the Actor runtime container
                      started with 'apify runtime start --detach'.
  runtime status      Prints whether the Actor runtime is
                      running, the ports it publishes, the host directory it keeps
                      its data in, and which API the Apify CLI currently talks to.
  runtime connect     Sends all Apify CLI commands to the
                      local Actor runtime instead of the Apify platform. Applies
                      in every terminal until you run 'apify runtime disconnect'.
                      Your login stays the same.
  runtime disconnect  Disconnects the Apify CLI from the local
                      Actor runtime, so commands go to the Apify platform again.
                      In a shell where APIFY_CLIENT_BASE_URL or APIFY_CONSOLE_URL
                      is set, those still apply.
  runtime skill       Prints the Agent Skill that teaches
                      coding agents how to use the Actor runtime.
```

##### `apify runtime install`

```sh
DESCRIPTION
  Installs the Actor runtime: verifies your machine has a working container 
  engine (Docker or Podman) and downloads the Actor runtime image.
  Tagged images are always re-checked against the registry, so an outdated local
   copy gets updated.
  'apify runtime start' then runs the image installed last.
  Requires Docker or Podman. For installation steps, see 
  https://docs.docker.com/get-started/get-docker/ or 
  https://podman.io/docs/installation.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime install [image] [-f]

ARGUMENTS
  image  Container image to install as the Actor runtime. Defaults to
         'apify/actor-runtime:latest'.

FLAGS
  -f, --force  Re-download the Actor runtime image even if it's already
               present.
```

##### `apify runtime start`

```sh
DESCRIPTION
  Starts the Actor runtime, a local Apify platform running as a container on 
  Docker or Podman.
  If the runtime isn't installed yet, installs it first.
  By default, the API runs on http://localhost:3333/ and the Console on 
  http://localhost:3000/. Use --api-port and --console-port to change them.
  To send CLI commands to the runtime, run 'apify runtime connect'.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime start [--api-port <value>]
                        [--console-port <value>] [--data-dir <value>] [-d]

FLAGS
      --api-port=<value>      Host port for the runtime API.
                              Defaults to the port of the previous start, else 3333.
      --console-port=<value>  Host port for the runtime
                              console. Defaults to the port of the previous start,
                              else 3000.
      --data-dir=<value>      Host directory mounted as the
                              runtime data directory (storages, builds and run
                              records). Defaults to ~/.apify/actor-runtime/data.
  -d, --detach                Run the runtime container
                              in the background. Stop it with 'apify runtime stop'.
```

##### `apify runtime stop`

```sh
DESCRIPTION
  Stops the Actor runtime container started with 'apify runtime start --detach'.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime stop
```

##### `apify runtime status`

```sh
DESCRIPTION
  Prints whether the Actor runtime is running, the ports it publishes, the host 
  directory it keeps its data in, and which API the Apify CLI currently talks 
  to.
  Exits with code 1 when the runtime isn't running, so scripts can test for it.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime status [--json]

FLAGS
      --json  Format the command output as JSON.
```

##### `apify runtime connect`

```sh
DESCRIPTION
  Sends all Apify CLI commands to the local Actor runtime instead of the Apify 
  platform. Applies in every terminal until you run 'apify runtime disconnect'. 
  Your login stays the same.
  In a shell where APIFY_CLIENT_BASE_URL or APIFY_CONSOLE_URL is set, those 
  variables override this setting.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime connect
```

##### `apify runtime disconnect`

```sh
DESCRIPTION
  Disconnects the Apify CLI from the local Actor runtime, so commands go to the 
  Apify platform again. In a shell where APIFY_CLIENT_BASE_URL or 
  APIFY_CONSOLE_URL is set, those still apply.
  The runtime keeps running. To stop it, run 'apify runtime stop'.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime disconnect
```

##### `apify runtime skill`

```sh
DESCRIPTION
  Prints the Agent Skill that teaches coding agents how to use the Actor 
  runtime.
  The skill comes with the runtime image, so it always matches the version you 
  have installed. The runtime doesn't need to be running.
  To keep the skill available to your agents in later sessions, use --install. 
  It writes the skill to every agent skills directory it finds.

  NOTE: This command is experimental and might change in future releases.

USAGE
  $ apify runtime skill [--install] [--raw]

FLAGS
      --install  Write the skill into every agent skills directory found,
                 instead of printing it.
      --raw      Print the file exactly as it ships, frontmatter and all,
                 with no added header.
```

##### `apify actor`

```sh
DESCRIPTION
  Runtime data operations intended to be called from inside a running Actor: 
  read input, push data, get/set records in the default key-value store, charge 
  pay-per-event, generate schema types.

  For platform-level management (deploy, list, call Actors), see 'apify actors' 
  (plural).

SUBCOMMANDS
  actor set-value              Sets or removes a
                               record in the default key-value store associated
                               with the Actor run.
  actor push-data              Saves data to Actor's
                               run default dataset.
  actor get-value              Gets a value from the
                               default key-value store associated with the Actor
                               run.
  actor get-public-url         Get an HTTP URL that
                               allows public access to a key-value store item.
  actor get-input              Gets the Actor input
                               value from the default key-value store associated
                               with the Actor run.
  actor charge                 Charge for a specific
                               event in a pay-per-event Actor run.
  actor calculate-memory       Calculates the Actor’s
                               dynamic memory usage based on a memory expression
                               from actor.json, input data, and run options.
  actor generate-schema-types  Generate TypeScript
                               types from Actor schemas.
```

##### `apify actor calculate-memory`

```sh
DESCRIPTION
  Calculates the Actor’s dynamic memory usage based on a memory expression from 
  actor.json, input data, and run options.

USAGE
  $ apify actor calculate-memory [--build <value>]
                                 [--default-memory-mbytes <value>]
                                 [--input <value>] [--max-items <value>]
                                 [--max-total-charge-usd <value>]
                                 [--timeout-secs <value>]

FLAGS
      --build=<value>                  Actor build
                                       version or build tag to evaluate the
                                       expression with.
      --default-memory-mbytes=<value>
                                       Memory-calculation expression (in MB). If
                                       omitted, the value is loaded from the
                                       actor.json file.
      --input=<value>                  Path to the
                                       input JSON file used for the calculation.
      --max-items=<value>              Maximum
                                       number of items Actor can output.
      --max-total-charge-usd=<value>   Maximum
                                       total charge in USD.
      --timeout-secs=<value>           Maximum run
                                       timeout, in seconds.
```

##### `apify actor charge`

```sh
DESCRIPTION
  Charge for a specific event in a pay-per-event Actor run.

USAGE
  $ apify actor charge <eventName> [--count <value>]
                       [--idempotency-key <value>] [--test-pay-per-event]

ARGUMENTS
  eventName  Name of the event to charge for.

FLAGS
      --count=<value>            Number of events to
                                 charge.
      --idempotency-key=<value>  Idempotency key for the
                                 charge request.
      --test-pay-per-event       Test pay-per-event
                                 charging without actually charging.
```

##### `apify actor generate-schema-types`

```sh
DESCRIPTION
  Generate TypeScript types from Actor schemas.

  Generates types from the input schema and, when no custom path is provided,
  also from the Dataset, Output (experimental), and Key-Value Store 
  (experimental)
  schemas defined in '.actor/actor.json'.

  Reads the input schema from one of these locations (in priority order):
    1. Object in '.actor/actor.json' under "input" key
    2. JSON file path in '.actor/actor.json' "input" key
    3. .actor/INPUT_SCHEMA.json
    4. INPUT_SCHEMA.json

  Optionally specify a custom schema file path, or a directory path.
  When a directory is provided, all schemas are discovered from it
  just as if the command were run from that directory with no argument.

USAGE
  $ apify actor generate-schema-types [path]
                                      [--all-optional] [-o <value>] [--strict]

ARGUMENTS
  path  Optional path to an input schema file or a directory containing
        Actor schemas. If a directory is given, all schema types are generated
        from it. If not provided, searches default locations in the current
        directory.

FLAGS
      --all-optional    Mark all properties as optional in
                        generated types.
  -o, --output=<value>  Directory where the generated files
                        should be outputted. Defaults to src/__generated__/actor/ to
                        stay within the typical tsconfig rootDir.
      --strict          Whether generated interfaces should be
                        strict (no index signature [key: string]: unknown).
```

##### `apify actor get-input`

```sh
DESCRIPTION
  Gets the Actor input value from the default key-value store associated with 
  the Actor run.

USAGE
  $ apify actor get-input
```

##### `apify actor get-public-url`

```sh
DESCRIPTION
  Get an HTTP URL that allows public access to a key-value store item.

USAGE
  $ apify actor get-public-url <key>

ARGUMENTS
  key  Key of the record in the key-value store.
```

##### `apify actor get-value`

```sh
DESCRIPTION
  Gets a value from the default key-value store associated with the Actor run.

USAGE
  $ apify actor get-value <key>

ARGUMENTS
  key  Key of the record in the key-value store.
```

##### `apify actor push-data`

```sh
DESCRIPTION
  Saves data to Actor's run default dataset.

USAGE
  $ apify actor push-data [item]

ARGUMENTS
  item  JSON string with one object or array of objects containing data to
        be stored in the default dataset.
```

##### `apify actor set-value`

```sh
DESCRIPTION
  Sets or removes a record in the default key-value store associated with the 
  Actor run.

USAGE
  $ apify actor set-value <key> [value] [-c <value>]

ARGUMENTS
  key    Key of the record in key-value store.
  value  Record data, which can be one of the following values:
         - If empty, the record in the key-value store is deleted.
         - If no `contentType` flag is specified, value is expected to be any JSON
         string value.
         - If options.contentType is set, value is taken as is.

FLAGS
  -c, --content-type=<value>  Specifies a custom MIME
                              content type of the record. By default
                              "application/json" is used.
```
<!-- actor-dev-commands-end -->
<!-- prettier-ignore-end -->

### Actor management

These commands let you manage Actors on Apify platform. They provide functionality for deployment, execution, monitoring, and maintenance of your Actors in the cloud environment.

<!-- prettier-ignore-start -->
<!-- actor-basic-commands-start -->
##### `apify actors`

```sh
DESCRIPTION
  Search, list, deploy, and call Actors on the Apify platform.
  For runtime operations inside a running Actor (push-data, get-input, 
  set-value...), see 'apify actor' (singular).

SUBCOMMANDS
  actors start   Starts Actor remotely and returns run details
                 immediately.
  actors rm      Permanently removes an Actor from your account.
  actors search  Searches Actors in the Apify Store.
  actors push    Deploys Actor to Apify platform using settings
                 from '.actor/actor.json'.
  actors pull    Download Actor code to current directory. Clones
                 Git repositories or fetches Actor files based on the source type.
  actors ls      Prints a list of recently executed Actors or
                 Actors you own.
  actors info    Get information about an Actor.
  actors call    Executes Actor remotely using your authenticated
                 account.
  actors build   Creates a new build of the Actor.
```

##### `apify actors ls`

```sh
DESCRIPTION
  Prints a list of recently executed Actors or Actors you own.

USAGE
  $ apify actors ls [--desc] [--json] [--limit <value>] [--my]
                    [--offset <value>] [--profile <value>]

FLAGS
      --desc             Sort Actors in descending order.
      --json             Format the command output as JSON.
      --limit=<value>    Number of Actors that will be listed.
      --my               Whether to list Actors made by the
                         logged in user.
      --offset=<value>   Number of Actors that will be skipped.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify actors search`

```sh
DESCRIPTION
  Searches Actors in the Apify Store.

  Searches the Apify Store for Actors matching the given query. Results can be 
  filtered by category, author, pricing model, and more. This command does not 
  require authentication.

USAGE
  $ apify actors search [query] [--category <value>]
                        [--json] [--limit <value>] [--offset <value>]
                        [--pricing-model
                        FREE|FLAT_PRICE_PER_MONTH|PRICE_PER_DATASET_ITEM|PAY_PER_EVENT]
                        [--sort-by relevance|popularity|newest|lastUpdate]
                        [--username <value>]

ARGUMENTS
  query  Search query to find Actors by title, name, description, username,
         or readme.

FLAGS
      --category=<value>        Filter by category (e.g.
                                AI).
      --json                    Format the command output
                                as JSON.
      --limit=<value>           Maximum number of results
                                to return.
      --offset=<value>          Number of results to skip
                                for pagination.
      --pricing-model=<option>  Filter by pricing model.
                                <options:
                                FREE|FLAT_PRICE_PER_MONTH|PRICE_PER_DATASET_ITEM|PAY_PER_EVENT>
      --sort-by=<option>        Sort order for the
                                results.
                                <options: relevance|popularity|newest|lastUpdate>
      --username=<value>        Filter by Actor author
                                username.
```

##### `apify actors rm`

```sh
DESCRIPTION
  Permanently removes an Actor from your account.

USAGE
  $ apify actors rm <actorId> [--profile <value>] [-y]

ARGUMENTS
  actorId  The Actor ID to delete.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```
<!-- actor-basic-commands-end -->
<!-- prettier-ignore-end -->

#### Actor deployment

These commands handle the deployment workflow of Actors to Apify platform. Use them to push local changes, pull remote Actors, and manage Actor versions and builds.

<!-- prettier-ignore-start -->
<!-- actor-deploy-commands-start -->
##### `apify actors push` / `apify push`

```sh
DESCRIPTION
  Deploys Actor to Apify platform using settings from '.actor/actor.json'.
  Files under '3' MB upload as "Multiple source files"; larger projects upload 
  as ZIP file.
  Files matched by .gitignore and .actorignore are excluded. Use negation 
  patterns (e.g. !dist/) in .actorignore to force-include git-ignored files. 
  .env and .env.* files are never uploaded, except .env.example.
  If "dockerContextDir" leads outside the Actor folder (a monorepo Actor), push 
  uploads the whole Git repository: the Actor folder as above, and everything 
  else that Git tracks or doesn't ignore (.actorignore doesn't apply there). 
  Outside Git, it uploads the whole Docker context as above.
  Use --force to override newer remote versions.

USAGE
  $ apify actors push [actorId] [--all]
                      [--allow-missing-secrets] [--apply-env-vars-to-build]
                      [-b <value>] [--dir <value>] [-f] [--json] [--open]
                      [--profile <value>] [-v <value>] [-w <value>]

ARGUMENTS
  actorId  Name or ID of the Actor to push (e.g. "apify/hello-world" or
           "E2jjCZBezvAZnX8Rb"). If not provided, the command will create or
           modify the Actor with the name specified in '.actor/actor.json' file.

FLAGS
      --all                      Push every Actor found
                                 in the subdirectories, except the ones ignored by
                                 .gitignore. Works only from a directory without an
                                 Actor config of its own.
      --allow-missing-secrets    Allow the command to
                                 continue even when secret values are not found in
                                 the local secrets storage.
      --apply-env-vars-to-build  Make the environment
                                 variables also available to the Actor build
                                 process. Use --no-apply-env-vars-to-build to turn
                                 the setting off. Overrides the value of the
                                 'applyEnvVarsToBuild' field in the
                                 '.actor/actor.json' file. When both the field and
                                 the flag are omitted, the setting currently stored
                                 on the platform is kept.
  -b, --build-tag=<value>        Build tag to be
                                 applied to the successful Actor build. By default,
                                 it is taken from the '.actor/actor.json' file.
      --dir=<value>              Directory where the
                                 Actor is located.
  -f, --force                    Push an Actor even
                                 when the local files are older than the Actor on
                                 the platform, or when the Actor builds from a Git
                                 repository.
      --json                     Format the command
                                 output as JSON.
      --open                     Whether to open the
                                 browser automatically to the Actor details page.
      --profile=<value>          The stored account to
                                 use for this command, by name or user ID. See
                                 "apify auth list".
  -v, --version=<value>          Actor version number
                                 to which the files should be pushed. By default, it
                                 is taken from the '.actor/actor.json' file.
  -w, --wait-for-finish=<value>  In seconds, how long
                                 to wait for the build to finish. If no value
                                 passed, it waits forever. To return as soon as the
                                 build is queued (fire-and-forget), pass 0. The exit
                                 code reflects the build outcome only — if the wait
                                 elapses with the build still running, the command
                                 exits 0; check status via the printed link or
                                 --json output.
```

##### `apify actors pull` / `apify pull`

```sh
DESCRIPTION
  Download Actor code to current directory. Clones Git repositories or fetches 
  Actor files based on the source type.

USAGE
  $ apify actors pull [actorId] [--dir <value>]
                      [--profile <value>] [-v <value>]

ARGUMENTS
  actorId  Name or ID of the Actor to run (e.g. "apify/hello-world" or
           "E2jjCZBezvAZnX8Rb"). If not provided, the command will update the
           Actor in the current directory based on its name in ".actor/actor.json"
           file.

FLAGS
      --dir=<value>      Directory where the Actor should be
                         pulled to.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --version=<value>  Actor version number which will be
                         pulled, e.g. 1.2. Default: the highest version.
```

##### `apify actors call` / `apify call`

```sh
DESCRIPTION
  Executes Actor remotely using your authenticated account.
  Reads input from local key-value store by default.
  To inspect the input schema before creating a JSON input, use "apify actors 
  info <actor> --input".

USAGE
  $ apify actors call [actorId] [-b <value>] [--dev-folder]
                      [-i <value> | -f <value>] [--json] [-m <value>] [-o]
                      [--profile <value>] [-s] [-t <value>]

ARGUMENTS
  actorId  Name or ID of the Actor to run (e.g. "my-actor",
           "apify/hello-world" or "E2jjCZBezvAZnX8Rb"). If not provided, the
           command runs the remote Actor specified in the '.actor/actor.json'
           file.

FLAGS
  -b, --build=<value>       Tag or number of the build to
                            run (e.g. "latest" or "1.2.34").
      --dev-folder          Experimental, local Actor runtime
                            only: mount the Actor's registered live dev folder into
                            the run, so it picks up local edits (the default). Use
                            --no-dev-folder to run from the built image alone this
                            once; the registration itself stays. Ignored when
                            calling on the Apify platform.
  -i, --input=<value>       Optional inline JSON object
                            input for the Actor. To avoid shell parsing issues, wrap
                            the JSON in quotes. For JSON files, use --input-file.
  -f, --input-file=<value>  Optional path to a JSON file
                            with input for the Actor. To read from standard input
                            and wait until all input arrives, use `-`. Without this
                            flag or `--input`, the CLI still reads standard input,
                            but stops waiting if input is slow to start or pauses.
      --json                Format the command output as JSON.
  -m, --memory=<value>      Amount of memory allocated for
                            the Actor run, in megabytes.
  -o, --output-dataset      Prints out the entire default
                            dataset on successful run of the Actor.
      --profile=<value>     The stored account to use for this
                            command, by name or user ID. See "apify auth list".
  -s, --silent              Prevents printing the logs of
                            the Actor run to the console.
  -t, --timeout=<value>     Timeout for the Actor run in
                            seconds. Zero value means there is no timeout.
```

##### `apify actors start`

```sh
DESCRIPTION
  Starts Actor remotely and returns run details immediately.
  Uses authenticated account and local key-value store for input.

USAGE
  $ apify actors start [actorId] [-b <value>]
                       [-i <value> | --input-file <value>] [--json] [-m <value>]
                       [--profile <value>] [-t <value>]

ARGUMENTS
  actorId  Name or ID of the Actor to run (e.g. "my-actor",
           "apify/hello-world" or "E2jjCZBezvAZnX8Rb"). If not provided, the
           command runs the remote Actor specified in the '.actor/actor.json'
           file.

FLAGS
  -b, --build=<value>       Tag or number of the build to
                            run (e.g. "latest" or "1.2.34").
  -i, --input=<value>       Optional JSON input to be
                            given to the Actor.
      --input-file=<value>  Optional path to a JSON file with
                            input for the Actor. To read from standard input and
                            wait until all input arrives, use `-`. Without this flag
                            or `--input`, the CLI still reads standard input, but
                            stops waiting if input is slow to start or pauses.
      --json                Format the command output as JSON.
  -m, --memory=<value>      Amount of memory allocated for
                            the Actor run, in megabytes.
      --profile=<value>     The stored account to use for this
                            command, by name or user ID. See "apify auth list".
  -t, --timeout=<value>     Timeout for the Actor run in
                            seconds. Zero value means there is no timeout.
```

##### `apify actors info`

```sh
DESCRIPTION
  Get information about an Actor.

USAGE
  $ apify actors info <actorId> [--input | --readme] [--json]
                      [--profile <value>]

ARGUMENTS
  actorId  The ID of the Actor to return information about.

FLAGS
      --input            Return the Actor input schema.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --readme           Return the Actor README.
```
<!-- actor-deploy-commands-end -->
<!-- prettier-ignore-end -->

#### Actor environment variables

Use these commands to manage the environment variables of an Actor version on Apify platform, and to keep them in sync with a local `.env` file.

<!-- prettier-ignore-start -->
<!-- actor-env-commands-start -->
##### `apify env`

```sh
DESCRIPTION
  Manage the environment variables of an Actor version on the Apify platform, 
  and keep them in sync with a local .env file. Changes need a rebuild before 
  runs see them.

SUBCOMMANDS
  env ls    Lists the env vars of an Actor version on the Apify
            platform. Secret values stay hidden.
  env set   Creates or updates an env var on an Actor version.
  env rm    Deletes an env var from an Actor version.
  env push  Uploads .env to an Actor version.
  env pull  Writes the env vars of an Actor version into .env. Secret
            values can't be read back, so their keys are written empty. In an
            existing .env, it updates plain variables and keeps the local value of
            secrets and of keys that exist only locally.
  env diff  Compares .env with the env vars of an Actor version. Exits
            with 0 when they're in sync and with 2 on any difference, so it fits
            pre-commit hooks and CI. Any other exit code is an error. Secrets are
            compared by name only. Values are never printed.
```

##### `apify env ls`

```sh
DESCRIPTION
  Lists the env vars of an Actor version on the Apify platform. Secret values 
  stay hidden.

USAGE
  $ apify env ls [--actor <value>] [--dir <value>] [--json]
                 [--profile <value>] [-v <value>]

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
```

##### `apify env set`

```sh
DESCRIPTION
  Creates an env var on an Actor version, or updates it when it exists. A new 
  env var is a secret unless --plain is passed, and an existing one keeps its 
  type unless --plain or --secret is passed. The value comes from a prompt or 
  from standard input, never from an argument, so it stays out of the shell 
  history. Rebuild the Actor before runs see the change.

USAGE
  $ apify env set <name> [--actor <value>] [--dir <value>]
                  [--json] [--plain] [--profile <value>] [--secret] [-v <value>]

ARGUMENTS
  name  Name of the env var.

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --plain            Store the value as plain text, which
                         apify env ls and Apify Console show. Without --plain or
                         --secret, a new env var is a secret and an existing one
                         keeps its type. Can't be combined with --secret.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --secret           Store the value as a secret, which the
                         CLI and Apify Console never show. New env vars are secrets
                         anyway, so use it to turn an existing plain env var into a
                         secret.
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
```

##### `apify env rm`

```sh
DESCRIPTION
  Deletes an env var from an Actor version. Rebuild the Actor before runs see 
  the change.

USAGE
  $ apify env rm <name> [--actor <value>] [--dir <value>] [--json]
                 [--profile <value>] [-v <value>] [-y]

ARGUMENTS
  name  Name of the env var.

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify env push`

```sh
DESCRIPTION
  Uploads .env to an Actor version. Shows the changes and asks before it makes 
  them. Adds and updates env vars; --prune also deletes the ones that aren't in 
  .env. New env vars are secrets unless --plain is passed. Keys with an empty 
  value are skipped. Rebuild the Actor before runs see the change.

USAGE
  $ apify env push [--actor <value>] [--dir <value>] [--json]
                   [--plain] [--profile <value>] [--prune] [--secret]
                   [-v <value>] [-y]

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --plain            Create new env vars as plain text
                         instead of secrets. Existing env vars keep their type.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --prune            Also delete env vars on the platform
                         that aren't in .env.
      --secret           Create new env vars as secrets. This is
                         the default, so the flag only says it out loud. Existing
                         env vars keep their type.
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify env pull`

```sh
DESCRIPTION
  Writes the env vars of an Actor version into .env. Secret values can't be read
   back, so their keys are written empty. In an existing .env, it updates plain 
  variables and keeps the local value of secrets and of keys that exist only 
  locally.

USAGE
  $ apify env pull [--actor <value>] [--dir <value>] [--json]
                   [--profile <value>] [-v <value>] [-y]

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify env diff`

```sh
DESCRIPTION
  Compares .env with the env vars of an Actor version. Exits with 0 when they're
   in sync and with 2 on any difference, so it fits pre-commit hooks and CI. Any
   other exit code is an error. Secrets are compared by name only. Values are 
  never printed.

USAGE
  $ apify env diff [--actor <value>] [--dir <value>] [--json]
                   [--profile <value>] [-v <value>]

FLAGS
      --actor=<value>    ID or "username/name" of the Actor. Use
                         it to target an Actor without a local project.
      --dir=<value>      Directory of the Actor and its .env
                         file. Use it to pick an Actor folder in a monorepo.
                         Defaults to the current directory.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --version=<value>  Actor version. In an Actor directory
                         it defaults to "version" in '.actor/actor.json', then to
                         0.0. With --actor it defaults to the Actor's only version;
                         pass it when the Actor has several.
```
<!-- actor-env-commands-end -->
<!-- prettier-ignore-end -->

#### Actor builds

Use these commands to manage Actor build processes. They help you create, monitor, and maintain versioned snapshots of your Actors that can be executed on Apify platform.

<!-- prettier-ignore-start -->
<!-- actor-build-commands-start -->
##### `apify builds`

```sh
DESCRIPTION
  Create, inspect, tag, and delete Actor builds on the Apify platform.

SUBCOMMANDS
  builds add-tag     Adds a tag to a specific Actor build.
  builds remove-tag  Removes a tag from a specific Actor build.
  builds rm          Permanently removes an Actor build from
                     the Apify platform.
  builds ls          Lists all builds of the Actor.
  builds log         Prints the log of a specific build.
  builds info        Prints information about a specific build.
  builds create      Creates a new build of the Actor.
  builds wait        Waits for an Actor build to reach a
                     terminal status (SUCCEEDED, FAILED, ABORTED, TIMED-OUT).
```

##### `apify builds add-tag`

```sh
DESCRIPTION
  Adds a tag to a specific Actor build.

USAGE
  $ apify builds add-tag -b <value> -t <value>
                         [--profile <value>]

FLAGS
  -b, --build=<value>    The build ID to tag.
  -t, --tag=<value>      The tag to add to the build.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify builds create` / `apify actors build`

```sh
DESCRIPTION
  Creates a new build of the Actor.

USAGE
  $ apify builds create [actorId] [--json] [--log]
                        [--profile <value>] [--tag <value>] [--version <value>]
                        [--wait]

ARGUMENTS
  actorId  Optional Actor ID or Name to trigger a build for. By default,
           it will use the Actor from the current directory.

FLAGS
      --json             Format the command output as JSON.
      --log              Whether to print out the build log after
                         the build is triggered.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --tag=<value>      Build tag to be applied to the
                         successful Actor build. By default, this is "latest".
      --version=<value>  Optional Actor Version to build. By
                         default, this will be inferred from the tag, but this flag
                         is required when multiple versions have the same tag.
      --wait             Wait for the build to reach a terminal
                         status. Returns exit code 0 only when the build SUCCEEDED.
```

##### `apify builds info`

```sh
DESCRIPTION
  Prints information about a specific build.

USAGE
  $ apify builds info <buildId> [--json] [--profile <value>]

ARGUMENTS
  buildId  The build ID to get information about.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify builds log`

```sh
DESCRIPTION
  Prints the log of a specific build.

USAGE
  $ apify builds log <buildId> [--profile <value>]

ARGUMENTS
  buildId  The build ID to get the log from.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify builds ls`

```sh
DESCRIPTION
  Lists all builds of the Actor.

USAGE
  $ apify builds ls [actorId] [-c] [--desc] [--json]
                    [--limit <value>] [--offset <value>] [--profile <value>]

ARGUMENTS
  actorId  Optional Actor ID or Name to list runs for. By default, it
           will use the Actor from the current directory.

FLAGS
  -c, --compact          Display a compact table.
      --desc             Sort builds in descending order.
      --json             Format the command output as JSON.
      --limit=<value>    Number of builds that will be listed.
      --offset=<value>   Number of builds that will be skipped.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify builds remove-tag`

```sh
DESCRIPTION
  Removes a tag from a specific Actor build.

USAGE
  $ apify builds remove-tag -b <value> -t <value>
                            [--profile <value>] [-y]

FLAGS
  -b, --build=<value>    The build ID to remove the tag from.
  -t, --tag=<value>      The tag to remove from the build.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify builds rm`

```sh
DESCRIPTION
  Permanently removes an Actor build from the Apify platform.

USAGE
  $ apify builds rm <buildId> [--profile <value>] [-y]

ARGUMENTS
  buildId  The build ID to delete.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify builds wait`

```sh
DESCRIPTION
  Waits for an Actor build to reach a terminal status (SUCCEEDED, FAILED, 
  ABORTED, TIMED-OUT).
  Returns exit code 0 only when the build SUCCEEDED. Designed for CI and agentic
   workflows.

USAGE
  $ apify builds wait <buildId> [--json]
                      [--poll-interval <value>] [--profile <value>] [-t <value>]

ARGUMENTS
  buildId  The build ID to wait for.

FLAGS
      --json                   Format the command output as
                               JSON.
      --poll-interval=<value>  In seconds, how often to
                               poll the platform. Defaults to 2.
      --profile=<value>        The stored account to use
                               for this command, by name or user ID. See "apify auth
                               list".
  -t, --timeout=<value>        In seconds, how long to
                               wait before giving up. If skipped, it waits
                               indefinitely.
```
<!-- actor-build-commands-end -->
<!-- prettier-ignore-end -->

#### Actor runs

These commands control Actor execution on Apify platform. Use them to start, monitor, and manage Actor runs, including accessing logs and handling execution states.

<!-- prettier-ignore-start -->
<!-- actor-run-commands-start -->
##### `apify runs`

```sh
DESCRIPTION
  Inspect, abort, resurrect, or delete existing Actor runs.
  Does not start new runs — use 'apify call' (synchronous) or 'apify actors 
  start' (asynchronous) for that.

SUBCOMMANDS
  runs abort      Aborts an Actor run.
  runs info       Prints information about an Actor run.
  runs log        Prints the log of a specific run.
  runs ls         Lists all runs of the Actor.
  runs resurrect  Resurrects an aborted or finished Actor Run.
  runs rm         Deletes an Actor Run.
  runs wait       Waits for an Actor run to reach a terminal
                  status (SUCCEEDED, FAILED, ABORTED, TIMED-OUT).
```

##### `apify runs abort`

```sh
DESCRIPTION
  Aborts an Actor run.

USAGE
  $ apify runs abort <runId> [-f] [--json] [--profile <value>]

ARGUMENTS
  runId  The run ID to abort.

FLAGS
  -f, --force            Whether to force the run to abort
                         immediately, instead of gracefully.
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify runs info`

```sh
DESCRIPTION
  Prints information about an Actor run.

USAGE
  $ apify runs info <runId> [--json] [--profile <value>] [-v]

ARGUMENTS
  runId  The run ID to print information about.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -v, --verbose          Prints more in-depth information
                         about the Actor run.
```

##### `apify runs log`

```sh
DESCRIPTION
  Prints the log of a specific run.

USAGE
  $ apify runs log <runId> [--profile <value>]

ARGUMENTS
  runId  The run ID to get the log from.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify runs ls`

```sh
DESCRIPTION
  Lists all runs of the Actor.

USAGE
  $ apify runs ls [actorId] [-c] [--desc] [--json]
                  [--limit <value>] [--offset <value>] [--profile <value>]

ARGUMENTS
  actorId  Optional Actor ID or Name to list runs for. By default, it
           will use the Actor from the current directory.

FLAGS
  -c, --compact          Display a compact table.
      --desc             Sort runs in descending order.
      --json             Format the command output as JSON.
      --limit=<value>    Number of runs that will be listed.
      --offset=<value>   Number of runs that will be skipped.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify runs resurrect`

```sh
DESCRIPTION
  Resurrects an aborted or finished Actor Run.

USAGE
  $ apify runs resurrect <runId> [--json]
                         [--profile <value>]

ARGUMENTS
  runId  The run ID to resurrect.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify runs rm`

```sh
DESCRIPTION
  Deletes an Actor Run.

USAGE
  $ apify runs rm <runId> [--profile <value>] [-y]

ARGUMENTS
  runId  The run ID to delete.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify runs wait`

```sh
DESCRIPTION
  Waits for an Actor run to reach a terminal status (SUCCEEDED, FAILED, ABORTED,
   TIMED-OUT).
  Returns exit code 0 only when the run SUCCEEDED. Designed for CI and agentic 
  workflows.

USAGE
  $ apify runs wait <runId> [--json] [--poll-interval <value>]
                    [--profile <value>] [-t <value>]

ARGUMENTS
  runId  The run ID to wait for.

FLAGS
      --json                   Format the command output as
                               JSON.
      --poll-interval=<value>  How often to poll the
                               platform, in seconds. Defaults to 2.
      --profile=<value>        The stored account to use
                               for this command, by name or user ID. See "apify auth
                               list".
  -t, --timeout=<value>        Maximum seconds to wait
                               before giving up. Without this flag the command waits
                               indefinitely.
```
<!-- actor-run-commands-end -->
<!-- prettier-ignore-end -->

### Storage

These commands manage data storage on Apify platform. Use them to work with datasets, key-value stores, and request queues for persistent data storage and retrieval.

#### Datasets

Use these commands to manage datasets, which provide structured storage for tabular data. They enable creation, modification, and data manipulation within datasets.

<!-- prettier-ignore-start -->
<!-- dataset-commands-start -->
##### `apify datasets`

```sh
DESCRIPTION
  Manage Apify datasets — create, list, rename, delete, push items, and download
   items in various formats.

SUBCOMMANDS
  datasets create      Creates a new dataset for storing
                       structured data on your account.
  datasets get-items   Retrieves dataset items in specified
                       format (JSON, CSV, etc).
  datasets ls          Prints all datasets on your account.
  datasets info        Prints information about a specific
                       dataset.
  datasets rm          Permanently removes a dataset.
  datasets rename      Change the dataset name or remove the
                       name with --unname flag.
  datasets push-items  Adds data items to specified dataset.
                       Accepts single object or array of objects.
```

##### `apify datasets create`

```sh
DESCRIPTION
  Creates a new dataset for storing structured data on your account.

USAGE
  $ apify datasets create [datasetName] [--json]
                          [--profile <value>]

ARGUMENTS
  datasetName  Optional name for the Dataset.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify datasets get-items`

```sh
DESCRIPTION
  Retrieves dataset items in specified format (JSON, CSV, etc).

USAGE
  $ apify datasets get-items <datasetId>
                             [--format json|jsonl|csv|html|rss|xml|xlsx]
                             [--limit <value>] [--offset <value>]
                             [--profile <value>]

ARGUMENTS
  datasetId  The ID of the Dataset to export the items for.

FLAGS
      --format=<option>  The format of the returned output. By
                         default, it is set to 'json'.
                         <options: json|jsonl|csv|html|rss|xml|xlsx>
      --limit=<value>    The amount of elements to get from the
                         dataset. By default, it will return all available items.
      --offset=<value>   The offset in the dataset where to start
                         getting items.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify datasets info`

```sh
DESCRIPTION
  Prints information about a specific dataset.

USAGE
  $ apify datasets info <storeId> [--json]
                        [--profile <value>]

ARGUMENTS
  storeId  The dataset store ID to print information about.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify datasets ls`

```sh
DESCRIPTION
  Prints all datasets on your account.

USAGE
  $ apify datasets ls [--desc] [--json] [--limit <value>]
                      [--offset <value>] [--profile <value>] [--unnamed]

FLAGS
      --desc             Sorts datasets in descending order.
      --json             Format the command output as JSON.
      --limit=<value>    Number of datasets that will be listed.
      --offset=<value>   Number of datasets that will be skipped.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --unnamed          Lists datasets that don't have a name
                         set.
```

##### `apify datasets push-items`

```sh
DESCRIPTION
  Adds data items to specified dataset. Accepts single object or array of 
  objects.

USAGE
  $ apify datasets push-items <nameOrId> [item]
                              [--profile <value>]

ARGUMENTS
  nameOrId  The dataset ID or name to push the objects to.
  item      The object or array of objects to be pushed.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify datasets rename`

```sh
DESCRIPTION
  Change the dataset name or remove the name with --unname flag.

USAGE
  $ apify datasets rename <nameOrId> [newName]
                          [--profile <value>] [--unname]

ARGUMENTS
  nameOrId  The dataset ID or name to delete.
  newName   The new name for the dataset.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --unname           Removes the unique name of the dataset.
```

##### `apify datasets rm`

```sh
DESCRIPTION
  Permanently removes a dataset.

USAGE
  $ apify datasets rm <datasetNameOrId> [--profile <value>]
                      [-y]

ARGUMENTS
  datasetNameOrId  The dataset ID or name to delete.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```
<!-- dataset-commands-end -->
<!-- prettier-ignore-end -->

#### Key-value stores

These commands handle key-value store operations. Use them to create stores, manage key-value pairs, and handle persistent storage of arbitrary data types.

<!-- prettier-ignore-start -->
<!-- keyval-commands-start -->
##### `apify key-value-stores`

```sh
DESCRIPTION
  Manage Apify key-value stores — create, list, rename, delete stores, and 
  get/set/delete individual records.

  Alias: kvs.

SUBCOMMANDS
  key-value-stores create        Creates a new
                                 key-value store on your account.
  key-value-stores delete-value  Delete a value
                                 from a key-value store.
  key-value-stores get-value     Retrieves stored
                                 value for specified key. Use --only-content-type
                                 to check MIME type.
  key-value-stores info          Shows information
                                 about a key-value store.
  key-value-stores keys          Lists all keys in
                                 a key-value store.
  key-value-stores ls            Lists all
                                 key-value stores on your account.
  key-value-stores rename        Renames a
                                 key-value store, or removes its unique name.
  key-value-stores rm            Permanently
                                 removes a key-value store.
  key-value-stores set-value     Stores value with
                                 specified key. Set content-type with
                                 --content-type flag.
```

##### `apify key-value-stores create`

```sh
DESCRIPTION
  Creates a new key-value store on your account.

USAGE
  $ apify key-value-stores create
                                  [key-value store name] [--json]
                                  [--profile <value>]

ARGUMENTS
  key-value store name  Optional name for the key-value
                        store.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify key-value-stores delete-value`

```sh
DESCRIPTION
  Delete a value from a key-value store.

USAGE
  $ apify key-value-stores delete-value
                                        <store id> <itemKey> [--profile <value>]
                                        [-y]

ARGUMENTS
  store id  The key-value store ID to delete the value from.
  itemKey   The key of the item in the key-value store.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify key-value-stores get-value`

```sh
DESCRIPTION
  Retrieves stored value for specified key. Use --only-content-type to check 
  MIME type.

USAGE
  $ apify key-value-stores get-value
                                     <keyValueStoreId> <itemKey>
                                     [--only-content-type] [--profile <value>]

ARGUMENTS
  keyValueStoreId  The key-value store ID to get the value from.
  itemKey          The key of the item in the key-value store.

FLAGS
      --only-content-type  Only return the content type of the
                           specified key.
      --profile=<value>    The stored account to use for this
                           command, by name or user ID. See "apify auth list".
```

##### `apify key-value-stores info`

```sh
DESCRIPTION
  Shows information about a key-value store.

USAGE
  $ apify key-value-stores info <storeId> [--json]
                                [--profile <value>]

ARGUMENTS
  storeId  The key-value store ID to print information about.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify key-value-stores keys`

```sh
DESCRIPTION
  Lists all keys in a key-value store.

USAGE
  $ apify key-value-stores keys <storeId>
                                [--exclusive-start-key <value>] [--json]
                                [--limit <value>] [--profile <value>]

ARGUMENTS
  storeId  The key-value store ID to list keys for.

FLAGS
      --exclusive-start-key=<value>  The key to start
                                     the list from.
      --json                         Format the
                                     command output as JSON.
      --limit=<value>                The maximum
                                     number of keys to return.
      --profile=<value>              The stored
                                     account to use for this command, by name or
                                     user ID. See "apify auth list".
```

##### `apify key-value-stores ls`

```sh
DESCRIPTION
  Lists all key-value stores on your account.

USAGE
  $ apify key-value-stores ls [--desc] [--json]
                              [--limit <value>] [--offset <value>]
                              [--profile <value>] [--unnamed]

FLAGS
      --desc             Sorts key-value stores in descending
                         order.
      --json             Format the command output as JSON.
      --limit=<value>    Number of key-value stores that will be
                         listed.
      --offset=<value>   Number of key-value stores that will be
                         skipped.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --unnamed          Lists key-value stores that don't have a
                         name set.
```

##### `apify key-value-stores rename`

```sh
DESCRIPTION
  Renames a key-value store, or removes its unique name.

USAGE
  $ apify key-value-stores rename
                                  <keyValueStoreNameOrId> [newName]
                                  [--profile <value>] [--unname]

ARGUMENTS
  keyValueStoreNameOrId  The key-value store ID or name to
                         delete.
  newName                The new name for the key-value
                         store.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
      --unname           Removes the unique name of the key-value
                         store.
```

##### `apify key-value-stores rm`

```sh
DESCRIPTION
  Permanently removes a key-value store.

USAGE
  $ apify key-value-stores rm <keyValueStoreNameOrId>
                              [--profile <value>] [-y]

ARGUMENTS
  keyValueStoreNameOrId  The key-value store ID or name to
                         delete.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -y, --yes              Answer "yes" to all prompts.
```

##### `apify key-value-stores set-value`

```sh
DESCRIPTION
  Stores value with specified key. Set content-type with --content-type flag.

USAGE
  $ apify key-value-stores set-value <storeId>
                                     <itemKey> [value] [--content-type <value>]
                                     [--profile <value>]

ARGUMENTS
  storeId  The key-value store ID to set the value in.
  itemKey  The key of the item in the key-value store.
  value    The value to set.

FLAGS
      --content-type=<value>  The MIME content type of the
                              value. By default, "application/json" is assumed.
      --profile=<value>       The stored account to use for
                              this command, by name or user ID. See "apify auth
                              list".
```
<!-- keyval-commands-end -->
<!-- prettier-ignore-end -->

#### Request queues

These commands manage request queues, which handle URL processing for web scraping and automation tasks. Use them to maintain lists of URLs with automatic retry mechanisms and state management.

<!-- prettier-ignore-start -->
<!-- reqqueue-commands-start -->
##### `apify request-queues`

```sh
DESCRIPTION
  Manage Apify request queues. No subcommands are available yet.

USAGE
  $ apify request-queues
```
<!-- reqqueue-commands-end -->
<!-- prettier-ignore-end -->

### Tasks

These commands help you manage scheduled and configured Actor runs. Use them to create, modify, and execute predefined Actor configurations as tasks.

<!-- prettier-ignore-start -->
<!-- task-commands-start -->
##### `apify task`

```sh
DESCRIPTION
  Run and publish saved Apify tasks (named Actor configurations). Create and 
  manage tasks in Apify Console.

SUBCOMMANDS
  task run        Executes predefined Actor task remotely using
                  local key-value store for input.
  task publish    Publishes the task on its public landing page.
  task unpublish  Unpublishes the task from its public landing
                  page.
```

##### `apify task run`

```sh
DESCRIPTION
  Executes predefined Actor task remotely using local key-value store for input.
  Customize with --memory and --timeout flags.

USAGE
  $ apify task run <taskId> [-b <value>] [--json] [-m <value>]
                   [--profile <value>] [-t <value>]

ARGUMENTS
  taskId  Name or ID of the Task to run (e.g. "my-task" or
          "E2jjCZBezvAZnX8Rb").

FLAGS
  -b, --build=<value>    Tag or number of the build to run
                         (e.g. "latest" or "1.2.34").
      --json             Format the command output as JSON.
  -m, --memory=<value>   Amount of memory allocated for the
                         Task run, in megabytes.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
  -t, --timeout=<value>  Timeout for the Task run in seconds.
                         Zero value means there is no timeout.
```

##### `apify task publish`

```sh
DESCRIPTION
  Publishes the task on its public landing page.
  The task must belong to a public Actor and have its public display 
  configuration set up on the task Publication tab in Apify Console. Requires 
  write access to the task and to its Actor.

USAGE
  $ apify task publish <taskId> [--profile <value>]

ARGUMENTS
  taskId  Name of the task to publish. For example, "my-task" or
          "username/my-task".

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify task unpublish`

```sh
DESCRIPTION
  Unpublishes the task from its public landing page.
  The public display configuration is preserved, so the task can be published 
  again later. Requires write access to the task and to its Actor.

USAGE
  $ apify task unpublish <taskId> [--profile <value>]

ARGUMENTS
  taskId  Name of the task to unpublish. For example, "my-task" or
          "username/my-task".

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```
<!-- task-commands-end -->
<!-- prettier-ignore-end -->

### Server Actors

These commands let you call a Server Actor's HTTP endpoints and inspect its server interface.

<!-- prettier-ignore-start -->
<!-- server-commands-start -->
##### `apify server`

```sh
DESCRIPTION
  Send requests to a Server Actor and inspect its server interface.

SUBCOMMANDS
  server request    Sends an authenticated HTTP request to a
                    Server Actor's server interface and prints the response.
  server status     Shows how a Server Actor's server interface
                    is configured and, for single-tenant Actors, the runs serving
                    you. Never sends a request to the Actor, so it cannot start a
                    run.
  server endpoints  Lists the HTTP endpoints of a Server Actor,
                    read from the web server schema of the build that serves its
                    server interface.
  server url        Prints the URL of a Server Actor's server
                    interface.
```

##### `apify server request`

```sh
DESCRIPTION
  Sends an authenticated HTTP request to a Server Actor's server interface and 
  prints the response.
  The host always comes from the Actor; pass a path, never a full URL. The API 
  token is sent in the Authorization header and never reaches the Actor.

USAGE
  $ apify server request [methodOrTarget] [targetOrPath]
                         [path] [-d <value>] [-H <value>]
                         [-X GET|POST|PUT|PATCH|DELETE] [-p <value>]
                         [--profile <value>]

ARGUMENTS
  methodOrTarget  The HTTP method (defaults to GET), or the Actor
                  when the method is omitted.
  targetOrPath    The Actor ID or "username/name" (defaults to the
                  Actor in the current directory), or the path.
  path            The path on the Actor's server, starting with
                  "/". Defaults to "/".

FLAGS
  -d, --body=<value>     The request body. Use "-" to read
                         from stdin.
  -H, --header=<value>   Additional HTTP header(s). Pass a
                         single "key:value" string, or a JSON object like '{"X-Foo":
                         "bar", "X-Baz": "qux"}' to send multiple headers.
  -X, --method=<option>  The HTTP method to use. Defaults to
                         GET.
                         <options: GET|POST|PUT|PATCH|DELETE>
  -p, --params=<value>   Query parameters as a JSON object,
                         e.g. '{"query": "apify"}'.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify server status`

```sh
DESCRIPTION
  Shows how a Server Actor's server interface is configured and, for 
  single-tenant Actors, the runs serving you. Never sends a request to the 
  Actor, so it cannot start a run.

USAGE
  $ apify server status [target] [--json]
                        [--profile <value>]

ARGUMENTS
  target  The Actor ID or "username/name". Defaults to the Actor in the
          current directory.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify server endpoints`

```sh
DESCRIPTION
  Lists the HTTP endpoints of a Server Actor, read from the web server schema of
   the build that serves its server interface.

USAGE
  $ apify server endpoints [target] [--json]
                           [--profile <value>]

ARGUMENTS
  target  The Actor ID or "username/name". Defaults to the Actor in the
          current directory.

FLAGS
      --json             Format the command output as JSON.
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```

##### `apify server url`

```sh
DESCRIPTION
  Prints the URL of a Server Actor's server interface.

USAGE
  $ apify server url [target] [--profile <value>]

ARGUMENTS
  target  The Actor ID or "username/name". Defaults to the Actor in the
          current directory.

FLAGS
      --profile=<value>  The stored account to use for this
                         command, by name or user ID. See "apify auth list".
```
<!-- server-commands-end -->
<!-- prettier-ignore-end -->

### MCP

Use these commands to configure the Apify MCP server in your AI client.

<!-- prettier-ignore-start -->
<!-- mcp-commands-start -->
##### `apify mcp`

```sh
DESCRIPTION
  Configure the Apify MCP server in your AI client: Claude Code, Cursor, VS 
  Code, Codex CLI, Kiro, or Antigravity.

SUBCOMMANDS
  mcp install  Configure a local MCP client to use the Apify MCP
               server. Writes or merges a server entry named 'apify' into the
               client's config file, or runs the client's own 'mcp add' command
               when available.
```

##### `apify mcp install`

```sh
DESCRIPTION
  Configure a local MCP client to use the Apify MCP server. Writes or merges a 
  server entry named 'apify' into the client's config file, or runs the client's
   own 'mcp add' command when available.

USAGE
  $ apify mcp install <client> [-t <value>] [--tools <value>]
                      [--url <value>] [-y]

ARGUMENTS
  client  Target MCP client. One of: claude-code, cursor, vscode,
          vscode-insiders, codex, kiro, antigravity.

FLAGS
  -t, --token=<value>  Apify API token to embed in the config.
                       Defaults to APIFY_TOKEN, then the token from 'apify login'. A
                       token from an OAuth 'apify login' expires after about an
                       hour, so pass a personal one from Apify Console.
      --tools=<value>  Comma-separated tool IDs or Actor full names
                       to expose. Forwarded as a '?tools=' query parameter.
      --url=<value>    Apify MCP server URL.
  -y, --yes            Overwrite an existing 'apify' entry, and
                       accept a token that's about to expire, without prompting.
```
<!-- mcp-commands-end -->
<!-- prettier-ignore-end -->
