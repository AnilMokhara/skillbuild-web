"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import ExportDataModal from "@/components/ExportDataModal";
import {
  api,
  getUserGeminiKey,
  setUserGeminiKey,
  syncUserGeminiKey,
  supabase,
} from "@/lib/api";
import {
  ArrowRight,
  Check,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0] || "S";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function SettingsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");

  // Inline display name edit
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameFeedback, setNameFeedback] = useState("");

  // Gemini BYOK
  const [geminiKey, setGeminiKey] = useState("");
  const [savedKey, setSavedKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [confirmRemoveKey, setConfirmRemoveKey] = useState(false);

  // Native APK detection
  const [isNativeApp, setIsNativeApp] = useState(false);

  // Data, session & danger zone
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportData, setExportData] = useState<unknown>(null);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    const cap = (
      window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
    ).Capacitor;
    if (cap?.isNativePlatform?.()) {
      setIsNativeApp(true);
    }
  }, []);

  useEffect(() => {
    async function load() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push("/");
        return;
      }

      const { data: freshUserData } = await supabase.auth.getUser();
      const user = freshUserData.user ?? data.session.user;
      const uid = user.id;
      setUserId(uid);

      const metaName =
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        user.email?.split("@")[0] ||
        "Student";
      setFullName(metaName);
      setDraftName(metaName);
      setEmail(user.email ?? "");

      const metaKey =
        typeof user.user_metadata?.gemini_api_key === "string"
          ? user.user_metadata.gemini_api_key.trim()
          : "";
      const localKey = getUserGeminiKey(uid).trim();
      const resolvedKey = metaKey || localKey;
      if (metaKey && metaKey !== localKey) {
        setUserGeminiKey(metaKey, uid);
      } else if (localKey && !metaKey) {
        void syncUserGeminiKey(localKey, uid);
      }
      setGeminiKey(resolvedKey);
      setSavedKey(resolvedKey);

      try {
        const res = await api("/me/profile");
        if (res.ok) {
          const json = await res.json();
          if (json?.profile?.role === "admin") {
            setIsAdmin(true);
          }
        }
      } catch {
        // Ignore if backend is waking up
      }
    }
    load();
  }, [router]);

  async function handleSaveName() {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    setSavingName(true);
    setNameFeedback("");
    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: trimmed },
      });
      if (error) {
        setNameFeedback(`Could not update name: ${error.message}`);
        return;
      }
      setFullName(trimmed);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveKey() {
    const trimmed = geminiKey.trim();
    setSavingKey(true);
    setKeyError("");
    try {
      const { error } = await syncUserGeminiKey(trimmed, userId);
      setGeminiKey(trimmed);
      setSavedKey(trimmed);
      if (error) {
        setKeyError(`Saved locally, but cloud sync failed: ${error}`);
      }
    } finally {
      setSavingKey(false);
    }
  }

  async function handleClearKey() {
    setSavingKey(true);
    setKeyError("");
    try {
      const { error } = await syncUserGeminiKey("", userId);
      setGeminiKey("");
      setSavedKey("");
      setConfirmRemoveKey(false);
      if (error) {
        setKeyError(`Removed locally, but cloud sync failed: ${error}`);
      }
    } finally {
      setSavingKey(false);
    }
  }

  async function handleExport() {
    setBusy("export");
    setMessage("");
    setExportError("");
    setExportData(null);
    setExportOpen(true);
    try {
      const res = await api("/me/export");
      if (!res.ok) {
        const errText = await res.text();
        setExportError(
          `Could not load your data (${res.status}): ${errText || "Please try again."}`
        );
        return;
      }
      const data = await res.json();
      setExportData(data);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? `Could not load your data: ${err.message}`
          : "Could not load your data. Please try again."
      );
    } finally {
      setBusy("");
    }
  }

  async function handleSignOut() {
    setBusy("signout");
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {}
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith("sb-")) localStorage.removeItem(k);
      }
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith("sb-")) sessionStorage.removeItem(k);
      }
    } catch {}
    window.location.replace("/");
  }

  async function handleDeleteAccount() {
    if (confirmDelete.trim().toUpperCase() !== "DELETE") {
      setMessage('Type "DELETE" in the confirmation box first.');
      return;
    }
    setBusy("delete");
    setMessage("");
    try {
      const res = await api("/me/account", { method: "DELETE" });
      if (!res.ok) {
        setMessage(`Delete failed (${res.status}): ${await res.text()}`);
        return;
      }
      setUserGeminiKey("");
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Account is already deleted on the server
      }
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
          localStorage.removeItem(key);
        }
      }
      window.location.replace("/");
    } finally {
      setBusy("");
    }
  }

  const initials = getInitials(fullName, email);

  return (
    <AppShell isAdmin={isAdmin}>
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#140d29]">
            Account &amp; Settings
          </h1>
        </header>

        {/* 1. Profile */}
        <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 text-sm font-bold text-white shadow-xs">
                {initials}
              </div>
              <div className="min-w-0">
                {editingName ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="Your name"
                      className="w-44 sm:w-56 rounded-lg border border-purple-300 bg-[#f6f3ff] px-2.5 py-1.5 text-sm font-semibold text-[#140d29] outline-none focus:border-purple-600"
                    />
                    <button
                      type="button"
                      disabled={savingName || !draftName.trim()}
                      onClick={handleSaveName}
                      className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {savingName ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingName(false);
                        setDraftName(fullName);
                      }}
                      className="inline-flex items-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                      aria-label="Cancel"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <p className="truncate text-base font-bold text-[#140d29]">
                    {fullName || "Student"}
                  </p>
                )}
                <p className="truncate text-xs text-slate-500 mt-0.5">
                  {email}
                </p>
              </div>
            </div>

            {!editingName && (
              <button
                type="button"
                onClick={() => {
                  setDraftName(fullName);
                  setEditingName(true);
                  setNameFeedback("");
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-purple-200 px-3 py-1.5 text-xs font-semibold text-purple-700 transition hover:bg-purple-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
          </div>

          {nameFeedback && (
            <p className="text-xs font-medium text-red-600">
              {nameFeedback}
            </p>
          )}

        </section>

        {/* Admin Console (Visible only for Admin accounts) */}
        {isAdmin && (
          <Link
            href="/admin"
            className="flex items-center justify-between rounded-2xl border border-purple-300/80 bg-purple-50/70 p-4 transition hover:border-purple-400 hover:bg-purple-50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#140d29]">
                  Admin Console
                </h2>
                <p className="text-xs text-slate-600">
                  Approve syllabi, review flagged answers, and manage cache.
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-purple-700 shrink-0" />
          </Link>
        )}

        {/* 2. Personal Gemini API Key */}
        <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-purple-700" />
              <h2 className="text-sm font-bold text-[#140d29]">
                Personal Gemini API Key
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                savedKey
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border border-slate-200 bg-slate-100 text-slate-600"
              }`}
            >
              {savedKey ? "Connected" : "Not Set"}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-500">
            Synced <strong>to your account across devices</strong>. Required for <strong>Live Speak</strong> voice calls; get a free key from{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-purple-700 underline"
            >
              Google AI Studio
            </a>
            .
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <input
                type={showKey ? "text" : "password"}
                value={geminiKey}
                onChange={(e) => {
                  setGeminiKey(e.target.value);
                  setConfirmRemoveKey(false);
                }}
                placeholder="AIza..."
                className="w-full rounded-lg border border-purple-200 bg-[#f6f3ff] py-2 pl-3 pr-9 text-xs text-[#140d29] outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-purple-700"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {savedKey && geminiKey.trim() === savedKey ? (
              confirmRemoveKey ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingKey}
                    onClick={handleClearKey}
                    className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
                  >
                    {savingKey ? "Removing..." : "Confirm"}
                  </button>
                  <button
                    type="button"
                    disabled={savingKey}
                    onClick={() => setConfirmRemoveKey(false)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={savingKey}
                  onClick={() => setConfirmRemoveKey(true)}
                  className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                >
                  Remove
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={savingKey || !geminiKey.trim()}
                onClick={handleSaveKey}
                className="shrink-0 rounded-lg bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
              >
                {savingKey ? "Saving..." : "Save Key"}
              </button>
            )}
          </div>

          {keyError && (
            <p className="text-xs font-medium text-red-600">{keyError}</p>
          )}

          <details className="rounded-xl border border-purple-200/70 bg-[#f6f3ff] px-3.5 py-2.5 text-xs text-slate-700">
            <summary className="cursor-pointer select-none font-semibold text-purple-800">
              How to get a free Gemini API key (30 sec)
            </summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-slate-600 leading-relaxed">
              <li>
                Open{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-purple-700 underline"
                >
                  aistudio.google.com/apikey
                </a>{" "}
                and sign in with Google.
              </li>
              <li>
                Click <strong>Create API key</strong> and copy the key (starts with{" "}
                <code className="rounded bg-purple-100 px-1 py-0.5 text-[11px] text-purple-900">
                  AIza
                </code>
                ).
              </li>
              <li>
                Paste it above and click <strong>Save Key</strong> &mdash; no credit card required.
              </li>
            </ol>
          </details>
        </section>

        {/* 3. Android App (Web-Only) */}
        {!isNativeApp && (
          <section className="flex flex-col gap-4 rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#140d29]">
                  SkillBuild for Android
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Full-screen app experience. Auto-updates with every release.
                </p>
              </div>
            </div>

            <a
              href="/skillbuild.apk"
              download="SkillBuild.apk"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-purple-500"
            >
              <Download className="h-4 w-4" />
              Download APK
            </a>
          </section>
        )}

        {/* 4. Session & Danger Zone */}
        <section className="divide-y divide-purple-100 rounded-2xl border border-purple-200/80 bg-white shadow-2xs">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#140d29]">
                Export Study Data
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Download a copy of your profile and learning history.
              </p>
            </div>
            <button
              type="button"
              disabled={busy === "export"}
              onClick={handleExport}
              className="inline-flex shrink-0 items-center justify-center rounded-lg border border-purple-200 px-3.5 py-2 text-xs font-semibold text-purple-700 transition hover:bg-purple-50 disabled:opacity-50"
            >
              {busy === "export" ? "Loading..." : "Export Data"}
            </button>
          </div>

          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#140d29]">
                Sign Out
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sign out of SkillBuild on this device.
              </p>
            </div>
            <button
              type="button"
              disabled={busy === "signout"}
              onClick={handleSignOut}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {busy === "signout" ? "Signing out..." : "Sign Out"}
            </button>
          </div>

          <div className="space-y-3 rounded-b-2xl bg-red-50/50 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-red-700">
                  Delete Account
                </h2>
                <p className="text-xs text-red-700/80 mt-0.5">
                  Permanently remove your account and data.
                </p>
              </div>
              {!showDeleteBox && (
                <button
                  type="button"
                  onClick={() => setShowDeleteBox(true)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Account
                </button>
              )}
            </div>

            {showDeleteBox && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={confirmDelete}
                  onChange={(e) => setConfirmDelete(e.target.value)}
                  placeholder='Type "DELETE" to confirm'
                  className="w-48 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs text-[#140d29] outline-none focus:border-red-500"
                />
                <button
                  type="button"
                  disabled={busy === "delete"}
                  onClick={handleDeleteAccount}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
                >
                  {busy === "delete" ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteBox(false);
                    setConfirmDelete("");
                    setMessage("");
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>

        {message && (
          <p className="text-xs font-medium text-red-600">{message}</p>
        )}
      </div>

      <ExportDataModal
        open={exportOpen}
        loading={busy === "export"}
        error={exportError}
        data={exportData}
        onClose={() => setExportOpen(false)}
      />
    </AppShell>
  );
}
