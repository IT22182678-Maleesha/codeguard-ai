import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db.js";
import { redis } from "./redis.js";

const server = app.listen(env.PORT, env.HOST, () => {
  console.info(`CodeGuard API listening on http://localhost:${env.PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.info(`${signal} received; closing API`);
  server.close(async () => {
    await prisma.$disconnect();
    if (redis.status !== "end") await redis.quit();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
