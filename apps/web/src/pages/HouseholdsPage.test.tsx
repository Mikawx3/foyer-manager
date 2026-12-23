import type { AppConfig, AuthUser, Household, HouseholdRole } from "@foyer/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DeploymentModeProvider } from "../contexts/DeploymentModeContext.tsx";
import i18n from "../i18n.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { HouseholdsPage } from "./HouseholdsPage.tsx";

function household(id: string, name: string): Household {
  return { id, name, type: "shared", settlementPeriod: "none", createdAt: "2026-12-01T12:00:00.000Z" };
}

async function renderPage(roles: Record<string, HouseholdRole>): Promise<string> {
  await i18n.changeLanguage("en");
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData(queryKeys.config, {
    deploymentMode: "cloud",
    googleClientId: null,
    bankingEnabled: false,
  } as AppConfig);
  queryClient.setQueryData(
    queryKeys.households,
    Object.keys(roles).map((id) => household(id, `Home ${id}`)),
  );
  queryClient.setQueryData(queryKeys.me, {
    memberships: Object.entries(roles).map(([householdId, role]) => ({ householdId, role })),
  } as AuthUser);
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <DeploymentModeProvider>
        <MemoryRouter initialEntries={["/households"]}>
          <HouseholdsPage />
        </MemoryRouter>
      </DeploymentModeProvider>
    </QueryClientProvider>,
  );
}

describe("HouseholdsPage", () => {
  it("offers deletion only for the households the person administers", async () => {
    const html = await renderPage({ a: "admin", b: "member", c: "guest" });
    expect(html).toContain("Home a");
    expect(html).toContain("Home b");
    expect(html).toContain("Home c");
    expect(html).toContain('aria-label="Delete Home a"');
    expect(html).not.toContain('aria-label="Delete Home b"');
    expect(html).not.toContain('aria-label="Delete Home c"');
  });
});
