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
  // On a phone the screens of a household have their own header and account button.
  const householdMatch = useMatch("/households/:id/*");
  const ownsPhoneHeader =
    householdMatch !== null &&
    householdMatch.params.id !== "new" &&
    householdMatch.params["*"] !== "onboarding";

  return (
    <div className="app-shell min-h-screen bg-bg">
      <div className={ownsPhoneHeader ? "hidden lg:contents" : "contents"}>
        <AppHeader
          trailing={
            <CloudOnly>
              <UserMenu />
            </CloudOnly>
          }
        />
      </div>
      <main
        className={`mx-auto max-w-7xl ${
          ownsPhoneHeader ? "px-5 pt-3 lg:px-6 lg:py-8" : "px-4 py-8 sm:px-6"
        }`}
      >
        <Outlet />
      </main>
    </div>
  );
}
