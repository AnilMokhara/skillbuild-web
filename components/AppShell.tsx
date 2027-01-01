"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  BookOpen,
  ClipboardCheck,
  Briefcase,
  FolderOpen,
  Settings,
  ShieldCheck,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  X,
} from "lucide-react";
import { supabase } from "@/lib/api";
import SiteNoticeBanner from "@/components/SiteNoticeBanner";

interface AppShellProps {
  children: React.ReactNode;
  isAdmin?: boolean;
  focusMode?: boolean;
  fullBleed?: boolean;
}

const CORE_NAV = [
  { label: "Home", href: "/dashboard", icon: Home },
  { label: "Learn", href: "/learn", icon: BookOpen },
  { label: "Exams", href: "/mock-test", icon: ClipboardCheck },
  { label: "Career", href: "/career", icon: Briefcase },
  { label: "Library", href: "/files", icon: FolderOpen },
];

function BrandLogo({ compact = false }: { compact?: boolean }) {
  const gradId = useId();
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <svg className="h-8 w-8 shrink-0" viewBox="0 0 64 64" fill="none">
        <path d="M32 10L6 23L32 36L58 23L32 10Z" fill={`url(#${gradId})`} />
        <path
          d="M16 31V43C16 47 23 51 32 51C41 51 48 47 48 43V31L32 39L16 31Z"
          fill="#5B21B6"
        />
        <path
          d="M52 26V44"
          stroke="#7C3AED"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="52" cy="46" r="3.5" fill="#7C3AED" />
        <defs>
          <linearGradient
            id={gradId}
            x1="6"
            y1="10"
            x2="58"
            y2="36"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#9333EA" />
            <stop offset="1" stopColor="#4C1D95" />
          </linearGradient>
        </defs>
      </svg>
      {!compact && (
        <span className="text-xl font-extrabold tracking-tight text-[#140d29]">
          Skill<span className="text-[#6d28d9]">Build</span>
        </span>
      )}
    </Link>
  );
}

