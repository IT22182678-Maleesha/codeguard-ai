import { Redis } from "ioredis";
import { env } from "./config/env.js";

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: () => null,
});
redis.on("error", (error: NodeJS.ErrnoException) => {
  console.error(JSON.stringify({ event: "redis_connection_error", code: error.code ?? "UNKNOWN" }));
});

export async function checkRedis(): Promise<void> {
  if (redis.status === "end") await redis.connect();
  await redis.ping();
}
