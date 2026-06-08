export type FigmaCommandName =
  | "get_document_info"
  | "get_selection"
  | "read_node"
  | "set_text"
  | "create_frame";

export type ClientToPluginMessage = {
  type: "command";
  requestId: string;
  command: FigmaCommandName;
  args: Record<string, unknown>;
};

export type PluginReadyMessage = {
  type: "plugin-ready";
  pluginId?: string;
  fileName?: string;
  pageName?: string;
};

export type PluginResultMessage = {
  type: "command-result";
  requestId: string;
  result: unknown;
};

export type PluginErrorMessage = {
  type: "command-error";
  requestId: string;
  error: string;
};

export type PluginPongMessage = {
  type: "pong";
};

export type PluginToClientMessage =
  | PluginReadyMessage
  | PluginResultMessage
  | PluginErrorMessage
  | PluginPongMessage;

export type BridgeStatus = {
  connected: boolean;
  port: number;
  connectedAt: string | null;
  lastSeenAt: string | null;
  activeRequests: number;
  plugin?: {
    pluginId?: string;
    fileName?: string;
    pageName?: string;
  };
};
