"use client";
import PrivacyConditionsModal from "@/components/PrivacyConditionsModal";
import { CAPACITOR_AUTH_REDIRECT, getCapacitorOAuthPlugins } from "../lib/capacitorAuth";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Zap,
  Sparkles,
  BarChart3,
} from "lucide-react";
import { api, supabase } from "@/lib/api";

type AuthView =
  | "login"
  | "forgot-email"
  | "forgot-otp"
  | "forgot-reset"
  | "signup-complete";

function GoogleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.1C6.23 6.87 8.88 4.76 12 4.76z"
      />
    </svg>
  );
}

function BooksBrainIllustration() {
  return (
    <div className="relative mx-auto mt-4 flex h-52 w-full max-w-sm items-center justify-center select-none">
      {/* Soft orbital halo behind books */}
      <div className="pointer-events-none absolute bottom-10 h-20 w-72 rounded-full border border-purple-300/60 bg-purple-200/20 blur-[1px]" />

      {/* Floating Sparkles */}
      <svg
        className="animate-twinkle absolute right-10 top-6 h-5 w-5 text-purple-600"
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2L12 2z" />
      </svg>
      <svg
        className="animate-twinkle-delayed absolute bottom-12 left-6 h-4 w-4 text-violet-500"
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2L12 2z" />
      </svg>

      {/* Glowing Floating AI Brain Hologram */}
      <div className="animate-float-slow relative z-20 -mt-20">
        <div className="animate-pulse-glow flex h-24 w-32 items-center justify-center rounded-2xl border border-white/70 bg-gradient-to-br from-violet-400/75 via-purple-500/75 to-indigo-600/80 shadow-[0_12px_35px_rgba(109,40,217,0.45)] backdrop-blur-md">
          {/* Glowing Brain SVG */}
          <svg
            className="h-14 w-14 text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.85)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z" />
            <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z" />
            <path d="M9 9.5c1 0 1.5.5 1.5 1.5M15 9.5c-1 0-1.5.5-1.5 1.5M8.5 14c1 0 1.5-.5 1.5-1.5M15.5 14c-1 0-1.5-.5-1.5-1.5" />
          </svg>
        </div>
      </div>

      {/* Stacked 3D Purple Books SVG */}
      <svg
        className="absolute bottom-2 z-10 h-32 w-72 drop-shadow-[0_18px_20px_rgba(76,29,149,0.22)]"
        viewBox="0 0 320 130"
        fill="none"
      >
        {/* Bottom Book */}
        <path d="M38 78L165 44L290 78L165 114L38 78Z" fill="#4C1D95" />
        <path d="M38 78L165 114V124L38 88V78Z" fill="#3B0764" />
        <path d="M165 114L290 78V88L165 124V114Z" fill="#6D28D9" />
        <path d="M46 80L165 113L282 80V85L165 118L46 85V80Z" fill="#F5F3FF" />

        {/* Top Book */}
        <path d="M52 50L170 20L280 50L165 82L52 50Z" fill="url(#bookTop)" />
        <path d="M52 50L165 82V92L52 60V50Z" fill="#4C1D95" />
        <path d="M165 82L280 50V60L165 92V82Z" fill="#7C3AED" />
        <path d="M60 52L165 81L272 52V57L165 86L60 57V52Z" fill="#FFFFFF" />

        <defs>
          <linearGradient id="bookTop" x1="52" y1="20" x2="280" y2="82" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8B5CF6" />
            <stop offset="1" stopColor="#5B21B6" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();

  const [checkingSession, setCheckingSession] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [isOnboarded, setIsOnboarded] = useState(false);

  const [view, setView] = useState<AuthView>("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Forgot password (OTP -> Reset) state
  const [resetEmail, setResetEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Create account (post-Google) state
  const [username, setUsername] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!active) return;

        if (session?.user) {
          setUserEmail(session.user.email ?? null);
          const metaName =
            (session.user.user_metadata?.full_name as string | undefined) ||
            (session.user.user_metadata?.name as string | undefined) ||
            "";
          if (metaName) setUsername(metaName);

          const profRes = await api("/me/profile");
          if (profRes.ok) {
            const profJson = await profRes.json();
            const prof = profJson?.profile;
            if (prof?.consent_accepted && prof?.is_adult && prof?.consent_at) {
              setIsOnboarded(true);
              setProfileName(
                prof.username || metaName || session.user.email || "Student"
              );
              router.replace("/communication");
              return;
            } else {
              setIsOnboarded(false);
              setView("signup-complete");
            }
          } else {
            setView("signup-complete");
          }
        }
      } catch {
        // Ignore transient startup error
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  function resetMessages() {
    setError("");
    setNotice("");
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    resetMessages();
    if (!loginEmail.trim() || !loginPassword) {
      setError("Please enter both email and password.");
      return;
    }

    setBusy(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (signInErr) {
        setError(signInErr.message);
        return;
      }

      const profRes = await api("/me/profile");
      if (profRes.ok) {
        const prof = (await profRes.json())?.profile;
        if (prof?.consent_accepted && prof?.is_adult && prof?.consent_at) {
          router.push("/communication");
          return;
        }
      }
      setUserEmail(loginEmail.trim());
      setView("signup-complete");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    resetMessages();
    const email = resetEmail.trim();
    if (!email) {
      setError("Enter your registered email address.");
      return;
    }

    setBusy(true);
    try {
      const { error: otpErr } = await supabase.auth.resetPasswordForEmail(email);
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setNotice(
        `We sent a 6-digit OTP to ${email}. Enter it below.`
      );
      setView("forgot-otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    resetMessages();
    const token = otpCode.trim();
    if (token.length < 6) {
      setError("Please enter the 6-digit OTP from your email.");
      return;
    }

    setBusy(true);
    try {
      const { error: verErr } = await supabase.auth.verifyOtp({
        email: resetEmail.trim(),
        token,
        type: "recovery",
      });
      if (verErr) {
        const msg = verErr.message.toLowerCase();
        if (msg.includes("token") || msg.includes("expired") || msg.includes("invalid")) {
          setError("Incorrect or expired OTP. Please check the 6-digit code and try again.");
        } else {
          setError(verErr.message);
        }
        return;
      }
      setNotice("OTP verified. Set your new password below.");
      setView("forgot-reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNewPassword(e: React.FormEvent) {
    e.preventDefault();
    resetMessages();
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const { error: updErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updErr) {
        const msg = updErr.message.toLowerCase();
        const isSamePassword =
          updErr.code === "same_password" ||
          msg.includes("different from") ||
          msg.includes("same password");
        if (!isSamePassword) {
          setError(updErr.message);
          return;
        }
      }
      router.replace("/communication");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update password"
      );
    } finally {
      setBusy(false);
    }
  }

  async function clearAccidentalSession() {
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
  }

  async function handleContinueWithGoogle() {
    resetMessages();
    setBusy(true);
    try {
      await clearAccidentalSession();
      const native = getCapacitorOAuthPlugins();
      if (native) {
        const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: CAPACITOR_AUTH_REDIRECT,
            skipBrowserRedirect: true,
            queryParams: {
              prompt: "select_account",
            },
          },
        });
        if (oauthErr) {
          setError(oauthErr.message);
          setBusy(false);
          return;
        }
        if (!data?.url) {
          setError("Could not start Google sign-in.");
          setBusy(false);
          return;
        }
        await native.browser.open({ url: data.url });
        setBusy(false);
        return;
      }

      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo:
            typeof window !== "undefined"
              ? `${window.location.origin}/`
              : undefined,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setBusy(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
      setBusy(false);
    }
  }

  async function handleCompleteSignup(e: React.FormEvent) {
    e.preventDefault();
    resetMessages();
    if (!username.trim()) {
      setError("Please enter a username.");
      return;
    }
    if (signupPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (!privacyAccepted) {
      setError("Please accept the privacy conditions to continue.");
      return;
    }

    setBusy(true);
    try {
      const { error: passErr } = await supabase.auth.updateUser({
        password: signupPassword,
        data: { username: username.trim() },
      });
      if (passErr) {
        setError(passErr.message);
        return;
      }

      const profRes = await api("/me/profile", {
        method: "PUT",
        body: JSON.stringify({
          username: username.trim(),
          regulation: "R23",
          semester: 4,
          consent_accepted: true,
          is_adult: true,
          consent_version: "v1.0",
        }),
      });
      if (!profRes.ok) {
        setError(
          `Profile setup failed (${profRes.status}): ${await profRes.text()}`
        );
        return;
      }

      router.push("/communication");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account creation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    try { window.localStorage.removeItem("skillbuild_user_gemini_key"); } catch {}
    await supabase.auth.signOut();
    setUserEmail(null);
    setProfileName(null);
    setIsOnboarded(false);
    setView("login");
    resetMessages();
  }

  const canSubmitSignup =
    username.trim().length >= 2 &&
    signupPassword.length >= 6 &&
    privacyAccepted &&
    !busy;

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#f4f0ff] via-[#faf8ff] to-[#ede7ff] text-slate-900 selection:bg-purple-200">
      {/* Top-Left Layered Lavender Wave */}
      <svg
        className="pointer-events-none absolute -left-8 -top-8 h-56 w-72 opacity-80"
        viewBox="0 0 300 220"
        fill="none"
      >
        <path
          d="M0 0H260C220 95 135 160 0 180V0Z"
          fill="url(#tlWave1)"
        />
        <path
          d="M0 0H180C145 75 85 120 0 135V0Z"
          fill="url(#tlWave2)"
        />
        <defs>
          <linearGradient id="tlWave1" x1="0" y1="0" x2="260" y2="180" gradientUnits="userSpaceOnUse">
            <stop stopColor="#C4B5FD" stopOpacity="0.65" />
            <stop offset="1" stopColor="#DDD6FE" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="tlWave2" x1="0" y1="0" x2="180" y2="135" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A78BFA" stopOpacity="0.55" />
            <stop offset="1" stopColor="#C4B5FD" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      {/* Bottom-Left Soft Wave */}
      <svg
        className="pointer-events-none absolute bottom-0 left-0 h-44 w-96 opacity-70"
        viewBox="0 0 420 180"
        fill="none"
      >
        <path
          d="M0 40C110 55 210 115 360 180H0V40Z"
          fill="url(#blWave)"
        />
        <defs>
          <linearGradient id="blWave" x1="0" y1="40" x2="360" y2="180" gradientUnits="userSpaceOnUse">
            <stop stopColor="#C4B5FD" stopOpacity="0.5" />
            <stop offset="1" stopColor="#EDE9FE" stopOpacity="0.15" />
          </linearGradient>
        </defs>
      </svg>

      {/* Bottom-Right Flowing Purple Wave */}
      <svg
        className="pointer-events-none absolute bottom-0 right-0 h-44 w-96 opacity-90"
        viewBox="0 0 420 180"
        fill="none"
      >
        <path
          d="M420 45C315 75 235 135 120 180H420V45Z"
          fill="url(#brWave)"
        />
        <defs>
          <linearGradient id="brWave" x1="120" y1="180" x2="420" y2="45" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A78BFA" stopOpacity="0.45" />
            <stop offset="1" stopColor="#7C3AED" stopOpacity="0.8" />
          </linearGradient>
        </defs>
      </svg>

      {/* Main Split Container */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-10 px-6 py-12 lg:flex-row lg:items-center lg:justify-between">
        {/* Left Brand & Illustration Column */}
        <section className="mx-auto flex w-full max-w-lg flex-col items-center text-center lg:mx-0">
          {/* Logo */}
          <div className="mb-5 flex items-center gap-3">
            <svg className="h-12 w-12" viewBox="0 0 64 64" fill="none">
              <path
                d="M32 10L6 23L32 36L58 23L32 10Z"
                fill="url(#capGrad)"
              />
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
                <linearGradient id="capGrad" x1="6" y1="10" x2="58" y2="36" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#9333EA" />
                  <stop offset="1" stopColor="#4C1D95" />
                </linearGradient>
              </defs>
            </svg>
            <span className="text-4xl font-extrabold tracking-tight text-[#140d29]">
              Skill<span className="text-[#6d28d9]">Build</span>
            </span>
          </div>

          {/* Headline */}
          <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-[#140d29] sm:text-5xl">
            Your Personal
            <span className="mt-1 block bg-gradient-to-r from-[#2e1065] via-[#4c1d95] to-[#6d28d9] bg-clip-text text-transparent">
              Study AI
            </span>
          </h1>

          {/* Sub-tagline + Curved Purple Brush Stroke */}
          <div className="mt-4 flex flex-col items-center">
            <p className="text-base font-medium text-slate-600 sm:text-lg">
              Learn smarter. Study better. Achieve more.
            </p>
            <svg
              className="-mt-0.5 ml-36 h-4 w-44"
              viewBox="0 0 180 18"
              fill="none"
            >
              <path
                d="M4 14C52 5 118 3 176 7"
                stroke="url(#brushGrad)"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <defs>
                <linearGradient id="brushGrad" x1="4" y1="14" x2="176" y2="7" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#6D28D9" />
                  <stop offset="1" stopColor="#A855F7" stopOpacity="0.5" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          {/* 3-Column Feature Strip with Vertical Dividers */}
          <div className="mt-6 grid w-full max-w-md grid-cols-3 divide-x divide-purple-200/80">
            <div className="flex flex-col items-center px-2">
              <Zap className="mb-1.5 h-5 w-5 text-purple-700" />
              <span className="text-xs font-semibold leading-snug text-slate-700">
                Personalized
                <br />
                Learning
              </span>
            </div>
            <div className="flex flex-col items-center px-2">
              <Sparkles className="mb-1.5 h-5 w-5 text-purple-700" />
              <span className="text-xs font-semibold leading-snug text-slate-700">
                AI Study
                <br />
                Assistant
              </span>
            </div>
            <div className="flex flex-col items-center px-2">
              <BarChart3 className="mb-1.5 h-5 w-5 text-purple-700" />
              <span className="text-xs font-semibold leading-snug text-slate-700">
                Track Your
                <br />
                Progress
              </span>
            </div>
          </div>

          {/* Animated Books + Glowing Brain Hologram */}
          <BooksBrainIllustration />
        </section>

        {/* Right White Auth Card */}
        <section className="mx-auto w-full max-w-md rounded-3xl border border-purple-100/80 bg-white/95 p-8 shadow-[0_24px_70px_-15px_rgba(91,33,182,0.18)] backdrop-blur sm:p-10 lg:mx-0">
          {checkingSession ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Checking your session...
            </p>
          ) : isOnboarded && userEmail ? (
            <div className="py-10 text-center text-sm font-medium text-purple-700">
              Opening your dashboard...
            </div>
          ) : (
            <div className="space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                  {notice}
                </div>
              )}

              {/* 1. Main Login Card */}
              {view === "login" && (
                <>
                  <div className="text-center">
                    <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
                      Welcome Back!
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-500">
                      Continue your learning journey with SkillBuild
                    </p>
                  </div>

                  {/* Continue with Google */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleContinueWithGoogle}
                    className="flex w-full items-center justify-center gap-3 rounded-2xl border border-purple-400/70 bg-white py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-purple-600 hover:bg-purple-50/40 disabled:opacity-60"
                  >
                    <GoogleIcon />
                    {busy ? "Redirecting..." : "Continue with Google"}
                  </button>

                  {/* Divider */}
                  <div className="flex items-center gap-3 text-xs font-medium text-slate-400">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span>or</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  {/* Email & Password Form */}
                  <form onSubmit={handleEmailLogin} className="space-y-3.5">
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="Email"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 py-3.5 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                      />
                    </div>

                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Password"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 py-3.5 pl-11 pr-12 text-sm text-slate-900 outline-none transition focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          resetMessages();
                          const trimmed = loginEmail.trim().toLowerCase();
                          if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                            setError("Please enter a valid email address above first, then click Forgot password.");
                            return;
                          }
                          setBusy(true);
                          try {
                            const res = await api("/auth/check-email", {
                              method: "POST",
                              body: JSON.stringify({ email: trimmed }),
                            });
                            if (!res.ok) {
                              setError("Unable to verify email right now. Please try again.");
                              return;
                            }
                            const data = await res.json();
                            if (!data.exists) {
                              setError("No account found with this email address. Please check your email or create a new account.");
                              return;
                            }
                            setResetEmail(trimmed);
                            setView("forgot-email");
                          } catch {
                            setError("Unable to verify email right now. Please try again.");
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="text-xs font-medium text-purple-700 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#9333ea] py-3.5 text-sm font-semibold text-white shadow-lg shadow-purple-600/30 transition hover:-translate-y-0.5 hover:brightness-105 disabled:opacity-60"
                    >
                      {busy ? "Signing in..." : "Login"}
                      {!busy && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </form>

                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={handleContinueWithGoogle}
                      className="text-sm font-semibold text-purple-700 hover:text-purple-900 hover:underline"
                    >
                      Create new account
                    </button>
                  </div>
                </>
              )}

              {/* 2A. Forgot Password — Step 1: Send OTP */}
              {view === "forgot-email" && (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-slate-900">
                      Forgot Password
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setView("login");
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Back
                    </button>
                  </div>
                  <div className="rounded-2xl border border-purple-100 bg-purple-50/60 px-4 py-3 text-sm text-slate-700">
                    <p className="text-xs text-slate-500">
                      We will send a 6-digit OTP to this email:
                    </p>
                    <p className="mt-1 font-semibold text-purple-900 break-all">
                      {resetEmail}
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-full bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#9333ea] py-3 text-sm font-semibold text-white shadow-md shadow-purple-600/25 transition hover:brightness-105 disabled:opacity-60"
                  >
                    {busy ? "Sending OTP..." : "Send OTP"}
                  </button>
                </form>
              )}

              {/* 2B. Forgot Password — Step 2: Verify OTP */}
              {view === "forgot-otp" && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-slate-900">
                      Enter OTP
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        setView("forgot-email");
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Change Email
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-center font-mono text-base tracking-widest text-slate-900 outline-none focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                  />
                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="w-full rounded-full bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#9333ea] py-3 text-sm font-semibold text-white shadow-md shadow-purple-600/25 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? "Verifying..." : "Verify OTP"}
                  </button>
                </form>
              )}

              {/* 2C. Forgot Password — Step 3: Set New Password */}
              {view === "forgot-reset" && (
                <form onSubmit={handleSaveNewPassword} className="space-y-4">
                  <h2 className="text-xl font-bold text-slate-900">
                    Reset Password
                  </h2>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-3 pr-11 text-sm text-slate-900 outline-none focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? "Hide password" : "Show password"}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-3 pr-11 text-sm text-slate-900 outline-none focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? "Hide password" :"Show password"}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-full bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                  >
                    {busy ? "Saving..." : "Save & Open Dashboard"}
                  </button>
                </form>
              )}

              {/* 3. Post-Google Signup Completion */}
              {view === "signup-complete" && (
                <form onSubmit={handleCompleteSignup} className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-xl font-bold text-slate-900">
                        Finish Creating Your Account
                      </h2>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          resetMessages();
                          setBusy(true);
                          await clearAccidentalSession();
                          setUserEmail("");
                          setBusy(false);
                          setView("login");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" /> Back
                      </button>
                    </div>
                    {userEmail && (
                      <p className="text-xs font-medium text-purple-700">
                        Google verified: {userEmail}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Choose a display name"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 outline-none focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-600">
                      Set Password
                    </label>
                    <div className="relative">
                      <input
                        type={showSignupPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-3 pr-11 text-sm text-slate-900 outline-none focus:border-purple-600 focus:bg-white focus:ring-4 focus:ring-purple-600/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword((prev) => !prev)}
                        aria-label={showSignupPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-purple-700"
                      >
                        {showSignupPassword ? (
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 px-1 text-xs text-slate-700">
                    <input
                      id="privacy-accepted-checkbox"
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="h-4 w-4 shrink-0 cursor-pointer accent-purple-600"
                    />
                    <span className="leading-snug">
                      <label htmlFor="privacy-accepted-checkbox" className="cursor-pointer">
                        Accept SkillBuild{" "}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPrivacyModal(true)}
                        className="cursor-pointer font-medium text-purple-700 underline underline-offset-2 hover:text-purple-900"
                      >
                        privacy conditions
                      </button>
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={!canSubmitSignup}
                    className="w-full rounded-full bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#9333ea] py-3 text-sm font-semibold text-white shadow-md shadow-purple-600/25 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy ? "Creating Account..." : "Create Account"}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    
      <PrivacyConditionsModal
        open={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />
    </main>
  );
}