"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { api, supabase } from "@/lib/api";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Grid,
  Play,
  RotateCcw,
  XCircle,
} from "lucide-react";

type SubjectRow = {
  id: string;
  code?: string;
  name?: string;
  title?: string;
};

type UnitRow = {
  id: string;
  subject_id?: string;
  subject_code?: string;
  unit_number?: number;
  title?: string;
  name?: string;
};

type MockQuestion = {
  quiz_id: string;
  topic_id: string;
  topic_name: string;
  unit_id: string;
  unit_title: string;
  question: string;
  options: string[];
};

type UnitBreakdownItem = {
  unit_id: string;
  unit_title: string;
  correct: number;
  total: number;
  accuracy_pct: number;
};

type ReviewItem = {
  quiz_id: string;
  topic_id: string;
  topic_name: string;
  unit_title: string;
  question: string;
  options: string[];
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
};

type MockResult = {
  attempt_id: string | null;
  score: number;
  total_questions: number;
  accuracy_pct: number;
  duration_seconds: number;
  unit_breakdown: UnitBreakdownItem[];
  review: ReviewItem[];
};

type AttemptRow = {
  id: string;
  subject_id: string;
  unit_id: string | null;
  score: number;
  total_questions: number;
  accuracy_pct: number;
  duration_seconds: number;
  unit_breakdown?: UnitBreakdownItem[];
  created_at: string;
};