export default function AppShell({
  children,
  isAdmin = false,
  focusMode = false,
  fullBleed = false,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      try { window.localStorage.removeItem("skillbuild_user_gemini_key"); } catch {}
      await supabase.auth.signOut({ scope: "local" });
    } catch {}
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith("sb-")) localStorage.removeItem(k);
      }
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith("sb-")) sessionStorage.removeItem(k);
      }
    } catch {}
    window.location.replace("/");
  }

  function isActive(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname === href || pathname?.startsWith(`${href}/`);
  }
  if (signingOut) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#f4f0ff] via-[#faf8ff] to-[#ede7ff] px-4">
        <div className="w-full max-w-sm rounded-3xl border border-purple-100 bg-white p-8 text-center shadow-lg">
          <p className="text-sm font-semibold text-purple-800">Signing out...</p>
        </div>
      </div>
    );
  }

  if (focusMode) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f4f0ff] via-[#faf8ff] to-[#ede7ff] text-[#140d29]">
        <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8">
          <SiteNoticeBanner />
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen w-full max-w-[100vw] overflow-x-clip bg-gradient-to-br from-[#f4f0ff] via-[#faf8ff] to-[#ede7ff] text-[#140d29]">
      {/* Subtle Decorative Corner Waves */}
      <svg
        className="pointer-events-none fixed right-0 top-0 h-44 w-72 opacity-60"
        viewBox="0 0 300 180"
        fill="none"
      >
        <path d="M300 0H40C95 85 185 135 300 155V0Z" fill="#DDD6FE" />
      </svg>
      <svg
        className="pointer-events-none fixed bottom-0 right-0 h-36 w-80 opacity-50"
        viewBox="0 0 320 150"
        fill="none"
      >
        <path d="M320 35C220 70 150 115 60 150H320V35Z" fill="#C4B5FD" />
      </svg>

      {/* Desktop Left Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-purple-100/90 bg-white/95 py-6 shadow-sm backdrop-blur transition-all duration-200 lg:flex ${
          collapsed ? "w-20 px-3" : "w-60 px-4"
        }`}
      >
        <div>
          <div
            className={`mb-7 flex items-center ${
              collapsed ? "justify-center" : "justify-between px-2"
            }`}
          >
            <BrandLogo compact={collapsed} />
            {!collapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                title="Collapse sidebar"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-purple-50 hover:text-purple-700"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              className="mx-auto mb-5 flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-purple-50 hover:text-purple-700"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {/* 5 Core Workspaces */}
          <nav className="space-y-1.5">
            {CORE_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center rounded-full py-3 text-sm font-semibold transition ${
                    collapsed ? "justify-center px-0" : "gap-3 px-4"
                  } ${
                    active
                      ? "bg-gradient-to-r from-[#5b21b6] via-[#7c3aed] to-[#9333ea] text-white shadow-md shadow-purple-600/30"
                      : "text-slate-600 hover:bg-purple-50 hover:text-purple-800"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Links */}
        <div className="space-y-1 border-t border-purple-100 pt-4">
          <Link
            href="/settings"
            title={collapsed ? "Settings" : undefined}
            className={`flex items-center rounded-full py-2.5 text-sm font-medium transition ${
              collapsed ? "justify-center px-0" : "gap-3 px-4"
            } ${
              isActive("/settings")
                ? "bg-purple-100 text-purple-900 font-semibold"
                : "text-slate-600 hover:bg-purple-50 hover:text-purple-800"
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Settings</span>}
          </Link>

          {isAdmin && (
            <Link
              href="/admin"
              title={collapsed ? "Admin" : undefined}
              className={`flex items-center rounded-full py-2.5 text-sm font-medium transition ${
                collapsed ? "justify-center px-0" : "gap-3 px-4"
              } ${
                isActive("/admin")
                  ? "bg-purple-100 text-purple-900 font-semibold"
                  : "text-slate-600 hover:bg-purple-50 hover:text-purple-800"
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Admin</span>}
            </Link>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            title={collapsed ? "Sign Out" : undefined}
            className={`flex w-full items-center rounded-full py-2.5 text-sm font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600 ${
              collapsed ? "justify-center px-0" : "gap-3 px-4"
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Global Top Bar (Both Phone & Laptop) */}
        <header className={`sticky top-0 z-30 items-center justify-between border-b border-purple-100/80 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-8 ${fullBleed ? "hidden lg:flex" : "flex"}`}>
          <div className="lg:hidden">
            <BrandLogo />
          </div>
          <div className="hidden lg:block">
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-700/80">
              Personal Study AI
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Mobile Profile / Account Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Account and settings"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-purple-200 bg-white text-purple-700 shadow-2xs transition hover:bg-purple-50 lg:hidden"
            >
              <User className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page Content (extra bottom padding on mobile for bottom nav) */}
        <main
          className={
            fullBleed
              ? "flex w-full flex-1 flex-col p-0"
              : "mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-8 lg:py-8 lg:pb-10"
          }
        >
          {!fullBleed && <SiteNoticeBanner />}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!fullBleed && (
      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-purple-100 bg-white/95 px-2 py-1.5 shadow-[0_-8px_24px_-8px_rgba(91,33,182,0.12)] backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {CORE_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center rounded-2xl py-2 text-[11px] font-semibold transition ${
                  active
                    ? "bg-purple-100/90 text-purple-800"
                    : "text-slate-500 hover:text-purple-700"
                }`}
              >
                <Icon
                  className={`mb-0.5 h-5 w-5 ${
                    active ? "text-purple-700" : "text-slate-400"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      )}

      {/* Mobile Account Sheet (Settings, Admin, Sign Out) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/35 backdrop-blur-xs lg:hidden">
          <div className="w-full max-w-md rounded-t-3xl border-t border-purple-100 bg-white p-6 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-purple-100">
              <span className="text-base font-bold text-[#140d29]">
                Account &amp; More
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-full p-1.5 text-slate-500 hover:bg-purple-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <Link
              href="/settings"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-purple-50"
            >
              <Settings className="h-4 w-4 text-purple-700" />
              Settings &amp; Privacy
            </Link>

            {isAdmin && (
              <Link
                href="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-purple-50"
              >
                <ShieldCheck className="h-4 w-4 text-purple-700" />
                Admin Console
              </Link>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}