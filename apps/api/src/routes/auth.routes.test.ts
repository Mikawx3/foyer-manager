import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../app.js";
import { rateLimitRepository } from "../repositories/rate-limit.repository.js";
import { authService } from "../services/auth.service.js";

vi.mock("../repositories/rate-limit.repository.js", () => ({
  rateLimitRepository: {
    hit: vi.fn(async () => ({ count: 1, retryAfterSeconds: 60 })),
    clear: vi.fn(),
    deleteExpired: vi.fn(),
  },
}));

vi.mock("../services/auth.service.js", () => ({
  authService: {
    recordSignupStarted: vi.fn(),
    login: vi.fn(),
  },
}));

describe("POST /api/auth/signup-started", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logs the event and returns no content", async () => {
    const response = await app.request("/api/auth/signup-started", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });

    expect(response.status).toBe(204);
    expect(authService.recordSignupStarted).toHaveBeenCalledOnce();
  });

  it("rejects a body that carries personal data", async () => {
    const response = await app.request("/api/auth/signup-started", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com" }),
    });

    expect(response.status).toBe(400);
    expect(authService.recordSignupStarted).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DEPLOYMENT_MODE = "cloud";
  });

  afterEach(() => {
    delete process.env.DEPLOYMENT_MODE;
  });

  it("answers 429 with the delay, without checking the password, once the limit is passed", async () => {
    vi.mocked(rateLimitRepository.hit).mockResolvedValue({ count: 1000, retryAfterSeconds: 120 });

    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ada@example.com", password: "wrong-password" }),
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(authService.login).not.toHaveBeenCalled();
  });
});
