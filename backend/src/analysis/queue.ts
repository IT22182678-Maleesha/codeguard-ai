import { Queue } from "bullmq";
import { env } from "../config/env.js";

export const analysisQueueName = "codeguard-analysis";

const redisUrl = new URL(env.REDIS_URL);
const connection = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port || 6379),
  ...(redisUrl.username ? { username: decodeURIComponent(redisUrl.username) } : {}),
  ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
  ...(redisUrl.pathname.length > 1 ? { db: Number(redisUrl.pathname.slice(1)) } : {}),
  ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {}),
};

let queue: Queue | undefined;
export function getAnalysisQueue(): Queue {
  queue ??= new Queue(analysisQueueName, { connection, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1000 }, removeOnComplete: 100, removeOnFail: 500 } });
  return queue;
}

export { connection as analysisRedisConnection };
