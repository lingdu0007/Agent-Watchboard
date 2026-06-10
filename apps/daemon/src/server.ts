import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { z } from "zod";
import { type WsEnvelope } from "@kanban/event-schema";
import { config } from "./config.js";
import { LocalDashboardStore } from "./store/local-store.js";

const querySchema = z.object({
  attentionOnly: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  workspace: z.string().optional(),
  tool: z.enum(["codex", "claude"]).optional(),
});

const sessionParamSchema = z.object({
  sessionId: z.string(),
});

const actionParamSchema = sessionParamSchema.extend({
  action: z.enum(["open", "attach", "copy-last-command", "copy-last-error", "copy-cwd"]),
});

export async function buildServer() {
  const app = Fastify({
    logger: true,
  });

  const store = new LocalDashboardStore();

  await app.register(cors, {
    origin: true,
  });

  await app.register(websocket);

  app.get("/api/health", async () => store.getHealth());

  app.get("/api/sessions", async (request) => {
    const query = querySchema.parse(request.query);
    return store.listSessions(query);
  });

  app.get("/api/sessions/:sessionId", async (request) => {
    const params = sessionParamSchema.parse(request.params);
    return store.getSession(params.sessionId);
  });

  app.get("/api/sessions/:sessionId/timeline", async (request) => {
    const params = sessionParamSchema.parse(request.params);
    return store.getTimeline(params.sessionId);
  });

  app.get("/api/sessions/:sessionId/outputs", async (request) => {
    const params = sessionParamSchema.parse(request.params);
    return store.getOutputs(params.sessionId);
  });

  app.get("/api/sessions/:sessionId/commands", async (request) => {
    const params = sessionParamSchema.parse(request.params);
    return store.getCommands(params.sessionId);
  });

  app.get("/api/sessions/:sessionId/file-events", async (request) => {
    const params = sessionParamSchema.parse(request.params);
    return store.getFileEvents(params.sessionId);
  });

  app.get("/api/workspaces", async () => store.listWorkspaces());

  app.post("/api/sessions/:sessionId/actions/:action", async (request) => {
    const params = actionParamSchema.parse(request.params);
    return store.performAction(params.sessionId, params.action);
  });

  app.get("/ws", { websocket: true }, async (socket) => {
    const snapshotData = await store.listSessions({});
    const snapshot: WsEnvelope = {
      type: "session.snapshot",
      timestamp: new Date().toISOString(),
      data: {
        items: snapshotData.data.items,
      },
    };
    socket.send(JSON.stringify(snapshot));

    const timer = setInterval(async () => {
      const heartbeatData = await store.listSessions({});
      const heartbeat: WsEnvelope = {
        type: "heartbeat",
        timestamp: new Date().toISOString(),
        data: {
          status: "alive",
          items: heartbeatData.data.items,
        },
      };
      socket.send(JSON.stringify(heartbeat));
    }, 15_000);

    socket.on("close", () => {
      clearInterval(timer);
    });
  });

  return {
    app,
    start: async () => {
      await app.listen({
        host: config.host,
        port: config.port,
      });
      app.log.info(`Daemon listening on http://${config.host}:${config.port}`);
    },
  };
}