type ReviewFilter = "all" | "wrong" | "skipped";

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MockTestPage() {
  const router = useRouter();

  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [history, setHistory] = useState<AttemptRow[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [error, setError] = useState("");

  // Setup state
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState("all");
  const [questionLimit, setQuestionLimit] = useState(10);

  // Active exam state
  const [phase, setPhase] = useState<"setup" | "active" | "result">("setup");
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [questions, setQuestions] = useState<MockQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [markedIds, setMarkedIds] = useState<Record<string, boolean>>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recommendedSeconds, setRecommendedSeconds] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Result state
  const [result, setResult] = useState<MockResult | null>(null);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");

  const answersRef = useRef<Record<string, number>>({});
  const submittingRef = useRef(false);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const loadHistory = useCallback(async () => {
    const res = await api("/mock-tests/history");
    if (res.ok) {
      const json = await res.json();
      setHistory(json.attempts ?? []);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push("/");
        return;
      }

      try {
        const [catRes, histRes] = await Promise.all([
          api("/catalog"),
          api("/mock-tests/history"),
        ]);

        if (!catRes.ok) {
          setError(`Failed to load subjects (${catRes.status}): ${await catRes.text()}`);
          return;
        }
        const cat = await catRes.json();
        const subjList: SubjectRow[] = cat.subjects ?? [];
        setSubjects(subjList);
        setUnits(cat.units ?? []);
        if (subjList.length > 0) {
          setSelectedSubjectId(String(subjList[0].id));
        }

        if (histRes.ok) {
          const hJson = await histRes.json();
          setHistory(hJson.attempts ?? []);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to initialize exams");
      } finally {
        setLoadingInit(false);
      }
    }
    init();
  }, [router]);

  const submitExam = useCallback(async () => {
    if (submittingRef.current || questions.length === 0) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    const elapsed = Math.max(
      1,
      Math.round((Date.now() - startTimeRef.current) / 1000)
    );
    const payload = {
      subject_id: selectedSubjectId,
      unit_id: selectedUnitId === "all" ? null : selectedUnitId,
      duration_seconds: Math.min(elapsed, recommendedSeconds || elapsed),
      answers: questions.map((q) => ({
        quiz_id: q.quiz_id,
        selected_index:
          answersRef.current[q.quiz_id] !== undefined
            ? answersRef.current[q.quiz_id]
            : null,
      })),
    };

    try {
      const res = await api("/mock-tests/submit", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        let detail = `Submission failed (${res.status})`;
        try {
          const body = await res.json();
          if (body?.detail) detail = String(body.detail);
        } catch {
          detail = await res.text();
        }
        setError(detail);
        return;
      }

      const graded: MockResult = await res.json();
      setResult(graded);
      setReviewFilter("all");
      setPhase("result");
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to grade exam");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [questions, selectedSubjectId, selectedUnitId, recommendedSeconds, loadHistory]);

  // Countdown timer during active exam
  useEffect(() => {
    if (phase !== "active") return;
    if (secondsLeft <= 0) {
      submitExam();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, secondsLeft, submitExam]);

  async function startExam(unitIdOverride?: string) {
    if (!selectedSubjectId || starting) return;
    const targetUnitId = unitIdOverride ?? selectedUnitId;
    if (unitIdOverride !== undefined) {
      setSelectedUnitId(unitIdOverride);
    }

    setStarting(true);
    setError("");
    setResult(null);
    setAnswers({});
    setMarkedIds({});
    setCurrentIdx(0);
    setPaletteOpen(false);

    try {
      const params = new URLSearchParams({
        subject_id: selectedSubjectId,
        limit: String(questionLimit),
      });
      if (targetUnitId !== "all") {
        params.set("unit_id", targetUnitId);
      }

      const res = await api(`/mock-tests/questions?${params.toString()}`);
      if (!res.ok) {
        setError(`Could not generate exam (${res.status}): ${await res.text()}`);
        return;
      }
      const data = await res.json();
      const qList: MockQuestion[] = data.questions ?? [];
      if (qList.length === 0) {
        setError(
          "No approved MCQs are available for this selection yet. Choose Full Subject or another unit."
        );
        return;
      }

      const secs = Number(data.recommended_seconds) || qList.length * 60;
      setQuestions(qList);
      setRecommendedSeconds(secs);
      setSecondsLeft(secs);
      startTimeRef.current = Date.now();
      setPhase("active");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start exam");
    } finally {
      setStarting(false);
    }
  }

  const activeSubject = subjects.find((s) => String(s.id) === selectedSubjectId);
  const matchingUnits = units.filter(
    (u) =>
      String(u.subject_id ?? "") === selectedSubjectId ||
      (activeSubject?.code && u.subject_code === activeSubject.code)
  );

  const subjectNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of subjects) {
      map[String(s.id)] = `${s.name ?? s.title ?? s.code}${s.code ? ` (${s.code})` : ""}`;
    }
    return map;
  }, [subjects]);

  const avgAccuracy = useMemo(() => {
    if (history.length === 0) return null;
    const sum = history.reduce((acc, row) => acc + Number(row.accuracy_pct || 0), 0);
    return Math.round(sum / history.length);
  }, [history]);

  const answeredCount = Object.keys(answers).length;
  const currentQuestion = questions[currentIdx];

  const reviewStats = useMemo(() => {
    if (!result) return { correct: 0, wrong: 0, skipped: 0 };
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    for (const item of result.review) {
      if (item.is_correct) correct += 1;
      else if (item.selected_index === null) skipped += 1;
      else wrong += 1;
    }
    return { correct, wrong, skipped };
  }, [result]);

  const filteredReview = useMemo(() => {
    if (!result) return [];
    return result.review
      .map((item, idx) => ({ item, num: idx + 1 }))
      .filter(({ item }) => {
        if (reviewFilter === "wrong") return !item.is_correct && item.selected_index !== null;
        if (reviewFilter === "skipped") return item.selected_index === null;
        return true;
      });
  }, [result, reviewFilter]);

  const weakestUnit = result?.unit_breakdown?.[0];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Compact Header (hidden during active exam for focus) */}
        {phase !== "active" && (
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
              Exams
            </h1>
            {history.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-full border border-purple-200 bg-white px-3 py-1 font-semibold text-slate-700">
                  {history.length} {history.length === 1 ? "Test" : "Tests"}
                </span>
                {avgAccuracy !== null && (
                  <span className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1 font-semibold text-purple-700">
                    Avg {avgAccuracy}%
                  </span>
                )}
              </div>
            )}
          </header>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 break-words">
            {error}
          </div>
        )}

        {loadingInit ? (
          <div className="rounded-2xl border border-purple-200/80 bg-white p-8 text-center text-xs text-slate-500">
            Loading exams...
          </div>
        ) : phase === "setup" ? (
          /* ================= STAGE 1: EXAM LOBBY ================= */
          <div className="space-y-6">
            {/* Start a Test Card */}
            <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-4">
              <div className="grid gap-3.5 md:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600">Subject</label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedUnitId("all");
                    }}
                    className="w-full rounded-xl border border-purple-200 bg-[#f6f3ff] px-3 py-2.5 text-xs font-medium text-[#140d29] outline-none focus:border-purple-500"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name ?? s.title} {s.code ? `(${s.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600">Scope</label>
                  <select
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full rounded-xl border border-purple-200 bg-[#f6f3ff] px-3 py-2.5 text-xs font-medium text-[#140d29] outline-none focus:border-purple-500"
                  >
                    <option value="all">Full Subject (All Units)</option>
                    {matchingUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unit_number ? `Unit ${u.unit_number}: ` : ""}
                        {u.title ?? u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600">Length</label>
                  <select
                    value={questionLimit}
                    onChange={(e) => setQuestionLimit(Number(e.target.value))}
                    className="w-full rounded-xl border border-purple-200 bg-[#f6f3ff] px-3 py-2.5 text-xs font-medium text-[#140d29] outline-none focus:border-purple-500"
                  >
                    <option value={5}>5 Questions &middot; 5 min</option>
                    <option value={10}>10 Questions &middot; 10 min</option>
                    <option value={15}>15 Questions &middot; 15 min</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={starting || !selectedSubjectId}
                  onClick={() => startExam()}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-purple-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {starting ? "Preparing Exam..." : "Start Exam"}
                </button>
              </div>
            </section>

            {/* Recent Attempts */}
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Recent Attempts
              </h2>

              {history.length === 0 ? (
                <div className="rounded-2xl border border-purple-200/80 bg-white p-6 text-center text-xs text-slate-500">
                  No attempts yet. Start your first timed exam above.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {history.map((att) => {
                    const pct = Math.round(Number(att.accuracy_pct));
                    const isGood = pct >= 70;
                    const weakest = att.unit_breakdown?.[0];
                    return (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-200/80 bg-white px-4 py-3.5 shadow-2xs"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="truncate text-sm font-bold text-[#140d29]">
                            {subjectNameById[att.subject_id] ?? "Subject"}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{formatShortDate(att.created_at)}</span>
                            <span>&middot;</span>
                            <span>{formatClock(att.duration_seconds)}</span>
                            {weakest && weakest.accuracy_pct < 70 && (
                              <>
                                <span>&middot;</span>
                                <span className="font-medium text-amber-700">
                                  Weak: {weakest.unit_title} ({Math.round(weakest.accuracy_pct)}%)
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="text-xs font-semibold text-slate-600">
                            {att.score}/{att.total_questions}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              isGood
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-amber-200 bg-amber-50 text-amber-700"
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : phase === "active" && currentQuestion ? (
          /* ================= STAGE 2: ACTIVE EXAM ================= */
          <div className="mx-auto max-w-3xl space-y-4">
            {/* Sticky Top Bar */}
            <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
              <div className="flex items-center gap-3 text-xs">
                <span className="font-bold text-[#140d29]">
                  Q {currentIdx + 1} / {questions.length}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-xs font-bold ${
                    secondsLeft <= 60
                      ? "border-red-200 bg-red-50 text-red-600 animate-pulse"
                      : "border-purple-200 bg-purple-50 text-purple-700"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {formatClock(secondsLeft)}
                </span>
                <span className="hidden sm:inline text-slate-500">
                  {answeredCount} answered
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaletteOpen((o) => !o)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    paletteOpen
                      ? "border-purple-500 bg-purple-50 text-purple-700"
                      : "border-purple-200 text-slate-700 hover:bg-purple-50"
                  }`}
                >
                  <Grid className="h-3.5 w-3.5" />
                  Palette
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitExam}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {submitting ? "Grading..." : "Submit"}
                </button>
              </div>
            </div>

            {/* Collapsible Question Palette */}
            {paletteOpen && (
              <div className="rounded-2xl border border-purple-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-[#140d29]">Jump to Question</span>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Answered
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Marked
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-white" /> Unvisited
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {questions.map((q, i) => {
                    const isCurrent = i === currentIdx;
                    const isAnswered = answers[q.quiz_id] !== undefined;
                    const isMarked = Boolean(markedIds[q.quiz_id]);
                    let style = "border-slate-200 bg-white text-slate-700 hover:border-purple-400";
                    if (isMarked) {
                      style = "border-amber-400 bg-amber-50 text-amber-800";
                    } else if (isAnswered) {
                      style = "border-purple-600 bg-purple-600 text-white";
                    }
                    return (
                      <button
                        key={q.quiz_id}
                        type="button"
                        onClick={() => setCurrentIdx(i)}
                        className={`h-8 w-8 rounded-lg border text-xs font-bold transition ${style} ${
                          isCurrent ? "ring-2 ring-purple-400 ring-offset-1" : ""
                        }`}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Single Focused Question Card */}
            <div className="rounded-2xl border border-purple-200/80 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-purple-700">
                  {currentQuestion.unit_title}
                </span>
                <span className="text-slate-500">{currentQuestion.topic_name}</span>
              </div>

              <p className="text-sm sm:text-base font-semibold leading-relaxed text-[#140d29]">
                {currentIdx + 1}. {currentQuestion.question}
              </p>

              <div className="space-y-2.5">
                {currentQuestion.options.map((opt, optIdx) => {
                  const isPicked = answers[currentQuestion.quiz_id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.quiz_id]: optIdx,
                        }))
                      }
                      className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-xs sm:text-sm transition ${
                        isPicked
                          ? "border-purple-500 bg-purple-50 font-medium text-[#140d29] ring-1 ring-purple-500"
                          : "border-purple-100 bg-white text-slate-700 hover:border-purple-300 hover:bg-purple-50/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                          isPicked
                            ? "bg-purple-600 text-white"
                            : "bg-purple-100 text-purple-700"
                        }`}
                      >
                        {String.fromCharCode(65 + optIdx)}
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-purple-50 disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Previous
              </button>

              <button
                type="button"
                onClick={() =>
                  setMarkedIds((prev) => ({
                    ...prev,
                    [currentQuestion.quiz_id]: !prev[currentQuestion.quiz_id],
                  }))
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  markedIds[currentQuestion.quiz_id]
                    ? "border-amber-400 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                {markedIds[currentQuestion.quiz_id] ? "Marked" : "Mark for Review"}
              </button>

              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-purple-500"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitExam}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {submitting ? "Grading..." : "Finish & Submit"}
                </button>
              )}
            </div>
          </div>
        ) : result ? (
          /* ================= STAGE 3: RESULT & REVIEW ================= */
          <div className="space-y-6">
            {/* Score Summary */}
            <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-3xl font-extrabold tracking-tight text-[#140d29]">
                      {Math.round(result.accuracy_pct)}%
                    </h2>
                    <span className="text-sm font-semibold text-slate-500">
                      {result.score} / {result.total_questions} correct
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span className="font-semibold text-emerald-700">
                      {reviewStats.correct} Correct
                    </span>
                    <span>&middot;</span>
                    <span className="font-semibold text-red-600">
                      {reviewStats.wrong} Wrong
                    </span>
                    <span>&middot;</span>
                    <span>{reviewStats.skipped} Skipped</span>
                    <span>&middot;</span>
                    <span>Time {formatClock(result.duration_seconds)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {weakestUnit && weakestUnit.accuracy_pct < 70 && (
                    <button
                      type="button"
                      disabled={starting}
                      onClick={() => startExam(weakestUnit.unit_id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retake Weakest Unit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPhase("setup");
                      setResult(null);
                    }}
                    className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-purple-500"
                  >
                    New Exam
                  </button>
                </div>
              </div>

              {/* Unit-Wise Breakdown */}
              {result.unit_breakdown.length > 0 && (
                <div className="space-y-2.5 border-t border-purple-100 pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Unit-Wise Accuracy
                  </p>
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {result.unit_breakdown.map((u) => {
                      const weak = u.accuracy_pct < 70;
                      const pct = Math.min(100, Math.round(u.accuracy_pct));
                      return (
                        <div
                          key={u.unit_id}
                          className={`rounded-xl border p-3 space-y-1.5 ${
                            weak
                              ? "border-amber-200 bg-amber-50/70"
                              : "border-emerald-200 bg-emerald-50/70"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-[#140d29]">
                              {u.unit_title}
                            </span>
                            <span
                              className={`shrink-0 font-bold ${
                                weak ? "text-amber-700" : "text-emerald-700"
                              }`}
                            >
                              {u.correct}/{u.total} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                            <div
                              className={`h-full rounded-full ${
                                weak ? "bg-amber-500" : "bg-emerald-500"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Detailed Question Review with Filter Pills */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Answer Review
                </h3>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: `All (${result.review.length})` },
                      { key: "wrong", label: `Wrong (${reviewStats.wrong})` },
                      { key: "skipped", label: `Skipped (${reviewStats.skipped})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setReviewFilter(tab.key)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        reviewFilter === tab.key
                          ? "bg-purple-600 text-white"
                          : "border border-purple-200 bg-white text-slate-600 hover:bg-purple-50"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredReview.length === 0 ? (
                <div className="rounded-2xl border border-purple-200/80 bg-white p-6 text-center text-xs text-slate-500">
                  No questions in this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredReview.map(({ item, num }) => (
                    <div
                      key={item.quiz_id}
                      className="rounded-2xl border border-purple-200/80 bg-white p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-500">
                          {item.topic_name}
                        </span>
                        {item.is_correct ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Correct
                          </span>
                        ) : item.selected_index === null ? (
                          <span className="font-semibold text-slate-500">Skipped</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                            <XCircle className="h-3.5 w-3.5" />
                            Incorrect
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm font-semibold leading-relaxed text-[#140d29]">
                        {num}. {item.question}
                      </p>

                      <div className="space-y-1.5">
                        {item.options.map((opt, optIdx) => {
                          let style = "border-slate-200/80 bg-slate-50/70 text-slate-600";
                          if (optIdx === item.correct_index) {
                            style = "border-emerald-300 bg-emerald-50 font-medium text-emerald-900";
                          } else if (optIdx === item.selected_index && !item.is_correct) {
                            style = "border-red-300 bg-red-50 font-medium text-red-800";
                          }
                          return (
                            <div
                              key={optIdx}
                              className={`rounded-lg border px-3 py-2 text-xs ${style}`}
                            >
                              <span className="mr-2 font-mono font-semibold">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              {opt}
                            </div>
                          );
                        })}
                      </div>

                      {item.explanation && (
                        <p className="rounded-xl bg-[#f6f3ff] px-3 py-2 text-xs leading-relaxed text-slate-700">
                          <strong className="text-purple-800">Explanation:</strong>{" "}
                          {item.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
