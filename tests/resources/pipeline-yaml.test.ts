import { describe, it, expect, vi } from "vitest";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPipelineYamlResource } from "../../src/resources/pipeline-yaml.js";
import type { Registry } from "../../src/registry/index.js";
import type { HarnessClient } from "../../src/client/harness-client.js";
import type { Config } from "../../src/config.js";

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    HARNESS_API_KEY: "pat.acct.token.secret",
    HARNESS_ACCOUNT_ID: "acct",
    HARNESS_BASE_URL: "https://app.harness.io",
    HARNESS_ORG: "default",
    HARNESS_PROJECT: "proj",
    ...overrides,
  } as Config;
}

/**
 * Register the resource against a fake server and return the captured
 * ResourceTemplate so we can invoke its list callback directly.
 */
function captureTemplate(
  registry: Registry,
  client: HarnessClient,
  config: Config,
): ResourceTemplate {
  let captured: ResourceTemplate | undefined;
  const fakeServer = {
    registerResource: (
      _name: string,
      tmpl: ResourceTemplate,
      _meta: unknown,
      _read: unknown,
    ) => {
      captured = tmpl;
    },
  } as unknown as McpServer;

  registerPipelineYamlResource(fakeServer, registry, client, config);
  if (!captured) throw new Error("resource template was not registered");
  return captured;
}

describe("pipeline-yaml resource discovery", () => {
  it("skips the pipeline list API call when project scope is absent", async () => {
    const dispatch = vi.fn();
    const registry = { dispatch } as unknown as Registry;
    const client = {} as HarnessClient;

    const template = captureTemplate(
      registry,
      client,
      makeConfig({ HARNESS_PROJECT: undefined }),
    );

    const result = await template.listCallback!({} as never);

    expect(result.resources).toEqual([]);
    // The whole point: never issue a request that can only 400.
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("lists pipelines when org and project scope are present", async () => {
    const dispatch = vi.fn().mockResolvedValue({
      items: [
        { identifier: "p1", name: "Pipeline One" },
        { identifier: "p2", name: "Pipeline Two" },
        { name: "no-identifier-skipped" },
      ],
    });
    const registry = { dispatch } as unknown as Registry;
    const client = {} as HarnessClient;

    const template = captureTemplate(registry, client, makeConfig());

    const result = await template.listCallback!({} as never);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(result.resources).toEqual([
      { uri: "pipeline:///p1", name: "Pipeline One" },
      { uri: "pipeline:///p2", name: "Pipeline Two" },
    ]);
  });

  it("returns no resources (not an error) when the list API throws", async () => {
    const dispatch = vi.fn().mockRejectedValue(new Error("HTTP 500"));
    const registry = { dispatch } as unknown as Registry;
    const client = {} as HarnessClient;

    const template = captureTemplate(registry, client, makeConfig());

    const result = await template.listCallback!({} as never);
    expect(result.resources).toEqual([]);
  });
});
