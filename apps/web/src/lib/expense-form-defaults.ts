const STICKY_PREFIX = "fm.expense-form.sticky.";
const BANK_PREFIX = "fm.expense-form.bank.";
const SESSION_PREFIX = "fm.expense-form.session.";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface ExpenseFormDefaults {
  paidByTenantId: string;
  participantIds: string[];
  date: string;
}

interface StickyDefaults {
  paidByTenantId: string;
  participantIds: string[];
}

interface SessionDefaults {
  date: string;
  /** Day the date was used: past it, the form starts from today again. */
  savedOn: string;
}

type DefaultsListener = (householdId: string) => void;

const listeners = new Set<DefaultsListener>();

function stickyKey(householdId: string): string {
  return `${STICKY_PREFIX}${householdId}`;
}

function bankKey(householdId: string): string {
  return `${BANK_PREFIX}${householdId}`;
}

function sessionKey(householdId: string): string {
  return `${SESSION_PREFIX}${householdId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseSticky(value: unknown): StickyDefaults | null {
  if (!isRecord(value) || typeof value.paidByTenantId !== "string") {
    return null;
  }
  if (!Array.isArray(value.participantIds)) {
    return null;
  }
  if (!value.participantIds.every((id) => typeof id === "string")) {
    return null;
  }
  return {
    paidByTenantId: value.paidByTenantId,
    participantIds: value.participantIds,
  };
}

function parseSession(value: unknown): SessionDefaults | null {
  if (!isRecord(value) || typeof value.date !== "string" || typeof value.savedOn !== "string") {
    return null;
  }
  if (!DATE_PATTERN.test(value.date)) {
    return null;
  }
  return { date: value.date, savedOn: value.savedOn };
}

function readSticky(key: string): StickyDefaults | null {
  const raw = localStorage.getItem(key);
  if (raw === null) {
    return null;
  }
  return parseSticky(parseJson(raw));
}

function readSession(householdId: string): SessionDefaults | null {
  const raw = sessionStorage.getItem(sessionKey(householdId));
  if (raw === null) {
    return null;
  }
  return parseSession(parseJson(raw));
}

function writeJson(storage: Storage, key: string, value: StickyDefaults | SessionDefaults): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private-mode failures; the current form still keeps values in memory.
  }
}

function notify(householdId: string): void {
  for (const listener of listeners) {
    listener(householdId);
  }
}

export function resolveExpenseFormDefaults(
  householdId: string,
  tenantIds: string[],
  today: string,
): ExpenseFormDefaults {
  const tenantIdSet = new Set(tenantIds);
  const sticky = readSticky(stickyKey(householdId));
  const session = readSession(householdId);

  const validParticipants = (sticky?.participantIds ?? []).filter((id) => tenantIdSet.has(id));
  const paidByTenantId =
    sticky !== null && tenantIdSet.has(sticky.paidByTenantId) ? sticky.paidByTenantId : "";

  return {
    paidByTenantId,
    participantIds: validParticipants.length > 0 ? validParticipants : [...tenantIds],
    date: session?.savedOn === today ? session.date : today,
  };
}

/**
 * Who shares a payment added from the bank: the same people as the last one added that way,
 * or as the last manual expense before the first. A payment that was only for its payer
 * stays only for the payer, whoever pays this one.
 */
export function resolveBankParticipants(
  householdId: string,
  tenantIds: string[],
  paidByTenantId: string,
): string[] {
  const last = readSticky(bankKey(householdId)) ?? readSticky(stickyKey(householdId));
  const lastIds = last?.participantIds ?? [];
  const participants = lastIds.filter((id) => tenantIds.includes(id));
  if (participants.length === 0) {
    return [...tenantIds];
  }
  const wasForPayerOnly = lastIds.length === 1 && lastIds[0] === last?.paidByTenantId;
  return wasForPayerOnly && tenantIds.includes(paidByTenantId) ? [paidByTenantId] : participants;
}

/** Kept apart from the manual form, so sorting bank lines does not change what it proposes. */
export function saveBankParticipants(householdId: string, last: StickyDefaults): void {
  writeJson(localStorage, bankKey(householdId), {
    paidByTenantId: last.paidByTenantId,
    participantIds: last.participantIds,
  });
}

export function saveExpenseFormDefaults(
  householdId: string,
  defaults: ExpenseFormDefaults,
  today: string,
): void {
  writeJson(localStorage, stickyKey(householdId), {
    paidByTenantId: defaults.paidByTenantId,
    participantIds: defaults.participantIds,
  });
  writeJson(sessionStorage, sessionKey(householdId), {
    date: defaults.date,
    savedOn: today,
  });
  notify(householdId);
}

export function subscribeExpenseFormDefaults(listener: DefaultsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
