import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

import log4js from "log4js";

import {
  listMcpServerNames,
  readMcpServerConfig,
} from "../../server/apis/v2/services/ai/config.ts";
import { FeatureResultStore } from "../../server/apis/v2/services/ai/features/featureResults.ts";
import {
  MAX_GENERIC_RESULT,
  genericToolName,
  genericTools,
} from "../../server/apis/v2/services/ai/mcp/genericModule.ts";
import type {
  McpCallResult,
  McpToolInfo,
} from "../../server/apis/v2/services/ai/mcp/mcpClient.ts";
import { McpResultStore } from "../../server/apis/v2/services/ai/mcp/mcpResults.ts";
import type { McpServer } from "../../server/apis/v2/services/ai/mcp/mcpTools.ts";
import { createExtension } from "../../server/apis/v2/services/ai/mcp/module.ts";
import { readMcpExtensions } from "../../server/apis/v2/services/ai/mcp/servers/index.ts";
import { createRegistry } from "../../server/apis/v2/services/ai/tools.ts";
import type { ToolContext } from "../../server/apis/v2/services/ai/tools.ts";

const logged: string[] = [];
log4js.configure({
  appenders: {
    memory: {
      type: {
        configure: () => (event: log4js.LoggingEvent) =>
          logged.push(event.data.map(String).join(" ")),
      },
    },
  },
  categories: { default: { appenders: ["memory"], level: "all" } },
});

beforeEach(() => {
  logged.length = 0;
});

const settings = (name: string, extra: Record<string, string> = {}) => ({
  [`AI_${name}_MCP_URL`]: "http://127.0.0.1:1/mcp",
  [`AI_${name}_MCP_TOKEN`]: "token",
  [`AI_${name}_MCP_EXPOSURE`]: "model",
  ...extra,
});

const tool = (name: string, readOnly: boolean | null = true): McpToolInfo => ({
  name,
  description: `Does ${name}.`,
  inputSchema: {
    type: "object",
    properties: { q: { type: "string" } },
    required: ["q"],
  },
  ...(readOnly === null ? {} : { annotations: { readOnlyHint: readOnly } }),
});

type Answer = () => Partial<McpCallResult>;

function fakeServer(name: string, answer: Answer = () => ({})) {
  let calls = 0;
  const server: McpServer = {
    name,
    exposure: "model",
    connection: {
      listTools: async () => [],
      getInstructions: async () => null,
      async call(): Promise<McpCallResult> {
        calls += 1;
        return { structured: null, text: "", isError: false, ...answer() };
      },
    },
  };
  return { server, calls: () => calls };
}

const context = (): ToolContext =>
  ({
    signal: new AbortController().signal,
    mcpResults: new McpResultStore(),
    featureResults: new FeatureResultStore(),
  }) as unknown as ToolContext;

describe("the environment scan", () => {
  test("finds every server with a URL, in lower case", () => {
    const env = {
      ...settings("WEATHER"),
      AI_MY_DATA_MCP_URL: "http://x",
      AI_EMPTY_MCP_URL: " ",
      AI_WEATHER_MCP_TOKEN_EXTRA: "x",
      OTHER: "y",
    };
    assert.deepEqual(listMcpServerNames(env).sort(), ["my_data", "weather"]);
  });

  test("reads a server's settings from the env given", () => {
    const config = readMcpServerConfig(
      "weather",
      settings("WEATHER", {
        AI_WEATHER_MCP_TIMEOUT_MS: "3000",
        AI_WEATHER_MCP_TOOLS: "forecast, alerts",
      })
    );
    assert.deepEqual(config, {
      name: "weather",
      url: "http://127.0.0.1:1/mcp",
      token: "token",
      timeoutMs: 3000,
      exposure: "model",
      tools: ["forecast", "alerts"],
    });
  });

  test("turns a server without a token off", () => {
    const env = { AI_WEATHER_MCP_URL: "http://x" };
    assert.deepEqual(readMcpExtensions(env, []), []);
    assert.ok(
      logged.some((line) => line.includes("weather MCP server is off"))
    );
  });

  test("logs that a module without settings is off", () => {
    assert.deepEqual(readMcpExtensions({}), []);
    assert.ok(
      logged.some((line) =>
        line.includes("AI_ROUTING_MCP_URL or AI_ROUTING_MCP_TOKEN isn't set")
      )
    );
  });

  test("sorts the servers by name, whatever the order of the settings", () => {
    const env = { ...settings("ZETA"), ...settings("ALPHA") };
    assert.deepEqual(
      readMcpExtensions(env, []).map((e) => e.name),
      ["alpha", "zeta"]
    );
  });
});

describe("module or generic", () => {
  test("uses the module of that name, and the generic one otherwise", () => {
    const env = { ...settings("ROUTING"), ...settings("ROUTINGRAW") };
    const [routing, raw] = readMcpExtensions(env);
    assert.equal(routing.name, "routing");
    assert.match(routing.unavailablePrompt!, /routes, travel times/);
    assert.equal(raw.name, "routingraw");
    assert.match(
      raw.unavailablePrompt!,
      /^Routingraw:\n- The routingraw service can't be reached/
    );
  });

  test("keeps a server with client exposure off", () => {
    const env = settings("WEATHER", { AI_WEATHER_MCP_EXPOSURE: "client" });
    assert.deepEqual(readMcpExtensions(env, []), []);
    assert.ok(
      logged.some((line) => line.includes("AI_WEATHER_MCP_EXPOSURE=model"))
    );
  });

  test("refuses an exposure that the module doesn't take", () => {
    const config = readMcpServerConfig(
      "weather",
      settings("WEATHER", { AI_WEATHER_MCP_EXPOSURE: "client" })
    )!;
    assert.throws(
      () => createExtension({ name: "weather" }, config),
      /AI_WEATHER_MCP_EXPOSURE=model/
    );
  });
});

