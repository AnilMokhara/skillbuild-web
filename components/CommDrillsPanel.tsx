"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Timer,
  Trash2,
  BookOpen,
} from "lucide-react";
import { api } from "@/lib/api";
import ShadowLabPanel from "@/components/ShadowLabPanel";

type MistakeCard = {
  id: string;
  said_text: string;
  better_text: string;
  category: string;
  key_fix: string;
  helper_hint: string;
  interval_days: number;
  review_count: number;
  lapses: number;
  status: "learning" | "review" | "mastered";
  due_at: string;
};

type MistakeCounts = {
  total: number;
  due: number;
  mastered: number;
  active: number;
};

type DrillAttempt = {
  id: string;
  drill_type: string;
  prompt_text: string;
  transcript: string;
  duration_sec: number | null;
  word_count: number;
  wpm: number | null;
  filler_count: number;
  score: number | null;
  feedback_json?: {
    headline?: string;
    tips?: string[];
    fillers_found?: { word: string; count: number }[];
  };
  created_at: string;
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const JAM_PROMPTS = [
  "Introduce yourself as if you are in the first minute of a campus placement interview.",
  "Explain your favorite academic or coding project in simple English so a non-engineer understands.",
  "Describe a difficult bug or problem you solved recently and what you learned from it.",
  "Should college attendance be mandatory or optional? Give two clear reasons.",
  "Walk through your daily routine and one habit you want to improve this semester.",
  "Explain the difference between working hard and working smart using a real example.",
  "Describe a teacher, friend, or mentor who influenced how you think.",
  "If you could build one useful app for college students, what would it do and why?",
];

const FLUENCY_ROUNDS = [
  { label: "Round 1 \u00b7 120s", targetSec: 120, hint: "Speak naturally and cover all your main ideas." },
  { label: "Round 2 \u00b7 90s", targetSec: 90, hint: "Repeat the same topic slightly faster and tighter." },
  { label: "Round 3 \u00b7 60s", targetSec: 60, hint: "Deliver your crispest version with minimal pauses." },
];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

function getSpeechCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export default function CommDrillsPanel({
  onClose,
}: {
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"mistakes" | "jam" | "shadow">("mistakes");

  // --- Mistake Deck state ---
  const [cards, setCards] = useState<MistakeCard[]>([]);
  const [counts, setCounts] = useState<MistakeCounts>({ total: 0, due: 0, mastered: 0, active: 0 });
  const [deckFilter, setDeckFilter] = useState<"due" | "all">("due");
  const [deckLoading, setDeckLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [deckMsg, setDeckMsg] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // --- JAM / 4-3-2 Timer state ---
  const [drillMode, setDrillMode] = useState<"jam_60s" | "fluency_432">("jam_60s");
  const [promptIdx, setPromptIdx] = useState(0);
  const [roundIdx, setRoundIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [interimText, setInterimText] = useState("");
  const [micActive, setMicActive] = useState(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<DrillAttempt | null>(null);
  const [recentAttempts, setRecentAttempts] = useState<DrillAttempt[]>([]);

  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const recogRef = useRef<BrowserSpeechRecognition | null>(null);
  const shouldKeepMicRef = useRef(false);

  const targetSec = drillMode === "jam_60s" ? 60 : FLUENCY_ROUNDS[roundIdx].targetSec;
  const currentPrompt = JAM_PROMPTS[promptIdx];

  const loadDeck = useCallback(async (filter: "due" | "all") => {
    setDeckLoading(true);
    setDeckMsg(null);
    try {
      const res = await api(`/communication/mistakes?status=${filter}&limit=100`);
      if (!res.ok) throw new Error(`Could not load Mistake Deck (${res.status}).`);
      const data = await res.json();
      setCards(Array.isArray(data.cards) ? data.cards : []);
      if (data.counts) setCounts(data.counts);
      setRevealed(false);
    } catch (e) {
      setDeckMsg(e instanceof Error ? e.message : "Could not load Mistake Deck.");
    } finally {
      setDeckLoading(false);
    }
  }, []);

  const syncDeck = useCallback(async () => {
    setSyncing(true);
    setDeckMsg(null);
    try {
      const res = await api("/communication/mistakes/sync", {
        method: "POST",
        body: JSON.stringify({ limit: 120 }),
      });
      if (!res.ok) throw new Error(`Sync failed (${res.status}).`);
      const data = await res.json();
      setDeckMsg(
        data.added > 0
          ? `Added ${data.added} new ${data.added === 1 ? "card" : "cards"} from your chats.`
          : "Deck is up to date ? no new corrections found."
      );
      await loadDeck(deckFilter);
    } catch (e) {
      setDeckMsg(e instanceof Error ? e.message : "Could not sync corrections.");
    } finally {
      setSyncing(false);
    }
  }, [deckFilter, loadDeck]);

  const loadAttempts = useCallback(async () => {
    try {
      const res = await api("/communication/drills/attempts?limit=8");
      if (!res.ok) return;
      const data = await res.json();
      setRecentAttempts(Array.isArray(data.attempts) ? data.attempts : []);
    } catch {
      // Ignore quiet fetch failures
    }
  }, []);

  useEffect(() => {
    void loadDeck(deckFilter);
  }, [deckFilter, loadDeck]);

  useEffect(() => {
    if (tab === "jam") {
      void loadAttempts();
    }
  }, [tab, loadAttempts]);

  const stopMic = useCallback(() => {
    shouldKeepMicRef.current = false;
    setMicActive(false);
    setInterimText("");
    try {
      recogRef.current?.stop();
    } catch {
      // Ignore
    }
    recogRef.current = null;
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRunning(false);
    stopMic();
  }, [stopMic]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      shouldKeepMicRef.current = false;
      try {
        recogRef.current?.stop();
      } catch {
        // Ignore
      }
    };
  }, []);

  const startMic = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setMicNotice("Voice dictation is not supported in this browser ? type your response below after speaking.");
      return;
    }
    setMicNotice(null);
    shouldKeepMicRef.current = true;
    const recog = new Ctor();
    recog.lang = "en-IN";
    recog.continuous = true;
    recog.interimResults = true;
    recog.onresult = (ev) => {
      let finals = "";
      let interim = "";
      for (let i = 0; i < ev.results.length; i++) {
        const item = ev.results[i];
        const piece = item?.[0]?.transcript || "";
        if (item.isFinal) finals += piece + " ";
        else interim += piece;
      }
      if (finals.trim()) {
        setTranscript((prev) => (prev ? `${prev.trim()} ${finals.trim()}` : finals.trim()));
      }
      setInterimText(interim.trim());
    };
    recog.onerror = (ev) => {
      if (ev?.error === "no-speech") return;
      setMicNotice(`Mic paused (${ev?.error || "error"}). You can still type or continue speaking.`);
    };
    recog.onend = () => {
      if (shouldKeepMicRef.current) {
        try {
          recog.start();
        } catch {
          setMicActive(false);
        }
      } else {
        setMicActive(false);
      }
    };
    recogRef.current = recog;
    try {
      recog.start();
      setMicActive(true);
    } catch {
      setMicActive(false);
      setMicNotice("Could not start microphone. Check browser permissions or type below.");
    }
  }, []);

  const handleStartDrill = () => {
    setLastAttempt(null);
    setElapsedSec(0);
    setTranscript("");
    setInterimText("");
    setMicNotice(null);
    startedAtRef.current = Date.now();
    setRunning(true);
    startMic();
    timerRef.current = window.setInterval(() => {
      if (!startedAtRef.current) return;
      const secs = (Date.now() - startedAtRef.current) / 1000;
      setElapsedSec(secs);
      if (secs >= targetSec) {
        stopTimer();
      }
    }, 250);
  };

  const handleSaveDrill = async () => {
    const finalText = `${transcript} ${interimText}`.trim();
    if (!finalText) {
      setMicNotice("Speak or type at least a few words before scoring.");
      return;
    }
    stopTimer();
    setSavingAttempt(true);
    setMicNotice(null);
    try {
      const res = await api("/communication/drills/attempt", {
        method: "POST",
        body: JSON.stringify({
          drill_type: drillMode,
          prompt_text: currentPrompt,
          transcript: finalText,
          duration_sec: elapsedSec > 0 ? Math.round(elapsedSec * 10) / 10 : null,
          target_sec: targetSec,
        }),
      });
      if (!res.ok) throw new Error(`Could not save attempt (${res.status}).`);
      const data = await res.json();
      setLastAttempt(data.attempt || null);
      if (drillMode === "fluency_432" && roundIdx < FLUENCY_ROUNDS.length - 1) {
        setRoundIdx((r) => r + 1);
      }
      await loadAttempts();
    } catch (e) {
      setMicNotice(e instanceof Error ? e.message : "Could not score drill.");
    } finally {
      setSavingAttempt(false);
    }
  };

  const handleReviewCard = async (card: MistakeCard, rating: "again" | "good" | "easy") => {
    setReviewingId(card.id);
    try {
      const res = await api(`/communication/mistakes/${card.id}/review`, {
        method: "POST",
        body: JSON.stringify({ rating }),
      });
      if (!res.ok) throw new Error(`Review failed (${res.status}).`);
      await loadDeck(deckFilter);
    } catch (e) {
      setDeckMsg(e instanceof Error ? e.message : "Could not save review.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    setReviewingId(cardId);
    try {
      const res = await api(`/communication/mistakes/${cardId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`Delete failed (${res.status}).`);
      await loadDeck(deckFilter);
    } catch (e) {
      setDeckMsg(e instanceof Error ? e.message : "Could not delete card.");
    } finally {
      setReviewingId(null);
    }
  };

  const activeCard = cards[0] || null;
  const remainingSec = Math.max(0, targetSec - elapsedSec);
  const progressPct = Math.min(100, (elapsedSec / Math.max(1, targetSec)) * 100);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[#faf8ff]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-purple-100 bg-white px-3 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={() => {
            stopTimer();
            onClose();
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <h2 className="text-sm font-bold text-[#140d29] sm:text-base">Practice Drills</h2>
        <div className="w-16" />
      </div>

      {/* Mode Switch Pills */}
      <div className="shrink-0 border-b border-purple-100 bg-white/80 px-3 py-2 sm:px-5">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stopTimer();
              setTab("mistakes");
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition ${
              tab === "mistakes"
                ? "bg-[#5b21b6] text-white shadow-sm"
                : "border border-purple-200 bg-white text-[#5b21b6] hover:bg-purple-50"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Mistake Deck
            {counts.due > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === "mistakes" ? "bg-white/20 text-white" : "bg-purple-100 text-[#5b21b6]"
                }`}
              >
                {counts.due}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              stopTimer();
              setTab("shadow");
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full px-3 py-2 text-xs font-semibold transition ${
              tab === "shadow"
                ? "bg-[#5b21b6] text-white shadow-sm"
                : "border border-purple-200 bg-white text-[#5b21b6] hover:bg-purple-50"
            }`}
          >
            Shadow Lab
          </button>
          <button
            type="button"
            onClick={() => setTab("jam")}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition ${
              tab === "jam"
                ? "bg-[#5b21b6] text-white shadow-sm"
                : "border border-purple-200 bg-white text-[#5b21b6] hover:bg-purple-50"
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            60s JAM &amp; 4-3-2
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        <div className="mx-auto max-w-2xl space-y-4">
          {tab === "shadow" ? (
            <ShadowLabPanel/>
          ) : tab === "mistakes" ? (
            <>
              {/* Deck Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-purple-100 bg-white p-3.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-purple-50 px-2.5 py-1 font-semibold text-[#5b21b6]">
                    {counts.due} due
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                    {counts.mastered} mastered
                  </span>
                  <span className="text-zinc-500">{counts.total} total</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-full border border-purple-200 bg-purple-50/60 p-0.5">
                    <button
                      type="button"
                      onClick={() => setDeckFilter("due")}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        deckFilter === "due"
                          ? "bg-white text-[#5b21b6] shadow-sm"
                          : "text-zinc-600 hover:text-[#5b21b6]"
                      }`}
                    >
                      Due Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeckFilter("all")}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        deckFilter === "all"
                          ? "bg-white text-[#5b21b6] shadow-sm"
                          : "text-zinc-600 hover:text-[#5b21b6]"
                      }`}
                    >
                      Show All
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void syncDeck()}
                    disabled={syncing}
                    className="inline-flex items-center gap-1 rounded-full bg-[#5b21b6] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#4c1d95] disabled:opacity-50"
                  >
                    {syncing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Sync Chats
                  </button>
                </div>
              </div>

              {deckMsg && (
                <div className="rounded-xl border border-purple-100 bg-purple-50/70 px-3.5 py-2 text-xs font-medium text-[#5b21b6]">
                  {deckMsg}
                </div>
              )}

              {deckLoading ? (
                <div className="flex items-center justify-center rounded-3xl border border-purple-100 bg-white p-10 text-xs text-zinc-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#5b21b6]" />
                  Loading your deck...
                </div>
              ) : deckFilter === "all" && cards.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="px-1 text-[11px] font-medium text-zinc-500">
                    Showing all {cards.length} saved {cards.length === 1 ? "mistake" : "mistakes"}
                  </p>
                  {cards.map((card) => (
                    <div
                      key={card.id}
                      className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-[#5b21b6]">
                            {card.category}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                              card.status === "mastered"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {card.status}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCard(card.id)}
                          disabled={reviewingId === card.id}
                          title="Delete card"
                          className="rounded-full p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                        You said
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-[#140d29]">
                        &ldquo;{card.said_text}&rdquo;
                      </p>

                      <div className="mt-2.5 rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800/80">
                          Cleaner version
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-emerald-950">
                          &ldquo;{card.better_text}&rdquo;
                        </p>
                      </div>

                      {card.key_fix && (
                        <p className="mt-2 text-xs text-purple-900/80">{card.key_fix}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : activeCard ? (
                <div className="rounded-3xl border border-purple-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#5b21b6]">
                        {activeCard.category}
                      </span>
                      <span className="text-[11px] font-medium text-zinc-400">
                        1 of {cards.length} due
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCard(activeCard.id)}
                      disabled={reviewingId === activeCard.id}
                      title="Delete card"
                      className="rounded-full p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                    You previously said
                  </p>
                  <p className="mt-1 text-base font-medium text-[#140d29]">
                    &ldquo;{activeCard.said_text}&rdquo;
                  </p>

                  {!revealed ? (
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="mt-5 h-11 w-full rounded-2xl bg-[#5b21b6] text-sm font-semibold text-white transition hover:bg-[#4c1d95]"
                    >
                      Say a cleaner version, then tap to reveal
                    </button>
                  ) : (
                    <div className="mt-4 space-y-3 border-t border-purple-100 pt-4">
                      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
                          Cleaner version
                        </p>
                        <p className="mt-1 text-sm font-semibold text-emerald-950">
                          &ldquo;{activeCard.better_text}&rdquo;
                        </p>
                      </div>

                      {(activeCard.key_fix || activeCard.helper_hint) && (
                        <div className="rounded-2xl border border-purple-100 bg-purple-50/60 p-3 text-xs text-purple-950">
                          {activeCard.key_fix && <p className="font-semibold">{activeCard.key_fix}</p>}
                          {activeCard.helper_hint && (
                            <p className="mt-1 text-purple-900/80">{activeCard.helper_hint}</p>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={reviewingId === activeCard.id}
                          onClick={() => void handleReviewCard(activeCard, "again")}
                          className="h-10 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Again
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === activeCard.id}
                          onClick={() => void handleReviewCard(activeCard, "good")}
                          className="h-10 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          Good
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === activeCard.id}
                          onClick={() => void handleReviewCard(activeCard, "easy")}
                          className="h-10 rounded-xl bg-[#5b21b6] text-xs font-semibold text-white hover:bg-[#4c1d95] disabled:opacity-50"
                        >
                          Easy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-3xl border border-purple-100 bg-white p-8 text-center shadow-sm">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
                  <h3 className="mt-3 text-sm font-bold text-[#140d29]">
                    {counts.total === 0 ? "Your Mistake Deck is empty" : "All caught up for now"}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-500">
                    {counts.total === 0
                      ? "Tap Sync Chats to turn your own phrasing fixes into quick speaking cards."
                      : "Great work! Come back when cards are due or practice a 60s JAM drill."}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Mode selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      stopTimer();
                      setDrillMode("jam_60s");
                      setElapsedSec(0);
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      drillMode === "jam_60s"
                        ? "bg-purple-100 text-[#5b21b6] ring-1 ring-purple-300"
                        : "bg-white text-zinc-600 ring-1 ring-purple-100"
                    }`}
                  >
                    60s JAM
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopTimer();
                      setDrillMode("fluency_432");
                      setRoundIdx(0);
                      setElapsedSec(0);
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      drillMode === "fluency_432"
                        ? "bg-purple-100 text-[#5b21b6] ring-1 ring-purple-300"
                        : "bg-white text-zinc-600 ring-1 ring-purple-100"
                    }`}
                  >
                    4-3-2 Fluency
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    stopTimer();
                    setPromptIdx((i) => (i + 1) % JAM_PROMPTS.length);
                    setElapsedSec(0);
                    setTranscript("");
                    setLastAttempt(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  New Topic
                </button>
              </div>

              {/* Main Drill Card */}
              <div className="rounded-3xl border border-purple-200 bg-white p-5 shadow-sm">
                {drillMode === "fluency_432" && (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {FLUENCY_ROUNDS.map((r, idx) => (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => {
                          stopTimer();
                          setRoundIdx(idx);
                          setElapsedSec(0);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          idx === roundIdx
                            ? "bg-[#5b21b6] text-white"
                            : "bg-purple-50 text-[#5b21b6]"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}

                <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                  Topic
                </p>
                <p className="mt-1 text-base font-semibold text-[#140d29]">{currentPrompt}</p>
                {drillMode === "fluency_432" && (
                  <p className="mt-1 text-xs text-purple-900/75">{FLUENCY_ROUNDS[roundIdx].hint}</p>
                )}

                {/* Clock & progress */}
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-3xl font-extrabold tabular-nums text-[#5b21b6]">
                    {formatClock(remainingSec)}
                  </span>
                  <span className="text-xs font-medium text-zinc-500">
                    Target: {formatClock(targetSec)}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-purple-100">
                  <div
                    className="h-full bg-[#5b21b6] transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Controls */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {!running ? (
                    <button
                      type="button"
                      onClick={handleStartDrill}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#5b21b6] px-4 text-sm font-semibold text-white hover:bg-[#4c1d95]"
                    >
                      <Mic className="h-4 w-4" />
                      Start Speaking
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopTimer}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700"
                    >
                      <MicOff className="h-4 w-4" />
                      Stop Timer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveDrill()}
                    disabled={savingAttempt || (!transcript.trim() && !interimText.trim())}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    {savingAttempt ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Score Drill
                  </button>
                </div>

                {micNotice && (
                  <p className="mt-2 text-xs text-amber-700">{micNotice}</p>
                )}

                <textarea
                  value={`${transcript}${interimText ? (transcript ? " " : "") + interimText : ""}`}
                  onChange={(e) => {
                    setInterimText("");
                    setTranscript(e.target.value);
                  }}
                  rows={4}
                  placeholder={
                    micActive
                      ? "Listening... speak continuously without stopping."
                      : "Your spoken transcript appears here (or type your answer to score)."
                  }
                  className="mt-3 w-full resize-none rounded-2xl border border-purple-100 bg-purple-50/40 p-3 text-sm text-[#140d29] placeholder:text-zinc-400 focus:border-[#5b21b6] focus:outline-none"
                />
              </div>

              {/* Latest Result */}
              {lastAttempt && (
                <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-emerald-950">
                      {lastAttempt.feedback_json?.headline || "Drill Saved"}
                    </h3>
                    {lastAttempt.score !== null && (
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                        {lastAttempt.score}/100
                      </span>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] font-semibold uppercase text-zinc-400">Words</p>
                      <p className="text-sm font-bold text-[#140d29]">{lastAttempt.word_count}</p>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] font-semibold uppercase text-zinc-400">Speed</p>
                      <p className="text-sm font-bold text-[#5b21b6]">
                        {lastAttempt.wpm !== null ? `~${lastAttempt.wpm} words/min` : "?"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <p className="text-[10px] font-semibold uppercase text-zinc-400">Fillers</p>
                      <p className="text-sm font-bold text-[#140d29]">{lastAttempt.filler_count}</p>
                    </div>
                  </div>
                  {Array.isArray(lastAttempt.feedback_json?.tips) &&
                    lastAttempt.feedback_json.tips.length > 0 && (
                      <ul className="mt-3 space-y-1 text-xs text-emerald-900">
                        {lastAttempt.feedback_json.tips.map((tip, i) => (
                          <li key={i}>? {tip}</li>
                        ))}
                      </ul>
                    )}
                </div>
              )}

              {/* Recent attempts */}
              {recentAttempts.length > 0 && (
                <div className="rounded-2xl border border-purple-100 bg-white p-4">
                  <h4 className="text-xs font-bold text-[#140d29]">Recent Drills</h4>
                  <div className="mt-2 divide-y divide-purple-50">
                    {recentAttempts.slice(0, 5).map((a) => (
                      <div key={a.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <span className="min-w-0 truncate text-zinc-700">{a.prompt_text || a.drill_type}</span>
                        <span className="shrink-0 font-semibold text-[#5b21b6]">
                          {a.score !== null ? `${a.score}/100` : `${a.word_count}w`}
                          {a.wpm !== null ? ` ? ~${a.wpm}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
