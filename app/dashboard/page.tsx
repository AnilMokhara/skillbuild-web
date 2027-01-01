"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, supabase } from "@/lib/api";
import AppShell from "@/components/AppShell";
import {
  MessageSquare,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  ArrowRight,
  Sparkles,
  Layers,
  CheckCircle2,
  Flame,
} from "lucide-react";

type QuickModule = {
  title: string;
  desc: string;
  href: string | null;
  icon: typeof MessageSquare;
  status: "Active" | "Coming Soon";
  cta: string;
};

const QUICK_MODULES: QuickModule[] = [
  {
    title: "Communication Skills",
    desc: "Live Speak voice calls, GD, Viva/Interview practice, and daily speaking drills.",
    href: "/communication",
    icon: MessageSquare,
    status: "Active",
    cta: "Start Speaking",
  },
  {
    title: "B.Tech Academics",
    desc: "Structured syllabus notes, active learning tutor, topic quizzes, and exam grader.",
    href: "/academics",
    icon: BookOpen,
    status: "Active",
    cta: "Open Subjects",
  },
  {
    title: "Timed Mock Tests",
    desc: "Simulate real exam conditions and track subject-wise attempt history.",
    href: "/mock-test",
    icon: ClipboardCheck,
    status: "Active",
    cta: "Take a Test",
  },
  {
    title: "GATE Preparation",
    desc: "GATE CS & DA subject study, PYQ engine (MCQ/MSQ/NAT), and error logs.",
    href: null,
    icon: GraduationCap,
    status: "Coming Soon",
    cta: "Coming Soon",
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("Student");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    subjects: 0,
    topics: 0,
    completed: 0,
  });

  useEffect(() => {
    let active = true;

    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.push("/");
        return;
      }

      const metaName =
        (session.user.user_metadata?.full_name as string | undefined) ||
        (session.user.user_metadata?.name as string | undefined) ||
        session.user.email?.split("@")[0] ||
        "Student";
      if (active) setDisplayName(metaName);

      try {
        const [catalogRes, progressRes] = await Promise.all([
          api("/catalog"),
          api("/progress").catch(() => null),
        ]);

        let subjectCount = 0;
        let topicCount = 0;
        let completedCount = 0;

        if (catalogRes.ok) {
          const cat = await catalogRes.json();
          subjectCount = Array.isArray(cat?.subjects) ? cat.subjects.length : 0;
          topicCount = Array.isArray(cat?.topics) ? cat.topics.length : 0;
        }

        if (progressRes && progressRes.ok) {
          const prog = await progressRes.json();
          const list = Array.isArray(prog)
            ? prog
            : Array.isArray(prog?.progress)
            ? prog.progress
            : [];
          completedCount = list.filter(
            (item: { completed?: boolean }) => Boolean(item?.completed)
          ).length;
        }

        if (active) {
          setStats({
            subjects: subjectCount,
            topics: topicCount,
            completed: completedCount,
          });
        }
      } catch {
        // Keep default stats if backend is waking up
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [router]);

  const firstName = displayName.trim().split(/\s+/)[0] || "Student";

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Welcome Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
            Welcome back, {firstName}
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700">
            <Flame className="h-3.5 w-3.5" />
            Daily Command Center
          </span>
        </header>

        {/* Continue Learning Hero Card */}
        <section className="rounded-2xl border border-purple-300/70 bg-gradient-to-br from-purple-700 via-purple-600 to-indigo-600 p-6 text-white shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-purple-100">
                <Sparkles className="h-3 w-3" />
                Recommended Today
              </div>
              <h2 className="text-xl font-bold tracking-tight">
                Communication Skills ? Spoken English Coach
              </h2>
              <p className="max-w-xl text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Practice 10 minutes of Live Speak, 60-second JAM, or Shadow Lab to build real interview fluency.
              </p>
            </div>
            <Link
              href="/communication"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-purple-700 shadow-sm transition hover:bg-purple-50"
            >
              Continue Practice
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* Compact Progress Strip */}
        <section className="grid grid-cols-3 gap-3">
          <div className="sb-card p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpen className="h-3.5 w-3.5 text-purple-600" />
              <span>Subjects</span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-[#140d29]">
              {loading ? "?" : stats.subjects}
            </p>
          </div>
          <div className="sb-card p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Layers className="h-3.5 w-3.5 text-purple-600" />
              <span>Topics</span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-[#140d29]">
              {loading ? "?" : stats.topics}
            </p>
          </div>
          <div className="sb-card p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span>Completed</span>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold text-[#140d29]">
              {loading ? "?" : stats.completed}
            </p>
          </div>
        </section>

        {/* Quick-Access Module Grid (2x2) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Quick Access
            </h2>
            <Link
              href="/learn"
              className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 hover:underline"
            >
              All Tracks <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {QUICK_MODULES.map((mod) => {
              const Icon = mod.icon;
              const isLive = Boolean(mod.href);
              const card = (
                <div
                  className={`sb-card flex h-full flex-col justify-between p-5 transition ${
                    isLive
                      ? "hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md"
                      : "opacity-80"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isLive
                            ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border border-purple-200 bg-purple-50 text-purple-700"
                        }`}
                      >
                        {mod.status}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#140d29]">
                      {mod.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {mod.desc}
                    </p>
                  </div>

                  {isLive && (
                    <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700">
                      {mod.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>
              );

              return mod.href ? (
                <Link key={mod.title} href={mod.href}>
                  {card}
                </Link>
              ) : (
                <div key={mod.title}>{card}</div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
