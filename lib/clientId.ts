// Browser-only identity + small preferences. The app is anonymous-first: a stable
// user id lives in localStorage and follows the device; a session id lives in
// sessionStorage and resets per tab session. Signing in links the anon id to an
// account (lib/db/users.ts) and the canonical id returned replaces it here.
//
// Client-only (touches window storage) — never import from server code. Every
// storage access is guarded: private mode / blocked storage must not break the app.

const USER_ID_KEY = "trivtok-user-id";
const SESSION_ID_KEY = "trivtok-session-id";
const NAME_KEY = "trivtok-name";
const ONBOARDED_KEY = "trivtok-onboarded-v2";
const HEAT_KEY = "trivtok-heat";

const memory = new Map<string, string>(); // fallback when storage is unavailable

function read(store: "local" | "session", key: string): string | null {
  try {
    return (store === "local" ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return memory.get(`${store}:${key}`) ?? null;
  }
}

function write(store: "local" | "session", key: string, value: string | null) {
  try {
    const s = store === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    if (value === null) memory.delete(`${store}:${key}`);
    else memory.set(`${store}:${key}`, value);
  }
}

/** The stable user id (anonymous until linked), created on first use. */
export function getUserId(): string {
  let id = read("local", USER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    write("local", USER_ID_KEY, id);
  }
  return id;
}

/** Adopt the canonical id returned by linkAccount. */
export function setUserId(id: string) {
  write("local", USER_ID_KEY, id);
}

/** Start over as a brand-new guest (after signing out). */
export function resetUserId(): string {
  const id = crypto.randomUUID();
  write("local", USER_ID_KEY, id);
  return id;
}

/** The current session id, created on first use and reset each tab session. */
export function getSessionId(): string {
  let id = read("session", SESSION_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    write("session", SESSION_ID_KEY, id);
  }
  return id;
}

export function getStoredName(): string | null {
  return read("local", NAME_KEY);
}

export function setStoredName(name: string | null) {
  write("local", NAME_KEY, name);
}

export function isOnboarded(): boolean {
  return read("local", ONBOARDED_KEY) === "1";
}

export function setOnboarded(done: boolean) {
  write("local", ONBOARDED_KEY, done ? "1" : null);
}

/** "Hotness" survives a reload within the tab session. */
export function getStoredHeat(): number | null {
  const v = Number(read("session", HEAT_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function setStoredHeat(heat: number) {
  write("session", HEAT_KEY, heat.toFixed(3));
}
