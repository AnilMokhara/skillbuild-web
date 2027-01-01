"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, supabase } from "@/lib/api";
import TutorTab from "@/components/TutorTab";
import ExamGraderTab from "@/components/ExamGraderTab";
import AppShell from "@/components/AppShell";
import {
  BookOpen,
  FlaskConical,
  Lightbulb,
  Layers,
  CheckCircle2,
  RotateCcw,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

type Row = Record<string, any>;

type CatalogData = {
  semester?: number;
  total_semester_subjects?: number;
  hidden_count?: number;
  subjects: Row[];
  units: Row[];
  topics: Row[];
};

type SubjectPrefItem = {
  id: string;
  code?: string;
  name?: string;
  title?: string;
  category?: string;
  selected: boolean;
};

type SelectedTopic = {
  topic: Row;
  unit: Row;
  subject: Row;
};

type TopicNote = {
  definition: string;
  key_points: string[];
  worked_example?: string | null;
  exam_priority?: string;
};

type TopicQuiz = {
  id: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation?: string | null;
};

type TopicContent = {
  notes: TopicNote | null;
  quizzes: TopicQuiz[];
};

type ProgressRecord = {
  topic_id: string;
  completed: boolean;
  quiz_score?: number | null;
  quiz_total?: number | null;
};

function isWeakTopic(prog?: ProgressRecord): boolean {
  if (!prog || !prog.quiz_total || prog.quiz_total <= 0) return false;
  return (prog.quiz_score ?? 0) / prog.quiz_total < 0.7;
}

function categoryBadgeStyle(category?: string): string {
  const c = (category || "Theory").toLowerCase();
  if (c === "lab") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (c === "skill") return "border-sky-200 bg-sky-50 text-sky-700";
  if (c === "course") return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-purple-200 bg-purple-50 text-purple-700";
}

function getSubjectIcon(subj: {
  name?: string;
  title?: string;
  category?: string;
}) {
  const text = `${subj.name ?? subj.title ?? ""} ${subj.category ?? ""}`.toLowerCase();
  if (text.includes("lab")) return FlaskConical;
  if (
    text.includes("full stack") ||
    text.includes("design thinking") ||
    text.includes("skill") ||
    text.includes("innovation")
  ) {
    return Lightbulb;
  }
  return BookOpen;
}

export default function AcademicsPage() {
  const router = useRouter();
  const [data, setData] = useState<CatalogData | null>(null);
  const [error, setError] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [displayName, setDisplayName] = useState<string>("");
  const [isNewUser, setIsNewUser] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<SelectedTopic | null>(null);
  const [activeTab, setActiveTab] = useState<"notes" | "quiz" | "tutor" | "exam">("notes");

  const [content, setContent] = useState<TopicContent | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState("");
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const [progressMap, setProgressMap] = useState<Record<string, ProgressRecord>>({});
  const [savingProgress, setSavingProgress] = useState(false);
  const [progressMessage, setProgressMessage] = useState("");

  // Manage Subjects Modal state
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [subjectPrefs, setSubjectPrefs] = useState<SubjectPrefItem[]>([]);
  const [loadingPrefs, setLoadingPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState("");

  const loadCatalog = useCallback(async () => {
    const catalogRes = await api("/catalog");
    if (!catalogRes.ok) {
      setError(`Error ${catalogRes.status}: ${await catalogRes.text()}`);
      return;
    }
    const json: CatalogData = await catalogRes.json();
    setData(json);
    setSelectedSubjectId((prev) => {
      if (
        prev &&
        json.subjects.some((s, idx) => String(s.id ?? s.code ?? idx) === prev)
      ) {
        return prev;
      }
      return json.subjects.length > 0
        ? String(json.subjects[0].id ?? json.subjects[0].code ?? "0")
        : null;
    });
  }, []);

  useEffect(() => {
    async function load() {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push("/");
        return;
      }

      const metaName =
        (sessionData.session.user.user_metadata?.username as string | undefined) ||
        (sessionData.session.user.user_metadata?.full_name as string | undefined) ||
        (sessionData.session.user.user_metadata?.name as string | undefined) ||
        "";
      if (metaName) setDisplayName(metaName.split(" ")[0]);

      const createdMs = sessionData.session.user.created_at
        ? new Date(sessionData.session.user.created_at).getTime()
        : 0;
      const lastSignInMs = sessionData.session.user.last_sign_in_at
        ? new Date(sessionData.session.user.last_sign_in_at).getTime()
        : createdMs;
      setIsNewUser(createdMs > 0 && Math.abs(lastSignInMs - createdMs) < 5 * 60 * 1000);

      const [progressRes, profileRes] = await Promise.all([
        api("/me/progress"),
        api("/me/profile"),
        loadCatalog(),
      ]);

      if (profileRes.ok) {
        const profJson = await profileRes.json();
        const role = profJson?.profile?.role;
        setIsAdmin(role === "admin" || role === "reviewer");
        const profName = profJson?.profile?.username;
        if (profName) setDisplayName(String(profName).split(" ")[0]);
      }

      if (progressRes.ok) {
        const pJson: { progress: ProgressRecord[] } = await progressRes.json();
        const nextMap: Record<string, ProgressRecord> = {};
        for (const row of pJson.progress ?? []) {
          nextMap[String(row.topic_id)] = row;
        }
        setProgressMap(nextMap);
      }
    }
    load();
  }, [router, loadCatalog]);

  async function openManageSubjects() {
    setShowSubjectModal(true);
    setLoadingPrefs(true);
    setPrefsError("");
    try {
      const res = await api("/me/subjects");
      if (!res.ok) {
        setPrefsError(`Failed to load subjects (${res.status}): ${await res.text()}`);
        return;
      }
      const json = await res.json();
      setSubjectPrefs(json.subjects ?? []);
    } catch (e) {
      setPrefsError(e instanceof Error ? e.message : "Failed to load subjects");
    } finally {
      setLoadingPrefs(false);
    }
  }

  function toggleSubjectPref(subjectId: string) {
    setSubjectPrefs((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, selected: !s.selected } : s))
    );
  }

  async function saveSubjectPrefs() {
    const selectedIds = subjectPrefs.filter((s) => s.selected).map((s) => s.id);
    if (selectedIds.length === 0) {
      setPrefsError("Please keep at least one subject selected.");
      return;
    }

    setSavingPrefs(true);
    setPrefsError("");
    try {
      const res = await api("/me/subjects", {
        method: "PUT",
        body: JSON.stringify({ selected_subject_ids: selectedIds }),
      });
      if (!res.ok) {
        let detail = `Failed to save (${res.status})`;
        try {
          const body = await res.json();
          if (body?.detail) detail = String(body.detail);
        } catch {
          detail = await res.text();
        }
        setPrefsError(detail);
        return;
      }
      await loadCatalog();
      setShowSubjectModal(false);
    } catch (e) {
      setPrefsError(e instanceof Error ? e.message : "Failed to save subject preferences");
    } finally {
      setSavingPrefs(false);
    }
  }

  async function openTopic(item: SelectedTopic) {
    setSelectedTopic(item);
    setActiveTab("notes");
    setContent(null);
    setContentError("");
    setProgressMessage("");
    setAnswers({});
    setContentLoading(true);

    try {
      const res = await api(`/topics/${item.topic.id}/content`);
      if (!res.ok) {
        setContentError(`Error ${res.status}: ${await res.text()}`);
      } else {
        setContent(await res.json());
      }
    } catch (err) {
      setContentError(err instanceof Error ? err.message : "Failed to load topic content");
    } finally {
      setContentLoading(false);
    }
  }

  async function saveTopicProgress(
    topicId: string,
    nextCompleted: boolean,
    customMessage?: string
  ) {
    setSavingProgress(true);
    setProgressMessage("");

    const quizzes = content?.quizzes ?? [];
    const existing = progressMap[topicId];
    const hasQuizAnswers = quizzes.length > 0 && Object.keys(answers).length > 0;
    const quizTotal = hasQuizAnswers ? quizzes.length : existing?.quiz_total ?? null;
    const quizScore = hasQuizAnswers
      ? quizzes.filter((q) => answers[q.id] === q.correct_index).length
      : existing?.quiz_score ?? null;

    try {
      const res = await api("/me/progress", {
        method: "PUT",
        body: JSON.stringify({
          topic_id: topicId,
          completed: nextCompleted,
          quiz_score: quizScore,
          quiz_total: quizTotal,
        }),
      });
      if (!res.ok) {
        setProgressMessage(`Error ${res.status}: ${await res.text()}`);
        return;
      }

      const nextRow: ProgressRecord = {
        topic_id: topicId,
        completed: nextCompleted,
        quiz_score: quizScore,
        quiz_total: quizTotal,
      };
      setProgressMap((prev) => ({ ...prev, [topicId]: nextRow }));
      setProgressMessage(
        customMessage ??
          (nextCompleted ? "Marked as completed." : "Marked as incomplete.")
      );
    } catch (err) {
      setProgressMessage(err instanceof Error ? err.message : "Failed to save progress");
    } finally {
      setSavingProgress(false);
    }
  }

  function getUnitsForSubject(subj: Row): Row[] {
    if (!data) return [];
    const key = subj.id ?? subj.code;
    return data.units
      .filter(
        (u) =>
          (u.subject_id !== undefined && u.subject_id === key) ||
          (u.subject_code !== undefined && u.subject_code === subj.code)
      )
      .sort(
        (a, b) =>
          Number(a.number ?? a.unit_number ?? 99) -
          Number(b.number ?? b.unit_number ?? 99)
      );
  }

  function getTopicsForUnit(unit: Row): Row[] {
    if (!data) return [];
    const key = unit.id;
    return data.topics.filter(
      (t) => t.unit_id !== undefined && t.unit_id === key
    );
  }

  function getSubjectProgress(subj: Row): { done: number; total: number } {
    const uList = getUnitsForSubject(subj);
    let done = 0;
    let total = 0;
    for (const u of uList) {
      const tList = getTopicsForUnit(u);
      total += tList.length;
      for (const t of tList) {
        if (progressMap[String(t.id)]?.completed) done += 1;
      }
    }
    return { done, total };
  }

  const activeSubject = data?.subjects.find(
    (s, idx) => String(s.id ?? s.code ?? idx) === selectedSubjectId
  );
  const activeUnits = activeSubject ? getUnitsForSubject(activeSubject) : [];

  const completedCount = data
    ? data.topics.filter((t) => progressMap[String(t.id)]?.completed).length
    : 0;

  const weakTopics: SelectedTopic[] = [];
  if (data) {
    const unitById: Record<string, Row> = {};
    for (const u of data.units) unitById[String(u.id)] = u;
    const subjById: Record<string, Row> = {};
    for (const s of data.subjects) subjById[String(s.id)] = s;

    for (const topic of data.topics) {
      const prog = progressMap[String(topic.id)];
      if (isWeakTopic(prog)) {
        const unit = unitById[String(topic.unit_id)];
        const subject = unit ? subjById[String(unit.subject_id)] : undefined;
        if (unit && subject) {
          weakTopics.push({ topic, unit, subject });
        }
      }
    }
  }

  const selectedProgress = selectedTopic
    ? progressMap[String(selectedTopic.topic.id)]
    : undefined;
  const isSelectedCompleted = Boolean(selectedProgress?.completed);
  const answeredInDrawer = Object.keys(answers).length;
  const totalSemSubjects = data?.total_semester_subjects ?? data?.subjects.length ?? 0;

  return (
    <AppShell isAdmin={isAdmin}>
      <div className="space-y-7">
        {/* Welcome Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#140d29] sm:text-4xl">
            {displayName ? `${isNewUser ? "Welcome" : "Welcome back"}, ${displayName}!` : isNewUser ? "Welcome!" : "Welcome back!"}{" "}
            <span aria-hidden="true">👋</span>
          </h1>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 break-words">
            {error}
          </div>
        )}

        {!data && !error && (
          <p className="text-sm text-slate-500">Loading your workspace...</p>
        )}

        {data && (
          <div className="space-y-6">
            {/* 3 KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {/* My Subjects */}
              <div className="sb-card flex items-center gap-4 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-700">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">My Subjects</p>
                  <p className="text-2xl font-extrabold text-[#140d29]">
                    {data.subjects.length}
                    {totalSemSubjects > data.subjects.length && (
                      <span className="ml-1 text-xs font-normal text-slate-400">
                        / {totalSemSubjects}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Topics */}
              <div className="sb-card flex items-center gap-4 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Topics</p>
                  <p className="text-2xl font-extrabold text-[#140d29]">
                    {data.topics.length}
                  </p>
                </div>
              </div>

              {/* Completed */}
              <div className="sb-card flex items-center gap-4 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Completed</p>
                  <p className="text-2xl font-extrabold text-[#140d29]">
                    {completedCount} / {data.topics.length}
                  </p>
                </div>
              </div>
            </div>

            {/* Needs Revision Banner */}
            {weakTopics.length > 0 && (
              <div className="rounded-3xl border border-purple-300/80 bg-gradient-to-r from-purple-50 via-white to-violet-50 p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/25">
                      <RotateCcw className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#140d29]">
                        Needs Revision
                      </p>
                      <p className="text-xs text-slate-600">
                        {weakTopics.length}{" "}
                        {weakTopics.length === 1 ? "topic is" : "topics are"}{" "}
                        below 70% quiz accuracy. Revise them to strengthen your
                        concepts.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => router.push("/mock-test")}
                    className="sb-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs"
                  >
                    Practice Mock Test <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {weakTopics.map((item) => {
                    const p = progressMap[String(item.topic.id)];
                    return (
                      <button
                        key={item.topic.id}
                        onClick={() => openTopic(item)}
                        className="rounded-full border border-purple-200 bg-white px-3.5 py-1.5 text-xs font-medium text-purple-900 shadow-xs transition hover:border-purple-400 hover:bg-purple-50"
                      >
                        {item.topic.title ?? item.topic.name}{" "}
                        <span className="ml-1 font-mono text-purple-600">
                          ({p?.quiz_score ?? 0}/{p?.quiz_total ?? 0})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Your Subjects Section */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#140d29]">
                  Your Subjects
                </h2>
                <button
                  onClick={openManageSubjects}
                  className="sb-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  Manage Subjects <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.subjects.map((subj, idx) => {
                  const sid = String(subj.id ?? subj.code ?? idx);
                  const isSelected = sid === selectedSubjectId;
                  const sp = getSubjectProgress(subj);
                  const pct =
                    sp.total > 0 ? Math.round((sp.done / sp.total) * 100) : 0;
                  const Icon = getSubjectIcon(subj);

                  return (
                    <button
                      key={sid}
                      onClick={() => setSelectedSubjectId(sid)}
                      className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? "border-purple-500 bg-purple-50/70 shadow-md shadow-purple-500/15"
                          : "border-purple-100 bg-white/95 shadow-sm hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-700">
                          <Icon className="h-5 w-5" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold leading-snug text-[#140d29]">
                              {subj.name ?? subj.title ?? subj.code}
                            </p>
                            <span className="shrink-0 text-xs font-semibold text-slate-500">
                              {sp.done} / {sp.total}
                            </span>
                          </div>

                          <div className="mt-3 flex items-center gap-2.5">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-purple-100">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-purple-600 to-violet-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-50 text-purple-600 transition group-hover:bg-purple-600 group-hover:text-white">
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Subject Units & Topics */}
            {activeSubject && (
              <div className="sb-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#140d29]">
                    {activeSubject.name ?? activeSubject.title} · Units
                  </h2>
                  <button
                    onClick={() => router.push("/mock-test")}
                    className="sb-btn-secondary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
                  >
                    Take Subject Mock Test <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {activeUnits.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No matching units found for this subject yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeUnits.map((unit, uIdx) => {
                      const topics = getTopicsForUnit(unit);
                      const unitNo = unit.number ?? unit.unit_number;
                      return (
                        <div
                          key={unit.id ?? uIdx}
                          className="rounded-2xl border border-purple-100 bg-purple-50/50 p-4 space-y-2.5"
                        >
                          <p className="text-sm font-bold text-[#140d29]">
                            {unitNo ? `Unit ${unitNo}: ` : ""}
                            {unit.title ?? unit.name ?? JSON.stringify(unit)}
                          </p>
                          {topics.length > 0 && (
                            <ul className="space-y-2">
                              {topics.map((topic, tIdx) => {
                                const prog = progressMap[String(topic.id)];
                                const done = Boolean(prog?.completed);
                                const weak = isWeakTopic(prog);
                                return (
                                  <li key={topic.id ?? tIdx}>
                                    <button
                                      onClick={() =>
                                        openTopic({
                                          topic,
                                          unit,
                                          subject: activeSubject,
                                        })
                                      }
                                      className="w-full flex items-center justify-between rounded-xl border border-purple-100 bg-white px-4 py-2.5 text-left text-xs font-medium text-slate-800 shadow-2xs transition hover:border-purple-400 hover:bg-purple-50/40"
                                    >
                                      <span className="pr-3">
                                        {topic.title ?? topic.name ?? JSON.stringify(topic)}
                                      </span>
                                      <span className="flex items-center gap-2 shrink-0">
                                        {weak && (
                                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700">
                                            Needs Revision
                                          </span>
                                        )}
                                        {prog?.quiz_total ? (
                                          <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[10px] font-semibold text-purple-700">
                                            {prog.quiz_score ?? 0}/{prog.quiz_total}
                                          </span>
                                        ) : null}
                                        {done && (
                                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                            Done ✓
                                          </span>
                                        )}
                                        <span className="font-semibold text-purple-700">
                                          Study →
                                        </span>
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manage Subjects Modal */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-3xl border border-purple-100 bg-white p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#140d29]">
                  Manage Subjects
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Uncheck subjects you don&apos;t need right now. You can re-enable them anytime.
                </p>
              </div>
              <button
                onClick={() => setShowSubjectModal(false)}
                className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            {!loadingPrefs && subjectPrefs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSubjectPrefs((prev) =>
                      prev.map((s) => ({ ...s, selected: true }))
                    )
                  }
                  className="sb-btn-secondary px-3 py-1 text-[11px]"
                >
                  Select All ({subjectPrefs.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSubjectPrefs((prev) =>
                      prev.map((s) => ({
                        ...s,
                        selected: (s.category || "Theory").toLowerCase() === "theory",
                      }))
                    )
                  }
                  className="sb-btn-secondary px-3 py-1 text-[11px]"
                >
                  Theory Subjects Only
                </button>
              </div>
            )}

            {prefsError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {prefsError}
              </div>
            )}

            <div className="overflow-y-auto space-y-2 pr-1">
              {loadingPrefs ? (
                <p className="text-xs text-slate-500 py-4">Loading subjects...</p>
              ) : (
                subjectPrefs.map((subj) => (
                  <label
                    key={subj.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 cursor-pointer transition ${
                      subj.selected
                        ? "border-purple-400 bg-purple-50/70"
                        : "border-slate-200 bg-slate-50/60 opacity-75"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={subj.selected}
                        onChange={() => toggleSubjectPref(subj.id)}
                        className="accent-purple-600 h-4 w-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#140d29] truncate">
                          {subj.name ?? subj.title ?? subj.code}
                        </p>
                        {subj.code && (
                          <p className="text-[11px] font-mono text-purple-700">
                            {subj.code}
                          </p>
                        )}
                      </div>
                    </div>
                    {subj.category && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold shrink-0 ${categoryBadgeStyle(
                          subj.category
                        )}`}
                      >
                        {subj.category}
                      </span>
                    )}
                  </label>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-purple-100 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500">
                {subjectPrefs.filter((s) => s.selected).length} selected
              </span>
              <button
                disabled={savingPrefs || loadingPrefs}
                onClick={saveSubjectPrefs}
                className="sb-btn-primary px-5 py-2 text-xs disabled:opacity-50"
              >
                {savingPrefs ? "Saving..." : "Save Subjects"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Topic Study View */}
      {selectedTopic && (
        <div className="fixed inset-0 z-50 bg-gradient-to-br from-[#f4f0ff] via-[#faf8ff] to-[#ede7ff] overflow-y-auto">
          <div className="w-full min-h-full p-5 md:p-8 flex flex-col justify-between">
            <div className="w-full max-w-5xl mx-auto space-y-5">
              <div className="flex items-start gap-3">
                <button
                  onClick={() => setSelectedTopic(null)}
                  aria-label="Back to dashboard"
                  className="mt-0.5 inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-purple-800 shadow-xs hover:bg-purple-50 transition shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-purple-700">
                    {selectedTopic.subject.name ?? selectedTopic.subject.title}
                    {selectedTopic.subject.code ? ` (${selectedTopic.subject.code})` : ""}
                  </p>
                  <h3 className="text-xl font-extrabold text-[#140d29] mt-0.5">
                    {selectedTopic.topic.title ?? selectedTopic.topic.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedTopic.unit.number ?? selectedTopic.unit.unit_number
                      ? `Unit ${selectedTopic.unit.number ?? selectedTopic.unit.unit_number}: `
                      : ""}
                    {selectedTopic.unit.title ?? selectedTopic.unit.name}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-b border-purple-200/80 pb-3">
                <button
                  onClick={() => setActiveTab("notes")}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeTab === "notes"
                      ? "bg-gradient-to-r from-[#5b21b6] to-[#9333ea] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-purple-100 hover:bg-purple-50"
                  }`}
                >
                  Study Notes
                </button>
                <button
                  onClick={() => setActiveTab("quiz")}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeTab === "quiz"
                      ? "bg-gradient-to-r from-[#5b21b6] to-[#9333ea] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-purple-100 hover:bg-purple-50"
                  }`}
                >
                  Practice Quiz
                  {content?.quizzes.length ? ` (${content.quizzes.length})` : ""}
                </button>
                <button
                  onClick={() => setActiveTab("tutor")}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeTab === "tutor"
                      ? "bg-gradient-to-r from-[#5b21b6] to-[#9333ea] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-purple-100 hover:bg-purple-50"
                  }`}
                >
                  Ask AI Tutor
                </button>
                <button
                  onClick={() => setActiveTab("exam")}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeTab === "exam"
                      ? "bg-gradient-to-r from-[#5b21b6] to-[#9333ea] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-purple-100 hover:bg-purple-50"
                  }`}
                >
                  Exam Grader
                </button>
              </div>

              {(activeTab === "notes" || activeTab === "quiz") && contentLoading && (
                <p className="text-xs text-slate-500">Loading topic content...</p>
              )}

              {(activeTab === "notes" || activeTab === "quiz") && contentError && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 break-words">
                  {contentError}
                </div>
              )}

              {!contentLoading && !contentError && activeTab === "notes" && (
                content?.notes ? (
                  <div className="space-y-4">
                    <div className="sb-card p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase tracking-wider text-purple-700">
                          Definition
                        </p>
                        {content.notes.exam_priority && (
                          <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[10px] font-semibold text-purple-700">
                            {content.notes.exam_priority} Priority
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {content.notes.definition}
                      </p>
                    </div>

                    {Array.isArray(content.notes.key_points) &&
                      content.notes.key_points.length > 0 && (
                        <div className="sb-card p-5 space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wider text-purple-700">
                            Key Points
                          </p>
                          <ul className="space-y-1.5 list-disc pl-5 text-sm text-slate-700">
                            {content.notes.key_points.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {content.notes.worked_example && (
                      <div className="sb-card p-5 space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-purple-700">
                          Worked Example
                        </p>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                          {content.notes.worked_example}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="sb-card p-5 text-xs text-slate-600 space-y-1.5">
                    <p>No pre-seeded study notes approved for this topic yet.</p>
                    <p className="text-purple-700">
                      You can still use <strong>Ask AI Tutor</strong>, <strong>Use My Files</strong>, and{" "}
                      <strong>Exam Grader</strong> for this topic right now.
                    </p>
                  </div>
                )
              )}

              {!contentLoading && !contentError && activeTab === "quiz" && (
                content?.quizzes && content.quizzes.length > 0 ? (
                  <div className="space-y-4">
                    {content.quizzes.map((q, qIdx) => {
                      const chosen = answers[q.id];
                      const isAnswered = chosen !== undefined;
                      const isCorrect = chosen === q.correct_index;

                      return (
                        <div
                          key={q.id}
                          className="sb-card p-5 space-y-3"
                        >
                          <p className="text-sm font-semibold text-[#140d29] leading-relaxed">
                            {qIdx + 1}. {q.question}
                          </p>
                          <div className="space-y-2">
                            {q.options.map((opt, optIdx) => {
                              let style =
                                "border-purple-100 bg-purple-50/40 text-slate-800 hover:border-purple-400 hover:bg-purple-50";
                              if (isAnswered) {
                                if (optIdx === q.correct_index) {
                                  style =
                                    "border-emerald-400 bg-emerald-50 text-emerald-800 font-semibold";
                                } else if (optIdx === chosen) {
                                  style =
                                    "border-red-400 bg-red-50 text-red-700 font-semibold";
                                }
                              }
                              return (
                                <button
                                  key={optIdx}
                                  disabled={isAnswered}
                                  onClick={() =>
                                    setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                  }
                                  className={`w-full text-left rounded-xl border px-4 py-2.5 text-xs transition ${style}`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {isAnswered && (
                            <p
                              className={`text-xs leading-relaxed font-medium ${
                                isCorrect ? "text-emerald-700" : "text-red-600"
                              }`}
                            >
                              {isCorrect ? "Correct! " : "Not quite. "}
                              {q.explanation ?? ""}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {answeredInDrawer > 0 && (
                      <button
                        disabled={savingProgress}
                        onClick={() =>
                          saveTopicProgress(
                            String(selectedTopic.topic.id),
                            isSelectedCompleted,
                            "Quiz score saved."
                          )
                        }
                        className="sb-btn-secondary w-full py-2.5 text-xs disabled:opacity-50"
                      >
                        {savingProgress ? "Saving Score..." : "Save Quiz Score"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="sb-card p-5 text-xs text-slate-600">
                    No approved quiz questions available for this topic yet.
                  </div>
                )
              )}

              {activeTab === "tutor" && (
                <TutorTab
                  topicId={String(selectedTopic.topic.id)}
                  topicName={String(selectedTopic.topic.title ?? selectedTopic.topic.name)}
                />
              )}

              {activeTab === "exam" && (
                <ExamGraderTab
                  topicId={String(selectedTopic.topic.id)}
                  topicName={String(selectedTopic.topic.title ?? selectedTopic.topic.name)}
                />
              )}
            </div>

            <div className="w-full max-w-5xl mx-auto pt-4 border-t border-purple-200/80 mt-6 space-y-2">
              <button
                disabled={savingProgress}
                onClick={() =>
                  saveTopicProgress(
                    String(selectedTopic.topic.id),
                    !isSelectedCompleted
                  )
                }
                className={`w-full rounded-full px-4 py-3 text-sm font-semibold transition disabled:opacity-50 ${
                  isSelectedCompleted
                    ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "sb-btn-primary"
                }`}
              >
                {savingProgress
                  ? "Saving..."
                  : isSelectedCompleted
                    ? "Completed ✓ (Click to Undo)"
                    : "Mark as Completed"}
              </button>
              {progressMessage && (
                <p className="text-xs text-center font-medium text-emerald-700">
                  {progressMessage}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}