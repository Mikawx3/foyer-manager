import { useTranslation } from "react-i18next";
import { Outlet, useMatch, useMatches } from "react-router-dom";
import { CloudOnly } from "../deployment/CloudOnly.tsx";
import { useDocumentTitle } from "../../hooks/useDocumentTitle.ts";
import { useNoIndex } from "../../hooks/usePageMeta.ts";
import { formatDocumentTitle, getAppName } from "../../lib/app-name.ts";
import { readRouteTitle } from "../../lib/document-title.ts";
import { AppHeader } from "./AppHeader.tsx";
import { UserMenu } from "./UserMenu.tsx";

export function AppLayout() {
  const matches = useMatches();
  const routeTitle = [...matches]
    .reverse()
    .map((match) => readRouteTitle(match.handle))
    .find((title) => title !== null);
  const { t } = useTranslation();
  // The namespace changes with the page: passing it to the hook would keep the previous page's one.
  useDocumentTitle(
    routeTitle
      ? formatDocumentTitle(t(routeTitle.titleKey, { ns: routeTitle.titleNs }))
      : getAppName(),
  );
  useNoIndex();
  // The screens of a household have their own menu and account button.
  const householdMatch = useMatch("/households/:id/*");
  const ownsHeader =
    householdMatch !== null &&
    householdMatch.params.id !== "new" &&
    householdMatch.params["*"] !== "onboarding";

  return (
    <div className="app-shell min-h-screen bg-bg">
      {ownsHeader ? (
        <div className="phone:mx-auto phone:max-w-7xl phone:px-5 phone:pt-3">
          <Outlet />
        </div>
      ) : (
        <>
          <AppHeader
            trailing={
              <CloudOnly>
                <UserMenu />
              </CloudOnly>
            }
          />
          <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
            <Outlet />
          </main>
        </>
      )}
    </div>
  );
}
