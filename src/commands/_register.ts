import type { BuiltApifyCommand } from '../lib/command-framework/apify-command.js';
import { ActorIndexCommand } from './actor/_index.js';
import { ActorCalculateMemoryCommand } from './actor/calculate-memory.js';
import { ActorChargeCommand } from './actor/charge.js';
import { ActorGenerateSchemaTypesCommand } from './actor/generate-schema-types.js';
import { ActorGetInputCommand } from './actor/get-input.js';
import { ActorGetPublicUrlCommand } from './actor/get-public-url.js';
import { ActorGetValueCommand } from './actor/get-value.js';
import { ActorPushDataCommand } from './actor/push-data.js';
import { ActorSetValueCommand } from './actor/set-value.js';
import { ActorsIndexCommand } from './actors/_index.js';
import { ApiCommand } from './api.js';
import { AuthIndexCommand } from './auth/_index.js';
import { BuildsIndexCommand } from './builds/_index.js';
import { TopLevelCallCommand } from './call.js';
import { InstallCommand } from './cli-management/install.js';
import { UpgradeCommand } from './cli-management/upgrade.js';
import { CreateCommand } from './create.js';
import { DatasetsIndexCommand } from './datasets/_index.js';
import { EditInputSchemaCommand } from './edit-input-schema.js';
import { EnvIndexCommand } from './env/_index.js';
import { FeedbackCommand } from './feedback.js';
import { HelpCommand } from './help.js';
import { InfoCommand } from './info.js';
import { WrapScrapyCommand } from './init-wrap-scrapy.js';
import { InitCommand } from './init.js';
import { KeyValueStoresIndexCommand } from './key-value-stores/_index.js';
import { LoginCommand } from './login.js';
import { LogoutCommand } from './logout.js';
import { MCPIndexCommand } from './mcp/_index.js';
import { TopLevelPullCommand } from './pull.js';
import { ToplevelPushCommand } from './push.js';
import { RequestQueuesIndexCommand } from './request-queues/_index.js';
import { RunCommand } from './run.js';
import { RunsIndexCommand } from './runs/_index.js';
import { RuntimeIndexCommand } from './runtime/_index.js';
import { SecretsIndexCommand } from './secrets/_index.js';
import { ServerIndexCommand } from './server/_index.js';
import { TasksIndexCommand } from './task/_index.js';
import { TelemetryIndexCommand } from './telemetry/_index.js';
import { TemplatesIndexCommand } from './templates/_index.js';
import { ValidateSchemaCommand } from './validate-schema.js';

export const apifyCommands = [
	// namespaces
	ActorIndexCommand,
	ActorsIndexCommand,
	AuthIndexCommand,
	BuildsIndexCommand,
	DatasetsIndexCommand,
	EnvIndexCommand,
	KeyValueStoresIndexCommand,
	MCPIndexCommand,
	RequestQueuesIndexCommand,
	RunsIndexCommand,
	RuntimeIndexCommand,
	SecretsIndexCommand,
	ServerIndexCommand,
	TasksIndexCommand,
	TelemetryIndexCommand,
	TemplatesIndexCommand,

	// top-level
	ApiCommand,
	TopLevelCallCommand,
	UpgradeCommand,
	InstallCommand,
	CreateCommand,
	EditInputSchemaCommand,
	FeedbackCommand,
	InfoCommand,
	WrapScrapyCommand,
	InitCommand,
	LoginCommand,
	LogoutCommand,
	TopLevelPullCommand,
	ToplevelPushCommand,
	RunCommand,
	ValidateSchemaCommand,
	HelpCommand,

	// test commands
	// (await import('./_testCommands/_FlagTests.js')).FlagTest,
] as const satisfies (typeof BuiltApifyCommand)[];

export const actorCommands = [
	//
	ActorSetValueCommand,
	ActorPushDataCommand,
	ActorGetValueCommand,
	ActorGetPublicUrlCommand,
	ActorGetInputCommand,
	ActorChargeCommand,
	ActorCalculateMemoryCommand,
	ActorGenerateSchemaTypesCommand,

	// top-level
	HelpCommand,
	UpgradeCommand,
	InstallCommand,

	// namespaces
	TelemetryIndexCommand,
] as const satisfies (typeof BuiltApifyCommand)[];
