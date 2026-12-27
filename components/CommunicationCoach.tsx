"use client";

import {
  createPortal } from "react-dom";

import { useCallback,
  useEffect,
  useMemo,
  useRef,
  useState } from "react";
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  PhoneCall,
  Play,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  Wand2,
  X,
  Timer,
  } from "lucide-react";
import LiveVoiceOverlay,
  {
  type LiveCallStats,
  type LiveTurn,
  UNSAVED_CALL_STORAGE_KEY,
  } from "@/components/LiveVoiceOverlay";
import VoicePickerModal from "@/components/VoicePickerModal";
import Link from "next/link";
import { api } from "@/lib/api";
import CommDrillsPanel from "@/components/CommDrillsPanel";
import {
  DEFAULT_VOICE_PREFS,
  formatVoiceChipLabel,
  getAccentOption,
  isValidAccentCode,
  isValidVoiceId,
  loadVoicePrefs,
  saveVoicePrefs,
  type VoiceAccentCode,
  type VoiceId,
  type VoicePrefs,
  getStaticVoicePreviewUrl,
  getStaticVoiceFallbackUrl,
} from "@/lib/voicePrefs";
type CommMode = "conversation" | "gd" | "viva" | "polisher";
type Difficulty = "beginner" | "intermediate" | "advanced";
type LangHint = "en" | "te" | "hi" | "en-te";

type FillerHit = {
  word: string;
  count: number;
};

type TurnFeedback = {
  is_clean?: boolean;
  better_version?: string;
  key_fix?: string;
  structure_hint?: string;
  vocab_upgrade?: string;
  helper_hint?: string;
  fillers_found?: FillerHit[];
};

type CommMessage = {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  correction_json?: TurnFeedback | null;
  word_count?: number;
  wpm?: number | null;
  filler_count?: number;
  provider?: string | null;
  model?: string | null;
  created_at?: string;
  pending?: boolean;
};

type Scorecard = {
  overall_score: number;
  scores: {
    grammar: number;
    fluency: number;
    vocabulary: number;
    structure: number;
  };
  summary: string;
  strengths: string[];
  improvements: string[];
  top_rewrites: {
    said: string;
    better: string;
    why: string;
  }[];
  next_drill: string;
  stats?: {
    turns: number;
    total_words: number;
      total_fillers: number;
  };
};

type CommSession = {
  id: string;
  mode: CommMode;
  scenario: string;
  difficulty: Difficulty;
  language_hint: string;
  status: "active" | "completed";
  overall_score?: number | null;
  feedback_json?: Scorecard | null;
  created_at?: string;
  completed_at?: string | null;
};

type SuggestionsData = {
  has_data: boolean;
  sessions_analyzed: number;
  turns_analyzed: number;
  avg_wpm: number | null;
  dimensions: {
    grammar: number | null;
    fluency: number | null;
    vocabulary: number | null;
    structure: number | null;
  };
  mode_summary: {
    mode: CommMode;
    label: string;
    sessions: number;
    avg_score: number | null;
  }[];
  top_crutches: FillerHit[];
  improvements: string[];
  strengths: string[];
  recent_mistakes: {
    mode: string;
    said: string;
    better: string;
    why: string;
  }[];
};

type UnsavedCallBackup = {
  mode: CommMode;
  difficulty: Difficulty;
  language_hint: string;
  session_id: string | null;
  turns: LiveTurn[];
  shouldScore?: boolean;
};

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface CommunicationCoachProps {
  onSessionActiveChange?: (active: boolean) => void;
}

type StarterChipItem = {
  label: string;
  prompt: string;
};

type PolishRegisterOption = {
  id: string;
  label: string;
  instruction: string;
  placeholder: string;
  switchLangHint?: LangHint;
};

const MODE_TABS: { mode: CommMode; short: string; badge: string }[] = [
  { mode: "conversation", short: "Chat", badge: "Fluency" },
  { mode: "gd", short: "GD", badge: "Debate" },
  { mode: "viva", short: "Viva", badge: "Interview" },
  { mode: "polisher", short: "Polish", badge: "Rewrite" },
];

const MODE_TITLES: Record<CommMode, string> = {
  conversation: "AI Conversation",
  gd: "Group Discussion",
  viva: "Viva & Pitch",
  polisher: "Sentence Polisher",
};

const MODE_GOALS: Record<CommMode, string> = {
  conversation: "Build natural speaking flow with gentle, human-style phrasing upgrades.",
  gd: "Take a clear stand, support it with 1 reason + 1 example (PREP), and handle counterpoints.",
  viva: "Deliver crisp 30\u201360s answers for HR panels, project demos, and technical vivas.",
  polisher: "Drop any rough sentence, email draft, or native-language thought for crisp professional English.",
};

const MODE_PLACEHOLDERS: Record<CommMode, { speech: string; textOnly: string }> = {
  conversation: {
    speech: "Talk about your day, a project, or tap Speak for a live call...",
    textOnly: "Type your message or tap Speak for a live call...",
  },
  gd: {
    speech: "State your stand with 1 reason + 1 example, or tap a GD prompt...",
    textOnly: "Type your viewpoint or tap a GD prompt above...",
  },
  viva: {
    speech: "Answer like a viva panel, pitch a project, or tap Speak...",
    textOnly: "Type your viva answer or tap a quick-start chip above...",
  },
  polisher: {
    speech: "Speak or paste a rough sentence to rewrite cleanly...",
    textOnly: "Paste any rough sentence or email draft to polish...",
  },
};

const MODE_OPENERS: Record<CommMode, string> = {
  conversation:
    "Hi! I'm ready for natural conversation practice. Tell me about your day, a project, or pick a quick topic below to start.",
  gd: "Group Discussion mode is on. Pick a topic below or share your own debatable statement ? state your stand clearly and I'll challenge it like a real GD panel.",
  viva: "Viva & Pitch panel is ready. Choose HR, Project Defense, or Technical Viva below ? or start your 30-second self-introduction right away.",
  polisher:
    "Sentence Polisher is ready. Pick a register below (like Formal Email or Interview) and paste or speak your rough line ? I'll rewrite it cleanly and explain why.",
};

const STARTER_CHIPS: Record<CommMode, StarterChipItem[]> = {
  conversation: [
    { label: "Fresh topic", prompt: "Give me a fresh everyday or workplace topic to talk about." },
    { label: "Daily standup", prompt: "Let's practice a 60-second daily work update about what I worked on today." },
    { label: "HR intro", prompt: "Let's practice my self-introduction for a placement interview." },
    { label: "Telugu/Hindi \u2192 English", prompt: "I will share a rough thought in Telugu or simple English ? help me express it naturally." },
  ],
  gd: [
    { label: "Random GD topic", prompt: "Give me a fresh debatable GD topic and open with a clear stance so I can respond." },
    { label: "AI & coding jobs", prompt: "Let's debate: Will AI tools replace entry-level software engineers? Give me an opening stand." },
    { label: "Remote vs office", prompt: "Let's debate: Should fresh graduates work from the office instead of remotely? Open the discussion." },
    { label: "Counter my view", prompt: "I'll share my stand on a topic ? challenge me with one sharp counterpoint." },
  ],
  viva: [
    { label: "HR interview", prompt: "Act as an HR interviewer and ask me one realistic placement question." },
    { label: "Project defense", prompt: "Act as a viva panelist. Ask me to pitch my main engineering project and grill me on design choices." },
    { label: "Python / DSA viva", prompt: "Quiz me with one conceptual Python or DSA viva question and evaluate how clearly I explain it." },
    { label: "60s self-intro", prompt: "Ask me 'Tell me about yourself' and critique my structure and clarity." },
  ],
  polisher: [],
};

const POLISH_REGISTERS: PolishRegisterOption[] = [
  {
    id: "formal-email",
    label: "Formal Email",
    instruction: "Polish this as a polite, concise formal email",
    placeholder: "Paste or speak your rough email message to a professor or manager...",
  },
  {
    id: "interview",
    label: "Interview Answer",
    instruction: "Polish this as a confident, structured interview answer",
    placeholder: "Speak or type your rough interview answer to tighten it up...",
  },
  {
    id: "team-chat",
    label: "Team Chat",
    instruction: "Polish this as a crisp, natural workplace chat message",
    placeholder: "Type a rough update or request for a teammate or Slack/WhatsApp group...",
  },
  {
    id: "native-bridge",
    label: "Telugu/Hindi \u2192 English",
    instruction: "Turn this Telugu, Hindi, or direct-translation thought into natural spoken English",
    placeholder: "Type or speak your thought in Telugu, Hindi, or rough English...",
    switchLangHint: "en-te",
  },
];

function makeOpenerMessage(mode: CommMode): CommMessage {
  return {
    id: `opener-${mode}-${Date.now()}`,
    session_id: "new",
    role: "assistant",
    content: MODE_OPENERS[mode],
    model: "opener",
  };
}

const LANG_OPTIONS: { code: LangHint; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "en-te", label: "EN+TE" },
  { code: "te", label: "TE" },
  { code: "hi", label: "HI" },
];

const DIFFICULTIES: Difficulty[] = ["beginner", "intermediate", "advanced"];

function normalizeLangHint(val?: string | null): LangHint {
  if (val === "te" || val === "hi" || val === "en-te") return val;
  return "en";
}

function normalizeDifficulty(val?: string | null): Difficulty {
  if (val === "beginner" || val === "advanced") return val;
  return "intermediate";
}

function ModeIcon({ mode, className = "h-5 w-5" }: { mode: CommMode; className?: string }) {
  if (mode === "gd") return <Users className={className} />;
  if (mode === "viva") return <Mic className={className} />;
  if (mode === "polisher") return <Wand2 className={className} />;
  return <MessageSquare className={className} />;
}

function isValidCommMode(val?: string | null): val is CommMode {
  return val === "conversation" || val === "gd" || val === "viva" || val === "polisher";
}

function formatDate(iso?: string | null): string {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "\u2014";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractTranscriptParts(
  results: SpeechRecognitionEventLike["results"]
): { finalText: string; interimText: string } {
  const finalParts: string[] = [];
  const interimParts: string[] = [];

  for (let i = 0; i < results.length; i += 1) {
    const res = results[i];
    const raw = (res[0]?.transcript ?? "").replace(/\s+/g, " ").trim();
    if (!raw) continue;

    if (res.isFinal) {
      const prev = finalParts[finalParts.length - 1];
      if (!prev) {
        finalParts.push(raw);
      } else if (raw.toLowerCase() === prev.toLowerCase()) {
        continue;
      } else if (raw.toLowerCase().startsWith(prev.toLowerCase())) {
        finalParts[finalParts.length - 1] = raw;
      } else {
        finalParts.push(raw);
      }
    } else {
      interimParts.push(raw);
    }
  }

  return {
    finalText: finalParts.join(" ").trim(),
    interimText: interimParts.join(" ").trim(),
  };
}

function mergeSpokenText(base: string, ...chunks: string[]): string {
  return [base, ...chunks]
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string" && data.detail.trim()) {
      return data.detail.trim();
    }
  } catch {
    // Ignore non-JSON body
  }
  return fallback;
}

