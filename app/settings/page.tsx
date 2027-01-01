"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import ExportDataModal from "@/components/ExportDataModal";
import {
  api,
  getUserGeminiKey,
  setUserGeminiKey,
  supabase,
} from "@/lib/api";
import {
  Check,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Pencil,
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

function formatMemberSince(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export default function SettingsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [provider, setProvider] = useState("Email");
  const [memberSince, setMemberSince] = useState("");

  // Inline display name edit
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameFeedback, setNameFeedback] = useState("");

  // Gemini BYOK
  const [geminiKey, setGeminiKey] = useState("");
  const [savedKeyExists, setSavedKeyExists] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState("");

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

      const user = data.session.user;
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

      const rawProvider =
        (user.app_metadata?.provider as string | undefined) || "email";
      setProvider(
        rawProvider.toLowerCase() === "google" ? "Google Account" : "Email & Password"
      );
      setMemberSince(formatMemberSince(user.created_at));

      const existingKey = getUserGeminiKey(uid);
      setGeminiKey(existingKey);
      setSavedKeyExists(Boolean(existingKey.trim()));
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
      setNameFeedback("Display name updated.");
    } finally {
      setSavingName(false);
    }
  }

  function handleSaveKey() {
    const trimmed = geminiKey.trim();
    setUserGeminiKey(trimmed, userId);
    setGeminiKey(trimmed);
    setSavedKeyExists(Boolean(trimmed));
    setKeyStatus(
      trimmed
        ? "Saved locally on this device. Live Speak and AI Tutor will use your personal Gemini key."
        : "Removed personal key. Using SkillBuild's shared free pool."
    );
  }

  function handleClearKey() {
    setGeminiKey("");
    setUserGeminiKey("", userId);
    setSavedKeyExists(false);
    setKeyStatus("Removed personal key from this device.");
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
    setUserGeminiKey("");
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
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Page Header */}
        <header className="border-b border-purple-100 pb-5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
            Account &amp; Settings
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your profile, AI voice key, and session.
          </p>
        </header>

        {/* 1. Profile */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <h2 className="text-sm font-bold text-[#140d29]">Profile</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Your personal identity across SkillBuild.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-4">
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
                <p className="text-xs font-medium text-emerald-700">
                  {nameFeedback}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-purple-100 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center rounded-full border border-purple-200/80 bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700">
                  {provider}
                </span>
                {memberSince && (
                  <span>? Member since {memberSince}</span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. AI & Voice (BYOK) */}
        <section className="grid grid-cols-1 gap-4 border-t border-purple-100 pt-8 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <h2 className="text-sm font-bold text-[#140d29]">AI &amp; Voice</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Bring your own free Gemini API key to unlock Live Speak voice calls.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-purple-700" />
                  <h3 className="text-sm font-semibold text-[#140d29]">
                    Personal Gemini API Key
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    savedKeyExists
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border border-slate-200 bg-slate-100 text-slate-600"
                  }`}
                >
                  {savedKeyExists ? "Connected" : "Not Set"}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                Saved <strong>only on this device</strong> and never stored in our database.
                Text chat works on SkillBuild&apos;s free pool; Live Speak requires your own key from{" "}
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

              <div className="flex gap-2">
                <input
                  type={showKey ? "text" : "password"}
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
                  className="flex-1 rounded-lg border border-purple-200 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29] outline-none focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                  className="inline-flex items-center justify-center rounded-lg border border-purple-200 px-3 py-2 text-slate-600 hover:bg-purple-50"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="rounded-lg bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-purple-500"
                >
                  Save Key
                </button>
                {(geminiKey || savedKeyExists) && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                  >
                    Remove
                  </button>
                )}
              </div>

              {keyStatus && (
                <p className="text-xs font-medium text-emerald-700">{keyStatus}</p>
              )}

              <details className="rounded-xl border border-purple-200/70 bg-[#f6f3ff] px-3.5 py-2.5 text-xs text-slate-700">
                <summary className="cursor-pointer select-none font-semibold text-purple-800">
                  How to get a free Gemini API key (30 seconds)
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
                    Paste it above and click <strong>Save Key</strong> ? no credit card required.
                  </li>
                </ol>
              </details>
            </div>
          </div>
        </section>

        {/* 3. Android App (Web-Only) */}
        {!isNativeApp && (
          <section className="grid grid-cols-1 gap-4 border-t border-purple-100 pt-8 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-4">
              <h2 className="text-sm font-bold text-[#140d29]">Mobile App</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Install SkillBuild on your Android phone.
              </p>
            </div>

            <div className="lg:col-span-8">
              <div className="flex flex-col gap-4 rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#140d29]">
                      SkillBuild for Android
                    </h3>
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
              </div>
            </div>
          </section>
        )}

        {/* 4. Session & Danger Zone */}
        <section className="grid grid-cols-1 gap-4 border-t border-purple-100 pt-8 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <h2 className="text-sm font-bold text-[#140d29]">
              Session &amp; Danger Zone
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Export your study data, sign out, or permanently delete your account.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="divide-y divide-purple-100 rounded-2xl border border-purple-200/80 bg-white shadow-2xs">
              {/* Row 1: Export Data */}
              <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#140d29]">
                    Export Study Data
                  </h3>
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

              {/* Row 2: Sign Out */}
              <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#140d29]">
                    Sign Out
                  </h3>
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

              {/* Row 3: Delete Account */}
              <div className="space-y-3 rounded-b-2xl bg-red-50/50 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-red-700">
                      Delete Account
                    </h3>
                    <p className="text-xs text-red-700/80 mt-0.5">
                      Permanently deletes your account, progress, and tutor history.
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
            </div>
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
