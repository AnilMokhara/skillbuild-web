"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import LiveVoiceOverlay from "@/components/LiveVoiceOverlay";
import { api, supabase } from "@/lib/api";
import {
  DEFAULT_VOICE_PREFS,
  formatVoiceChipLabel,
  loadVoicePrefs,
  type VoicePrefs,
} from "@/lib/voicePrefs";
import {
  ArrowLeft,
  Briefcase,
  Code2,
  FlaskConical,
  Loader2,
  PhoneCall,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";

type InterviewTrack = "technical" | "hr" | "viva";
type Difficulty = "beginner" | "intermediate" | "advanced";

type TurnFeedback = {
  is_clean?: boolean;
  better_version?: string;
  key_fix?: string;
  structure_hint?: string;
  vocab_upgrade?: string;
};

type InterviewMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  correction_json?: TurnFeedback | null;
};

const TRACKS: {
  id: InterviewTrack;
  title: string;
  desc: string;
  icon: typeof Code2;
  presets: string[];
  placeholder: string;
}[] = [
  {
    id: "technical",
    title: "Technical Interview",
    desc: "Core CS, DSA, Python/Java, DBMS, OS, and project architecture questions.",
    icon: Code2,
    presets: ["AI / ML Intern", "Software Engineer Intern", "Python & DSA", "Full-Stack Developer"],
    placeholder: "e.g. AI/ML Intern, Backend Python, DBMS & OS...",
  },
  {
    id: "hr",
    title: "HR & Behavioral",
    desc: "Self-introduction, strengths, teamwork, conflict, and STAR-format answers.",
    icon: UserCheck,
    presets: ["Campus Placement HR", "Internship Screening", "Tell Me About Yourself", "Leadership & Teamwork"],
    placeholder: "e.g. Campus Placement HR, Product Company Screening...",
  },
  {
    id: "viva",
    title: "Lab & Project Viva",
    desc: "Defend your B.Tech project, lab experiments, algorithms, and design choices.",
    icon: FlaskConical,
    presets: ["Machine Learning Project", "DBMS Lab Viva", "Full-Stack Web App", "YOLO / Computer Vision"],
    placeholder: "e.g. Machine Learning Lab, Final Year Project...",
  },
];

