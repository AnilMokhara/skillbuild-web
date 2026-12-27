"use client";


import AppShell from "@/components/AppShell";
import ExportDataModal from "@/components/ExportDataModal";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  getUserGeminiKey,
  setUserGeminiKey,
  supabase,
} from "@/lib/api";

type ProfileInfo = {
  regulation?: string;
  semester?: number;
  role?: string;
  consent_version?: string;
};

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileInfo | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [geminiKey, setGeminiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportData, setExportData] = useState<unknown>(null);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    async function load() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push("/");
        return;
      }
      const uid = data.session.user.id;
      setUserId(uid);
      setGeminiKey(getUserGeminiKey(uid));
      const res = await api("/me/profile");
      if (res.ok) {
        const json = await res.json();
        setProfile(json.profile ?? null);
      }
    }
    load();
  }, [router]);

  function handleSaveKey() {
    setUserGeminiKey(geminiKey, userId);
    setKeyStatus(
      geminiKey.trim()
        ? "Saved locally in this browser. Your AI Tutor requests will use your personal Gemini key first."
        : "Removed personal key. Using skillbuild's shared free pool."
    );
  }

  function handleClearKey() {
    setGeminiKey("");
    setUserGeminiKey("", userId);
    setKeyStatus("Removed personal key from this browser.");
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

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#140d29]">Settings</h1>
            <p className="text-sm text-slate-500">
              Account, optional personal API key &amp; privacy controls
            </p>
          </div>
        </header>

        <section className="rounded-2xl border border-purple-500/25 bg-white p-5 space-y-2">
          <h2 className="text-sm font-semibold text-purple-800">Study Profile</h2>
          <p className="text-xs text-slate-700">
            Regulation: <span className="text-[#140d29]">{profile?.regulation ?? "R23"}</span> ·
            Semester: <span className="text-[#140d29]">{profile?.semester ?? 4}</span> ·
            Role: <span className="text-purple-700">{profile?.role ?? "student"}</span>
          </p>
        </section>

        <section className="rounded-2xl border border-purple-500/25 bg-white p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-purple-800">
              Optional Personal Gemini API Key
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Leave this empty to study on skillbuild&apos;s free shared pool. If shared
              free providers are busy during exam week, paste your own free key from{" "}
              <a
                href="https://aistudio.google.com/api-keys"
                target="_blank"
                rel="noreferrer"
                className="underline text-purple-700"
              >
                Google AI Studio
              </a>
              . It is saved <strong>only in your browser</strong> and never stored in our database.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type={showKey ? "text" : "password"}
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIza... (optional)"
              className="flex-1 rounded-lg border border-purple-200 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29]"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              className="rounded-lg border border-purple-200 px-3 py-2 text-xs text-slate-700 hover:bg-purple-500/10"
            >
              {showKey ? "Hide" : "Show"}
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveKey}
              className="rounded-lg bg-purple-600 hover:bg-purple-500 px-3.5 py-1.5 text-xs font-medium text-white"
            >
              Save Locally
            </button>
            {geminiKey && (
              <button
                type="button"
                onClick={handleClearKey}
                className="rounded-lg border border-purple-200 px-3.5 py-1.5 text-xs text-slate-700 hover:bg-purple-500/10"
              >
                Remove Key
              </button>
            )}
          </div>
          {keyStatus && <p className="text-xs text-emerald-300">{keyStatus}</p>}
        </section>

        <section className="rounded-2xl border border-purple-500/25 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-purple-800">Your Data &amp; Session</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy === "export"}
              onClick={handleExport}
              className="rounded-lg border border-purple-500/40 px-3 py-1.5 text-[11px] font-medium text-purple-800 hover:bg-purple-500/10 disabled:opacity-50"
            >
              {busy === "export" ? "Loading..." : "Export data"}
            </button>
            <button
              disabled={busy === "signout"}
              onClick={handleSignOut}
              className="rounded-lg border border-zinc-600 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-zinc-800 disabled:opacity-50"
            >
              Sign Out
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-red-500/30 bg-red-950/20 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-red-300">Delete Account</h2>
          <p className="text-xs text-slate-500">
            Permanently deletes your profile, progress, AI tutor history, and login account.
            Type <span className="font-mono text-red-300">DELETE</span> to confirm.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.value)}
              placeholder='Type "DELETE"'
              className="rounded-lg border border-red-500/30 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29]"
            />
            <button
              disabled={busy === "delete"}
              onClick={handleDeleteAccount}
              className="rounded-lg bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              {busy === "delete" ? "Deleting..." : "Permanently Delete"}
            </button>
          </div>
        </section>

        {message && <p className="text-xs text-purple-700">{message}</p>}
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