describe("generic tools", () => {
  test("keep only the tools marked read-only, with the server's name first", () => {
    const { server } = fakeServer("weather");
    const tools = genericTools(
      server,
      [tool("forecast"), tool("delete_all", false), tool("unmarked", null)],
      null
    );
    assert.deepEqual(
      tools.map((t) => [t.name, t.kind]),
      [["weather_forecast", "read"]]
    );
  });

  test("keep only the listed tools, also without the read-only mark", () => {
    const { server } = fakeServer("weather");
    const tools = genericTools(
      server,
      [tool("forecast"), tool("alerts"), tool("subscribe", false)],
      ["subscribe", "missing", "forecast"]
    );
    assert.deepEqual(
      tools.map((t) => [t.name, t.kind]),
      [
        ["weather_subscribe", "action"],
        ["weather_forecast", "read"],
      ]
    );
    assert.ok(logged.some((line) => line.includes('no tool "missing"')));
  });

  test("call a listed tool that isn't read-only once, without a retry", async () => {
    let calls = 0;
    const server: McpServer = {
      name: "weather",
      exposure: "model",
      connection: {
        listTools: async () => [],
        getInstructions: async () => null,
        async call() {
          calls += 1;
          throw new Error("timed out");
        },
      },
    };
    const [subscribe, forecast] = genericTools(
      server,
      [tool("subscribe", false), tool("forecast")],
      ["subscribe", "forecast"]
    );
    await assert.rejects(
      subscribe.run({ q: "x" }, context()) as Promise<unknown>
    );
    assert.equal(calls, 1);
    server.downUntil = undefined;
    await assert.rejects(
      forecast.run({ q: "x" }, context()) as Promise<unknown>
    );
    assert.equal(calls, 3);
  });

  test("call the server with the tool's own name", async () => {
    const seen: string[] = [];
    const server: McpServer = {
      name: "weather",
      exposure: "model",
      connection: {
        listTools: async () => [],
        getInstructions: async () => null,
        async call(name) {
          seen.push(name);
          return { structured: { ok: true }, text: "", isError: false };
        },
      },
    };
    const [forecast] = genericTools(server, [tool("forecast")], null);
    assert.deepEqual((await forecast.run({ q: "x" }, context())).result, {
      ok: true,
    });
    assert.deepEqual(seen, ["forecast"]);
  });

  test("clean the characters that the providers don't take", () => {
    assert.equal(
      genericToolName("weather", "get.forecast/v2"),
      "weather_get_forecast_v2"
    );
    assert.equal(genericToolName("my_data", "a-b"), "my_data_a-b");
  });

  test("leave out a name that is too long, or already in use", () => {
    const { server } = fakeServer("search");
    const tools = genericTools(
      server,
      [tool("x".repeat(60)), tool("features"), tool("a.b"), tool("a_b")],
      null
    );
    assert.deepEqual(
      tools.map((t) => t.name),
      ["search_a_b"]
    );
    assert.equal(
      logged.filter((line) => line.includes("Left out the search tool")).length,
      3
    );
  });

  test("leave out a tool whose schema can't be converted", () => {
    const { server } = fakeServer("weather");
    const odd: McpToolInfo = {
      ...tool("odd"),
      inputSchema: { type: "object", properties: { a: { oneOf: [] } } },
    };
    assert.deepEqual(
      genericTools(server, [odd, tool("forecast")], null).map((t) => t.name),
      ["weather_forecast"]
    );
  });

  test("give a text answer as text", async () => {
    const { server } = fakeServer("weather", () => ({
      text: "Sunny, 21 degrees.",
    }));
    const [forecast] = genericTools(server, [tool("forecast")], null);
    const { result } = await forecast.run({ q: "x" }, context());
    assert.deepEqual(result, { text: "Sunny, 21 degrees." });
  });

  test("give a JSON array as its text", async () => {
    const { server } = fakeServer("weather", () => ({ text: "[1,2,3]" }));
    const [forecast] = genericTools(server, [tool("forecast")], null);
    const { result } = await forecast.run({ q: "x" }, context());
    assert.deepEqual(result, { text: "[1,2,3]" });
  });

  test("turn a result that is too large into an error", async () => {
    const { server } = fakeServer("weather", () => ({
      text: "x".repeat(MAX_GENERIC_RESULT),
    }));
    const registry = createRegistry([
      {
        name: "weather",
        load: async () => ({
          tools: genericTools(server, [tool("forecast")], null),
          prompt: "",
        }),
      },
    ]);
    await registry.refresh();
    const run = await registry.run("weather_forecast", { q: "x" }, context());
    assert.equal(run.isError, true);
    assert.match(run.content, /too large/);
  });
});
