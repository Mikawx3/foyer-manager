import { afterEach, describe, expect, it } from "vitest";
import { getDeploymentMode, isCloudDeployment, isLocalDeployment } from "./deployment.js";

describe("deployment", () => {
  afterEach(() => {
    delete process.env.DEPLOYMENT_MODE;
    delete process.env.VERCEL;
  });

  it("defaults to local mode", () => {
    expect(getDeploymentMode()).toBe("local");
    expect(isLocalDeployment()).toBe(true);
    expect(isCloudDeployment()).toBe(false);
  });

  it("supports cloud mode", () => {
    process.env.DEPLOYMENT_MODE = "cloud";
    expect(getDeploymentMode()).toBe("cloud");
    expect(isCloudDeployment()).toBe(true);
  });

  it("requires sign-in when the value is misspelled", () => {
    process.env.DEPLOYMENT_MODE = "clodu";
    expect(isCloudDeployment()).toBe(true);
  });

  it("never runs without sign-in on Vercel", () => {
    process.env.VERCEL = "1";
    process.env.DEPLOYMENT_MODE = "local";
    expect(isCloudDeployment()).toBe(true);
  });
});
