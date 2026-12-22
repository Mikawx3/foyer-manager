import { useMutation } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthOrDivider, GoogleAuthButton } from "../components/auth/GoogleAuthButton.tsx";
import { ResumeGuestHousehold } from "../components/auth/ResumeGuestHousehold.tsx";
import { FormField, inputClassName } from "../components/forms/FormField.tsx";
import { AppHeader } from "../components/layout/AppHeader.tsx";
import { PublicFooter } from "../components/layout/PublicChrome.tsx";
import { useDeploymentMode } from "../contexts/DeploymentModeContext.tsx";
import { getApiErrorMessage, login, loginWithGoogle } from "../lib/api.ts";
import { readInviteReturnPath, resolveGoogleAuthPath, resolvePostLoginPath } from "../lib/auth-navigation.ts";
import { getGuestResumeToken, getToken, setToken } from "../lib/auth-storage.ts";
import { btnPrimary, formCard, inlineError } from "../lib/ui-classes.ts";

export function LoginPage() {
  const { t } = useTranslation("auth");
  const { t: tCommon } = useTranslation("common");
  const { googleClientId } = useDeploymentMode();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: async (response) => {
      setToken(response.token);
      const invitePath = readInviteReturnPath(location.state);
      if (invitePath) {
        navigate(invitePath, { replace: true });
        return;
      }
      const path = await resolvePostLoginPath();
      navigate(path, { replace: true });
    },
  });

  const googleMutation = useMutation({
    mutationFn: loginWithGoogle,
    onSuccess: async (response) => {
      setToken(response.token);
      const invitePath = readInviteReturnPath(location.state);
      if (invitePath && !response.isNewAccount) {
        navigate(invitePath, { replace: true });
        return;
      }
      const path = await resolveGoogleAuthPath(response);
      navigate(path, { replace: true });
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    mutation.mutate({ email: email.trim(), password });
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <AppHeader homeTo="/" />
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <div className={`${formCard} w-full max-w-md`}>
          <ResumeGuestHousehold />
          <h1 className="text-xl font-semibold tracking-tight text-stone-900">{t("signIn")}</h1>
          <p className="text-sm text-stone-600">{t("signInSubtitle")}</p>
          {googleClientId && (
            <>
              <GoogleAuthButton
                clientId={googleClientId}
                context="signin"
                oneTap={!getToken() && getGuestResumeToken() === null}
                disabled={googleMutation.isPending || mutation.isPending}
                onCredential={(idToken) => googleMutation.mutate({ idToken })}
              />
              {googleMutation.isError && (
                <p className={inlineError}>{getApiErrorMessage(googleMutation.error)}</p>
              )}
              <AuthOrDivider />
            </>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label={tCommon("email")}>
            <input
              className={inputClassName}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </FormField>
          <FormField label={tCommon("password")}>
            <input
              className={inputClassName}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
            />
          </FormField>
          {mutation.isError && (
            <p className={inlineError}>
              {isAxiosError(mutation.error) && mutation.error.response?.status === 401
                ? t("invalidCredentials")
                : getApiErrorMessage(mutation.error)}
            </p>
          )}
          <button
            type="submit"
            disabled={mutation.isPending || googleMutation.isPending}
            className={`${btnPrimary} w-full`}
          >
            {mutation.isPending ? tCommon("signingIn") : t("signIn")}
          </button>
          <p className="text-center text-sm text-stone-600">
            {tCommon("noAccount")}{" "}
            <Link to="/register" className="font-medium text-primary hover:text-primary-hover">
              {tCommon("createOne")}
            </Link>
          </p>
          </form>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}
