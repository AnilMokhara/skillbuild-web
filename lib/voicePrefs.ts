export type VoiceAccentCode = "en-IN" | "en-US" | "en-GB" | "en-AU";

export type VoiceId =
  | "Fola"
  | "Aoede"
  | "Callirrhoe"
  | "Achird"
  | "Alnilam"
  | "Achernar";

export type VoicePrefs = {
  voice: VoiceId;
  language: VoiceAccentCode;
};

export type AccentOption = {
  code: VoiceAccentCode;
  short: string;
  label: string;
  hint: string;
};

export type VoiceOption = {
  id: VoiceId;
  label: string;
  trait: string;
  gender: "Female" | "Male";
};

export const VOICE_PREFS_STORAGE_KEY = "sb_comm_voice_prefs_v1";

export const DEFAULT_VOICE_PREFS: VoicePrefs = {
  voice: "Fola",
  language: "en-US",
};

export const ACCENT_OPTIONS: AccentOption[] = [
  {
    code: "en-IN",
    short: "IN",
    label: "Indian English",
    hint: "Clear Indian English cadence for campus & local placements.",
  },
  {
    code: "en-US",
    short: "US",
    label: "US English",
    hint: "General American English for global tech interviews.",
  },
  {
    code: "en-GB",
    short: "UK",
    label: "British English",
    hint: "British English accent for international teams & exams.",
  },
  {
    code: "en-AU",
    short: "AU",
    label: "Australian English",
    hint: "Australian English accent for broader listening practice.",
  },
];

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: "Fola", label: "Fola", trait: "Warm & clear \u00b7 Default", gender: "Female" },
  { id: "Aoede", label: "Aoede", trait: "Bright host", gender: "Female" },
  { id: "Callirrhoe", label: "Callirrhoe", trait: "Friendly peer", gender: "Female" },
  { id: "Achird", label: "Achird", trait: "Warm peer", gender: "Male" },
  { id: "Alnilam", label: "Alnilam", trait: "Steady advisor", gender: "Male" },
  { id: "Achernar", label: "Achernar", trait: "Calm narrator", gender: "Female" },
];

export function isValidVoiceId(val: unknown): val is VoiceId {
  return VOICE_OPTIONS.some((v) => v.id === val);
}

export function isValidAccentCode(val: unknown): val is VoiceAccentCode {
  return ACCENT_OPTIONS.some((a) => a.code === val);
}

export function getAccentOption(code: VoiceAccentCode): AccentOption {
  return ACCENT_OPTIONS.find((a) => a.code === code) ?? ACCENT_OPTIONS[1];
}

export function getVoiceOption(id: VoiceId): VoiceOption {
  return VOICE_OPTIONS.find((v) => v.id === id) ?? VOICE_OPTIONS[0];
}

export function formatVoiceChipLabel(prefs: VoicePrefs): string {
  const accent = getAccentOption(prefs.language);
  return `${prefs.voice} \u00b7 ${accent.short}`;
}

export function loadVoicePrefs(): VoicePrefs {
  if (typeof window === "undefined") return DEFAULT_VOICE_PREFS;
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    const parsed = JSON.parse(raw) as Partial<VoicePrefs>;
    return {
      voice: isValidVoiceId(parsed?.voice) ? parsed.voice : DEFAULT_VOICE_PREFS.voice,
      language: isValidAccentCode(parsed?.language)
        ? parsed.language
        : DEFAULT_VOICE_PREFS.language,
    };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

export function saveVoicePrefs(prefs: VoicePrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
const STATIC_VOICE_FILES: Record<VoiceId, string> = {
  Fola: "/voices/fola.wav",
  Aoede: "/voices/aoede.wav",
  Callirrhoe: "/voices/callirrhoe.wav",
  Achird: "/voices/achird.wav",
  Alnilam: "/voices/alnilam.wav",
  Achernar: "/voices/achernar.wav",
};

export function getStaticVoicePreviewUrl(
  voice: VoiceId,
  language?: VoiceAccentCode
): string {
  const base = STATIC_VOICE_FILES[voice] ?? "/voices/fola.wav";
  if (!language) return base;
  return `/voices/${voice.toLowerCase()}-${language}.wav?v=2`;
}

export function getStaticVoiceFallbackUrl(voice: VoiceId): string {
  return STATIC_VOICE_FILES[voice] ?? "/voices/fola.wav";
}
