import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ListSkeleton } from "../components/ui/Skeleton.tsx";
import { completeBankConnection, getApiErrorMessage } from "../lib/api.ts";
import { getToken } from "../lib/auth-storage.ts";
import { parseBankCallback } from "../lib/bank-callback.ts";
import { btnPrimary, card, inlineError, pageTitle } from "../lib/ui-classes.ts";

/** The bank sends the browser here. The signed-in user then finishes the connection. */
export function BankCallbackPage() {
  const { t } = useTranslation("bank");
  const navigate = useNavigate();
  const [answer] = useState(() => parseBankCallback(window.location.hash));
  const [signedIn] = useState(() => getToken() !== null);
  const started = useRef(false);

  const mutation = useMutation({
    mutationFn: completeBankConnection,
    onSuccess: ({ householdId, outcome, chooseAccountsOf }) => {
      if (householdId) {
        const search = new URLSearchParams({ bank: outcome });
        if (chooseAccountsOf) {
          search.set("accounts", chooseAccountsOf);
        }
        navigate(`/households/${householdId}/settings/bank?${search}`, { replace: true });
      }
    },
  });
  const { mutate } = mutation;

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    // The code works once, but it has no reason to stay in the address bar or the history.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (signedIn) {
      mutate(answer);
    }
  }, [answer, mutate, signedIn]);

  const failed = mutation.isError || (mutation.isSuccess && !mutation.data.householdId);

  return (
    <main className="mx-auto max-w-lg px-4 py-16 sm:px-6">
      <div className={`${card} space-y-4`}>
        <h1 className={pageTitle}>{t("title")}</h1>
        {!signedIn && (
          <>
            <p className="text-sm text-stone-600">{t("callbackSignedOut")}</p>
            <Link to="/login" className={btnPrimary}>
              {t("callbackSignIn")}
            </Link>
          </>
        )}
        {signedIn && !failed && (
          <div role="status" className="space-y-4">
            <p className="text-sm text-stone-600">{t("callbackPending")}</p>
            <ListSkeleton rows={1} />
          </div>
        )}
        {signedIn && failed && (
          <>
            <p className={inlineError}>
              {mutation.isError ? getApiErrorMessage(mutation.error) : t("failed")}
            </p>
            <Link to="/households" className={btnPrimary}>
              {t("callbackBack")}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
