import type { IncomingMessage, ServerResponse } from "node:http";
import { createApiApp } from "../src/app.js";

const appPromise = createApiApp({ attachErrorHandler: true });

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await appPromise;
  return app(req as any, res as any);
}
