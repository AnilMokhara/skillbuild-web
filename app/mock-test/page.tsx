"use client";


import AppShell from "@/components/AppShell";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, supabase } from "@/lib/api";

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

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [recommendedSeconds, setRecommendedSeconds] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<MockResult | null>(null);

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
        setError(e instanceof Error ? e.message : "Failed to initialize mock tests");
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
      setPhase("result");
      await loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to grade mock test");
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

  async function startExam() {
    if (!selectedSubjectId || starting) return;
    setStarting(true);
    setError("");
    setResult(null);
    setAnswers({});

    try {
      const params = new URLSearchParams({
        subject_id: selectedSubjectId,
        limit: String(questionLimit),
      });
      if (selectedUnitId !== "all") {
        params.set("unit_id", selectedUnitId);
      }

      const res = await api(`/mock-tests/questions?${params.toString()}`);
      if (!res.ok) {
        setError(`Could not generate mock test (${res.status}): ${await res.text()}`);
        return;
      }
      const data = await res.json();
      const qList: MockQuestion[] = data.questions ?? [];
      if (qList.length === 0) {
        setError(
          "No approved MCQs are available for this selection yet. Approve topics in /admin or choose Full Subject."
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
      setError(e instanceof Error ? e.message : "Failed to start mock test");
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

  const subjectNameById: Record<string, string> = {};
  for (const s of subjects) {
    subjectNameById[String(s.id)] = `${s.name ?? s.title ?? s.code}${s.code ? ` (${s.code})` : ""}`;
  }

  const answeredCount = Object.keys(answers).length;

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#140d29]">
              Timed Mock Tests
            </h1>
            <p className="text-sm text-slate-500">
              Server-graded unit &amp; full-subject MCQ practice with unit-wise weak-spot analysis
            </p>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-50 p-4 text-xs text-red-700 break-words">
            {error}
          </div>
        )}

        {loadingInit ? (
          <p className="text-sm text-slate-500">Loading mock test setup...</p>
        ) : phase === "setup" ? (
          <div className="space-y-6">
            {/* Setup Card */}
            <section className="rounded-2xl border border-purple-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-semibold text-purple-800">
                Configure Your Mock Exam
              </h2>

              <div className="grid md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-500">Subject</label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedUnitId("all");
                    }}
                    className="w-full rounded-lg border border-purple-200 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name ?? s.title} {s.code ? `(${s.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-500">Scope</label>
                  <select
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full rounded-lg border border-purple-200 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29]"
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
                  <label className="text-xs text-slate-500">Questions (1 min each)</label>
                  <select
                    value={questionLimit}
                    onChange={(e) => setQuestionLimit(Number(e.target.value))}
                    className="w-full rounded-lg border border-purple-200 bg-[#f6f3ff] px-3 py-2 text-xs text-[#140d29]"
                  >
                    <option value={5}>5 Questions (5 mins)</option>
                    <option value={10}>10 Questions (10 mins)</option>
                    <option value={15}>15 Questions (15 mins)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-xs text-slate-500">
                  Answer keys stay hidden on the server until you submit.
                </p>
                <button
                  disabled={starting || !selectedSubjectId}
                  onClick={startExam}
                  className="rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 px-5 py-2.5 text-xs font-medium text-white transition"
                >
                  {starting ? "Preparing Exam..." : "Start Timed Mock Test →"}
                </button>
              </div>
            </section>

            {/* Recent Attempts */}
            <section className="rounded-2xl border border-purple-500/25 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-purple-800">
                Recent Attempts
              </h2>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No mock tests attempted yet. Start your first timed exam above to benchmark your exam readiness.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {history.map((att) => {
                    const pct = Number(att.accuracy_pct);
                    const badgeStyle =
                      pct >= 70
                        ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-800"
                        : "border-amber-500/40 bg-amber-950/40 text-amber-800";
                    const weakest = att.unit_breakdown?.[0];
                    return (
                      <div
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-100 bg-purple-50/70 p-3.5"
                      >
                        <div className="space-y-0.5">
                          <p className="text-xs font-medium text-[#140d29]">
                            {subjectNameById[att.subject_id] ?? "Subject"}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {new Date(att.created_at).toLocaleString()} · Time:{" "}
                            {formatClock(att.duration_seconds)}
                            {weakest && weakest.accuracy_pct < 70
                              ? ` · Focus unit: ${weakest.unit_title} (${Math.round(weakest.accuracy_pct)}%)`
                              : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-purple-800">
                            {att.score}/{att.total_questions}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badgeStyle}`}
                          >
                            {Math.round(pct)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : phase === "active" ? (
          <div className="space-y-5">
            {/* Sticky Exam Bar */}
            <div className="sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-400/40 bg-[#150e28]/95 backdrop-blur px-4 py-3 shadow-lg">
              <div className="flex items-center gap-4 text-xs">
                <span
                  className={`font-mono text-sm font-semibold ${
                    secondsLeft <= 60 ? "text-red-300 animate-pulse" : "text-purple-800"
                  }`}
                >
                  ⏱ {formatClock(secondsLeft)}
                </span>
                <span className="text-slate-700">
                  Answered:{" "}
                  <strong className="text-purple-800">
                    {answeredCount}/{questions.length}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setPhase("setup")}
                  className="rounded-lg border border-zinc-600 px-3 py-1.5 text-xs text-slate-700 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitExam}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-1.5 text-xs font-medium text-white"
                >
                  {submitting ? "Grading..." : "Submit Exam"}
                </button>
              </div>
            </div>

            {/* Question Cards */}
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const chosen = answers[q.quiz_id];
                return (
                  <div
                    key={q.quiz_id}
                    className="rounded-2xl border border-purple-500/25 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-purple-700">
                      <span>{q.unit_title}</span>
                      <span className="text-slate-500">{q.topic_name}</span>
                    </div>
                    <p className="text-sm font-medium text-[#140d29] leading-relaxed">
                      {idx + 1}. {q.question}
                    </p>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = chosen === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.quiz_id]: optIdx }))
                            }
                            className={`w-full text-left rounded-lg border px-3.5 py-2.5 text-xs transition ${
                              isPicked
                                ? "border-purple-400 bg-purple-600/30 text-purple-950"
                                : "border-purple-100 bg-purple-50/70 text-slate-700 hover:border-purple-400/50"
                            }`}
                          >
                            <span className="font-mono text-purple-700 mr-2">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={submitExam}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-6 py-2.5 text-sm font-medium text-white"
              >
                {submitting ? "Grading on Server..." : "Submit & Grade Exam"}
              </button>
            </div>
          </div>
        ) : result ? (
          <div className="space-y-6">
            {/* Score Summary */}
            <section className="rounded-2xl border border-purple-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">Mock Exam Result</p>
                  <h2 className="text-3xl font-extrabold tracking-tight text-[#140d29] mt-1">
                    {result.score} / {result.total_questions}{" "}
                    <span className="text-base font-normal text-slate-700">
                      ({Math.round(result.accuracy_pct)}%)
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Completed in {formatClock(result.duration_seconds)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setPhase("setup");
                      setResult(null);
                    }}
                    className="rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2 text-xs font-medium text-white"
                  >
                    Take Another Test
                  </button>
                </div>
              </div>

              {/* Unit-Wise Breakdown */}
              {result.unit_breakdown.length > 0 && (
                <div className="pt-3 border-t border-purple-100 space-y-2.5">
                  <p className="text-xs font-semibold text-purple-800">
                    Unit-Wise Accuracy (Weakest First)
                  </p>
                  <div className="grid md:grid-cols-2 gap-2.5">
                    {result.unit_breakdown.map((u) => {
                      const weak = u.accuracy_pct < 70;
                      return (
                        <div
                          key={u.unit_id}
                          className={`rounded-xl border p-3 space-y-1.5 ${
                            weak
                              ? "border-amber-500/40 bg-amber-50"
                              : "border-emerald-500/30 bg-emerald-950/20"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-800 font-medium truncate">
                              {u.unit_title}
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${
                                weak ? "text-amber-300" : "text-emerald-300"
                              }`}
                            >
                              {u.correct}/{u.total} ({Math.round(u.accuracy_pct)}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                weak ? "bg-amber-400" : "bg-emerald-400"
                              }`}
                              style={{ width: `${Math.min(100, Math.round(u.accuracy_pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Detailed Question Review */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-purple-800">
                Answer Key &amp; Explanations
              </h3>
              {result.review.map((item, idx) => (
                <div
                  key={item.quiz_id}
                  className="rounded-2xl border border-purple-100 bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500">{item.topic_name}</span>
                    <span
                      className={
                        item.is_correct ? "text-emerald-300 font-medium" : "text-red-300 font-medium"
                      }
                    >
                      {item.is_correct
                        ? "Correct ✓"
                        : item.selected_index === null
                          ? "Skipped"
                          : "Incorrect ✗"}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#140d29] leading-relaxed">
                    {idx + 1}. {item.question}
                  </p>
                  <div className="space-y-1.5">
                    {item.options.map((opt, optIdx) => {
                      let style = "border-purple-100 bg-purple-50/70 text-slate-500";
                      if (optIdx === item.correct_index) {
                        style = "border-emerald-500/60 bg-emerald-950/40 text-emerald-800";
                      } else if (optIdx === item.selected_index && !item.is_correct) {
                        style = "border-red-500/60 bg-red-950/40 text-red-700";
                      }
                      return (
                        <div
                          key={optIdx}
                          className={`rounded-lg border px-3 py-2 text-xs ${style}`}
                        >
                          <span className="font-mono mr-2">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          {opt}
                        </div>
                      );
                    })}
                  </div>
                  {item.explanation && (
                    <p className="text-[11px] text-purple-800/90 leading-relaxed pt-1">
                      <strong>Explanation:</strong> {item.explanation}
                    </p>
                  )}
                </div>
              ))}
            </section>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
