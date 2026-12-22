import type { HouseholdAccessMember, HouseholdOpenInvite } from "@foyer/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CloudOnly } from "../deployment/CloudOnly.tsx";
import { useDeploymentMode } from "../../contexts/DeploymentModeContext.tsx";
import { useFormat } from "../../hooks/useFormat.ts";
import {
  cancelHouseholdInvite,
  claimHouseholdTenant,
  createHouseholdInvite,
  createHouseholdTenant,
  getApiErrorMessage,
  getHouseholdAccess,
  getHouseholdInvites,
  getMe,
  getTenants,
  removeHouseholdAccess,
  updateHouseholdTenant,
} from "../../lib/api.ts";
import { queryKeys } from "../../lib/query-keys.ts";
import { nextAvailableColor } from "../../lib/tenant-colors.ts";
import { showMutationError, showMutationSuccess } from "../../lib/toast.ts";
import { btnDangerText, btnPrimary, btnSecondary, card, inlineError } from "../../lib/ui-classes.ts";
import { ConfirmModal } from "../ui/ConfirmModal.tsx";
import { ErrorMessage } from "../ui/ErrorMessage.tsx";
import { ListSkeleton } from "../ui/Skeleton.tsx";
import { AdminNameGate, adminNameGateMode } from "./AdminNameGate.tsx";

interface HouseholdAccessSectionProps {
  householdId: string;
}

