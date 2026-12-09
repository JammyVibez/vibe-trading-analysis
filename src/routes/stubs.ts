import { Router, Request, Response } from "express";
import {
  getAiProviderRoutingConfig,
  getCurrentUserProfile,
  getStorageStatus,
  updateUserProfile,
} from "../server/journalStore.js";

export const stubsRouter = Router();

stubsRouter.get("/api/settings", (_req: Request, res: Response) => {
  const profile = getCurrentUserProfile();
  res.json({
    profile,
    aiRouting: getAiProviderRoutingConfig(),
    storage: getStorageStatus(),
  });
});

stubsRouter.put("/api/settings", (req: Request, res: Response) => {
  const profile = getCurrentUserProfile();
  if (!profile) {
    res.status(401).json({ detail: "Authentication required" });
    return;
  }
  const updated = updateUserProfile(profile.id, req.body ?? {});
  res.json({ profile: updated });
});

stubsRouter.get("/api/connections", (_req: Request, res: Response) => {
  const status = getStorageStatus();
  res.json({
    convex: {
      configured: status.convexUrlConfigured,
      synced: status.convexSynced,
      backend: status.backend,
    },
    integrations: status.integrations,
  });
});

const legacyUnavailable = (_req: Request, res: Response) => {
  res.status(404).json({ detail: "Endpoint deprecated in DPX Trading Signals" });
};

stubsRouter.all("/live/*", legacyUnavailable);
stubsRouter.all("/mandate/*", legacyUnavailable);
stubsRouter.all("/swarm/*", legacyUnavailable);
stubsRouter.all("/channels/*", legacyUnavailable);
stubsRouter.all("/shadow-reports/*", legacyUnavailable);
stubsRouter.get("/agents.json", legacyUnavailable);
stubsRouter.post("/v1/query", legacyUnavailable);
