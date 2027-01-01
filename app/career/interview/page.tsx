"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Code2,
  FlaskConical,
  HelpCircle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  UserCheck,
} from "lucide-react";

type InterviewTrack = "technical" | "hr" | "viva";
type Difficulty = "beginner" | "intermediate" | "advanced";
type Stage = "lobby" | "active" | "scorecard";
type StartMode = "interactive" | "live";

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

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const TRACKS: {
  id: InterviewTrack;
  title: string;
  subtitle: string;
  icon: typeof Code2;
  presets: string[];
  placeholder: string;
}[] = [
  {
    id: "technical",
    title: "Technical Interview",
    subtitle: "DSA, Python/Java, DBMS, OS & architecture",
    icon: Code2,
    presets: ["AI / ML Intern", "Software Engineer Intern", "Python & DSA", "Full-Stack Developer"],
    placeholder: "e.g. AI/ML Intern, Backend Python, DBMS & OS...",
  },
  {
    id: "hr",
    title: "HR & Behavioral",
    subtitle: "Self-intro, STAR stories, teamwork & goals",
    icon: UserCheck,
    presets: ["Campus Placement HR", "Internship Screening", "Tell Me About Yourself", "Leadership & Teamwork"],
    placeholder: "e.g. Campus Placement HR, Product Company Screening...",
  },
  {
    id: "viva",
    title: "Lab & Project Viva",
    subtitle: "Defend your B.Tech project, lab work & design",
    icon: FlaskConical,
    presets: ["Machine Learning Project", "DBMS Lab Viva", "Full-Stack Web App", "YOLO / Computer Vision"],
    placeholder: "e.g. Machine Learning Lab, Final Year Project...",
  },
];

const ROUND_LENGTHS = [
  { count: 3, label: "3 Qs ? Quick" },
  { count: 5, label: "5 Qs ? Standard" },
  { count: 8, label: "8 Qs ? Deep" },
];

