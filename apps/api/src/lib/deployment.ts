export type DeploymentMode = "local" | "cloud";

/**
 * Local mode has no sign-in at all, so it must be asked for on purpose: a hosted server
 * (Vercel) never runs in it, and a misspelled value falls back to requiring sign-in.
 */
export function getDeploymentMode(): DeploymentMode {
  if (process.env.VERCEL === "1") {
    return "cloud";
  }
  const value = process.env.DEPLOYMENT_MODE?.trim().toLowerCase() ?? "";
  return value === "" || value === "local" ? "local" : "cloud";
}

export function isLocalDeployment(): boolean {
  return getDeploymentMode() === "local";
}

export function isCloudDeployment(): boolean {
  return getDeploymentMode() === "cloud";
}
