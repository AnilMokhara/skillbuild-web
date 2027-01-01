"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/api";
import AppShell from "@/components/AppShell";
import {
  MessageSquare,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  ArrowRight,
  Sparkles,
} from "lucide-react";

type QuickModule = {
  title: string;
  desc: string;
  href: string | null;
  icon: typeof MessageSquare;
  status: "Active" | "Coming Soon";
};

const QUICK_MODULES: QuickModule[] = [
  {
    title: "Communication Skills",
    desc: "Live Speak voice calls, GD, Viva/Interview practice, and daily speaking drills.",
    href: "/communication",
    icon: MessageSquare,
    status: "Active",
  },
  {
    title: "B.Tech Academics",
    desc: "Structured syllabus notes, active learning tutor, topic quizzes, and exam grader.",
    href: "/academics",
    icon: BookOpen,
    status: "Active",
  },
  {
    title: "Timed Mock Tests",
    desc: "Simulate real exam conditions and track subject-wise attempt history.",
    href: "/mock-test",
    icon: ClipboardCheck,
    status: "Active",
  },
  {
    title: "GATE Preparation",
    desc: "GATE CS & DA subject study, PYQ engine (MCQ/MSQ/NAT), and error logs.",
    href: null,
    icon: GraduationCap,
    status: "Coming Soon",
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("Student");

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
        <header>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
            Welcome back, {firstName}
          </h1>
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
                  className={`sb-card flex h-full flex-col p-5 transition ${
                    isLive
                      ? "cursor-pointer hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md"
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
                </div>
              );

              return mod.href ? (
                <Link key={mod.title} href={mod.href} className="block">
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
