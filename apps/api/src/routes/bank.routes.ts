import { Hono } from "hono";
import { bankController } from "../controllers/bank.controller.js";

/** Mounted under /api/households/:id. */
export const bankRoutes = new Hono();

bankRoutes.get("/institutions", bankController.institutions);
bankRoutes.get("/connections", bankController.listConnections);
bankRoutes.post("/connections", bankController.startConnection);
bankRoutes.delete("/connections/:connectionId", bankController.removeConnection);
bankRoutes.get("/connections/:connectionId/accounts", bankController.previewAccounts);
bankRoutes.put("/connections/:connectionId/accounts", bankController.followAccounts);
bankRoutes.post("/sync", bankController.sync);
bankRoutes.get("/transactions", bankController.listTransactions);
bankRoutes.post("/transactions/:transactionId/import", bankController.importTransaction);
bankRoutes.post("/transactions/:transactionId/ignore", bankController.ignoreTransaction);
bankRoutes.post("/transactions/:transactionId/restore", bankController.restoreTransaction);
