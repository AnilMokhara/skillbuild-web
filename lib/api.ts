import { CAPACITOR_AUTH_REDIRECT, getCapacitorOAuthPlugins } from "./capacitorAuth";
import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

export const USER_GEMINI_KEY_STORAGE = "skillbuild_user_gemini_key";

function geminiKeyStorageName(userId?: string | null): string | null {
  const uid = userId?.trim();
  return uid ? `${USER_GEMINI_KEY_STORAGE}_${uid}` : null;
}

export function getUserGeminiKey(userId?: string | null): string {
  if (typeof window === "undefined") return "";
  const storageKey = geminiKeyStorageName(userId);
  if (!storageKey) return "";
  return window.localStorage.getItem(storageKey)?.trim() ?? "";
}

export function setUserGeminiKey(key: string, userId?: string | null): void {
  if (typeof window === "undefined") return;
  // Remove legacy unscoped key so it can never leak across accounts
  window.localStorage.removeItem(USER_GEMINI_KEY_STORAGE);
  const storageKey = geminiKeyStorageName(userId);
  if (!storageKey) return;
  const cleaned = key.trim();
  if (cleaned) {
    window.localStorage.setItem(storageKey, cleaned);
  } else {
    window.localStorage.removeItem(storageKey);
  }
}

export async function syncUserGeminiKey(
  key: string,
  userId?: string | null
): Promise<{ error: string | null }> {
  const cleaned = key.trim();
  setUserGeminiKey(cleaned, userId);
  try {
    const { error } = await supabase.auth.updateUser({
      data: { gemini_api_key: cleaned || null },
    });
    return { error: error ? error.message : null };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to sync API key.",
    };
  }
}

export const login = async () => {
  const native = getCapacitorOAuthPlugins();
  if (native) {
    const res = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: CAPACITOR_AUTH_REDIRECT,
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (!res.error && res.data?.url) {
      await native.browser.open({ url: res.data.url });
    }
    return res;
  }
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo:
        typeof window !== "undefined" ? window.location.origin : undefined,
    },
  });
};

// --- Phase 8: Render Free Cold-Start Tracking ---
const IDLE_WINDOW_MS = 14 * 60 * 1000;
const WAKEUP_BANNER_DELAY_MS = 3500;

let lastAliveAt = 0;
let pendingColdRequests = 0;
let isWakingBannerVisible = false;
let wakeupTimer: ReturnType<typeof setTimeout> | null = null;
let warmupInFlight = false;
const wakeupListeners = new Set<(waking: boolean) => void>();

function isServerWarm(): boolean {
  return lastAliveAt > 0 && Date.now() - lastAliveAt < IDLE_WINDOW_MS;
}

function notifyWakeup(next: boolean) {
  if (isWakingBannerVisible === next) return;
  isWakingBannerVisible = next;
  wakeupListeners.forEach((fn) => fn(next));
}

function trackRequestStart(): boolean {
  if (typeof window === "undefined" || isServerWarm()) return false;
  pendingColdRequests += 1;
  if (!isWakingBannerVisible && !wakeupTimer) {
    wakeupTimer = setTimeout(() => {
      wakeupTimer = null;
      if (pendingColdRequests > 0 && !isServerWarm()) {
        notifyWakeup(true);
      }
    }, WAKEUP_BANNER_DELAY_MS);
  }
  return true;
}

function trackRequestEnd(tracked: boolean, serverResponded: boolean) {
  if (serverResponded) {
    lastAliveAt = Date.now();
  }
  if (!tracked) return;
  pendingColdRequests = Math.max(0, pendingColdRequests - 1);
  if (serverResponded || pendingColdRequests === 0) {
    if (wakeupTimer) {
      clearTimeout(wakeupTimer);
      wakeupTimer = null;
    }
    notifyWakeup(false);
  }
}

export function subscribeWakeup(listener: (waking: boolean) => void): () => void {
  wakeupListeners.add(listener);
  listener(isWakingBannerVisible);
  return () => {
    wakeupListeners.delete(listener);
  };
}

export function warmUpBackend(): void {
  if (typeof window === "undefined" || isServerWarm() || warmupInFlight) return;
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) return;

  warmupInFlight = true;
  const tracked = trackRequestStart();
  fetch(`${baseUrl}/health`, { method: "GET", cache: "no-store" })
    .then((res) => trackRequestEnd(tracked, res.ok))
    .catch(() => trackRequestEnd(tracked, false))
    .finally(() => {
      warmupInFlight = false;
    });
}

export async function api(path: string, options: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const userId = data.session?.user?.id;
  const metaGeminiKey =
    typeof data.session?.user?.user_metadata?.gemini_api_key === "string"
      ? data.session.user.user_metadata.gemini_api_key.trim()
      : "";
  const localGeminiKey = getUserGeminiKey(userId);
  const userGeminiKey = localGeminiKey || metaGeminiKey;
  if (metaGeminiKey && !localGeminiKey && userId) {
    setUserGeminiKey(metaGeminiKey, userId);
  }
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  const rawBase = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (!/^https?:\/\//i.test(rawBase)) {
    throw new Error("API base URL is missing or invalid (NEXT_PUBLIC_API_URL).");
  }

  const tracked = trackRequestStart();
  try {
    const res = await fetch(`${rawBase}${normalizedPath}`, {
      ...options,
      headers: {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(userGeminiKey ? { "X-User-Gemini-Key": userGeminiKey } : {}),
        ...(options.headers ?? {}),
      },
    });
    trackRequestEnd(tracked, true);
    return res;
  } catch (err) {
    trackRequestEnd(tracked, false);
    throw err;
  }
}