function formatTimer(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function InterviewSimulatorPage() {
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [ready, setReady] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);

  // Lobby config
  const [track, setTrack] = useState<InterviewTrack>("technical");
  const [topic, setTopic] = useState("AI / ML Intern");
  const [difficulty, setDifficulty] = useState<Difficulty>("intermediate");
  const [targetQuestions, setTargetQuestions] = useState<number>(5);
  const [startMode, setStartMode] = useState<StartMode>("interactive");

  // Active session state
  const [stage, setStage] = useState<Stage>("lobby");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<InterviewMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [liveCallOpen, setLiveCallOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.push("/");
        return;
      }
      setVoicePrefs(loadVoicePrefs());
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      setSpeechSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
      setReady(true);
    });
  }, [router]);

  // Live elapsed timer during active interview
  useEffect(() => {
    if (stage !== "active") return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  const activeTrack = TRACKS.find((t) => t.id === track) ?? TRACKS[0];

  function selectTrack(next: InterviewTrack) {
    setTrack(next);
    const found = TRACKS.find((t) => t.id === next);
    if (found && found.presets.length > 0) {
      setTopic(found.presets[0]);
    }
  }

  function toggleMic() {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Speech-to-text is not supported in this browser. You can type your answer below.");
      return;
    }

    setError("");
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.continuous = false;

    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const chunk = ev.results[i]?.[0]?.transcript;
        if (chunk) parts.push(chunk.trim());
      }
      const spoken = parts.join(" ").trim();
      if (spoken) {
        setDraft((prev) => (prev ? `${prev.trim()} ${spoken}` : spoken));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }

  async function startInterview() {
    if (sending) return;
    if (startMode === "live") {
      setLiveCallOpen(true);
      return;
    }

    const focus = topic.trim() || activeTrack.presets[0];
    setError("");
    setSessionId(null);
    setMessages([]);
    setElapsedSeconds(0);
    setStage("active");
    setSending(true);

    const kickoffPrompt = `Start a ${difficulty} ${activeTrack.title} focused on "${focus}" (${targetQuestions} questions total). Ask me Question 1 only (concise, realistic, 1-2 sentences) and wait for my answer.`;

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
        setSessionId(String(data.session.id));
      }

      const firstReply =
        data.assistant_message?.content ||
        `Welcome to your ${activeTrack.title} for ${focus}. Let's start with Question 1: walk me through a technical project you built and the hardest problem you solved in it.`;

      setMessages([
        {
          id: data.assistant_message?.id || `q-1-${Date.now()}`,
          role: "assistant",
          content: firstReply,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start interview.");
      setStage("lobby");
    } finally {
      setSending(false);
    }
  }

  async function sendAnswer(overrideText?: string) {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
    }

    if (!overrideText) setDraft("");
    setError("");
    setSending(true);

    const tempId = `user-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, role: "user", content: text }]);

    try {
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const res = sessionId
        ? await api(`/communication/sessions/${sessionId}/turn`, {
            method: "POST",
            body: JSON.stringify({
              content: text,
              duration_sec: Math.max(2, Math.round(wordCount / 2)),
              language_hint: "en",
              difficulty,
            }),
          })
        : await api("/communication/quick-turn", {
            method: "POST",
            body: JSON.stringify({
              mode: "viva",
              content: text,
              duration_sec: Math.max(2, Math.round(wordCount / 2)),
              difficulty,
              language_hint: "en",
            }),
          });

      if (!res.ok) {
        throw new Error(`Reply failed (${res.status})`);
      }

      const data = await res.json();
      if (data.session?.id) {
        setSessionId(String(data.session.id));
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
      if (!overrideText) setDraft(text);
      setError(e instanceof Error ? e.message : "Failed to send answer.");
    } finally {
      setSending(false);
    }
  }

  function finishAndReview() {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
    }
    setStage("scorecard");
  }

  function resetToLobby() {
    setStage("lobby");
    setSessionId(null);
    setMessages([]);
    setDraft("");
    setElapsedSeconds(0);
    setError("");
  }

  // Derived interview metrics
  const userMessages = useMemo(
    () => messages.filter((m) => m.role === "user"),
    [messages]
  );
  const assistantMessages = useMemo(
    () => messages.filter((m) => m.role === "assistant"),
    [messages]
  );

  const currentQuestion = assistantMessages[assistantMessages.length - 1] ?? null;
  const questionNumber = Math.max(1, assistantMessages.length);
  const lastFeedback = useMemo(() => {
    for (let i = userMessages.length - 1; i >= 0; i--) {
      if (userMessages[i].correction_json) {
        return userMessages[i].correction_json ?? null;
      }
    }
    return null;
  }, [userMessages]);

  const avgWords = useMemo(() => {
    if (userMessages.length === 0) return 0;
    const total = userMessages.reduce(
      (sum, m) => sum + m.content.split(/\s+/).filter(Boolean).length,
      0
    );
    return Math.round(total / userMessages.length);
  }, [userMessages]);

  const feedbackItems = useMemo(
    () =>
      userMessages
        .map((m, idx) => ({
          index: idx + 1,
          answer: m.content,
          fb: m.correction_json,
        }))
        .filter(
          (row) =>
            row.fb &&
            (row.fb.key_fix || row.fb.better_version || row.fb.structure_hint)
        ),
    [userMessages]
  );

  if (!ready) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading Interview &amp; Viva Simulator...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Top Navigation (Lobby & Scorecard) */}
        {stage !== "active" && (
          <header className="space-y-1">
            <Link
              href="/career"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 hover:text-purple-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Career
            </Link>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
              Interview &amp; Viva Simulator
            </h1>
          </header>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* ================= STAGE 1: INTERVIEW BRIEFING (LOBBY) ================= */}
        {stage === "lobby" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Column: Interview Type */}
            <section className="lg:col-span-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Select Format
              </p>
              <div className="space-y-2.5">
                {TRACKS.map((item) => {
                  const Icon = item.icon;
                  const selected = track === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTrack(item.id)}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-purple-500 bg-purple-50/70 ring-1 ring-purple-500 shadow-2xs"
                          : "border-slate-200 bg-white hover:border-purple-300"
                      }`}
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          selected
                            ? "bg-purple-600 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#140d29]">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {item.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Right Column: Session Configuration */}
            <section className="lg:col-span-7 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Configure Session
              </p>
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-5">
                {/* Role / Subject */}
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Briefcase className="h-3.5 w-3.5 text-purple-600" />
                    Target Role or Subject
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder={activeTrack.placeholder}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-[#140d29] outline-none transition focus:border-purple-500 focus:bg-white"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {activeTrack.presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopic(preset)}
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                          topic === preset
                            ? "bg-purple-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 hover:border-purple-300 hover:text-purple-700"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Round Length & Difficulty */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-slate-100 pt-4">
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Round Length
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ROUND_LENGTHS.map((opt) => (
                        <button
                          key={opt.count}
                          type="button"
                          onClick={() => setTargetQuestions(opt.count)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                            targetQuestions === opt.count
                              ? "bg-[#140d29] text-white"
                              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Difficulty
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(["beginner", "intermediate", "advanced"] as const).map(
                        (lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDifficulty(lvl)}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition ${
                              difficulty === lvl
                                ? "bg-[#140d29] text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {lvl}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* Mode Toggle + Primary CTA */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => setStartMode("interactive")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        startMode === "interactive"
                          ? "bg-white text-[#140d29] shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Voice + Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setStartMode("live")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        startMode === "live"
                          ? "bg-white text-[#140d29] shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                      Live Call
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={sending}
                    onClick={startInterview}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-purple-500 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : startMode === "live" ? (
                      <PhoneCall className="h-4 w-4" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {startMode === "live" ? "Start Live Call" : "Start Interview"}
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================= STAGE 2: FOCUSED INTERVIEW ROOM ================= */}
        {stage === "active" && (
          <div className="space-y-4">
            {/* Sticky Interview Header */}
            <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="rounded-full bg-purple-600 px-2.5 py-0.5 font-semibold text-white">
                  {activeTrack.title}
                </span>
                <span className="font-bold text-[#140d29] truncate max-w-[180px] sm:max-w-xs">
                  {topic || activeTrack.presets[0]}
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-semibold text-slate-700">
                  Q {Math.min(questionNumber, targetQuestions)} / {targetQuestions}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono font-semibold text-slate-700">
                  <Clock className="h-3 w-3 text-purple-600" />
                  {formatTimer(elapsedSeconds)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLiveCallOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 transition hover:bg-purple-100"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Live Call</span>
                </button>
                <button
                  type="button"
                  onClick={finishAndReview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#140d29] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  <Square className="h-3 w-3 fill-current" />
                  End &amp; Review
                </button>
              </div>
            </div>

            {/* Split Workspace: Main Stage (Left) + Live Coach Panel (Right) */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Main Stage */}
              <div className="lg:col-span-8 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                {/* Highlighted Current Question */}
                {currentQuestion && (
                  <div className="border-b border-purple-100 bg-purple-50/50 p-5 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                      Current Question
                    </p>
                    <p className="text-base font-semibold leading-relaxed text-[#140d29]">
                      {currentQuestion.content}
                    </p>
                  </div>
                )}

                {/* Calm Transcript */}
                <div className="max-h-[46vh] min-h-[240px] flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                  {messages.length <= 1 && !sending ? (
                    <p className="text-xs text-slate-400">
                      Answer using your microphone or keyboard below. Real-time coaching will appear in the side panel after each response.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const isUser = msg.role === "user";
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                            isUser
                              ? "ml-6 border-purple-200 bg-purple-50/40 text-[#140d29]"
                              : "mr-6 border-slate-200/80 bg-slate-50/70 text-slate-700"
                          }`}
                        >
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {isUser ? "You" : "Interviewer"}
                          </p>
                          <p>{msg.content}</p>
                        </div>
                      );
                    })
                  )}

                  {sending && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin text-purple-600" />
                      Interviewer is evaluating your response...
                    </div>
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Smart Answer Bar */}
                <div className="border-t border-slate-100 bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {listening
                        ? "Listening... speak clearly"
                        : "Enter to send ? Shift+Enter for new line"}
                    </span>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() =>
                        void sendAnswer(
                          "I am slightly stuck on this question. Can you give me a brief hint without giving away the full answer?"
                        )
                      }
                      className="inline-flex items-center gap-1 font-semibold text-purple-700 hover:text-purple-900 disabled:opacity-40"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      Need a Hint?
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendAnswer();
                    }}
                    className="flex items-end gap-2"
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
                      placeholder="Speak or type your answer..."
                      className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-[#140d29] outline-none transition focus:border-purple-500 focus:bg-white"
                    />
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={toggleMic}
                        aria-label={listening ? "Stop recording" : "Speak answer"}
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                          listening
                            ? "border-red-300 bg-red-50 text-red-600 animate-pulse"
                            : "border-slate-200 bg-white text-slate-600 hover:border-purple-300 hover:text-purple-700"
                        }`}
                      >
                        {listening ? (
                          <MicOff className="h-4 w-4" />
                        ) : (
                          <Mic className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      aria-label="Send answer"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-600 text-white transition hover:bg-purple-500 disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>

              {/* Live Coach Side Panel */}
              <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Live Coach Feedback
                  </h2>
                  {lastFeedback?.is_clean && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      Clear
                    </span>
                  )}
                </div>

                {!lastFeedback ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs leading-relaxed text-slate-500">
                    Submit your first answer to see live coaching on clarity, structure, and stronger phrasing.
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    {lastFeedback.key_fix && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1">
                        <p className="font-bold text-amber-900">Key Fix</p>
                        <p className="leading-relaxed text-slate-700">
                          {lastFeedback.key_fix}
                        </p>
                      </div>
                    )}
                    {lastFeedback.better_version && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-1">
                        <p className="font-bold text-emerald-900">Stronger Phrasing</p>
                        <p className="leading-relaxed text-slate-700">
                          {lastFeedback.better_version}
                        </p>
                      </div>
                    )}
                    {lastFeedback.structure_hint && (
                      <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3 space-y-1">
                        <p className="font-bold text-purple-900">Structure Tip</p>
                        <p className="leading-relaxed text-slate-700">
                          {lastFeedback.structure_hint}
                        </p>
                      </div>
                    )}
                    {lastFeedback.vocab_upgrade && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                        <p className="font-bold text-slate-800">Vocabulary Upgrade</p>
                        <p className="leading-relaxed text-slate-600">
                          {lastFeedback.vocab_upgrade}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </aside>
            </div>
          </div>
        )}

        {/* ================= STAGE 3: POST-INTERVIEW SCORECARD ================= */}
        {stage === "scorecard" && (
          <div className="space-y-5">
            {/* Summary Banner */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-100 text-purple-700">
                    <Award className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-extrabold text-[#140d29]">
                      Session Scorecard
                    </h2>
                    <p className="text-xs text-slate-500">
                      {activeTrack.title} &middot; {topic || activeTrack.presets[0]} &middot;{" "}
                      <span className="capitalize">{difficulty}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLiveCallOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-semibold text-purple-700 transition hover:bg-purple-100"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Try Live Voice
                  </button>
                  <button
                    type="button"
                    onClick={resetToLobby}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-purple-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Practice Again
                  </button>
                </div>
              </div>

              {/* 3 Stat Tiles */}
              <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Answers Given
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-[#140d29]">
                    {userMessages.length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Total Time
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#140d29]">
                    {formatTimer(elapsedSeconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Avg Depth
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-[#140d29]">
                    {avgWords} <span className="text-xs font-normal text-slate-500">words</span>
                  </p>
                </div>
              </div>
            </section>

            {/* Consolidated Feedback List */}
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Key Takeaways &amp; Improvements
              </h3>

              {feedbackItems.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  No coaching notes recorded for this round. Answer at least one question to generate detailed feedback.
                </div>
              ) : (
                <div className="space-y-3">
                  {feedbackItems.map((item) => (
                    <div
                      key={item.index}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs"
                    >
                      <p className="font-bold text-[#140d29]">
                        Response #{item.index}
                      </p>
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600">
                        {item.answer}
                      </p>
                      {item.fb?.key_fix && (
                        <p className="text-slate-700">
                          <strong className="text-amber-800">Key Fix:</strong>{" "}
                          {item.fb.key_fix}
                        </p>
                      )}
                      {item.fb?.better_version && (
                        <p className="text-slate-700">
                          <strong className="text-emerald-800">Stronger Answer:</strong>{" "}
                          {item.fb.better_version}
                        </p>
                      )}
                      {item.fb?.structure_hint && (
                        <p className="text-slate-700">
                          <strong className="text-purple-800">Structure Tip:</strong>{" "}
                          {item.fb.structure_hint}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Live Voice Overlay */}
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
                setStage("active");
              }
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
