import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { FigmaBridge } from "./bridge.js";
import type { FigmaCommandName } from "./protocol.js";

const DEFAULT_TIMEOUT_MS = 10_000;

function asJsonContent(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

function clampTimeout(timeoutMs?: number): number {
  if (!timeoutMs) {
    return DEFAULT_TIMEOUT_MS;
  }

  return Math.min(Math.max(timeoutMs, 1_000), 60_000);
}

async function runPluginCommand(
  bridge: FigmaBridge,
  command: FigmaCommandName,
  args: Record<string, unknown>,
  timeoutMs?: number,
) {
  const result = await bridge.sendCommand(command, args, clampTimeout(timeoutMs));
  return asJsonContent(result);
}

export function registerFigmaTools(server: McpServer, bridge: FigmaBridge): void {
  server.registerTool(
    "figma_connection_status",
    {
      title: "Figma Connection Status",
      description: "Return the local WebSocket bridge status and active Figma plugin connection details.",
    },
    async () => asJsonContent(bridge.status()),
  );

  server.registerTool(
    "figma_get_document_info",
    {
      title: "Get Figma Document Info",
      description: "Read basic metadata for the active Figma file and current page through the plugin.",
      inputSchema: {
        timeoutMs: z.number().int().positive().optional(),
      },
    },
    async ({ timeoutMs }) => runPluginCommand(bridge, "get_document_info", {}, timeoutMs),
  );

  server.registerTool(
    "figma_get_selection",
    {
      title: "Get Figma Selection",
      description: "Read the currently selected nodes in the active Figma page.",
      inputSchema: {
        depth: z.number().int().min(0).max(5).default(1),
        timeoutMs: z.number().int().positive().optional(),
      },
    },
    async ({ depth, timeoutMs }) => runPluginCommand(bridge, "get_selection", { depth }, timeoutMs),
  );

  server.registerTool(
    "figma_read_node",
    {
      title: "Read Figma Node",
      description:
        "Read a Figma node by ID. If nodeId is omitted, reads the first selected node in the active page.",
      inputSchema: {
        nodeId: z.string().min(1).optional(),
        depth: z.number().int().min(0).max(8).default(2),
        timeoutMs: z.number().int().positive().optional(),
      },
    },
    async ({ nodeId, depth, timeoutMs }) =>
      runPluginCommand(bridge, "read_node", { nodeId, depth }, timeoutMs),
  );

  server.registerTool(
    "figma_set_text",
    {
      title: "Set Figma Text",
      description:
        "Replace the characters of a Figma text node. If nodeId is omitted, uses the first selected node.",
      inputSchema: {
        nodeId: z.string().min(1).optional(),
        text: z.string(),
        timeoutMs: z.number().int().positive().optional(),
      },
    },
    async ({ nodeId, text, timeoutMs }) =>
      runPluginCommand(bridge, "set_text", { nodeId, text }, timeoutMs),
  );

  server.registerTool(
    "figma_create_frame",
    {
      title: "Create Figma Frame",
      description: "Create a frame on the active Figma page and select it.",
      inputSchema: {
        name: z.string().min(1).default("MCP Frame"),
        width: z.number().positive().max(10_000).default(320),
        height: z.number().positive().max(10_000).default(240),
        x: z.number().optional(),
        y: z.number().optional(),
        timeoutMs: z.number().int().positive().optional(),
      },
    },
    async ({ name, width, height, x, y, timeoutMs }) =>
      runPluginCommand(bridge, "create_frame", { name, width, height, x, y }, timeoutMs),
  );
}
