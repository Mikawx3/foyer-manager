import { Hono } from "hono";
import { authController } from "../controllers/auth.controller.js";
import { limitByIp, RATE_LIMITS } from "../lib/rate-limit.js";
import { authMiddleware } from "../middleware/auth.middleware.js";

export const authRoutes = new Hono();

authRoutes.post("/register", limitByIp(RATE_LIMITS.signupIp), authController.register);
authRoutes.post("/signup-started", limitByIp(RATE_LIMITS.signupStartedIp), authController.signupStarted);
authRoutes.post("/login", limitByIp(RATE_LIMITS.loginIp), authController.login);
authRoutes.post("/google", limitByIp(RATE_LIMITS.googleIp), authController.google);
authRoutes.post("/guest-start", limitByIp(RATE_LIMITS.guestIp), authController.guestStart);
authRoutes.get("/me", authMiddleware, authController.me);
authRoutes.post("/sign-out-everywhere", authMiddleware, authController.signOutEverywhere);
