import type { PlatformRole } from "../generated/prisma/client.js";

declare global {
  namespace Express {
    interface Request {
      authUser?: { id: string; email: string; displayName: string; platformRole: PlatformRole };
      authSessionId?: string;
    }
  }
}

export {};
