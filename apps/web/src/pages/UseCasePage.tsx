import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router-dom";
import { PublicFooter, PublicHeader } from "../components/layout/PublicChrome.tsx";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { useIsomorphicLayoutEffect } from "../hooks/useIsomorphicLayoutEffect.ts";
import { usePageMeta } from "../hooks/usePageMeta.ts";
import { useLocalizePath } from "../hooks/usePublicLocale.ts";
import { getAppName } from "../lib/app-name.ts";
import { showPublicAuthLinks } from "../lib/public-entry.ts";
import { isUseCaseId, USE_CASE_IDS, type UseCaseId } from "../lib/public-routes.ts";
import { btnPrimary, card, cardInteractive } from "../lib/ui-classes.ts";

const POINTS = ["point1", "point2", "point3"] as const;

/** Short pitch per use case, shared with the landing page. */
const SUMMARY_KEYS: Record<UseCaseId, string> = {
  couple: "useCoupleBody",
  roommates: "useRoommatesBody",
  solo: "useSoloBody",
  bills: "useBillsBody",
};

const switcherLinkClass =
  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition";
const switcherIdleClass = `${switcherLinkClass} border-stone-200 bg-surface text-stone-700 hover:border-primary/30 hover:text-primary`;
const switcherActiveClass = `${switcherLinkClass} border-primary bg-primary text-white`;

export function UseCasePage() {
  const { useCaseId } = useParams();
  const { t } = useTranslation("useCases");
  const { t: tLanding } = useTranslation("landing");
  const { isLocalMode, isLoading, isConfigError } = useDeploymentMode();
  const localize = useLocalizePath();
  const showAuth = showPublicAuthLinks(isLoading, isConfigError, isLocalMode);
  const valid = isUseCaseId(useCaseId);

  usePageMeta(
    valid ? t(`${useCaseId}.metaTitle`) : getAppName(),
    valid ? t(`${useCaseId}.metaDescription`) : undefined,
  );

  useIsomorphicLayoutEffect(() => {
    if (!valid) {
      return;
    }
    window.scrollTo(0, 0);
  }, [useCaseId, valid]);

  if (!valid) {
    return <Navigate to={localize("/")} replace />;
  }

  const otherUseCases = USE_CASE_IDS.filter((id) => id !== useCaseId);

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <PublicHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <p className="text-sm font-medium text-primary">{t("eyebrow")}</p>
        <nav aria-label={t("switcherLabel")} className="-mx-4 mt-3 overflow-x-auto px-4 sm:-mx-6 sm:px-6">
          <ul className="flex gap-2">
            {USE_CASE_IDS.map((id) => {
              const isCurrent = id === useCaseId;
              return (
                <li key={id}>
                  <Link
                    to={localize(`/use/${id}`)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={isCurrent ? switcherActiveClass : switcherIdleClass}
                  >
                    {t(`${id}.title`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-stone-900 md:text-4xl">
          {t(`${useCaseId}.title`)}
        </h1>
        <p className="mt-4 max-w-xl text-base text-stone-600">{t(`${useCaseId}.intro`)}</p>
        <ul className="mt-8 grid gap-4">
          {POINTS.map((point) => (
            <li key={point} className={card}>
              <h2 className="font-semibold text-stone-900">{t(`${useCaseId}.${point}Title`)}</h2>
              <p className="mt-1 text-sm text-stone-600">{t(`${useCaseId}.${point}Body`)}</p>
            </li>
          ))}
        </ul>
        {showAuth && (
          <div className="mt-10">
            <Link to="/households/new" className={`${btnPrimary} px-5`}>
              {tLanding("createHousehold")}
            </Link>
            <p className="mt-3 text-sm text-stone-500">{tLanding("noAccountHint")}</p>
          </div>
        )}
        <section aria-labelledby="other-use-cases" className="mt-12 border-t border-border pt-8">
          <h2 id="other-use-cases" className="text-lg font-semibold tracking-tight text-stone-900">
            {t("othersTitle")}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {otherUseCases.map((id) => (
              <li key={id}>
                <Link to={localize(`/use/${id}`)} className={cardInteractive}>
                  <h3 className="font-semibold text-stone-900">{t(`${id}.title`)}</h3>
                  <p className="mt-1 text-sm text-stone-600">{tLanding(SUMMARY_KEYS[id])}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-8 text-sm text-stone-500">
          <Link to={localize("/compare")} className="font-medium text-primary hover:text-primary-hover">
            {tLanding("compareLink")}
          </Link>
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
