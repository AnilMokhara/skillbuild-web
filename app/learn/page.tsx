"use client";

import Link from "next/link";
import AppShell from "@/components/AppShell";
import { BookOpen, Code2, Calculator, MessageSquare, GraduationCap, ArrowRight } from "lucide-react";

const LEARN_TRACKS = [
  {
    title: "Communication Skills",
    desc: "Spoken English, grammar, group discussions, and AI conversation practice.",
    href: "/communication",
    icon: MessageSquare,
    status: "Active",
  },
  {
    title: "B.Tech Academics",
    desc: "Structured syllabus notes, active learning tutor, practice quizzes, and exam grader.",
    href: "/academics",
    icon: BookOpen,
    status: "Active",
  },
  {
    title: "Coding & DSA",
    desc: "C, C++, Java, Python, SQL, and Data Structures with step-by-step hints and test cases.",
    href: null,
    icon: Code2,
    status: "Coming Soon",
  },
  {
    title: "Aptitude & Reasoning",
    desc: "Quantitative, logical, and verbal practice with adaptive difficulty and shortcuts.",
    href: null,
    icon: Calculator,
    status: "Coming Soon",
  },
  {
    title: "GATE Preparation (CS & DA)",
    desc: "Subject-wise syllabus, PYQ practice (MCQ/MSQ/NAT), formula sheets, and revision decks.",
    href: null,
    icon: GraduationCap,
    status: "Coming Soon",
  },
];

export default function LearnHubPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#140d29]">
            Learn
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Choose a learning track — academics, coding, aptitude, or communication.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {LEARN_TRACKS.map((track) => {
            const Icon = track.icon;
            const isLive = Boolean(track.href);
            const cardContent = (
              <div
                className={`sb-card flex h-full flex-col justify-between p-6 transition ${
                  isLive
                    ? "hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md"
                    : "opacity-80"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-purple-100 text-purple-700">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        isLive
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-purple-50 text-purple-700 border border-purple-200"
                      }`}
                    >
                      {track.status}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#140d29]">
                    {track.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {track.desc}
                  </p>
                </div>

                {isLive && (
                  <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700">
                    Open Workspace <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                )}
              </div>
            );

            return track.href ? (
              <Link key={track.title} href={track.href}>
                {cardContent}
              </Link>
            ) : (
              <div key={track.title}>{cardContent}</div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}