"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { supabase } from "@/lib/api";
import {
  CheckCircle2,
  Circle,
  Compass,
  FileText,
  FolderGit2,
  Mic,
} from "lucide-react";

type CareerModule = {
  title: string;
  desc: string;
  href: string | null;
  icon: typeof Mic;
  status: "Active" | "Coming Soon";
};

const CAREER_MODULES: CareerModule[] = [
  {
    title: "Interview & Viva Simulator",
    desc: "Technical, HR, and lab viva mock interviews with structured voice feedback.",
    href: "/career/interview",
    icon: Mic,
    status: "Active",
  },
  {
    title: "ATS Resume Builder",
    desc: "Single-column project descriptions, skills layout, and honest ATS-friendly reviews.",
    href: null,
    icon: FileText,
    status: "Coming Soon",
  },
  {
    title: "Career Roadmaps",
    desc: "Milestone paths for AI/ML, Full-Stack, Backend, Data Science, and GATE.",
    href: null,
    icon: Compass,
    status: "Coming Soon",
  },
  {
    title: "Project Mentor",
    desc: "Architecture guidance, GitHub README polish, and debugging support.",
    href: null,
    icon: FolderGit2,
    status: "Coming Soon",
  },
];

const READINESS_ITEMS = [
  {
    id: "resume",
    label: "Single-page ATS-friendly resume ready",
    hint: "Clean layout, quantified project impact, no clutter",
  },
  {
    id: "github",
    label: "GitHub profile with 2?3 pinned projects",
    hint: "Live demos, clear READMEs, and clean commit history",
  },
  {
    id: "linkedin",
    label: "LinkedIn profile updated for internships",
    hint: "Headline, skills, certifications, and project links",
  },
  {
    id: "dsa",
    label: "Core DSA & problem-solving routine active",
    hint: "Arrays, trees, graphs, DP, and complexity analysis",
  },
  {
    id: "interview",
    label: "Completed at least 1 mock technical or HR interview",
    hint: "Practice speaking clearly under timed conditions",
  },
];

export default function CareerHubPage() {
  const [storageKey, setStorageKey] = useState("skillbuild_career_checklist_guest");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;

    async function load() {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user?.id || "guest";
      const key = `skillbuild_career_checklist_${uid}`;
      if (!active) return;
      setStorageKey(key);
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setCheckedIds(parsed);
        }
      } catch {}
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  function toggleItem(id: string) {
    setCheckedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  const completedCount = checkedIds.length;
  const pct = Math.round((completedCount / READINESS_ITEMS.length) * 100);

  return (
    <AppShell>
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
            Career
          </h1>
        </header>

        {/* Career Modules Grid */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CAREER_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isLive = Boolean(mod.href);
            const card = (
              <div
                className={`sb-card flex h-full flex-col p-5 space-y-3 transition ${
                  isLive
                    ? "cursor-pointer hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md"
                    : "opacity-80"
                }`}
              >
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
                <h2 className="text-base font-bold text-[#140d29]">{mod.title}</h2>
                <p className="text-xs leading-relaxed text-slate-600">{mod.desc}</p>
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
        </section>

        {/* Placement Readiness Checklist */}
        <section className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Placement Readiness
            </h2>
            <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700">
              {completedCount} / {READINESS_ITEMS.length} ({pct}%)
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-purple-100">
            <div
              className="h-full rounded-full bg-purple-600 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="space-y-2">
            {READINESS_ITEMS.map((item) => {
              const checked = checkedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition ${
                    checked
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-purple-100 bg-white hover:border-purple-300 hover:bg-purple-50/30"
                  }`}
                >
                  {checked ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p
                      className={`text-xs sm:text-sm font-semibold ${
                        checked ? "text-slate-500 line-through" : "text-[#140d29]"
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="text-[11px] text-slate-500">{item.hint}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
