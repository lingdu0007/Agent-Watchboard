import { buildServer } from "./server.js";

const { start } = await buildServer();

await start();
