import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { FigmaBridge } from "./bridge.js";
import { registerFigmaTools } from "./tools.js";

const port = Number.parseInt(process.env.FIGMA_MCP_WS_PORT ?? "3055", 10);

if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
  throw new Error(`Invalid FIGMA_MCP_WS_PORT value: ${process.env.FIGMA_MCP_WS_PORT}`);
}

const bridge = new FigmaBridge(port);
const server = new McpServer({
  name: "mc-figma",
  version: "0.1.0",
});

registerFigmaTools(server, bridge);

process.on("SIGINT", () => {
  bridge.close();
  process.exit(0);
});

process.on("SIGTERM", () => {
  bridge.close();
  process.exit(0);
});

console.error(`mc-figma MCP server listening for Figma plugin on ws://localhost:${port}`);

const transport = new StdioServerTransport();
await server.connect(transport);
