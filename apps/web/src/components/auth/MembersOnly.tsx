import type { ComponentType } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useHouseholdPermissions } from "../../hooks/useHouseholdPermissions.ts";

/** Sends an invited guest back to the dashboard: the API does not show them this page's data. */
export function withMembersOnly(Page: ComponentType): ComponentType {
  return function MembersOnlyPage() {
    const { id = "" } = useParams<{ id: string }>();
    const { canEdit } = useHouseholdPermissions(id);
    return canEdit ? <Page /> : <Navigate to={`/households/${id}/dashboard`} replace />;
  };
}
