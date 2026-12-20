#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { BlikkaApi } from "./BlikkaApi.ts";
import { blikkaCommand } from "./commands.ts";
import { CredentialsStore } from "./CredentialsStore.ts";
import { CLI_VERSION } from "./schemas.ts";

const MainLayer = Layer.mergeAll(BlikkaApi.layer, CredentialsStore.layer, NodeServices.layer);

// oxlint-disable-next-line effecttsgo/strict-effect-provide -- CLI application entrypoint providing top-level layers once
const program = Command.run(blikkaCommand, { version: CLI_VERSION }).pipe(Effect.provide(MainLayer));

NodeRuntime.runMain(program);
