import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import type {
  BridgeStatus,
  ClientToPluginMessage,
  FigmaCommandName,
  PluginErrorMessage,
  PluginReadyMessage,
  PluginResultMessage,
  PluginToClientMessage,
} from "./protocol.js";

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

export class FigmaBridge {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly wss: WebSocketServer;
  private pluginSocket: WebSocket | null = null;
  private pluginInfo: PluginReadyMessage | null = null;
  private connectedAt: Date | null = null;
  private lastSeenAt: Date | null = null;

  constructor(private readonly port: number) {
    this.wss = new WebSocketServer({ port });
    this.wss.on("connection", (socket) => this.handleConnection(socket));
  }

  status(): BridgeStatus {
    return {
      connected: this.isPluginConnected(),
      port: this.port,
      connectedAt: this.connectedAt?.toISOString() ?? null,
      lastSeenAt: this.lastSeenAt?.toISOString() ?? null,
      activeRequests: this.pending.size,
      plugin: this.pluginInfo
        ? {
            pluginId: this.pluginInfo.pluginId,
            fileName: this.pluginInfo.fileName,
            pageName: this.pluginInfo.pageName,
          }
        : undefined,
    };
  }

  async sendCommand(
    command: FigmaCommandName,
    args: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown> {
    if (!this.isPluginConnected() || !this.pluginSocket) {
      throw new Error(
        `Figma plugin is not connected. Open Figma, run the plugin, and connect to ws://localhost:${this.port}.`,
      );
    }

    const requestId = randomUUID();
    const message: ClientToPluginMessage = {
      type: "command",
      requestId,
      command,
      args,
    };

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Figma command "${command}" timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      this.pending.set(requestId, { resolve, reject, timer });
      this.pluginSocket?.send(JSON.stringify(message), (error) => {
        if (!error) {
          return;
        }

        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(error);
      });
    });
  }

  close(): void {
    for (const [requestId, pending] of this.pending.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("Figma bridge closed before the command completed."));
      this.pending.delete(requestId);
    }

    this.pluginSocket?.close();
    this.wss.close();
  }

  private handleConnection(socket: WebSocket): void {
    if (this.pluginSocket && this.pluginSocket.readyState === WebSocket.OPEN) {
      socket.close(1013, "Another Figma plugin is already connected.");
      return;
    }

    this.pluginSocket = socket;
    this.connectedAt = new Date();
    this.lastSeenAt = new Date();

    socket.on("message", (raw) => this.handleMessage(raw.toString()));
    socket.on("close", () => this.handleDisconnect(socket));
    socket.on("error", (error) => {
      console.error(`Figma plugin socket error: ${error.message}`);
    });
  }

  private handleMessage(raw: string): void {
    this.lastSeenAt = new Date();

    let message: PluginToClientMessage;
    try {
      message = JSON.parse(raw) as PluginToClientMessage;
    } catch {
      console.error("Ignoring malformed Figma plugin message.");
      return;
    }

    if (message.type === "plugin-ready") {
      this.pluginInfo = message;
      return;
    }

    if (message.type === "command-result") {
      this.resolvePending(message);
      return;
    }

    if (message.type === "command-error") {
      this.rejectPending(message);
    }
  }

  private resolvePending(message: PluginResultMessage): void {
    const pending = this.pending.get(message.requestId);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(message.requestId);
    pending.resolve(message.result);
  }

  private rejectPending(message: PluginErrorMessage): void {
    const pending = this.pending.get(message.requestId);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(message.requestId);
    pending.reject(new Error(message.error));
  }

  private handleDisconnect(socket: WebSocket): void {
    if (this.pluginSocket !== socket) {
      return;
    }

    this.pluginSocket = null;
    this.pluginInfo = null;
    this.connectedAt = null;

    for (const [requestId, pending] of this.pending.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("Figma plugin disconnected before the command completed."));
      this.pending.delete(requestId);
    }
  }

  private isPluginConnected(): boolean {
    return this.pluginSocket?.readyState === WebSocket.OPEN;
  }
}
