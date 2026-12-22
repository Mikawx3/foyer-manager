import type { BeforeSendEvent } from "@vercel/analytics/react";

/** An invite link opens the household: its token never leaves the app. */
const INVITE_TOKEN_IN_PATH = /\/invite\/[^/]+/g;
const HOUSEHOLD_ID_IN_PATH = /\/households\/(?!new(?:\/|$))[^/]+/g;

export function redactAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  let url: URL;
  try {
    url = new URL(event.url);
  } catch {
    return null;
  }

  url.pathname = url.pathname
    .replace(HOUSEHOLD_ID_IN_PATH, "/households/[id]")
    .replace(INVITE_TOKEN_IN_PATH, "/invite/[token]");
  url.search = "";
  url.hash = "";

  return {
    ...event,
    url: url.toString(),
  };
}
