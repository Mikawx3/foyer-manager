import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      // Prisma reads apps/api/.env by itself. Tests must never reach the database written there.
      DATABASE_URL: "postgresql://tests@database.invalid:5432/none",
    },
  },
});