export function HouseholdAccessSection({ householdId }: HouseholdAccessSectionProps) {
  const { t } = useTranslation("members");
  const { t: tCommon } = useTranslation("common");
  const { formatDate } = useFormat();
  const { isCloudMode } = useDeploymentMode();
  const queryClient = useQueryClient();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showNameGate, setShowNameGate] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<HouseholdAccessMember | null>(null);
  const [pendingCancel, setPendingCancel] = useState<HouseholdOpenInvite | null>(null);

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: getMe,
    enabled: isCloudMode,
  });

  const accessQuery = useQuery({
    queryKey: queryKeys.householdAccess(householdId),
    queryFn: () => getHouseholdAccess(householdId),
    enabled: isCloudMode && Boolean(householdId),
  });

  const tenantsQuery = useQuery({
    queryKey: queryKeys.tenants(householdId),
    queryFn: () => getTenants(householdId),
    enabled: isCloudMode && Boolean(householdId),
  });

  const role = meQuery.data?.memberships.find(
    (membership) => membership.householdId === householdId,
  )?.role;
  const isAdmin = role === "admin";

  const invitesQuery = useQuery({
    queryKey: queryKeys.householdInvites(householdId),
    queryFn: () => getHouseholdInvites(householdId),
    enabled: isCloudMode && Boolean(householdId) && isAdmin,
  });

  const accessName = (member: HouseholdAccessMember): string =>
    member.name || (member.isGuest ? t("guestVisitor") : t("accountWithoutName"));

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeHouseholdAccess(householdId, userId),
    onSuccess: () => {
      showMutationSuccess(t("accessRemoved"));
      setPendingRemoval(null);
      // The open links are cancelled too, the one on screen included.
      setInviteUrl(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.householdAccess(householdId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.householdInvites(householdId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tenants(householdId) });
    },
    onError: showMutationError,
  });

  const cancelMutation = useMutation({
    mutationFn: (inviteId: string) => cancelHouseholdInvite(householdId, inviteId),
    onSuccess: () => {
      showMutationSuccess(t("inviteCancelled"));
      setPendingCancel(null);
      setInviteUrl(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.householdInvites(householdId) });
    },
    onError: showMutationError,
  });

  const publishInvite = async (invite: { token: string }) => {
    const url = `${window.location.origin}/invite/${invite.token}`;
    setInviteUrl(url);
    setCopied(false);
    setShowNameGate(false);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.householdAccess(householdId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.householdInvites(householdId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.tenants(householdId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.me });
  };

  const inviteMutation = useMutation({
    mutationFn: () => createHouseholdInvite(householdId),
    onSuccess: (invite) => {
      void publishInvite(invite);
    },
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        setShowNameGate(true);
        return;
      }
      showMutationError(error);
    },
  });

  const nameThenInviteMutation = useMutation({
    mutationFn: async (
      action:
        | { type: "rename"; tenantId: string; name: string }
        | { type: "claim"; tenantId: string }
        | { type: "create"; name: string },
    ) => {
      if (action.type === "rename") {
        await updateHouseholdTenant(householdId, action.tenantId, { name: action.name });
      } else if (action.type === "claim") {
        await claimHouseholdTenant(householdId, action.tenantId);
      } else {
        const usedColors = (tenantsQuery.data ?? []).map((tenant) => tenant.color ?? "");
        const tenant = await createHouseholdTenant(householdId, {
          name: action.name,
          color: nextAvailableColor(usedColors),
        });
        await claimHouseholdTenant(householdId, tenant.id);
      }
      return createHouseholdInvite(householdId);
    },
    onSuccess: (invite) => {
      void publishInvite(invite);
    },
    onError: showMutationError,
  });

  const selfTenant = tenantsQuery.data?.find((tenant) => tenant.isCurrentUser);
  const nameGate = tenantsQuery.isSuccess ? adminNameGateMode(selfTenant) : null;
  const openMembers =
    tenantsQuery.data
      ?.filter((tenant) => tenant.active && !tenant.claimed)
      .map((tenant) => ({ id: tenant.id, name: tenant.name })) ?? [];
  const namePending = inviteMutation.isPending || nameThenInviteMutation.isPending;

  return (
    <CloudOnly>
      <section className={card}>
        <h3 className="text-base font-semibold tracking-tight text-stone-900">{t("accessTitle")}</h3>
        <p className="mt-1 text-sm text-stone-600">{t("accessSubtitle")}</p>

        {accessQuery.isLoading && (
          <div className="mt-4">
            <ListSkeleton rows={2} />
          </div>
        )}
        {accessQuery.isError && (
          <div className="mt-4">
            <ErrorMessage
              message={getApiErrorMessage(accessQuery.error)}
              onRetry={() => accessQuery.refetch()}
            />
          </div>
        )}
        {accessQuery.isSuccess && (
          <ul className="mt-4 space-y-2">
            {accessQuery.data.map((member) => (
              <li key={member.userId} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{accessName(member)}</p>
                  <p className="text-xs text-stone-500">
                    {member.lastSeenAt
                      ? t("guestSeen", {
                          joined: formatDate(member.joinedAt),
                          seen: formatDate(member.lastSeenAt),
                        })
                      : t("accessSince", { date: formatDate(member.joinedAt) })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-medium text-stone-700">
                    {t(`roles.${member.role}`)}
                  </span>
                  {isAdmin && member.role !== "admin" && (
                    <button
                      type="button"
                      className={btnDangerText}
                      aria-label={t("removeAccessFor", { name: accessName(member) })}
                      onClick={() => setPendingRemoval(member)}
                    >
                      {t("removeAccess")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {isAdmin && (
          <div className="mt-4 space-y-3">
            <button
              type="button"
              className={btnPrimary}
              disabled={namePending || tenantsQuery.isLoading}
              onClick={() => {
                if (nameGate) {
                  setShowNameGate(true);
                  return;
                }
                inviteMutation.mutate();
              }}
            >
              {t("createInvite")}
            </button>
            {showNameGate && nameGate && (
              <AdminNameGate
                mode={nameGate}
                openMembers={openMembers}
                isPending={namePending}
                error={
                  nameThenInviteMutation.isError
                    ? getApiErrorMessage(nameThenInviteMutation.error)
                    : undefined
                }
                onRename={(name) => {
                  if (!selfTenant) {
                    return;
                  }
                  nameThenInviteMutation.mutate({ type: "rename", tenantId: selfTenant.id, name });
                }}
                onClaim={(tenantId) => {
                  nameThenInviteMutation.mutate({ type: "claim", tenantId });
                }}
                onCreate={(name) => {
                  nameThenInviteMutation.mutate({ type: "create", name });
                }}
              />
            )}
            {inviteMutation.isError && !(showNameGate && nameGate) && (
              <p className={inlineError}>{getApiErrorMessage(inviteMutation.error)}</p>
            )}
            {inviteUrl && (
              <div>
                <p className="text-sm text-stone-600">
                  {copied ? t("inviteCopied") : t("inviteHint")}
                </p>
                <input
                  className="mt-2 w-full rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700"
                  readOnly
                  value={inviteUrl}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  type="button"
                  className={`${btnSecondary} mt-2`}
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteUrl).then(() => {
                      setCopied(true);
                      showMutationSuccess(t("inviteCopied"));
                    });
                  }}
                >
                  {t("copyInvite")}
                </button>
              </div>
            )}
            {invitesQuery.isSuccess && invitesQuery.data.length > 0 && (
              <div className="border-t border-border pt-3">
                <h4 className="text-sm font-medium text-stone-900">{t("openInvites")}</h4>
                <p className="mt-1 text-xs text-stone-500">{t("openInvitesHint")}</p>
                <ul className="mt-2 space-y-1">
                  {invitesQuery.data.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex items-center justify-between gap-3 text-sm text-stone-700"
                    >
                      <span className="min-w-0">
                        {t("openInvite", {
                          created: formatDate(invite.createdAt),
                          expires: formatDate(invite.expiresAt),
                        })}
                      </span>
                      <button
                        type="button"
                        className={`${btnDangerText} shrink-0`}
                        onClick={() => setPendingCancel(invite)}
                      >
                        {t("cancelInvite")}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <ConfirmModal
        isOpen={pendingRemoval !== null}
        title={t("removeAccessTitle", { name: pendingRemoval ? accessName(pendingRemoval) : "" })}
        message={t("removeAccessBody")}
        confirmLabel={t("removeAccess")}
        cancelLabel={tCommon("cancel")}
        variant="danger"
        onConfirm={() => pendingRemoval && removeMutation.mutate(pendingRemoval.userId)}
        onCancel={() => setPendingRemoval(null)}
        isLoading={removeMutation.isPending}
      />
      <ConfirmModal
        isOpen={pendingCancel !== null}
        title={t("cancelInviteTitle")}
        message={t("cancelInviteBody")}
        confirmLabel={t("cancelInvite")}
        cancelLabel={tCommon("back")}
        variant="danger"
        onConfirm={() => pendingCancel && cancelMutation.mutate(pendingCancel.id)}
        onCancel={() => setPendingCancel(null)}
        isLoading={cancelMutation.isPending}
      />
    </CloudOnly>
  );
}