export default function InterviewSimulatorPage() {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [ready, setReady] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);

  // Setup state
  const [track, setTrack] = useState<InterviewTrack>("technical");
  const [topic, setTopic] = useState("AI / ML Intern");
  const [difficulty, setDifficulty] = useState<Difficulty>("intermediate");

  // Active session state
  const [inSession, setInSession] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<InterviewMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [liveCallOpen, setLiveCallOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.push("/");
        return;
      }
      setVoicePrefs(loadVoicePrefs());
      setReady(true);
    });
  }, [router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const activeTrack = TRACKS.find((t) => t.id === track) ?? TRACKS[0];

  function selectTrack(next: InterviewTrack) {
    setTrack(next);
    const found = TRACKS.find((t) => t.id === next);
    if (found && found.presets.length > 0) {
      setTopic(found.presets[0]);
    }
  }

  async function startTextInterview() {
    if (sending) return;
    const focus = topic.trim() || activeTrack.presets[0];
    setError("");
    setSessionId(null);
    setMessages([]);
    setInSession(true);
    setSending(true);

    const kickoffPrompt = `Start a ${difficulty} ${activeTrack.title} focused on "${focus}". Ask me the first realistic interview question only (concise, 1?2 sentences) and wait for my answer.`;

    try {
      const res = await api("/communication/quick-turn", {
        method: "POST",
        body: JSON.stringify({
          mode: "viva",
          content: kickoffPrompt,
          duration_sec: 1,
          difficulty,
          language_hint: "en",
        }),
      });

      if (!res.ok) {
        throw new Error(`Could not start interview (${res.status})`);
      }

      const data = await res.json();
      if (data.session?.id) {
        setSessionId(data.session.id);
      }

      const firstReply =
        data.assistant_message?.content ||
        `Welcome to your ${activeTrack.title} for ${focus}. Let's begin?tell me briefly about your strongest project and the technical challenge you solved in it.`;

      setMessages([
        {
          id: data.assistant_message?.id || `q-1-${Date.now()}`,
          role: "assistant",
          content: firstReply,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start interview.");
      setInSession(false);
    } finally {
      setSending(false);
    }
  }

  async function sendAnswer() {
    const text = draft.trim();
    if (!text || sending) return;

    setDraft("");
    setError("");
    setSending(true);

    const tempId = `user-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: text }]);

    try {
      const res = sessionId
        ? await api(`/communication/sessions/${sessionId}/turn`, {
            method: "POST",
            body: JSON.stringify({
              content: text,
              duration_sec: Math.max(2, Math.round(text.split(/\s+/).length / 2)),
              language_hint: "en",
              difficulty,
            }),
          })
        : await api("/communication/quick-turn", {
            method: "POST",
            body: JSON.stringify({
              mode: "viva",
              content: text,
              duration_sec: Math.max(2, Math.round(text.split(/\s+/).length / 2)),
              difficulty,
              language_hint: "en",
            }),
          });

      if (!res.ok) {
        throw new Error(`Reply failed (${res.status})`);
      }

      const data = await res.json();
      if (data.session?.id) {
        setSessionId(data.session.id);
      }

      setMessages((prev) => {
        const filtered = prev.filter((m) => m.id !== tempId);
        const next: InterviewMessage[] = [];
        if (data.user_message) {
          next.push(data.user_message);
        } else {
          next.push({
            id: tempId,
            role: "user",
            content: text,
            correction_json: data.feedback ?? null,
          });
        }
        if (data.assistant_message) {
          next.push(data.assistant_message);
        }
        return [...filtered, ...next];
      });
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
      setError(e instanceof Error ? e.message : "Failed to send answer.");
    } finally {
      setSending(false);
    }
  }

  function resetInterview() {
    setInSession(false);
    setSessionId(null);
    setMessages([]);
    setDraft("");
    setError("");
  }

  if (!ready) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-purple-200/80 bg-white p-8 text-center text-xs text-slate-500">
          Loading Interview &amp; Viva Simulator...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <Link
              href="/career"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 hover:text-purple-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Career
            </Link>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
              Interview &amp; Viva Simulator
            </h1>
          </div>

          {inSession && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLiveCallOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-semibold text-purple-700 transition hover:bg-purple-100"
              >
                <PhoneCall className="h-3.5 w-3.5" />
                Live Voice
              </button>
              <button
                type="button"
                onClick={resetInterview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                New Session
              </button>
            </div>
          )}
        </header>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {!inSession ? (
          /* ================= STAGE 1: INTERVIEW LOBBY ================= */
          <div className="space-y-5">
            {/* Interview Track Cards */}
            <section className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {TRACKS.map((item) => {
                const Icon = item.icon;
                const selected = track === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTrack(item.id)}
                    className={`flex flex-col items-start rounded-2xl border p-5 text-left transition ${
                      selected
                        ? "border-purple-500 bg-purple-50/70 ring-1 ring-purple-500 shadow-sm"
                        : "border-purple-200/80 bg-white hover:border-purple-300"
                    }`}
                  >
                    <div
                      className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${
                        selected
                          ? "bg-purple-600 text-white"
                          : "bg-purple-100 text-purple-700"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-sm font-bold text-[#140d29]">{item.title}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {item.desc}
                    </p>
                  </button>
                );
              })}
            </section>

            {/* Role / Topic & Difficulty Setup */}
            <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-5">
              <div className="space-y-2.5">
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Briefcase className="h-3.5 w-3.5 text-purple-600" />
                  Target Role or Subject
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={activeTrack.placeholder}
                  className="w-full rounded-xl border border-purple-200 bg-[#f6f3ff] px-3.5 py-2.5 text-sm text-[#140d29] outline-none focus:border-purple-500"
                />
                <div className="flex flex-wrap gap-2">
                  {activeTrack.presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTopic(preset)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        topic === preset
                          ? "bg-purple-600 text-white"
                          : "border border-purple-200 bg-white text-slate-600 hover:bg-purple-50"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-purple-100 pt-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">Difficulty:</span>
                  {(["beginner", "intermediate", "advanced"] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                        difficulty === lvl
                          ? "bg-[#140d29] text-white"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLiveCallOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-purple-300 bg-purple-50 px-4 py-2.5 text-xs font-semibold text-purple-800 transition hover:bg-purple-100"
                  >
                    <PhoneCall className="h-4 w-4" />
                    Start Live Voice
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={startTextInterview}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-purple-500 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Start Text Interview
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* ================= STAGE 2: ACTIVE INTERVIEW ROOM ================= */
          <div className="flex flex-col rounded-2xl border border-purple-200/80 bg-white shadow-2xs overflow-hidden">
            {/* Active Session Meta Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 bg-purple-50/60 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-purple-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  {activeTrack.title}
                </span>
                <span className="font-semibold text-[#140d29]">
                  {topic || activeTrack.presets[0]}
                </span>
              </div>
              <span className="capitalize text-slate-500">{difficulty}</span>
            </div>

            {/* Messages Area */}
            <div className="max-h-[58vh] min-h-[340px] space-y-4 overflow-y-auto p-4 sm:p-5">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const fb = msg.correction_json;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? "bg-purple-600 text-white"
                          : "border border-purple-100 bg-[#f6f3ff] text-[#140d29]"
                      }`}
                    >
                      {msg.content}
                    </div>

                    {isUser && fb && (fb.key_fix || fb.better_version || fb.structure_hint) && (
                      <div className="mt-2 max-w-[85%] rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-700 space-y-1">
                        {fb.key_fix && (
                          <p>
                            <strong className="text-amber-900">Key Fix:</strong> {fb.key_fix}
                          </p>
                        )}
                        {fb.better_version && (
                          <p>
                            <strong className="text-emerald-800">Stronger Answer:</strong>{" "}
                            {fb.better_version}
                          </p>
                        )}
                        {fb.structure_hint && (
                          <p>
                            <strong className="text-purple-800">Structure Tip:</strong>{" "}
                            {fb.structure_hint}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-purple-600" />
                  Interviewer is reviewing your response...
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Answer Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendAnswer();
              }}
              className="flex items-end gap-2 border-t border-purple-100 bg-white p-3.5"
            >
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendAnswer();
                  }
                }}
                placeholder="Type your interview answer... (Enter to send, Shift+Enter for new line)"
                className="flex-1 resize-none rounded-xl border border-purple-200 bg-[#f6f3ff] px-3.5 py-2.5 text-sm text-[#140d29] outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white transition hover:bg-purple-500 disabled:opacity-40"
                aria-label="Send answer"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {/* Live Voice Overlay (reusing Communication voice engine in viva mode) */}
        {liveCallOpen && (
          <LiveVoiceOverlay
            mode="viva"
            modeTitle={`${activeTrack.title} ? ${topic || activeTrack.presets[0]}`}
            difficulty={difficulty}
            languageHint="en"
            voice={voicePrefs.voice}
            language={voicePrefs.language}
            voiceLabel={formatVoiceChipLabel(voicePrefs)}
            existingSessionId={sessionId}
            recentContext={messages.slice(-6).map((m) => ({
              role: m.role,
              content: m.content,
            }))}
            onClose={() => setLiveCallOpen(false)}
            onSaved={(payload) => {
              setLiveCallOpen(false);
              if (payload?.session?.id) {
                setSessionId(String(payload.session.id));
                setInSession(true);
              }
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