export default function CommunicationCoach({ onSessionActiveChange }: CommunicationCoachProps) {
  // Background-refreshed data
  const [sessions, setSessions] = useState<CommSession[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsData | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Navigation: Unified Practice Studio | Suggestions Report
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showDrills, setShowDrills] = useState(false);
  const [activeMode, setActiveMode] = useState<CommMode>("conversation");
  const [activeSession, setActiveSession] = useState<CommSession | null>(null);
  const [polishFocus, setPolishFocus] = useState<PolishRegisterOption | null>(null);

  // Console UI controls
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>("intermediate");
  const [languageHint, setLanguageHint] = useState<LangHint>("en");
  const [messages, setMessages] = useState<CommMessage[]>(() => [makeOpenerMessage("conversation")]);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const [lastScoredTurnCount, setLastScoredTurnCount] = useState(0);

  // Composer & Voice state
  const [draft, setDraft] = useState("");
  const [interimText, setInterimText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(DEFAULT_VOICE_PREFS);
  const localPrefsDirtyRef = useRef(false);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [expandedTips, setExpandedTips] = useState<Record<string, boolean>>({});
  const [ttsNotice, setTtsNotice] = useState("");

  // Message tap/long-press actions (Copy & Edit)
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);

  // Live Call & recovery state
  const [liveCallOpen, setLiveCallOpen] = useState(false);
  const [unsavedCall, setUnsavedCall] = useState<UnsavedCallBackup | null>(null);
  const [recentCallSummary, setRecentCallSummary] = useState<LiveCallStats | null>(null);

  // Busy & errors
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseDraftRef = useRef<string>("");
  const latestFinalRef = useRef<string>("");
  const latestInterimRef = useRef<string>("");
  const manualStopRef = useRef<boolean>(false);
  const heardSpeechRef = useRef<boolean>(false);
  const silentRestartsRef = useRef<number>(0);
  const isRecordingRef = useRef<boolean>(false);
  const recRunIdRef = useRef<number>(0);
  const recRestartTimerRef = useRef<number | null>(null);
  const startRecognitionRef = useRef<(() => void) | null>(null);
  const recordStartRef = useRef<number | null>(null);
  const recordedDurationRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speakTimerRef = useRef<number | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsCacheRef = useRef(new Map<string, string>());
  const ttsReqIdRef = useRef<number>(0);
  const pushedFromLobbyRef = useRef<boolean>(false);
  const commBasePathRef = useRef<string>("/communication");
  const activeModeRef = useRef<CommMode>("conversation");
  const showSuggestionsRef = useRef<boolean>(false);
  const openModeLocalRef = useRef<((mode: CommMode) => void) | null>(null);
  const openSuggestionsLocalRef = useRef<((showSpinner?: boolean) => void) | null>(null);
  const resetToLobbyLocalRef = useRef<(() => void) | null>(null);

  // Enable fullBleed AppShell while in Practice Studio; restore AppShell layout on Suggestions
  useEffect(() => {
    onSessionActiveChange?.(!showSuggestions);
    return () => {
      onSessionActiveChange?.(false);
    };
  }, [showSuggestions, onSessionActiveChange]);

  useEffect(() => {
    activeModeRef.current = activeMode;
  }, [activeMode]);

  useEffect(() => {
    showSuggestionsRef.current = showSuggestions;
  }, [showSuggestions]);

  useEffect(() => {
    if (liveCallOpen) {
      setRecentCallSummary(null);
    }
  }, [liveCallOpen]);

  const callSummaryOpen = Boolean(recentCallSummary && activeSession && !editingMsgId);

  useEffect(() => {
    if (!callSummaryOpen) return;
    let pushedHistory = false;
    let closedByPop = false;
    try {
      window.history.pushState({ sbCallSummaryModal: true }, "");
      pushedHistory = true;
    } catch {
      // Ignore history restrictions
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRecentCallSummary(null);
    };
    const onPopState = () => {
      closedByPop = true;
      setRecentCallSummary(null);
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", onPopState);
      if (pushedHistory && !closedByPop) {
        try {
          if (
            window.history.state &&
            (window.history.state as { sbCallSummaryModal?: boolean }).sbCallSummaryModal
          ) {
            window.history.back();
          }
        } catch {
          // Ignore history back errors
        }
      }
    };
  }, [callSummaryOpen]);

  // Detect browser voice capabilities, restore preferences & check unsaved call backup
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    const hasSynth = "speechSynthesis" in window;
    setTtsSupported(true);
    setVoicePrefs(loadVoicePrefs());

    const savedLang = window.localStorage.getItem("sb_lang");
    if (savedLang === "en" || savedLang === "te" || savedLang === "hi" || savedLang === "en-te") {
      setLanguageHint(savedLang);
    }

    // prefs_synced_mount: hydrate cross-device voice/accent/level from Supabase
    let cancelled = false;
    void (async () => {
      try {
        const res = await api("/communication/prefs");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          comm_voice?: string | null;
          comm_accent?: string | null;
          comm_level?: string | null;
        };
        if (cancelled) return;
        if (!localPrefsDirtyRef.current) {
          const current = loadVoicePrefs();
          const nextVoice =
            data.comm_voice && isValidVoiceId(data.comm_voice)
              ? data.comm_voice
              : current.voice;
          const nextLang =
            data.comm_accent && isValidAccentCode(data.comm_accent)
              ? data.comm_accent
              : current.language;
          if (nextVoice !== current.voice || nextLang !== current.language) {
            const merged: VoicePrefs = { voice: nextVoice, language: nextLang };
            setVoicePrefs(merged);
            saveVoicePrefs(merged);
          }
        }
        const syncedLevel = data.comm_level;
        if (typeof syncedLevel === "string" && syncedLevel.trim().length > 0) {
          setDifficulty(normalizeDifficulty(syncedLevel.trim()));
        }
      } catch {
        // Offline or unauthenticated: stay on local preferences
      }
    })();
    try {
      window.localStorage.removeItem("sb_comm_autospeak");
      window.localStorage.removeItem("sb_comm_autospeak_v2");
    } catch {
      // Ignore storage errors
    }

    try {
      window.localStorage.removeItem("sb_comm_rate");
    } catch {
      // Ignore storage errors
    }

    try {
      window.localStorage.removeItem("sb_comm_thinking_time");
    } catch {
      // Ignore storage errors
    }

    try {
      const rawBackup = window.localStorage.getItem(UNSAVED_CALL_STORAGE_KEY);
      if (rawBackup) {
        const parsed = JSON.parse(String(rawBackup)) as UnsavedCallBackup;
        if (parsed && Array.isArray(parsed.turns) && parsed.turns.length > 0) {
          setUnsavedCall(parsed);
        }
      }
    } catch {
      // Ignore malformed local backup
    }

    const warmVoices = () => {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore voice-loading errors
      }
    };
    if (hasSynth) {
      warmVoices();
      if ("addEventListener" in window.speechSynthesis) {
        window.speechSynthesis.addEventListener("voiceschanged", warmVoices);
      }
    }

    return () => {
      cancelled = true;
      manualStopRef.current = true;
      isRecordingRef.current = false;
      recRunIdRef.current += 1;
      if (recRestartTimerRef.current !== null) {
        window.clearTimeout(recRestartTimerRef.current);
        recRestartTimerRef.current = null;
      }
      if (speakTimerRef.current !== null) {
        window.clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }
      try {
        if (recognitionRef.current?.abort) recognitionRef.current.abort();
        else recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors on unmount
      }
      ttsReqIdRef.current += 1;
      ttsAbortRef.current?.abort();
      ttsAbortRef.current = null;
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      ttsCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
      ttsCacheRef.current.clear();
      if (hasSynth) {
        if ("removeEventListener" in window.speechSynthesis) {
          window.speechSynthesis.removeEventListener("voiceschanged", warmVoices);
        }
        window.speechSynthesis.cancel();
      }
    };
  }, []);




  const resizeComposer = useCallback(() => {
    const el = composerInputRef.current;
    if (!el) return;
    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("field-sizing", "content")
    ) {
      el.style.height = "";
      el.style.overflowY = "auto";
      return;
    }
    el.style.height = "0px";
    const maxHeight = 144;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(nextHeight, 38)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, []);

  useEffect(() => {
    resizeComposer();
  }, [draft, activeMode, editingMsgId, resizeComposer]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busyKey]);

  const staticPreviewCacheRef = useRef<Map<string, string>>(new Map());
  const staticAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopStaticPreview = useCallback(() => {
    if (staticAudioRef.current) {
      try {
        staticAudioRef.current.pause();
        staticAudioRef.current.currentTime = 0;
      } catch {
        // Ignore
      }
      staticAudioRef.current = null;
    }
  }, []);

  const tryPlayStaticPreview = useCallback(
    async (voice: VoiceId, key: string, language?: VoiceAccentCode): Promise<boolean> => {
      if (typeof window === "undefined") return false;
      stopStaticPreview();
      const candidates = [
        getStaticVoicePreviewUrl(voice, language),
        getStaticVoiceFallbackUrl(voice),
      ].filter((u, idx, arr) => arr.indexOf(u) === idx);

      let playUrl: string | null = null;
      for (const rawUrl of candidates) {
        const cached = staticPreviewCacheRef.current.get(rawUrl);
        if (cached) {
          playUrl = cached;
          break;
        }
        try {
          const res = await fetch(rawUrl, { cache: "force-cache" });
          if (!res.ok) continue;
          const blob = await res.blob();
          if (blob.size < 1024) continue;
          const objUrl = URL.createObjectURL(blob);
          staticPreviewCacheRef.current.set(rawUrl, objUrl);
          playUrl = objUrl;
          break;
        } catch {
          // Try next candidate
        }
      }
      if (!playUrl) return false;

      try {
        const audio = new Audio(playUrl);
        staticAudioRef.current = audio;
        setTtsLoadingId(null);
        setSpeakingMsgId(key);
        await new Promise<void>((resolve, reject) => {
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error("audio playback error"));
          audio.play().catch(reject);
        });
        if (staticAudioRef.current === audio) {
          staticAudioRef.current = null;
        }
        setSpeakingMsgId((prev) => (prev === key ? null : prev));
        return true;
      } catch {
        setSpeakingMsgId((prev) => (prev === key ? null : prev));
        return false;
      }
    },
    [stopStaticPreview]
  );


  const stopSpeaking = useCallback(() => {
    stopStaticPreview();
    ttsReqIdRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setTtsLoadingId(null);
    setSpeakingMsgId(null);
    setTtsNotice("");
  }, []);

  const closeScoreModal = useCallback(() => {
    stopSpeaking();
    setScoreModalOpen(false);
  }, [stopSpeaking]);

  useEffect(() => {
    if (!scoreModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeScoreModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scoreModalOpen, closeScoreModal]);

  const updateVoicePrefs = useCallback((next: VoicePrefs) => {
    localPrefsDirtyRef.current = true;
    setVoicePrefs(next);
    saveVoicePrefs(next);
    void api("/communication/prefs", {
      method: "PATCH",
      body: JSON.stringify({
        comm_voice: next.voice,
        comm_accent: next.language,
      }),
    }).catch(() => {
      // Best-effort cloud sync
    });
  }, []);

  const speakWithBrowserFallback = useCallback(
    (cleaned: string, msgId: string, langCode: VoiceAccentCode, reqId: number) => {
      if (reqId !== ttsReqIdRef.current) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setTtsLoadingId(null);
        setSpeakingMsgId(null);
        return;
      }
      const synth = window.speechSynthesis;
      const isAndroid = /Android/i.test(navigator.userAgent);
      const wasBusy = synth.speaking || synth.pending;
      if (wasBusy) synth.cancel();

      const startUtterance = () => {
        if (reqId !== ttsReqIdRef.current) return;
        try {
          const utter = new SpeechSynthesisUtterance(cleaned);
          utter.lang = langCode;
          utter.rate = 1.0;

          const voices = synth.getVoices();
          const langRx = new RegExp(`^${langCode.replace("-", "[-_]")}`, "i");
          const preferred =
            voices.find((v) => langRx.test(v.lang)) ||
            voices.find((v) => /^en[-_]IN/i.test(v.lang)) ||
            voices.find((v) => /^en[-_]US/i.test(v.lang)) ||
            voices.find((v) => /^en([-_]|$)/i.test(v.lang));
          if (preferred) {
            utter.voice = preferred;
            utter.lang = preferred.lang.replace("_", "-");
          }

          utter.onend = () => {
            if (utteranceRef.current === utter) {
              utteranceRef.current = null;
              setSpeakingMsgId(null);
              setTtsNotice("");
            }
          };
          utter.onerror = () => {
            if (utteranceRef.current === utter) {
              utteranceRef.current = null;
              setSpeakingMsgId(null);
              setTtsNotice("");
            }
          };

          utteranceRef.current = utter;
          setTtsLoadingId(null);
          setSpeakingMsgId(msgId);
          setTtsNotice("AI voice busy — playing with device voice.");
          if (!isAndroid && synth.paused) synth.resume();
          synth.speak(utter);
        } catch {
          utteranceRef.current = null;
          setTtsLoadingId(null);
          setSpeakingMsgId(null);
        }
      };

      speakTimerRef.current = window.setTimeout(
        () => {
          speakTimerRef.current = null;
          startUtterance();
        },
        wasBusy ? 110 : 40
      );
    },
    []
  );

  const speakText = useCallback(
    (
      text: string,
      msgId: string,
      override?: { voice: VoiceId; language: VoiceAccentCode }
    ) => {
      if (typeof window === "undefined") return;
      const cleaned = text.trim();
      if (!cleaned) return;

      stopSpeaking();
      const reqId = ttsReqIdRef.current;
      const chosenVoice = override?.voice ?? voicePrefs.voice;
      const chosenLang = override?.language ?? voicePrefs.language;
      const cacheKey = `${chosenVoice}|${chosenLang}|${cleaned.slice(0, 1200)}`;

      const playAudioUrl = (audioUrl: string) => {
        if (reqId !== ttsReqIdRef.current) return;
        const audio = new Audio(audioUrl);
        ttsAudioRef.current = audio;
        audio.onended = () => {
          if (ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
            setSpeakingMsgId(null);
          }
        };
        audio.onerror = () => {
          if (ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
          }
          speakWithBrowserFallback(cleaned, msgId, chosenLang, reqId);
        };
        setTtsLoadingId(null);
        setSpeakingMsgId(msgId);
        setTtsNotice("");
        void audio.play().catch(() => {
          if (ttsAudioRef.current === audio) {
            ttsAudioRef.current = null;
          }
          speakWithBrowserFallback(cleaned, msgId, chosenLang, reqId);
        });
      };

      const cached = ttsCacheRef.current.get(cacheKey);
      if (cached) {
        playAudioUrl(cached);
        return;
      }

      setTtsLoadingId(msgId);
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      void (async () => {
        try {
          const res = await api("/communication/tts", {
            method: "POST",
            body: JSON.stringify({
              text: cleaned.slice(0, 1200),
              voice: chosenVoice,
              language: chosenLang,
            }),
            signal: controller.signal,
          });
          if (reqId !== ttsReqIdRef.current) return;
          if (!res.ok) {
            throw new Error(`TTS HTTP ${res.status}`);
          }
          const blob = await res.blob();
          if (reqId !== ttsReqIdRef.current) return;
          const url = URL.createObjectURL(blob);
          if (ttsCacheRef.current.size >= 25) {
            const oldestKey = ttsCacheRef.current.keys().next().value;
            if (oldestKey) {
              const oldUrl = ttsCacheRef.current.get(oldestKey);
              if (oldUrl) URL.revokeObjectURL(oldUrl);
              ttsCacheRef.current.delete(oldestKey);
            }
          }
          ttsCacheRef.current.set(cacheKey, url);
          playAudioUrl(url);
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (reqId !== ttsReqIdRef.current) return;
          speakWithBrowserFallback(cleaned, msgId, chosenLang, reqId);
        } finally {
          if (ttsAbortRef.current === controller) {
            ttsAbortRef.current = null;
          }
        }
      })();
    },
    [speakWithBrowserFallback, stopSpeaking, voicePrefs.language, voicePrefs.voice]
  );

    const handlePreviewVoice = useCallback(
    (voice: VoiceId, language: VoiceAccentCode) => {
      const previewId = `preview:${voice}:${language}`;
      setTtsLoadingId(previewId);
      void (async () => {
        const playedStatic = await tryPlayStaticPreview(voice, previewId, language);
        if (playedStatic) return;
        setTtsLoadingId(null);
        const accentLabel = getAccentOption(language).label;
        speakText(
          `Hi! I am ${voice}, speaking in ${accentLabel}. Let's practice clear, confident English together.`,
          previewId,
          { voice, language }
        );
      })();
    },
    [speakText, tryPlayStaticPreview]
  );


  const persistSessionPref = useCallback(
    async (patch: { difficulty?: Difficulty; language_hint?: LangHint }) => {
      if (!activeSession) return;
      try {
        const res = await api(`/communication/sessions/${activeSession.id}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.session) setActiveSession(data.session);
        }
      } catch {
        // Best-effort sync; turns also carry latest preferences
      }
    },
    [activeSession]
  );

  // Silent background refresh of sessions + suggestions
  const refreshInBackground = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoadingSuggestions(true);
    try {
      const [sessRes, suggRes] = await Promise.all([
        api("/communication/sessions?limit=30"),
        api("/communication/suggestions"),
      ]);
      if (sessRes.ok) {
        const sJson = await sessRes.json();
        setSessions(sJson.sessions ?? []);
      }
      if (suggRes.ok) {
        const gJson = await suggRes.json();
        setSuggestions(gJson);
      }
    } catch {
      // Silent background refresh
    } finally {
      if (showSpinner) setLoadingSuggestions(false);
    }
  }, []);

  useEffect(() => {
    refreshInBackground(false);
    const onFocus = () => refreshInBackground(false);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshInBackground]);

  const stopRecording = useCallback((discardTrailing = false) => {
    manualStopRef.current = true;
    isRecordingRef.current = false;
    recRunIdRef.current += 1;

    if (recRestartTimerRef.current !== null) {
      window.clearTimeout(recRestartTimerRef.current);
      recRestartTimerRef.current = null;
    }

    if (!discardTrailing) {
      const committed = mergeSpokenText(
        baseDraftRef.current,
        latestFinalRef.current,
        latestInterimRef.current
      );
      if (committed) {
        baseDraftRef.current = committed;
        setDraft(committed);
      }
    }

    latestFinalRef.current = "";
    latestInterimRef.current = "";
    heardSpeechRef.current = false;

    const activeRec = recognitionRef.current;
    recognitionRef.current = null;
    if (activeRec) {
      activeRec.onresult = null;
      activeRec.onerror = null;
      activeRec.onend = null;
      try {
        if (discardTrailing && activeRec.abort) activeRec.abort();
        else activeRec.stop();
      } catch {
        // Ignore stop errors
      }
    }

    if (recordStartRef.current) {
      const elapsedSec = (Date.now() - recordStartRef.current) / 1000;
      recordedDurationRef.current =
        (recordedDurationRef.current ?? 0) + Math.max(0.5, elapsedSec);
      recordStartRef.current = null;
    }
    setIsRecording(false);
    setInterimText("");
  }, []);

  const startRecognitionInstance = useCallback(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice typing is not supported in this browser. Try Chrome/Edge or type below.");
      isRecordingRef.current = false;
      setIsRecording(false);
      return;
    }

    const prevRec = recognitionRef.current;
    if (prevRec) {
      prevRec.onresult = null;
      prevRec.onerror = null;
      prevRec.onend = null;
      try {
        if (prevRec.abort) prevRec.abort();
        else prevRec.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }

    const runId = recRunIdRef.current + 1;
    recRunIdRef.current = runId;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    latestFinalRef.current = "";
    latestInterimRef.current = "";
    heardSpeechRef.current = false;

    try {
      const rec = new Ctor();
      rec.lang = "en-IN";
      rec.continuous = !isMobile;
      rec.interimResults = true;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        if (runId !== recRunIdRef.current) return;
        const { finalText, interimText: nextInterim } = extractTranscriptParts(event.results);
        if (finalText || nextInterim) {
          heardSpeechRef.current = true;
          silentRestartsRef.current = 0;
        }
        latestFinalRef.current = finalText;
        latestInterimRef.current = nextInterim;

        const merged = mergeSpokenText(baseDraftRef.current, finalText);
        setDraft(merged);
        setInterimText(nextInterim);
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (runId !== recRunIdRef.current) return;
        if (event.error === "aborted") return;

        if (event.error === "no-speech") return;
        manualStopRef.current = true;
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setError("Microphone access was blocked. Allow mic permission or type your response.");
        } else if (event.error === "audio-capture") {
          setError("No microphone was detected. Check your mic or type your response.");
        } else if (event.error === "network") {
          setError("Voice recognition needs an active connection. Try again or type below.");
        } else if (event.error === "language-not-supported") {
          setError("English (India) speech model is unavailable on this browser. You can type below.");
        } else if (event.error !== "no-speech") {
          setError(`Voice capture error (${event.error}). You can continue by typing.`);
        }
      };

      rec.onend = () => {
        if (runId !== recRunIdRef.current) return;

        if (recordStartRef.current) {
          const elapsedSec = (Date.now() - recordStartRef.current) / 1000;
          recordedDurationRef.current =
            (recordedDurationRef.current ?? 0) + Math.max(0.5, elapsedSec);
          recordStartRef.current = null;
        }

        const committed = mergeSpokenText(
          baseDraftRef.current,
          latestFinalRef.current,
          latestInterimRef.current
        );
        if (committed) {
          baseDraftRef.current = committed;
          setDraft(committed);
        }

        const allowSilentPause = !heardSpeechRef.current && silentRestartsRef.current < 2;
        const shouldContinue = !manualStopRef.current && isMobile && (heardSpeechRef.current || allowSilentPause);
        if (shouldContinue && !heardSpeechRef.current) {
          silentRestartsRef.current += 1;
        }
        latestFinalRef.current = "";
        latestInterimRef.current = "";
        heardSpeechRef.current = false;
        recognitionRef.current = null;
        setInterimText("");

        if (shouldContinue) {
          recRestartTimerRef.current = window.setTimeout(() => {
            recRestartTimerRef.current = null;
            if (!manualStopRef.current && isRecordingRef.current) {
              recordStartRef.current = Date.now();
              startRecognitionRef.current?.();
            }
          }, 180);
          return;
        }

        isRecordingRef.current = false;
        setIsRecording(false);
      };

      recognitionRef.current = rec;
      recordStartRef.current = Date.now();
      isRecordingRef.current = true;
      setIsRecording(true);
      rec.start();
    } catch {
      isRecordingRef.current = false;
      setIsRecording(false);
      recognitionRef.current = null;
      setError("Could not start microphone. Please check browser mic permissions.");
    }
  }, []);

  useEffect(() => {
    startRecognitionRef.current = startRecognitionInstance;
  }, [startRecognitionInstance]);

  const toggleRecording = () => {
    if (isRecordingRef.current) {
      stopRecording(false);
      return;
    }
    stopSpeaking();
    setError("");
    manualStopRef.current = false;
    silentRestartsRef.current = 0;
    baseDraftRef.current = draft.trim();
    startRecognitionInstance();
  };

  const writeCommUrl = useCallback(
    (target: { mode?: CommMode; view?: "suggestions" } | null, push: boolean) => {
      if (typeof window === "undefined") return;
      const urlParams = new URLSearchParams(window.location.search);
      urlParams.delete("mode");
      urlParams.delete("view");
      urlParams.delete("call");
      if (target?.mode) urlParams.set("mode", target.mode);
      else if (target?.view) urlParams.set("view", target.view);
      const qs = urlParams.toString();
      const nextUrl = `${commBasePathRef.current}${qs ? `?${qs}` : ""}${window.location.hash}`;
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextUrl === currentUrl) return;
      if (push) {
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    },
    []
  );

  // Navigation actions (Unified Practice Studio <-> Suggestions)
  const openModeLocal = useCallback(
    (mode: CommMode) => {
      if (isRecordingRef.current) stopRecording(true);
      stopSpeaking();
      setLiveCallOpen(false);
      setError("");
      activeModeRef.current = mode;
      showSuggestionsRef.current = false;
      setShowSuggestions(false);
      setActiveMode(mode);
      setActiveSession(null);
      setPolishFocus(null);
      setRecentCallSummary(null);
      setScorecard(null);
      setScoreModalOpen(false);
      setLastScoredTurnCount(0);
      setBannerOpen(false);
      setDrawerOpen(false);
      setDraft("");
      setInterimText("");
      setSelectedMsgId(null);
      setEditingMsgId(null);
      recordedDurationRef.current = null;
      setMessages([makeOpenerMessage(mode)]);
    },
    [stopRecording, stopSpeaking]
  );

  const openModeDirectly = useCallback(
    (mode: CommMode) => {
      pushedFromLobbyRef.current = false;
      writeCommUrl(mode === "conversation" ? null : { mode }, false);
      openModeLocal(mode);
    },
    [openModeLocal, writeCommUrl]
  );

  const openSuggestionsLocal = useCallback(
    (showSpinner = false) => {
      if (isRecordingRef.current) stopRecording(true);
      stopSpeaking();
      setLiveCallOpen(false);
      setScoreModalOpen(false);
      setBannerOpen(false);
      setDrawerOpen(false);
      setError("");
      showSuggestionsRef.current = true;
      setShowSuggestions(true);
      refreshInBackground(showSpinner);
    },
    [refreshInBackground, stopRecording, stopSpeaking]
  );

  const openSuggestionsView = useCallback(() => {
    if (!showSuggestionsRef.current) {
      pushedFromLobbyRef.current = true;
      writeCommUrl({ view: "suggestions" }, true);
    } else {
      writeCommUrl({ view: "suggestions" }, false);
    }
    openSuggestionsLocal(!suggestions);
  }, [openSuggestionsLocal, suggestions, writeCommUrl]);

  const closeSuggestionsLocal = useCallback(() => {
    if (isRecordingRef.current) stopRecording(true);
    stopSpeaking();
    showSuggestionsRef.current = false;
    setShowSuggestions(false);
    setError("");
    refreshInBackground(false);
  }, [refreshInBackground, stopRecording, stopSpeaking]);

  const exitSuggestions = useCallback(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (pushedFromLobbyRef.current && params.get("view") === "suggestions") {
        pushedFromLobbyRef.current = false;
        closeSuggestionsLocal();
        window.history.back();
        return;
      }
      if (params.get("view") === "suggestions") {
        const targetMode = activeModeRef.current;
        writeCommUrl(targetMode === "conversation" ? null : { mode: targetMode }, false);
      }
    }
    pushedFromLobbyRef.current = false;
    closeSuggestionsLocal();
  }, [closeSuggestionsLocal, writeCommUrl]);

  useEffect(() => {
    openModeLocalRef.current = openModeLocal;
    openSuggestionsLocalRef.current = openSuggestionsLocal;
    resetToLobbyLocalRef.current = closeSuggestionsLocal;
  }, [openModeLocal, openSuggestionsLocal, closeSuggestionsLocal]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    commBasePathRef.current = window.location.pathname;

    const initParams = new URLSearchParams(window.location.search);
    if (initParams.has("call")) {
      initParams.delete("call");
      const qs = initParams.toString();
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
      );
    }

    const syncFromLocation = () => {
      if (window.location.pathname !== commBasePathRef.current) return;
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get("mode");
      const viewParam = params.get("view");

      if (viewParam === "suggestions") {
        if (!showSuggestionsRef.current) {
          openSuggestionsLocalRef.current?.(false);
        }
      } else if (isValidCommMode(modeParam)) {
        if (showSuggestionsRef.current || activeModeRef.current !== modeParam) {
          openModeLocalRef.current?.(modeParam);
        }
      } else {
        pushedFromLobbyRef.current = false;
        if (showSuggestionsRef.current) {
          resetToLobbyLocalRef.current?.();
        }
      }
    };

    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, []);

  async function handleOpenExistingSession(sessionId: string) {
    if (isRecordingRef.current) stopRecording(true);
    stopSpeaking();
    setBusyKey(`open-${sessionId}`);
    setError("");
    try {
      const res = await api(`/communication/sessions/${sessionId}`);
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, `Failed to open session (${res.status})`));
      }
      const data = await res.json();
      const loaded: CommSession = data.session;
      activeModeRef.current = loaded.mode;
      showSuggestionsRef.current = false;
      writeCommUrl({ mode: loaded.mode }, false);
      setActiveMode(loaded.mode);
      setActiveSession(loaded);
      setDifficulty(normalizeDifficulty(typeof loaded.difficulty === "string" ? loaded.difficulty : ""));
      setLanguageHint(normalizeLangHint(loaded.language_hint));
      const loadedMsgs: CommMessage[] = Array.isArray(data.messages) ? data.messages : [];
      setMessages(
        loadedMsgs.length > 0
          ? loadedMsgs
          : [
              {
                id: `opener-${loaded.id}`,
                session_id: loaded.id,
                role: "assistant",
                content: MODE_OPENERS[loaded.mode] ?? MODE_OPENERS.conversation,
                model: "opener",
              },
            ]
      );
      const loadedScorecard: Scorecard | null = loaded.feedback_json ?? null;
      setScorecard(loadedScorecard);
      setScoreModalOpen(false);
      setLastScoredTurnCount(
        loadedScorecard
          ? typeof loadedScorecard.stats?.turns === "number"
            ? loadedScorecard.stats.turns
            : loadedMsgs.filter((m) => m.role === "user").length
          : 0
      );
      setBannerOpen(false);
      setDrawerOpen(false);
      setDraft("");
      setSelectedMsgId(null);
      setEditingMsgId(null);
      recordedDurationRef.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load conversation.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteSession(sessionId: string) {
    setBusyKey(`del-${sessionId}`);
    setError("");
    try {
      const res = await api(`/communication/sessions/${sessionId}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, "Failed to delete conversation."));
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSession?.id === sessionId && activeMode) {
        openModeDirectly(activeMode);
      }
      refreshInBackground(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete conversation.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleClearEmptySessions() {
    setBusyKey("clear-empty");
    setError("");
    try {
      const res = await api("/communication/clear-empty-sessions", {
        method: "POST",
        body: JSON.stringify({ exclude_session_id: activeSession?.id ?? null }),
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, "Could not clear empty chats."));
      }
      await refreshInBackground(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not clear empty chats.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleRetryUnsavedCall() {
    if (!unsavedCall) return;
    setBusyKey("retry-unsaved");
    setError("");
    try {
      const res = await api("/communication/live-save", {
        method: "POST",
        body: JSON.stringify({
          mode: unsavedCall.mode,
          difficulty: unsavedCall.difficulty,
          language_hint: unsavedCall.language_hint,
          session_id: unsavedCall.session_id,
          turns: unsavedCall.turns,
        }),
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, "Could not save recovered call."));
      }
      const data = await res.json();
      try {
        window.localStorage.removeItem(UNSAVED_CALL_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setUnsavedCall(null);
      await handleLiveCallSaved({
        session: data.session,
        messages: Array.isArray(data.messages) ? data.messages : [],
        shouldScore: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Still unable to save recovered call.");
    } finally {
      setBusyKey("");
    }
  }

  const dismissUnsavedCall = () => {
    try {
      window.localStorage.removeItem(UNSAVED_CALL_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setUnsavedCall(null);
  };

  async function handleSendTurn(overrideText?: string) {
    if (!activeMode) return;
    if (isRecordingRef.current) stopRecording(true);

    let combined = (
      overrideText ?? [draft.trim(), interimText.trim()].filter(Boolean).join(" ")
    ).trim();
    if (combined.length < 2) {
      setError("Speak or type at least a short sentence first.");
      return;
    }

    if (!overrideText && editingMsgId) {
      const targetMsg = messages.find((m) => m.id === editingMsgId);
      if (targetMsg) {
        await handleSaveEdit(targetMsg, combined);
        return;
      }
      setEditingMsgId(null);
    }

    if (!overrideText && activeMode === "polisher" && polishFocus) {
      combined = `(${polishFocus.instruction}) ${combined}`;
      setPolishFocus(null);
    }

    const durationSec = overrideText ? null : recordedDurationRef.current;
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: CommMessage = {
      id: tempId,
      session_id: activeSession?.id ?? "new",
      role: "user",
      content: combined,
      word_count: combined.split(/\s+/).filter(Boolean).length,
      pending: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setDraft("");
    setInterimText("");
    recordedDurationRef.current = null;
    setBannerOpen(false);
    setBusyKey("turn");
    setError("");
    stopSpeaking();

    try {
      const res = activeSession
        ? await api(`/communication/sessions/${activeSession.id}/turn`, {
            method: "POST",
            body: JSON.stringify({
              content: combined,
              duration_sec: durationSec,
              language_hint: languageHint,
              difficulty,
            }),
          })
        : await api("/communication/quick-turn", {
            method: "POST",
            body: JSON.stringify({
              mode: activeMode,
              content: combined,
              duration_sec: durationSec,
              difficulty,
              language_hint: languageHint,
            }),
          });

      if (!res.ok) {
        throw new Error(await readErrorMessage(res, `Coach reply failed (${res.status})`));
      }
      const data = await res.json();

      if (data.session) {
        setActiveSession(data.session);
      }

      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        const added: CommMessage[] = [];
        if (data.user_message) {
          added.push(data.user_message);
        } else {
          added.push({ ...optimisticMsg, pending: false, correction_json: data.feedback });
        }
        if (data.assistant_message) {
          added.push(data.assistant_message);
        }
        return [...withoutTemp, ...added];
      });


      refreshInBackground(false);
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(combined);
      setError(e instanceof Error ? e.message : "Failed to send response.");
    } finally {
      setBusyKey("");
    }
  }

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleCopyMessage = useCallback(async (msgId: string, text: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msgId ? null : curr));
      }, 1500);
    } catch {
      setError("Could not copy message to clipboard.");
    }
  }, []);

  const startEditingMessage = (msg: CommMessage) => {
    if (isRecordingRef.current) stopRecording(true);
    stopSpeaking();
    setSelectedMsgId(null);
    setEditingMsgId(msg.id);
    setDraft(msg.content);
    setInterimText("");
    recordedDurationRef.current = null;
    setError("");
    window.setTimeout(() => {
      const el = composerInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 30);
  };

  const cancelEditingMessage = () => {
    setEditingMsgId(null);
    setDraft("");
    setInterimText("");
  };

  async function handleSaveEdit(msg: CommMessage, editedText: string) {
    if (!activeSession || !activeMode) return;
    const cleaned = editedText.trim();
    if (cleaned.length < 2) {
      setError("Please enter at least a short sentence.");
      return;
    }

    const targetIdx = messages.findIndex((m) => m.id === msg.id);
    if (targetIdx === -1) return;

    const prevMessages = messages;
    const tempId = `temp-edit-${Date.now()}`;
    const optimisticMsg: CommMessage = {
      id: tempId,
      session_id: activeSession.id,
      role: "user",
      content: cleaned,
      word_count: cleaned.split(/\s+/).filter(Boolean).length,
      pending: true,
    };

    setMessages([...messages.slice(0, targetIdx), optimisticMsg]);
    setEditingMsgId(null);
    setDraft("");
    setInterimText("");
    recordedDurationRef.current = null;
    setSelectedMsgId(null);
    setBannerOpen(false);
    setBusyKey("turn");
    setError("");
    stopSpeaking();

    try {
      const res = await api(
        `/communication/sessions/${activeSession.id}/messages/${msg.id}/edit`,
        {
          method: "POST",
          body: JSON.stringify({
            content: cleaned,
            language_hint: languageHint,
            difficulty,
          }),
        }
      );
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, `Edit failed (${res.status})`));
      }
      const data = await res.json();

      if (data.scenario) {
        setActiveSession((curr) => (curr ? { ...curr, scenario: data.scenario } : curr));
      }

      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        const added: CommMessage[] = [];
        if (data.user_message) {
          added.push(data.user_message);
        } else {
          added.push({ ...optimisticMsg, pending: false, correction_json: data.feedback });
        }
        if (data.assistant_message) {
          added.push(data.assistant_message);
        }
        return [...withoutTemp, ...added];
      });
      setLastScoredTurnCount(0);


      refreshInBackground(false);
    } catch (e) {
      setMessages(prevMessages);
      setEditingMsgId(msg.id);
      setDraft(cleaned);
      setError(e instanceof Error ? e.message : "Could not edit and resend message.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleLiveCallSaved(payload: {
    session: Record<string, unknown>;
    messages: Record<string, unknown>[];
    shouldScore: boolean;
    callStats?: LiveCallStats;
  }) {
    setLiveCallOpen(false);
    setUnsavedCall(null);
    const savedSession = payload.session as unknown as CommSession;
    const savedMsgs = payload.messages as unknown as CommMessage[];

    activeModeRef.current = savedSession.mode;
    showSuggestionsRef.current = false;
    setShowSuggestions(false);
    writeCommUrl(savedSession.mode === "conversation" ? null : { mode: savedSession.mode }, false);

    if (!payload.shouldScore) {
      const userCount = savedMsgs.filter((m) => m.role === "user").length;
      if (userCount > 0) {
        setRecentCallSummary(
          payload.callStats ?? {
            studentTalkPct: null,
            avgWpm: null,
            userWords: 0,
            userTurns: userCount,
          }
        );
      }
    } else {
      setRecentCallSummary(null);
    }
    setActiveMode(savedSession.mode);
    setActiveSession(savedSession);
    setDifficulty(normalizeDifficulty(typeof savedSession.difficulty === "string" ? savedSession.difficulty : ""));
    setLanguageHint(normalizeLangHint(savedSession.language_hint));
    if (savedMsgs.length > 0) {
      setMessages((prev) => {
        if (prev.length === 1 && prev[0]?.model === "opener" && !activeSession) {
          return savedMsgs;
        }
        if (prev.length === 0) return savedMsgs;
        return [...prev, ...savedMsgs];
      });
    }
    refreshInBackground(false);

    if (payload.shouldScore && savedSession?.id) {
      setBusyKey("finish");
      setError("");
      try {
        const res = await api(`/communication/sessions/${savedSession.id}/finish`, {
          method: "POST",
        });
        if (res.ok) {
          const data = await res.json();
          setActiveSession(data.session);
          setScorecard(data.scorecard);
          setScoreModalOpen(true);
          setLastScoredTurnCount(
            typeof data.scorecard?.stats?.turns === "number"
              ? data.scorecard.stats.turns
              : savedMsgs.filter((m) => m.role === "user").length
          );
          refreshInBackground(false);
        } else {
          setError(
            await readErrorMessage(
              res,
              "Call saved, but scoring failed. Tap Finish in the top menu to retry."
            )
          );
        }
      } catch {
        setError("Call saved, but scoring failed. Tap Finish in the top menu to retry.");
      } finally {
        setBusyKey("");
      }
    }
  }

  async function handleFinishSession() {
    if (!activeSession) {
      setError("Send at least one speaking or typing turn before scoring.");
      return;
    }
    if (isRecordingRef.current) stopRecording(true);
    stopSpeaking();
    setBannerOpen(false);

    setBusyKey("finish");
    setError("");
    try {
      const res = await api(`/communication/sessions/${activeSession.id}/finish`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, `Could not score session (${res.status})`));
      }
      const data = await res.json();
      setActiveSession(data.session);
      setScorecard(data.scorecard);
      setScoreModalOpen(true);
      setLastScoredTurnCount(userTurnCount);
      refreshInBackground(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate scorecard.");
    } finally {
      setBusyKey("");
    }
  }

  const userTurnCount = useMemo(
    () => messages.filter((m) => m.role === "user" && !m.pending).length,
    [messages]
  );

  const modeSessions = useMemo(
    () => (activeMode ? sessions.filter((s) => s.mode === activeMode) : sessions),
    [sessions, activeMode]
  );

  // =====================================================================
  // VIEW 1: UNIFIED PRACTICE STUDIO
  // =====================================================================
  if (showDrills) {
    return <CommDrillsPanel onClose={() => setShowDrills(false)} />;
  }

  if (!showSuggestions) {
    const modeTitle = MODE_TITLES[activeMode];
    const hasScorecard = Boolean(scorecard);
    const hasNewTurnsSinceScore = !scorecard || userTurnCount > lastScoredTurnCount;
    const showStarters = userTurnCount === 0 && !editingMsgId && busyKey !== "turn";

    return (
      <div className="relative flex min-h-[100dvh] w-full flex-1 flex-col bg-white/80 lg:min-h-[calc(100dvh-60px)]">
        {/* MINIMAL TOP BANNER: [Three Lines]   Section Name   [Down Arrow] */}
        <div className="sticky top-0 z-20 border-b border-purple-200/80 bg-white/95 backdrop-blur lg:top-[60px]">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => {
                setBannerOpen(false);
                setDrawerOpen(true);
                refreshInBackground(false);
              }}
              aria-label="Open recent conversations"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#5b21b6] transition hover:bg-purple-50"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setBannerOpen((v) => !v)}
              className="min-w-0 flex-1 truncate px-2 text-center text-sm font-bold text-[#140d29] sm:text-base"
            >
              Communication Studio
            </button>

            <button
              type="button"
              onClick={() => {
                setShowSuggestions(false);
                showSuggestionsRef.current = false;
                setShowDrills(true);
              }}
              aria-label="Open Practice Drills"
              title="Drills"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-purple-200 bg-white px-2.5 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-50"
            >
              <Timer className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only sm:text-xs">Drills</span>
            </button>

            <button
              type="button"
              onClick={openSuggestionsView}
              aria-label="Open Suggestions"
              title="Suggestions"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only sm:text-xs">Suggestions</span>
            </button>

            {scorecard && (
              <button
                type="button"
                onClick={() => {
                  setBannerOpen(false);
                  setScoreModalOpen(true);
                }}
                aria-label="View latest score"
                title="View latest score"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 text-xs font-bold text-[#5b21b6] transition hover:bg-purple-100"
              >
                <Award className="h-3.5 w-3.5" />
                <span>{scorecard.overall_score}/100</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setBannerOpen((v) => !v)}
              aria-expanded={bannerOpen}
              aria-label="Toggle session controls"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#5b21b6] transition hover:bg-purple-50"
            >
              <ChevronDown
                className={`h-5 w-5 transition-transform duration-200 ${
                  bannerOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>

          {/* UNIFIED 4-MODE SWITCHER BAR */}
          <div className="mx-auto max-w-4xl px-3 pb-2.5 sm:px-6">
            <div
              role="tablist"
              aria-label="Communication practice modes"
              className="grid grid-cols-4 gap-1 rounded-xl bg-purple-100/75 p-1"
            >
              {MODE_TABS.map((tab) => {
                const isSelected = activeMode === tab.mode;
                return (
                  <button
                    key={tab.mode}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      if (tab.mode !== activeMode) {
                        openModeDirectly(tab.mode);
                      }
                    }}
                    className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                      isSelected
                        ? "bg-[#5b21b6] text-white shadow-xs"
                        : "text-purple-900 hover:bg-white/70"
                    }`}
                  >
                    <ModeIcon mode={tab.mode} className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.short}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DROPDOWN PANEL */}
          {bannerOpen && (
            <div className="border-t border-purple-100 bg-purple-50/85 px-3 py-3.5 sm:px-6">
              <div className="mx-auto max-w-3xl space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-900">
                        Difficulty Level
                      </p>
                      <div className="mt-1 grid grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-purple-200/80">
                        {DIFFICULTIES.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              setDifficulty(d);
                              void persistSessionPref({ difficulty: d });
                              void api("/communication/prefs", {
                                method: "PATCH",
                                body: JSON.stringify({ comm_level: d }),
                              }).catch(() => {
                                // Best-effort cloud sync
                              });
                            }}
                            className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
                              difficulty === d
                                ? "bg-[#5b21b6] text-white"
                                : "text-purple-900 hover:bg-purple-50"
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-900">
                        Coaching Hints Language
                      </p>
                      <div className="mt-1 grid grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-purple-200/80">
                        {LANG_OPTIONS.map((opt) => (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => {
                              setLanguageHint(opt.code);
                              void persistSessionPref({ language_hint: opt.code });
                            }}
                            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                              languageHint === opt.code
                                ? "bg-[#5b21b6] text-white"
                                : "text-purple-900 hover:bg-purple-50"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                <div className="flex flex-wrap items-center gap-2">


                  {hasScorecard && (
                    <button
                      type="button"
                      onClick={() => {
                        setBannerOpen(false);
                        setScoreModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-50"
                    >
                      <Award className="h-3.5 w-3.5" />
                      Latest Score ({scorecard?.overall_score}/100)
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleFinishSession}
                    disabled={
                      busyKey === "finish" ||
                      busyKey === "turn" ||
                      !activeSession ||
                      userTurnCount === 0 ||
                      !hasNewTurnsSinceScore
                    }
                    title={
                      !hasNewTurnsSinceScore
                        ? "Send a new message before re-scoring"
                        : hasScorecard
                        ? "Re-score full conversation from the start"
                        : "Score this conversation"
                    }
                    className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-45"
                  >
                    {busyKey === "finish" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Award className="h-3.5 w-3.5" />
                    )}
                    {busyKey === "finish"
                      ? "Scoring..."
                      : hasScorecard
                      ? "Update Score"
                      : "Score Chat"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RECENT CONVERSATIONS SLIDE-OVER DRAWER */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
              onClick={() => setDrawerOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-purple-100 px-4 py-3.5">
                <h2 className="text-sm font-bold text-[#5b21b6]">Recent Conversations</h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="rounded-lg p-1 text-zinc-500 hover:bg-purple-50 hover:text-[#5b21b6]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 border-b border-purple-100 p-3">
                <button
                  type="button"
                  onClick={() => openModeDirectly(activeMode)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#5b21b6] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#4c1d95]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New {modeTitle}
                </button>
                <button
                  type="button"
                  onClick={openSuggestionsView}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Suggestions
                </button>
                <Link
                  href="/dashboard"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-purple-50 hover:text-[#5b21b6]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Home
                </Link>
                {sessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearEmptySessions()}
                    disabled={busyKey === "clear-empty"}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-600 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    {busyKey === "clear-empty" ? "Clearing..." : "Clear empty chats"}
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {modeSessions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-zinc-500">
                    No previous {modeTitle.toLowerCase()} conversations yet.
                  </p>
                ) : (
                  modeSessions.map((s) => {
                    const isCurrent = activeSession?.id === s.id;
                    return (
                      <div
                        key={s.id}
                        className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                          isCurrent
                            ? "border-[#5b21b6] bg-purple-50"
                            : "border-purple-100 bg-white hover:border-purple-300"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenExistingSession(s.id)}
                          disabled={busyKey === `open-${s.id}`}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="line-clamp-2 text-xs font-semibold text-[#140d29]">
                            {s.scenario}
                          </p>
                          <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500">
                            <span>{formatDate(s.created_at)}</span>
                            {typeof s.overall_score === "number" && (
                              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">
                                {s.overall_score}/100
                              </span>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(s.id)}
                          disabled={busyKey === `del-${s.id}`}
                          aria-label="Delete conversation"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        )}

        {/* UNSAVED CALL RECOVERY BANNER */}
        {unsavedCall && (
          <div className="mx-auto mt-3 w-full max-w-3xl px-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <span>An unsaved live call transcript was found on this device.</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRetryUnsavedCall()}
                  disabled={busyKey === "retry-unsaved"}
                  className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {busyKey === "retry-unsaved" ? "Saving..." : "Retry Save"}
                </button>
                <button
                  type="button"
                  onClick={dismissUnsavedCall}
                  className="rounded-lg border border-amber-300 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ERROR BANNER */}
        {error && (
          <div className="mx-auto mt-3 w-full max-w-3xl px-3 sm:px-6">
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 sm:text-sm">
              {error}
            </div>
          </div>
        )}

        {/* CLOSABLE SCORECARD OVERLAY POP-UP */}
        {scoreModalOpen && scorecard && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-6"
            onClick={closeScoreModal}
            role="dialog"
            aria-modal="true"
            aria-label="Communication Report"
          >
            <div
              className="relative max-h-[88dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-purple-200 bg-white p-5 shadow-2xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={closeScoreModal}
                aria-label="Close scorecard"
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-purple-100 text-zinc-500 transition hover:bg-purple-50 hover:text-[#5b21b6]"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-50 pb-5 pr-8">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-[#5b21b6]">
                    <Award className="h-3.5 w-3.5" /> Latest Scorecard
                  </span>
                  <h2 className="mt-2 text-xl font-bold text-[#140d29]">
                    Communication Report
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-zinc-600">{scorecard.summary}</p>
                </div>

                <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#5b21b6] to-[#7c3aed] text-white shadow-md sm:h-24 sm:w-24">
                  <span className="text-2xl font-extrabold leading-none sm:text-3xl">
                    {scorecard.overall_score}
                  </span>
                  <span className="mt-1 text-[10px] font-medium text-purple-100 sm:text-[11px]">
                    out of 100
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {(
                  [
                    { key: "grammar", label: "Grammar" },
                    { key: "fluency", label: "Fluency" },
                    { key: "vocabulary", label: "Vocabulary" },
                    { key: "structure", label: "Structure" },
                  ] as const
                ).map((dim) => {
                  const val = scorecard.scores[dim.key] ?? 0;
                  return (
                    <div
                      key={dim.key}
                      className="rounded-2xl border border-purple-100 bg-purple-50/40 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-purple-900">{dim.label}</span>
                        <span className="text-sm font-bold text-[#5b21b6]">{val}/10</span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-purple-100">
                        <div
                          className="h-full rounded-full bg-[#5b21b6]"
                          style={{ width: `${Math.min(100, val * 10)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Strengths
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-zinc-700">
                    {(scorecard.strengths ?? []).map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800">
                    Focus Areas
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-zinc-700">
                    {(scorecard.improvements ?? []).map((imp, idx) => (
                      <li key={idx}>{imp}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {scorecard.top_rewrites && scorecard.top_rewrites.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#5b21b6]">
                    Top Phrasing Upgrades
                  </h3>
                  {scorecard.top_rewrites.map((rw, idx) => {
                    const rwId = `rewrite-${idx}`;
                    return (
                      <div
                        key={idx}
                        className="rounded-2xl border border-purple-100 bg-purple-50/30 p-3.5 text-sm"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-xs text-zinc-500">
                              <span className="font-semibold text-zinc-700">You said:</span> {rw.said}
                            </p>
                            <p className="font-semibold text-[#3b0764]">
                              <span className="text-[#5b21b6]">Better:</span> {rw.better}
                            </p>
                            {rw.why && <p className="text-xs text-zinc-600">{rw.why}</p>}
                          </div>
                          {ttsSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                speakingMsgId === rwId || ttsLoadingId === rwId
                                  ? stopSpeaking()
                                  : speakText(rw.better, rwId)
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5b21b6] hover:bg-purple-50"
                            >
                              {ttsLoadingId === rwId ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin" /> Loading
                                </>
                              ) : speakingMsgId === rwId ? (
                                <>
                                  <Square className="h-3 w-3" /> Stop
                                </>
                              ) : (
                                <>
                                  <Play className="h-3 w-3" /> Repeat
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {scorecard.next_drill && (
                <p className="mt-5 rounded-2xl border border-purple-100 bg-purple-50/50 px-4 py-3 text-xs text-purple-950">
                  <span className="font-bold text-[#5b21b6]">Next Drill: </span>
                  {scorecard.next_drill}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={closeScoreModal}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#5b21b6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4c1d95]"
                >
                  Continue Chat
                </button>
                <button
                  type="button"
                  onClick={() => openModeDirectly(activeMode)}
                  className="inline-flex items-center gap-2 rounded-xl border border-purple-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#5b21b6] transition hover:bg-purple-50"
                >
                  <Plus className="h-4 w-4" />
                  New Practice
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FULL-SCREEN CONVERSATION STREAM */}
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-3 pb-48 pt-4 sm:px-6 lg:pb-8">
            <div className="flex-1 space-y-5">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const fb = msg.correction_json;
                const betterId = `${msg.id}-better`;
                const fillerWordsLabel =
                  fb?.fillers_found && fb.fillers_found.length > 0
                    ? fb.fillers_found.map((f) => f.word).join(", ")
                    : "";

                if (!isUser) {
                  return (
                    <div key={msg.id} className="space-y-2">
                      <div className="rounded-2xl border border-purple-100/90 bg-purple-50/45 px-4 py-3.5 text-[15px] leading-relaxed text-zinc-800">
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-purple-100/80 pt-2 text-[11px] text-zinc-500">
                          <span>
                            {msg.model && msg.model !== "opener"
                              ? `Coach \u00b7 ${msg.model}`
                              : "Coach"}
                          </span>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              aria-label="Copy coach message"
                              title="Copy"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition hover:bg-purple-100/80 hover:text-[#5b21b6]"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {ttsSupported && (
                              <button
                                type="button"
                                onClick={() =>
                                  speakingMsgId === msg.id || ttsLoadingId === msg.id
                                    ? stopSpeaking()
                                    : speakText(msg.content, msg.id)
                                }
                                className="inline-flex items-center gap-1 font-semibold text-[#5b21b6] hover:underline"
                              >
                                {ttsLoadingId === msg.id ? (
                                  <>
                                    <Loader2 className="h-3 w-3 animate-spin" /> Loading
                                  </>
                                ) : speakingMsgId === msg.id ? (
                                  <>
                                    <Square className="h-3 w-3" /> Stop
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3" /> Listen
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const isEditing = editingMsgId === msg.id;
                const isSelected = selectedMsgId === msg.id;
                const canEdit = Boolean(
                  activeSession && !msg.pending && busyKey !== "turn"
                );
                const hasStructureHint = Boolean(fb?.structure_hint && fb.structure_hint.trim());
                const fillerCount = msg.filler_count ?? 0;
                const hasCrutches = fillerCount > 0;
                const hasAnyBadge = hasCrutches || Boolean(fb?.is_clean);
                const hasFeedbackContent = Boolean(
                  hasAnyBadge ||
                  (fb?.better_version && !fb.is_clean) ||
                  fb?.key_fix ||
                  hasStructureHint ||
                  fb?.vocab_upgrade ||
                  fb?.helper_hint
                );

                return (
                  <div key={msg.id} className="flex flex-col items-end space-y-2">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (msg.pending) return;
                        setSelectedMsgId((curr) => (curr === msg.id ? null : msg.id));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (!msg.pending) {
                            setSelectedMsgId((curr) => (curr === msg.id ? null : msg.id));
                          }
                        }
                      }}
                      onTouchStart={() => {
                        if (msg.pending) return;
                        clearLongPress();
                        longPressTimerRef.current = window.setTimeout(() => {
                          setSelectedMsgId(msg.id);
                        }, 380);
                      }}
                      onTouchEnd={clearLongPress}
                      onTouchMove={clearLongPress}
                      onContextMenu={(e) => {
                        if (msg.pending) return;
                        e.preventDefault();
                        setSelectedMsgId(msg.id);
                      }}
                      className={`max-w-[92%] cursor-pointer select-text rounded-2xl bg-[#5b21b6] px-4 py-3 text-[15px] leading-relaxed text-white transition active:scale-[0.99] sm:max-w-[82%] ${
                        msg.pending ? "opacity-80" : ""
                      } ${
                        isEditing
                          ? "ring-2 ring-purple-400 ring-offset-2"
                          : isSelected
                          ? "ring-2 ring-purple-300 ring-offset-1"
                          : ""
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>

                    {isSelected && !msg.pending && (
                      <div className="flex items-center gap-1 rounded-full border border-purple-200 bg-white p-1 shadow-sm">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg.id, msg.content)}
                          aria-label="Copy message"
                          title="Copy"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-700 transition hover:bg-purple-50 hover:text-[#5b21b6]"
                        >
                          {copiedMsgId === msg.id ? (
                            <Check className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => startEditingMessage(msg)}
                            aria-label="Edit message"
                            title="Edit"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5b21b6] transition hover:bg-purple-50"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* FULL-WIDTH FEEDBACK CARD (actionable items only; hides empty cards) */}
                    {!msg.pending && hasFeedbackContent && (
                      <div className="w-full space-y-1.5 rounded-2xl border border-purple-100 bg-purple-50/45 p-3.5 text-xs">
                        {hasAnyBadge && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {hasCrutches && (
                              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800">
                                {fillerCount} filler word{fillerCount === 1 ? "" : "s"}
                                {fillerWordsLabel ? ` (${fillerWordsLabel})` : ""}
                              </span>
                            )}
                            {fb?.is_clean && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" /> Natural phrasing
                              </span>
                            )}
                          </div>
                        )}

                        {fb?.better_version && !fb.is_clean && (
                          <div className="flex items-start justify-between gap-2 rounded-xl bg-white/90 p-2.5">
                            <p className="text-zinc-800">
                              <span className="font-bold text-[#5b21b6]">Better: </span>
                              {fb.better_version}
                            </p>
                            {ttsSupported && (
                              <button
                                type="button"
                                onClick={() =>
                                  speakingMsgId === betterId || ttsLoadingId === betterId
                                    ? stopSpeaking()
                                    : speakText(fb.better_version ?? "", betterId)
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-100"
                              >
                                {ttsLoadingId === betterId ? (
                                  <>
                                    <Loader2 className="h-3 w-3 animate-spin" /> Loading
                                  </>
                                ) : speakingMsgId === betterId ? (
                                  <>
                                    <Square className="h-3 w-3" /> Stop
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3" /> Shadow
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                        {fb?.key_fix && (
                          <p className="text-zinc-600">
                            <span className="font-semibold text-zinc-800">Tip: </span>
                            {fb.key_fix}
                          </p>
                        )}
                        {(() => {
                          const secondaryCount =
                            (hasStructureHint ? 1 : 0) +
                            (fb?.vocab_upgrade ? 1 : 0) +
                            (fb?.helper_hint ? 1 : 0);
                          if (secondaryCount === 0) return null;
                          const hasPrimary = Boolean(
                            (fb?.better_version && !fb.is_clean) || fb?.key_fix
                          );
                          const isOpen = !hasPrimary || Boolean(expandedTips[msg.id]);
                          return (
                            <>
                              {hasPrimary && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedTips((prev) => ({
                                      ...prev,
                                      [msg.id]: !prev[msg.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5b21b6] hover:underline"
                                >
                                  <ChevronDown
                                    className={`h-3 w-3 transition-transform ${
                                      isOpen ? "rotate-180" : ""
                                    }`}
                                  />
                                  {isOpen
                                    ? "Hide extra tips"
                                    : `More tips (${secondaryCount})`}
                                </button>
                              )}
                              {isOpen && (
                                <div className="space-y-1.5">
                                  {hasStructureHint && (
                                    <p className="rounded-lg bg-white/90 px-2.5 py-1.5 text-purple-950 ring-1 ring-purple-100">
                                      <span className="font-semibold text-[#5b21b6]">Structure: </span>
                                      {fb?.structure_hint}
                                    </p>
                                  )}
                                  {fb?.vocab_upgrade && (
                                    <p className="text-purple-900">
                                      <span className="font-semibold">Vocab upgrade: </span>
                                      {fb.vocab_upgrade}
                                    </p>
                                  )}
                                  {fb?.helper_hint && (
                                    <p className="rounded-lg bg-white/90 px-2.5 py-1.5 text-purple-950">
                                      <span className="font-semibold text-[#5b21b6]">Helper note: </span>
                                      {fb.helper_hint}
                                    </p>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}

              {busyKey === "turn" && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-purple-100 bg-purple-50/70 px-4 py-2.5 text-xs font-semibold text-[#5b21b6]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Coach is replying...
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          </div>

        {/* LIVE VOICE CALL OVERLAY (Hands-free WebRTC) */}
        {liveCallOpen && (
          <LiveVoiceOverlay
            mode={activeMode}
            modeTitle={modeTitle}
            difficulty={difficulty}
            languageHint={languageHint}
            voice={voicePrefs.voice}
            language={voicePrefs.language}
            voiceLabel={formatVoiceChipLabel(voicePrefs)}
            existingSessionId={activeSession?.id ?? null}
            recentContext={messages
              .filter((m) => !m.pending && m.model !== "opener")
              .slice(-6)
              .map((m) => ({ role: m.role, content: m.content }))}
            onClose={() => {
              setLiveCallOpen(false);
              try {
                const rawBackup = window.localStorage.getItem(UNSAVED_CALL_STORAGE_KEY);
                if (rawBackup) {
                  const parsed = JSON.parse(rawBackup) as UnsavedCallBackup;
                  if (parsed && Array.isArray(parsed.turns) && parsed.turns.length > 0) {
                    setUnsavedCall(parsed);
                  }
                }
              } catch {
                // Ignore malformed local backup
              }
            }}
            onSaved={(payload) => void handleLiveCallSaved(payload)}
          />
        )}

        {/* FULL-WIDTH STACKED AUTO-EXPANDING COMPOSER */}
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-purple-200/80 bg-white/95 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur lg:sticky lg:z-20 lg:px-6 lg:py-3">
            <div className="mx-auto max-w-3xl">
              {showStarters && (
                <div className="mb-2 rounded-2xl border border-purple-200/80 bg-purple-50/50 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5b21b6]">
                      <ModeIcon mode={activeMode} className="h-3.5 w-3.5" />
                      {modeTitle}
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-purple-700/75">
                      {activeMode === "polisher" ? "Pick a style" : "Quick start"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-600">
                    {MODE_GOALS[activeMode]}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeMode === "polisher"
                      ? POLISH_REGISTERS.map((reg) => {
                          const selected = polishFocus?.id === reg.id;
                          return (
                            <button
                              key={reg.id}
                              type="button"
                              onClick={() => {
                                if (selected) {
                                  setPolishFocus(null);
                                  return;
                                }
                                setPolishFocus(reg);
                                if (reg.switchLangHint && languageHint === "en") {
                                  setLanguageHint(reg.switchLangHint);
                                }
                                composerInputRef.current?.focus();
                              }}
                              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                selected
                                  ? "border-[#5b21b6] bg-[#5b21b6] text-white"
                                  : "border-purple-200 bg-white text-[#5b21b6] hover:border-[#5b21b6] hover:bg-purple-100"
                              }`}
                            >
                              {reg.label}
                            </button>
                          );
                        })
                      : STARTER_CHIPS[activeMode].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => void handleSendTurn(chip.prompt)}
                            className="rounded-full border border-purple-200 bg-white px-3 py-1 text-xs font-medium text-[#5b21b6] transition hover:border-[#5b21b6] hover:bg-purple-100"
                          >
                            {chip.label}
                          </button>
                        ))}
                  </div>
                </div>
              )}

              {activeMode === "polisher" && polishFocus && !editingMsgId && (
                <div className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-purple-200 bg-purple-50 px-3 py-1 text-[11px] font-semibold text-[#5b21b6]">
                  <span>Style: {polishFocus.label}</span>
                  <button
                    type="button"
                    onClick={() => setPolishFocus(null)}
                    aria-label="Clear polish style"
                    className="text-purple-600 hover:text-purple-900"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {isRecording && (
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
                    Listening...
                  </span>
                  {interimText && (
                    <span className="min-w-0 break-words font-normal italic text-red-600">
                      {interimText}
                    </span>
                  )}
                </div>
              )}

              {editingMsgId && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs text-[#3b0764]">
                  <span className="flex items-center gap-1.5 font-semibold text-[#5b21b6]">
                    <Pencil className="h-3.5 w-3.5" />
                    Editing message &middot; replies below will update
                  </span>
                  <button
                    type="button"
                    onClick={cancelEditingMessage}
                    aria-label="Cancel edit"
                    className="rounded-lg p-1 text-purple-700 hover:bg-purple-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {callSummaryOpen &&
                recentCallSummary &&
                typeof document !== "undefined" &&
                createPortal(
                  <div
                    className="fixed inset-0 z-[9980] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-md"
                    onClick={() => setRecentCallSummary(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="call-saved-popup-title"
                  >
                    <div
                      className="w-full max-w-xs rounded-3xl border border-purple-200/90 bg-white p-5 shadow-2xl sm:max-w-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                            <CheckCircle2 className="h-5 w-5" />
                          </span>
                          <div>
                            <h3
                              id="call-saved-popup-title"
                              className="text-base font-bold text-[#140d29]"
                            >
                              Call Saved
                            </h3>
                            <p className="text-[11px] text-zinc-500">
                              Transcript is ready in your chat
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setRecentCallSummary(null)}
                          aria-label="Close and go to chat"
                          title="Close and view chat"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-purple-100 bg-purple-50/70 text-zinc-600 transition hover:bg-purple-100 hover:text-[#5b21b6]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {(recentCallSummary.studentTalkPct !== null ||
                        recentCallSummary.avgWpm !== null) ? (
                        (() => {
                        const stats = recentCallSummary;
                        if (!stats) return null;
                        const talkPct =
                          stats.studentTalkPct !== null
                            ? Math.max(0, Math.min(100, Math.round(stats.studentTalkPct)))
                            : null;
                        const coachPct = talkPct !== null ? 100 - talkPct : null;
                        const talkTip =
                          talkPct === null
                            ? ""
                            : activeMode === "viva"
                            ? talkPct < 45
                              ? "Try giving slightly longer answers."
                              : talkPct <= 85
                              ? "Good lead \u2014 nice answer length."
                              : "Strong pitch \u2014 pause for follow-ups."
                            : talkPct < 35
                            ? "Try speaking in longer sentences."
                            : talkPct <= 70
                            ? "Good back-and-forth balance."
                            : "You talked most \u2014 pause for replies too.";

                        const wpm = stats.avgWpm;
                        const speedLabel =
                          wpm === null
                            ? ""
                            : wpm < 100
                            ? "Slow & careful"
                            : wpm <= 155
                            ? "Clear, natural pace"
                            : "Fast \u2014 slow down slightly";

                        return (
                          <div className="mt-4 space-y-2.5">
                            {talkPct !== null && coachPct !== null && (
                              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#140d29]">
                                    Talk Balance
                                  </span>
                                  <span className="inline-flex items-center gap-2 text-[11px] font-semibold">
                                    <span className="inline-flex items-center gap-1 text-emerald-800">
                                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                      You {talkPct}%
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[#5b21b6]">
                                      <span className="h-2 w-2 rounded-full bg-purple-400" />
                                      Coach {coachPct}%
                                    </span>
                                  </span>
                                </div>
                                <div
                                  className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-purple-200/80"
                                  role="img"
                                  aria-label={`You talked ${talkPct} percent and coach talked ${coachPct} percent`}
                                >
                                  <div
                                    className="h-full bg-emerald-500 transition-all"
                                    style={{ width: `${talkPct}%` }}
                                  />
                                </div>
                                <p className="mt-1.5 text-[11px] font-medium text-emerald-900/90">
                                  {talkTip}
                                </p>
                              </div>
                            )}

                            {wpm !== null && (
                              <div className="flex items-center justify-between gap-3 rounded-2xl border border-purple-100 bg-purple-50/60 px-3 py-2.5">
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-[#140d29]">
                                    Speaking Speed
                                  </p>
                                  <p className="text-[11px] text-purple-900/80">
                                    {speedLabel}
                                  </p>
                                </div>
                                <span className="shrink-0 text-sm font-bold text-[#5b21b6]">
                                  ~{wpm}{" "}
                                  <span className="text-[11px] font-semibold">words/min</span>
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })()
                      ) : (
                        <div className="mt-4 rounded-2xl border border-purple-100 bg-purple-50/50 px-3 py-2.5 text-center text-xs font-medium text-purple-900">
                          {recentCallSummary.userTurns} spoken{" "}
                          {recentCallSummary.userTurns === 1 ? "turn" : "turns"} saved
                          {recentCallSummary.userWords > 0
                            ? ` · ${recentCallSummary.userWords} words`
                            : ""}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setRecentCallSummary(null);
                          void handleFinishSession();
                        }}
                        disabled={busyKey === "finish" || busyKey === "turn"}
                        className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#5b21b6] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4c1d95] disabled:opacity-50"
                      >
                        {busyKey === "finish" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Award className="h-4 w-4" />
                        )}
                        {busyKey === "finish" ? "Scoring..." : "Score This Call"}
                      </button>
                    </div>
                  </div>,
                  document.body
                )}

              {ttsNotice && (
                <div className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-purple-200/80 bg-purple-50/80 px-3 py-1 text-[11px] font-medium text-purple-900">
                  <span>{ttsNotice}</span>
                  <button
                    type="button"
                    onClick={() => setTtsNotice("")}
                    aria-label="Dismiss voice notice"
                    className="text-purple-600 hover:text-purple-900"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-1.5 rounded-2xl border border-purple-200 bg-purple-50/25 p-2 focus-within:border-[#5b21b6] focus-within:bg-white">
                <textarea
                  ref={composerInputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onInput={resizeComposer}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (busyKey !== "turn") void handleSendTurn();
                    } else if (e.key === "Escape" && editingMsgId) {
                      e.preventDefault();
                      cancelEditingMessage();
                    }
                  }}
                  rows={1}
                  placeholder={
                    editingMsgId
                      ? "Edit your message..."
                      : activeMode === "polisher" && polishFocus
                      ? polishFocus.placeholder
                      : speechSupported
                      ? MODE_PLACEHOLDERS[activeMode].speech
                      : MODE_PLACEHOLDERS[activeMode].textOnly
                  }
                  className="sb-autogrow max-h-36 min-h-[38px] w-full resize-none overflow-y-auto bg-transparent px-2.5 py-2 text-sm leading-5 text-zinc-800 outline-none"
                />

                {/* sb-composer-actions */}
                <div
                  className={`grid w-full gap-1.5 ${
                    speechSupported
                      ? "grid-cols-[minmax(0,1.45fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1fr)]"
                      : "grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecordingRef.current) stopRecording(true);
                      stopSpeaking();
                      setBannerOpen(false);
                      setVoicePickerOpen(true);
                    }}
                    aria-label="Choose voice and accent"
                    title="Voice & Accent (Speak + Listen)"
                    className="inline-flex h-10 w-full min-w-0 items-center justify-center gap-1 rounded-xl border border-purple-200 bg-white px-1.5 text-[11px] font-semibold text-[#5b21b6] transition hover:bg-purple-50 disabled:opacity-45"
                  >
                    <Volume2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 truncate">{voicePrefs.voice}</span>
                    <span className="h-3.5 w-px shrink-0 bg-purple-300" aria-hidden="true" />
                    <span className="shrink-0 text-[10px] font-bold leading-none text-purple-600/90">
                      {getAccentOption(voicePrefs.language).short}
                    </span>
                  </button>

                  {speechSupported && (
                    <button
                      type="button"
                      onClick={toggleRecording}
                      disabled={busyKey === "turn"}
                      aria-label={isRecording ? "Stop dictation" : "Voice typing"}
                      title={isRecording ? "Stop dictation" : "Dictate into text box"}
                      className={`inline-flex h-10 w-full min-w-0 items-center justify-center rounded-xl transition disabled:opacity-45 ${
                        isRecording
                          ? "bg-red-600 text-white hover:bg-red-700"
                          : "border border-purple-200 bg-white text-[#5b21b6] hover:bg-purple-50"
                      }`}
                    >
                      {isRecording ? (
                        <MicOff className="h-4 w-4 shrink-0" />
                      ) : (
                        <Mic className="h-4 w-4 shrink-0" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (isRecordingRef.current) stopRecording(true);
                      stopSpeaking();
                      setBannerOpen(false);
                      setError("");
                      setLiveCallOpen(true);
                    }}
                    disabled={busyKey === "turn"}
                    aria-label="Start live voice call"
                    title="Live voice call"
                    className="inline-flex h-10 w-full min-w-0 items-center justify-center gap-1 rounded-xl bg-purple-100 px-2 text-xs font-semibold text-[#5b21b6] transition hover:bg-purple-200/80 disabled:opacity-45"
                  >
                    <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Speak</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSendTurn()}
                    disabled={busyKey === "turn" || (!draft.trim() && !interimText.trim())}
                    aria-label="Send"
                    className="inline-flex h-10 w-full min-w-0 items-center justify-center gap-1 rounded-xl bg-[#5b21b6] px-2 text-xs font-semibold text-white transition hover:bg-[#4c1d95] disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Send</span>
                  </button>
                </div>

                <VoicePickerModal
                  open={voicePickerOpen}
                  prefs={voicePrefs}
                  previewKey={speakingMsgId}
                  previewLoadingKey={ttsLoadingId}
                  onChange={updateVoicePrefs}
                  onPreview={handlePreviewVoice}
                  onStopPreview={stopSpeaking}
                  onClose={() => setVoicePickerOpen(false)}
                  onStartSpeak={() => {
                    setVoicePickerOpen(false);
                    if (isRecordingRef.current) stopRecording(true);
                    stopSpeaking();
                    setBannerOpen(false);
                    setError("");
                    setLiveCallOpen(true);
                  }}
                />
              </div>
            </div>
          </div>
      </div>
    );
  }

  // =====================================================================
  // VIEW 2: SUGGESTIONS REPORT
  // =====================================================================
  {
    const dims = suggestions?.dimensions;
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={exitSuggestions}
            aria-label="Back to Communication Studio"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-200 bg-white text-[#5b21b6] shadow-2xs transition hover:bg-purple-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#5b21b6]">Suggestions</h1>
            <p className="text-xs text-zinc-600 sm:text-sm">
              Improvements and recurring mistakes across conversation, GD, viva, grammar, fluency, and structure.
            </p>
          </div>
        </div>

        {loadingSuggestions ? (
          <div className="rounded-3xl border border-purple-100 bg-white p-10 text-center text-sm text-[#5b21b6]">
            Analyzing your practice history...
          </div>
        ) : !suggestions || !suggestions.has_data ? (
          <div className="rounded-3xl border border-purple-100 bg-white p-8 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-[#5b21b6]" />
            <h2 className="mt-3 text-base font-bold text-[#140d29]">
              No communication insights yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-zinc-600">
              Start a quick practice in AI Conversation, Group Discussion, Viva &amp; Pitch, or Grammar Polisher. Your mistakes, filler words, and personalized improvement tips will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <section className="rounded-3xl border border-purple-100 bg-white p-5 shadow-2xs">
              <h2 className="text-sm font-bold text-[#5b21b6]">
                Skill Breakdown (Fluency, Grammar, Structure &amp; Vocabulary)
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    { key: "fluency", label: "Fluency" },
                    { key: "grammar", label: "Grammar" },
                    { key: "structure", label: "Structure" },
                    { key: "vocabulary", label: "Vocabulary" },
                  ] as const
                ).map((d) => {
                  const val = dims?.[d.key] ?? null;
                  return (
                    <div
                      key={d.key}
                      className="rounded-2xl border border-purple-100 bg-purple-50/40 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-purple-900">{d.label}</span>
                        <span className="text-sm font-bold text-[#5b21b6]">
                          {val !== null ? `${val}/10` : "\u2014"}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-purple-100">
                        <div
                          className="h-full rounded-full bg-[#5b21b6]"
                          style={{ width: `${val !== null ? Math.min(100, val * 10) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {(() => {
                const rawWpm = suggestions.avg_wpm;
                const wpm = typeof rawWpm === "number" ? Math.round(rawWpm) : null;
                const speedLabel =
                  wpm === null
                    ? "Use Mic or a live Speak call to measure your pace"
                    : wpm < 100
                    ? "Slow & careful"
                    : wpm <= 155
                    ? "Clear, natural pace"
                    : "Fast \u2014 slow down slightly";
                return (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-purple-100 bg-purple-50/60 px-4 py-3">
                    <div>
                      <p className="text-xs font-bold text-[#140d29]">Speaking Speed</p>
                      <p className="text-[11px] text-purple-900/80">{speedLabel}</p>
                    </div>
                    <span className="text-sm font-bold text-[#5b21b6]">
                      {wpm !== null ? (
                        <>
                          ~{wpm} <span className="text-xs font-semibold">words/min</span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-zinc-500">Not measured yet</span>
                      )}
                    </span>
                  </div>
                );
              })()}

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {suggestions.mode_summary.map((ms) => (
                  <button
                    key={ms.mode}
                    type="button"
                    onClick={() => openModeDirectly(ms.mode)}
                    className="rounded-xl border border-purple-100/80 bg-zinc-50/70 px-3 py-2 text-left text-xs transition hover:border-[#5b21b6] hover:bg-purple-50/60"
                  >
                    <p className="font-semibold text-[#140d29]">{ms.label}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {ms.sessions} session{ms.sessions === 1 ? "" : "s"}
                      {ms.avg_score !== null ? ` \u00b7 Avg ${ms.avg_score}/100` : ""}
                    </p>
                    <span className="mt-1 inline-block text-[10px] font-semibold text-[#5b21b6]">
                      Practice this
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <section className="rounded-3xl border border-amber-100 bg-white p-5 shadow-2xs">
                <h2 className="text-sm font-bold text-amber-800">What Needs Improvement</h2>
                {suggestions.improvements.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-500">
                    Score a session from the top dropdown to generate detailed improvement points.
                  </p>
                ) : (
                  <ul className="mt-2.5 list-disc space-y-2 pl-4 text-sm text-zinc-700">
                    {suggestions.improvements.map((imp, idx) => (
                      <li key={idx}>{imp}</li>
                    ))}
                  </ul>
                )}

                {suggestions.top_crutches.length > 0 && (
                  <div className="mt-4 border-t border-amber-100 pt-3">
                    <p className="text-xs font-semibold text-amber-900">
                      Repeated Filler Words:
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {suggestions.top_crutches.map((c) => (
                        <span
                          key={c.word}
                          className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200"
                        >
                          &ldquo;{c.word}&rdquo; &times;{c.count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-2xs">
                <h2 className="text-sm font-bold text-emerald-800">What You Are Doing Well</h2>
                {suggestions.strengths.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-500">
                    Complete a scored session to track your strongest speaking habits here.
                  </p>
                ) : (
                  <ul className="mt-2.5 list-disc space-y-2 pl-4 text-sm text-zinc-700">
                    {suggestions.strengths.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="rounded-3xl border border-purple-100 bg-white p-5 shadow-2xs">
              <h2 className="text-sm font-bold text-[#5b21b6]">
                Recent Mistakes &amp; Better Ways to Say Them
              </h2>
              {suggestions.recent_mistakes.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-500">
                  No phrasing corrections recorded yet. Keep practicing and any grammar or clarity upgrades will appear here.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {suggestions.recent_mistakes.map((m, idx) => {
                    const mId = `sugg-mistake-${idx}`;
                    return (
                      <div
                        key={idx}
                        className="rounded-2xl border border-purple-100 bg-purple-50/35 p-3.5 text-sm"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <span className="inline-block rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-[#5b21b6]">
                              {m.mode}
                            </span>
                            <p className="text-xs text-zinc-500">
                              <span className="font-semibold text-zinc-700">You said:</span> {m.said}
                            </p>
                            <p className="font-semibold text-[#3b0764]">
                              <span className="text-[#5b21b6]">Better:</span> {m.better}
                            </p>
                            {m.why && <p className="text-xs text-zinc-600">{m.why}</p>}
                          </div>

                          {ttsSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                speakingMsgId === mId || ttsLoadingId === mId
                                  ? stopSpeaking()
                                  : speakText(m.better, mId)
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5b21b6] hover:bg-purple-50"
                            >
                              {ttsLoadingId === mId ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin" /> Loading
                                </>
                              ) : speakingMsgId === mId ? (
                                <>
                                  <Square className="h-3 w-3" /> Stop
                                </>
                              ) : (
                                <>
                                  <Play className="h-3 w-3" /> Listen
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    );
  }

  // ================
}
