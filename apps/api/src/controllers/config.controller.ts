import type { Context } from "hono";
import { getDeploymentMode, isCloudDeployment } from "../lib/deployment.js";
import { isBankingConfigured } from "../lib/enable-banking.js";
import { getGoogleClientId } from "../lib/google-identity.js";

export class ConfigController {
  get = (c: Context) => {
    return c.json(
      {
        deploymentMode: getDeploymentMode(),
        googleClientId: getGoogleClientId(),
        bankingEnabled: isCloudDeployment() && isBankingConfigured(),
      },
      200,
    );
  };
}

export const configController = new ConfigController();
