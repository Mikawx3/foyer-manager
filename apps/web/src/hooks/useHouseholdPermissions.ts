import { useQuery } from "@tanstack/react-query";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { getMe } from "../lib/api.ts";
import { householdPermissions, type HouseholdPermissions } from "../lib/household-permissions.ts";
import { queryKeys } from "../lib/query-keys.ts";

/** AuthGate has already loaded the account, so there is no loading state here. */
export function useHouseholdPermissions(householdId: string): HouseholdPermissions {
  const { isCloudMode } = useDeploymentMode();
  const meQuery = useQuery({ queryKey: queryKeys.me, queryFn: getMe, enabled: isCloudMode });
  return householdPermissions(isCloudMode, meQuery.data, householdId);
}
