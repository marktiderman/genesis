// @feat:mcp-server
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveSettings, settingsCatalogue } from "@marktiderman/genesis-config/settings";
import { MCP_SETTING_SPECS, mcpSettings, toMcpSettings } from "../index";
import { mcpServerBlock } from "../blocks";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  genesis: { settings: { namespace: string; keys: Record<string, unknown> }[]; blocks: Record<string, { migrations: { file: string; test: string }[] }> };
};

describe("settings", () => {
  it("package.json declares exactly what the code does", () => {
    expect(pkg.genesis.settings).toEqual([{ namespace: "mcp", keys: JSON.parse(JSON.stringify(MCP_SETTING_SPECS)) }]);
  });

  it("defaults: off, no resources, loopback-only redirects, no offline_access", () => {
    expect(toMcpSettings()).toEqual({
      enabled: false,
      resources: [],
      allowedOrigins: [],
      livenessCacheSeconds: 0,
      scopesSupported: ["openid", "email", "profile"],
      redirects: { httpsRedirects: [], loopback: "any-port", mode: "enforce" },
      acceptAppSessions: false,
    });
  });

  it("reads resolved settings, and skips a value that doesn't fit", () => {
    const resolved = resolveSettings(settingsCatalogue([mcpSettings]), {
      file: {
        "mcp.enabled": { value: true },
        "mcp.resources": { value: ["https://acme.example/api/mcp"] },
        "mcp.httpsRedirects": { value: ["https://client.example/cb"] },
        "mcp.redirectMode": { value: "warn" },
      },
    });
    const s = toMcpSettings(resolved);
    expect(s).toMatchObject({ enabled: true, resources: ["https://acme.example/api/mcp"], redirects: { httpsRedirects: ["https://client.example/cb"], mode: "warn" } });
    expect(toMcpSettings({ "mcp.livenessCacheSeconds": 600, "mcp.loopback": "sometimes" })).toMatchObject({ livenessCacheSeconds: 0, redirects: { loopback: "any-port" } });
    expect(toMcpSettings({ "mcp.livenessCacheSeconds": 30 }).livenessCacheSeconds).toBe(30);
  });
});

describe("the block", () => {
  it("installs the migration and its test, as package.json says", () => {
    expect(mcpServerBlock.id).toBe("mcp-server");
    expect(mcpServerBlock.contributes?.migrations?.map(({ file, test }) => ({ file, test }))).toEqual(pkg.genesis.blocks["mcp-server"]!.migrations);
  });
});
