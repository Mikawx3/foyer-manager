import type { Category, Tenant } from "@foyer/types";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { getActiveTenants } from "../lib/active-tenants.ts";
import { getCategories, getHousehold, getMe, getTenants } from "../lib/api.ts";
import { getCategoryDisplayName } from "../lib/category-label.ts";
import { formatTenantName } from "../lib/format-tenant-name.ts";
import { readGuestMemberSession } from "../lib/guest-member.ts";
import { isSoloHousehold } from "../lib/household-mode.ts";
import { queryKeys } from "../lib/query-keys.ts";
import { useHouseholdPermissions } from "./useHouseholdPermissions.ts";

const NO_CATEGORIES: Category[] = [];
const NO_TENANTS: Tenant[] = [];

/** What every phone screen of a household needs: its members, its categories, who is looking. */
export function useHouseholdData(householdId: string) {
  const { t: tCategories } = useTranslation("categories");
  const { isCloudMode } = useDeploymentMode();
  const permissions = useHouseholdPermissions(householdId);

  const householdQuery = useQuery({
    queryKey: queryKeys.household(householdId),
    queryFn: () => getHousehold(householdId),
    enabled: Boolean(householdId),
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(householdId),
    queryFn: () => getCategories(householdId),
    enabled: Boolean(householdId),
  });
  // Archived members still sign past expenses, so their names are needed too.
  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenantsWithArchived(householdId),
    queryFn: () => getTenants(householdId, { includeArchived: true }),
    enabled: Boolean(householdId),
  });
  const meQuery = useQuery({ queryKey: queryKeys.me, queryFn: getMe, enabled: isCloudMode });

  const tenants = tenantsQuery.data ?? NO_TENANTS;
  const categories = categoriesQuery.data ?? NO_CATEGORIES;
  const activeTenants = useMemo(() => getActiveTenants(tenants), [tenants]);
  const tenantNameById = useMemo(
    () => new Map(tenants.map((tenant) => [tenant.id, formatTenantName(tenant)])),
    [tenants],
  );
  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );
  const categoryLabel = useCallback(
    (category: Category) => getCategoryDisplayName(category, tCategories),
    [tCategories],
  );

  const isGuest = meQuery.data?.isGuest === true;
  const selfTenantId =
    (isGuest ? readGuestMemberSession(householdId)?.tenantId : undefined) ??
    tenants.find((tenant) => tenant.isCurrentUser)?.id;

  return {
    ...permissions,
    household: householdQuery.data,
    isSolo: householdQuery.data ? isSoloHousehold(householdQuery.data) : false,
    isGuest,
    selfTenantId,
    tenants,
    activeTenants,
    tenantNameById,
    categories,
    categoryById,
    categoryLabel,
    isLoading: householdQuery.isLoading || categoriesQuery.isLoading || tenantsQuery.isLoading,
    error: householdQuery.error ?? categoriesQuery.error ?? tenantsQuery.error,
    refetch: () => {
      void householdQuery.refetch();
      void categoriesQuery.refetch();
      void tenantsQuery.refetch();
    },
  };
}

export type HouseholdData = ReturnType<typeof useHouseholdData>;
