import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { adminController } from "./controllers/admin.controller.js";
import { bankController } from "./controllers/bank.controller.js";
import { configController } from "./controllers/config.controller.js";
import { limitByIp, RATE_LIMITS } from "./lib/rate-limit.js";
import { errorHandler } from "./middleware/error-handler.js";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { inviteController } from "./controllers/invite.controller.js";
import { authRoutes } from "./routes/auth.routes.js";
import { categoryRoutes } from "./routes/category.routes.js";
import { expenseRoutes } from "./routes/expense.routes.js";
import { householdRoutes } from "./routes/household.routes.js";
import { tenantRoutes } from "./routes/tenant.routes.js";

const MAX_BODY_BYTES = 256 * 1024;

export function createApp() {
  const app = new Hono();

  app.onError(errorHandler);
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      referrerPolicy: "no-referrer",
      xFrameOptions: "DENY",
    }),
  );
  app.use("/api/*", async (c, next) => {
    await next();
    // Household data must not stay in a shared or browser cache.
    if (!c.res.headers.has("Cache-Control")) {
      c.header("Cache-Control", "no-store");
    }
  });
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: "Request body is too large" }, 413),
    }),
  );

  app.get("/health", (c) => c.json({ status: "ok", service: "foyer-api" }));
  app.get("/api/config", configController.get);

  app.route("/api/auth", authRoutes);
  app.use("/api/invites/*", limitByIp(RATE_LIMITS.inviteIp));
  app.get("/api/invites/:token", inviteController.preview);
  app.post("/api/invites/:token/accept", inviteController.accept);
  app.post(
    "/api/invites/:token/register",
    limitByIp(RATE_LIMITS.signupIp),
    inviteController.register,
  );
  app.get("/api/admin/stats", adminController.stats);
  app.get("/api/banking/callback", bankController.callback);
  app.post("/api/banking/complete", authMiddleware, bankController.complete);
  app.get("/api/cron/bank-sync", bankController.cronSync);

  const protectedApi = new Hono();
  protectedApi.use("*", authMiddleware);
  protectedApi.route("/households", householdRoutes);
  protectedApi.route("/tenants", tenantRoutes);
  protectedApi.route("/categories", categoryRoutes);
  protectedApi.route("/expenses", expenseRoutes);
  app.route("/api", protectedApi);

  return app;
}

export const app = createApp();
