"use client";

import { useRouter } from "next/navigation";

import { useCallback, useEffect, useRef, useState } from "react";
import { GoogleGenAI, InteractionWebRTCTransport } from "@google/genai";
import {
  Check,
  Copy,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneOff,
  Play,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { api } from "@/lib/api";

export type LiveTurn = {
  role: "user" | "assistant";
  content: string;
  duration_sec?: number;
};

export type LiveCallStats = {
  studentTalkPct: number | null;
  avgWpm: number | null;
  userWords: number;
  userTurns: number;
};

type CaptionRow = {
  id: string;
  role: "user" | "assistant";
  text: string;
  interim: string;
  done: boolean;
  startedAt?: number;
  lastDeltaAt?: number;
  endedAt?: number;
};

type CallStatus =
  | "connecting"
  | "listening"
  | "speaking"
  | "paused"
  | "reconnecting"
  | "saving"
  | "save_error"
  | "error";

export const UNSAVED_CALL_STORAGE_KEY = "sb_comm_unsaved_call";
const MAX_RECONNECT_ATTEMPTS = 3;
const CALL_WARN_SEC = 14 * 60;
const CALL_MAX_SEC = 15 * 60;

interface LiveVoiceOverlayProps {
  mode: "conversation" | "gd" | "viva" | "polisher";
  modeTitle: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  languageHint: string;
  voice?: string;
  language?: string;
  voiceLabel?: string;
  existingSessionId?: string | null;
  recentContext?: LiveTurn[];
  onClose: () => void;
  onSaved: (payload: {
    session: Record<string, unknown>;
    messages: Record<string, unknown>[];
    shouldScore: boolean;
    callStats?: LiveCallStats;
  }) => void;
}

type LiveSessionLike = {
  transport?: {
    setAudioEnabled?: (enabled: boolean) => void;
  };
  receive: () => AsyncIterable<unknown>;
  complete?: () => Promise<void>;
  detach?: () => void;
};

type CallAudioMode = "speaker" | "earpiece";
type CallAudioPluginLike = {
  setRoute: (options: { mode: CallAudioMode }) => Promise<{ mode: string; applied: boolean }>;
  clearRoute: () => Promise<{ cleared: boolean }>;
  getRoute: () => Promise<{ mode: string; hasEarpiece: boolean }>;
};

function getCallAudioPlugin(): CallAudioPluginLike | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    Capacitor?: {
      Plugins?: {
        CallAudio?: CallAudioPluginLike;
      };
    };
  };
  return win.Capacitor?.Plugins?.CallAudio ?? null;
}

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function estimateRowDurationSec(r: CaptionRow): number | undefined {
  if (!r.startedAt) return undefined;
  const spanDelta =
    r.lastDeltaAt && r.lastDeltaAt > r.startedAt ? (r.lastDeltaAt - r.startedAt) / 1000 : 0;
  const endRef = r.endedAt ?? Date.now();
  const spanStop = endRef > r.startedAt ? (endRef - r.startedAt) / 1000 : 0;

  let sec = 0;
  if (spanDelta >= 0.35) {
    sec = spanDelta + 0.55;
  } else if (spanStop >= 0.5) {
    sec = Math.max(0.6, spanStop - 0.7);
  }
  if (sec < 0.45) return undefined;
  return Math.round(Math.min(300, sec) * 100) / 100;
}

function mergeCaptionTurns(rows: CaptionRow[]): LiveTurn[] {
  const out: LiveTurn[] = [];
  for (const r of rows) {
    const combined = `${r.text}${r.interim ? (r.text ? " " : "") + r.interim : ""}`
      .replace(/\s+/g, " ")
      .trim();
    if (!combined) continue;
    const dur = estimateRowDurationSec(r);
    const prev = out[out.length - 1];
    if (prev && prev.role === r.role) {
      prev.content = `${prev.content} ${combined}`.trim();
      if (typeof dur === "number") {
        prev.duration_sec = Math.round(((prev.duration_sec ?? 0) + dur) * 100) / 100;
      }
    } else {
      out.push(
        typeof dur === "number"
          ? { role: r.role, content: combined, duration_sec: dur }
          : { role: r.role, content: combined }
      );
    }
  }
  return out;
}

function computeCallStats(turns: LiveTurn[]): LiveCallStats {
  let userSec = 0;
  let coachSec = 0;
  let userWords = 0;
  let userTurns = 0;
  for (const t of turns) {
    const words = t.content.split(/\s+/).filter(Boolean).length;
    const dur = typeof t.duration_sec === "number" && t.duration_sec > 0 ? t.duration_sec : 0;
    if (t.role === "user") {
      userTurns += 1;
      userWords += words;
      userSec += dur;
    } else {
      coachSec += dur;
    }
  }
  const totalSec = userSec + coachSec;
  const studentTalkPct =
    totalSec >= 3 ? Math.round((userSec / totalSec) * 100) : null;
  let avgWpm: number | null = null;
  if (userWords >= 8 && userSec >= 3) {
    const rawWpm = Math.round((userWords / userSec) * 60);
    if (rawWpm >= 30 && rawWpm <= 260) {
      avgWpm = rawWpm;
    }
  }
  return { studentTalkPct, avgWpm, userWords, userTurns };
}

async function readDetail(res: Response, fallback: string): Promise<string> {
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

export default function LiveVoiceOverlay({
  mode,
  modeTitle,
  difficulty,
  languageHint,
  voice = "Fola",
  language = "en-US",
  voiceLabel,
  existingSessionId,
  recentContext,
  onClose,
  onSaved,
}: LiveVoiceOverlayProps) {
  const router = useRouter();
  const [status, setStatus] = useState<CallStatus>("connecting");
  const [muted, setMuted] = useState(false);
  const [hasNativeAudio, setHasNativeAudio] = useState(false);
  const [audioRoute, setAudioRoute] = useState<CallAudioMode>("speaker");
  const [errorMsg, setErrorMsg] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [captions, setCaptions] = useState<CaptionRow[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  // Keep latest props in refs so parent re-renders NEVER tear down the live WebRTC call
  const modeRef = useRef(mode);
  const difficultyRef = useRef(difficulty);
  const languageHintRef = useRef(languageHint);
  const voiceRef = useRef(voice);
  const languageRef = useRef(language);
  const existingSessionIdRef = useRef(existingSessionId);
  const recentContextRef = useRef(recentContext);
  const onCloseRef = useRef(onClose);
  const onSavedRef = useRef(onSaved);

  useEffect(() => {
    modeRef.current = mode;
    difficultyRef.current = difficulty;
    languageHintRef.current = languageHint;
    voiceRef.current = voice;
    languageRef.current = language;
    existingSessionIdRef.current = existingSessionId;
    recentContextRef.current = recentContext;
    onCloseRef.current = onClose;
    onSavedRef.current = onSaved;
  });

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const sessionRef = useRef<LiveSessionLike | null>(null);
  const captionsRef = useRef<CaptionRow[]>([]);
  const unsavedTurnsRef = useRef<LiveTurn[]>([]);
  const endingRef = useRef(false);
  const pausedRef = useRef(false);
  const savedRef = useRef(false);
  const mutedRef = useRef(false);
  const audioRouteRef = useRef<CallAudioMode>("speaker");
  const bootRunIdRef = useRef(0);
  const reconnectCountRef = useRef(0);
  const interactionIdRef = useRef<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const pushedCallHistoryRef = useRef(false);
  const ignorePopstateRef = useRef(false);
  const hangUpRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    captionsRef.current = captions;
  }, [captions]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    audioRouteRef.current = audioRoute;
  }, [audioRoute]);

  useEffect(() => {
    const plugin = getCallAudioPlugin();
    if (!plugin) return;
    plugin
      .getRoute()
      .then((res) => {
        if (res.hasEarpiece) setHasNativeAudio(true);
      })
      .catch(() => {
        setHasNativeAudio(true);
      });
  }, []);

  const flushBackup = useCallback(() => {
    if (savedRef.current) return;
    const turns = mergeCaptionTurns(captionsRef.current);
    if (turns.length === 0) return;
    try {
      window.localStorage.setItem(
        UNSAVED_CALL_STORAGE_KEY,
        JSON.stringify({
          mode: modeRef.current,
          difficulty: difficultyRef.current,
          language_hint: languageHintRef.current,
          session_id: existingSessionIdRef.current || null,
          turns,
          shouldScore: false,
          savedAt: Date.now(),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Continuously checkpoint spoken turns locally so refreshes/crashes never drop the chat
  useEffect(() => {
    if (captions.length > 0 && !savedRef.current) {
      flushBackup();
    }
  }, [captions, flushBackup]);

  const popCallHistoryIfNeeded = useCallback(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (pushedCallHistoryRef.current && params.has("call")) {
      pushedCallHistoryRef.current = false;
      ignorePopstateRef.current = true;
      window.history.back();
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx) {
      ctx.close().catch(() => {});
    }
    setMicLevel(0);
  }, []);

  const startMicMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = new AudioCtor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (endingRef.current) return;
        if (mutedRef.current || pausedRef.current) {
          setMicLevel(0);
        } else {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          setMicLevel(Math.min(1, rms * 4.5));
        }
        meterRafRef.current = window.requestAnimationFrame(tick);
      };
      meterRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Non-critical visual indicator
    }
  }, []);

  const stopTracks = useCallback(() => {
    stopMeter();
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  }, [stopMeter]);

  // Active call duration timer (pauses while call is paused) + 15-minute soft cap
  useEffect(() => {
    if (
      status === "connecting" ||
      status === "paused" ||
      status === "reconnecting" ||
      status === "error" ||
      status === "saving" ||
      status === "save_error"
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= CALL_MAX_SEC && !endingRef.current) {
          void hangUpRef.current?.();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const persistTurns = useCallback(
    async (turns: LiveTurn[]) => {
      setStatus("saving");
      setErrorMsg("");
      unsavedTurnsRef.current = turns;

      try {
        window.localStorage.setItem(
          UNSAVED_CALL_STORAGE_KEY,
          JSON.stringify({
            mode: modeRef.current,
            difficulty: difficultyRef.current,
            language_hint: languageHintRef.current,
            session_id: existingSessionIdRef.current || null,
            turns,
            shouldScore: false,
            savedAt: Date.now(),
          })
        );
      } catch {
        // Ignore storage quota errors
      }

      const callStats = computeCallStats(turns);
      try {
        const saveRes = await api("/communication/live-save", {
          method: "POST",
          body: JSON.stringify({
            mode: modeRef.current,
            difficulty: difficultyRef.current,
            language_hint: languageHintRef.current,
            session_id: existingSessionIdRef.current || null,
            student_talk_pct: callStats.studentTalkPct,
            avg_wpm: callStats.avgWpm,
            turns,
          }),
        });
        if (!saveRes.ok) {
          throw new Error(
            await readDetail(saveRes, `Could not save call transcript (${saveRes.status}).`)
          );
        }
        const data = await saveRes.json();
        savedRef.current = true;
        try {
          window.localStorage.removeItem(UNSAVED_CALL_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        popCallHistoryIfNeeded();
        onSavedRef.current({
          session: data.session,
          messages: Array.isArray(data.messages) ? data.messages : [],
          shouldScore: false,
          callStats,
        });
      } catch (e) {
        const msg =
          e instanceof Error
            ? e.message
            : "Network error while saving your conversation. Your transcript is backed up locally.";
        setErrorMsg(msg);
        setStatus("save_error");
      }
    },
    [popCallHistoryIfNeeded]
  );

  const connectWebRtc = useCallback(async () => {
    const runId = bootRunIdRef.current;
    const interactionId = interactionIdRef.current;
    const authToken = authTokenRef.current;
    const stream = mediaStreamRef.current;
    const audioEl = remoteAudioRef.current;
    if (!interactionId || !authToken || !stream || !audioEl) return;

    const clientAi = new GoogleGenAI({
      apiKey: authToken,
      apiVersion: "v1beta",
    });

    const transport = new InteractionWebRTCTransport({
      mediaStream: stream,
      audioElement: audioEl,
    });

    const session = (await clientAi.interactions.connect(
      interactionId,
      { transport, api_version: "v1beta" },
      { timeout_ms: 30_000 }
    )) as unknown as LiveSessionLike;

    if (runId !== bootRunIdRef.current || endingRef.current || pausedRef.current) {
      try {
        session.detach?.();
      } catch {
        // Ignore detach errors
      }
      return;
    }

    sessionRef.current = session;
    session.transport?.setAudioEnabled?.(!mutedRef.current);
    audioEl.muted = false;
    audioEl.play().catch(() => {});
    reconnectCountRef.current = 0;
    setStatus("listening");
    void getCallAudioPlugin()?.setRoute({ mode: audioRouteRef.current }).catch(() => {});

    let needsReconnect = false;
    let sawTerminalError = false;

    try {
      for await (const rawEvent of session.receive()) {
        if (runId !== bootRunIdRef.current || endingRef.current || pausedRef.current) break;
        const ev = rawEvent as Record<string, unknown>;
        const eventType = typeof ev?.event_type === "string" ? ev.event_type : "";

        if (eventType === "output.transcript.start") {
          const tid = String(ev.transcript_id || `t-${Date.now()}`);
          const role: "user" | "assistant" = ev.source === "user" ? "user" : "assistant";
          setStatus(role === "assistant" ? "speaking" : "listening");
          const now = Date.now();
          setCaptions((prev) => {
            if (prev.some((c) => c.id === tid)) return prev;
            return [...prev, { id: tid, role, text: "", interim: "", done: false, startedAt: now }];
          });
        } else if (eventType === "output.transcript.delta") {
          const tid = String(ev.transcript_id || "");
          const role: "user" | "assistant" = ev.source === "user" ? "user" : "assistant";
          const text = typeof ev.text === "string" ? ev.text : "";
          const isInterim = ev.transcription_type === "interim";
          if (!tid || !text) continue;
          setStatus(role === "assistant" ? "speaking" : "listening");
          const now = Date.now();
          setCaptions((prev) => {
            const exists = prev.some((c) => c.id === tid);
            if (!exists) {
              return [
                ...prev,
                {
                  id: tid,
                  role,
                  text: isInterim ? "" : text,
                  interim: isInterim ? text : "",
                  done: false,
                  startedAt: now,
                  lastDeltaAt: now,
                },
              ];
            }
            return prev.map((c) => {
              if (c.id !== tid) return c;
              const startedAt = c.startedAt ?? now;
              if (isInterim) return { ...c, startedAt, lastDeltaAt: now, interim: text };
              return { ...c, startedAt, lastDeltaAt: now, text: `${c.text}${text}`, interim: "" };
            });
          });
        } else if (eventType === "output.transcript.stop") {
          const tid = String(ev.transcript_id || "");
          if (!tid) continue;
          const now = Date.now();
          setCaptions((prev) =>
            prev.map((c) => (c.id === tid ? { ...c, interim: "", done: true, endedAt: c.endedAt ?? now } : c))
          );
        } else if (eventType === "output.interrupted") {
          setStatus("listening");
          const now = Date.now();
          setCaptions((prev) =>
            prev.map((c) =>
              c.role === "assistant" && !c.done
                ? { ...c, interim: "", done: true, endedAt: c.endedAt ?? now }
                : c
            )
          );
        } else if (eventType === "interaction.status_update") {
          const nextSt = ev.status;
          if (nextSt === "idle") {
            setStatus("listening");
          } else if (nextSt === "in_progress") {
            setStatus((curr) => (curr === "listening" ? "speaking" : curr));
          }
        } else if (eventType === "interaction.requires_reconnection") {
          needsReconnect = true;
          break;
        } else if (eventType === "error") {
          sawTerminalError = true;
          const errObj = ev.error as Record<string, unknown> | undefined;
          const msg =
            typeof errObj?.message === "string"
              ? errObj.message
              : "Live voice connection encountered an error.";
          if (!endingRef.current && !pausedRef.current) {
            const turns = mergeCaptionTurns(captionsRef.current);
            if (turns.length > 0) {
              unsavedTurnsRef.current = turns;
              endingRef.current = true;
              stopTracks();
              setErrorMsg(`${msg} Your conversation is ready to save below.`);
              setStatus("save_error");
            } else {
              setErrorMsg(msg);
              setStatus("error");
            }
          }
          break;
        }
      }
    } catch (err) {
      if (runId !== bootRunIdRef.current || endingRef.current || pausedRef.current) return;
      throw err;
    }

    // If the receive stream closed quietly without error, reconnect instead of stalling
    if (
      !sawTerminalError &&
      runId === bootRunIdRef.current &&
      !endingRef.current &&
      !pausedRef.current
    ) {
      needsReconnect = true;
    }

    if (
      needsReconnect &&
      runId === bootRunIdRef.current &&
      !endingRef.current &&
      !pausedRef.current
    ) {
      if (reconnectCountRef.current >= MAX_RECONNECT_ATTEMPTS) {
        const turns = mergeCaptionTurns(captionsRef.current);
        if (turns.length > 0) {
          unsavedTurnsRef.current = turns;
          endingRef.current = true;
          stopTracks();
          await persistTurns(turns);
        } else {
          setErrorMsg("Live connection dropped repeatedly. Please check your network and try again.");
          setStatus("error");
        }
        return;
      }
      reconnectCountRef.current += 1;
      const delayMs = reconnectCountRef.current * 1000;
      setStatus("reconnecting");
      try {
        session.detach?.();
      } catch {
        // Ignore detach errors
      }
      sessionRef.current = null;
      await new Promise((resolve) => window.setTimeout(resolve, delayMs));
      if (runId === bootRunIdRef.current && !endingRef.current && !pausedRef.current) {
        try {
          await connectWebRtc();
        } catch (err) {
          if (runId !== bootRunIdRef.current || endingRef.current || pausedRef.current) return;
          const turns = mergeCaptionTurns(captionsRef.current);
          const msg =
            err instanceof Error ? err.message : "Could not reconnect live voice call.";
          if (turns.length > 0) {
            unsavedTurnsRef.current = turns;
            endingRef.current = true;
            stopTracks();
            setErrorMsg(`${msg} Your transcript is ready to save below.`);
            setStatus("save_error");
          } else {
            setErrorMsg(msg);
            setStatus("error");
          }
        }
      }
    }
  }, [persistTurns, stopTracks]);

  const hangUp = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    pausedRef.current = false;
    setStatus("saving");

    void getCallAudioPlugin()?.clearRoute().catch(() => {});
    const active = sessionRef.current;
    sessionRef.current = null;
    if (active) {
      try {
        await Promise.race([
          active.complete?.() ?? Promise.resolve(),
          new Promise((resolve) => window.setTimeout(resolve, 1500)),
        ]);
      } catch {
        try {
          active.detach?.();
        } catch {
          // Ignore detach error
        }
      }
    }
    stopTracks();

    const turns = mergeCaptionTurns(captionsRef.current);
    if (turns.length === 0) {
      savedRef.current = true;
      popCallHistoryIfNeeded();
      onCloseRef.current();
      return;
    }

    await persistTurns(turns);
  }, [persistTurns, popCallHistoryIfNeeded, stopTracks]);

  useEffect(() => {
    hangUpRef.current = hangUp;
  }, [hangUp]);

  // Mount-only lifecycle: immune to parent re-renders & intercepts Back button to save chat
  useEffect(() => {
    const runId = bootRunIdRef.current + 1;
    bootRunIdRef.current = runId;
    endingRef.current = false;
    pausedRef.current = false;
    savedRef.current = false;
    reconnectCountRef.current = 0;

    // Push a ?call=1 history entry so phone Back auto-saves and returns straight to the chat box
    const initialParams = new URLSearchParams(window.location.search);
    if (!initialParams.has("call")) {
      initialParams.set("call", "1");
      const qs = initialParams.toString();
      window.history.pushState(
        window.history.state,
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
      );
      pushedCallHistoryRef.current = true;
    }

    const onPopState = () => {
      if (ignorePopstateRef.current) {
        ignorePopstateRef.current = false;
        return;
      }
      const params = new URLSearchParams(window.location.search);
      if (!params.has("call")) {
        pushedCallHistoryRef.current = false;
        if (!endingRef.current) {
          void hangUpRef.current?.();
        }
      }
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", flushBackup);

    const boot = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error(
            "Microphone access requires HTTPS and a supported mobile or desktop browser."
          );
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (runId !== bootRunIdRef.current || endingRef.current) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        mediaStreamRef.current = stream;
        startMicMeter(stream);

        const tokenRes = await api("/communication/live-token", {
          method: "POST",
          body: JSON.stringify({
            mode: modeRef.current,
            difficulty: difficultyRef.current,
            language_hint: languageHintRef.current,
            recent_context: recentContextRef.current?.slice(-6) ?? [],
            voice: voiceRef.current,
            language: languageRef.current,
          }),
        });
        if (runId !== bootRunIdRef.current || endingRef.current) return;

        if (!tokenRes.ok) {
          throw new Error(
            await readDetail(tokenRes, `Could not start Live Call (${tokenRes.status})`)
          );
        }
        const tokenData = await tokenRes.json();
        if (runId !== bootRunIdRef.current || endingRef.current) return;

        interactionIdRef.current = String(tokenData.interaction_id || "");
        authTokenRef.current = String(tokenData.auth_token || "");
        if (!interactionIdRef.current || !authTokenRef.current) {
          throw new Error("Server did not return a valid live voice token.");
        }

        await connectWebRtc();
      } catch (e) {
        if (runId !== bootRunIdRef.current || endingRef.current) return;
        stopTracks();
        const turns = mergeCaptionTurns(captionsRef.current);
        const raw = e instanceof Error ? e.message : "Could not connect live call.";
        const friendly = /NotAllowedError|Permission denied/i.test(raw)
          ? "Microphone permission was blocked. Allow mic access in browser settings and try again."
          : raw;
        if (turns.length > 0) {
          unsavedTurnsRef.current = turns;
          endingRef.current = true;
          setErrorMsg(`${friendly} Your transcript is ready to save below.`);
          setStatus("save_error");
        } else {
          setErrorMsg(friendly);
          setStatus("error");
        }
      }
    };

    void boot();

    return () => {
      bootRunIdRef.current += 1;
      endingRef.current = true;
      pausedRef.current = false;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", flushBackup);
      if (!savedRef.current) {
        flushBackup();
      }
      const active = sessionRef.current;
      sessionRef.current = null;
      if (active) {
        try {
          active.detach?.();
        } catch {
          // Ignore cleanup errors
        }
      }
      void getCallAudioPlugin()?.clearRoute().catch(() => {});
      stopTracks();
    };
  }, [connectWebRtc, flushBackup, startMicMeter, stopTracks]);

  const toggleMute = () => {
    if (endingRef.current) return;
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    sessionRef.current?.transport?.setAudioEnabled?.(!next);
  };

  const toggleAudioRoute = async () => {
    const plugin = getCallAudioPlugin();
    if (!plugin || endingRef.current) return;
    const prev = audioRouteRef.current;
    const next: CallAudioMode = prev === "speaker" ? "earpiece" : "speaker";
    audioRouteRef.current = next;
    setAudioRoute(next);
    try {
      const res = await plugin.setRoute({ mode: next });
      if (!res.applied) {
        audioRouteRef.current = prev;
        setAudioRoute(prev);
      }
    } catch {
      audioRouteRef.current = prev;
      setAudioRoute(prev);
    }
  };

  const togglePause = useCallback(async () => {
    if (
      endingRef.current ||
      status === "connecting" ||
      status === "reconnecting" ||
      status === "saving"
    ) {
      return;
    }

    if (!pausedRef.current) {
      pausedRef.current = true;
      setStatus("paused");
      setMicLevel(0);

      mediaStreamRef.current?.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = true;
        remoteAudioRef.current.pause();
      }
      setCaptions((prev) =>
        prev.map((c) => (!c.done ? { ...c, interim: "", done: true } : c))
      );

      void getCallAudioPlugin()?.clearRoute().catch(() => {});
      const active = sessionRef.current;
      sessionRef.current = null;
      if (active) {
        try {
          active.detach?.();
        } catch {
          // Ignore detach error
        }
      }
      return;
    }

    pausedRef.current = false;
    setStatus("reconnecting");
    setErrorMsg("");

    mediaStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !mutedRef.current;
    });
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.play().catch(() => {});
    }

    try {
      await connectWebRtc();
    } catch (e) {
      if (endingRef.current || pausedRef.current) return;
      const turns = mergeCaptionTurns(captionsRef.current);
      const raw = e instanceof Error ? e.message : "Could not resume live call.";
      if (turns.length > 0) {
        unsavedTurnsRef.current = turns;
        endingRef.current = true;
        stopTracks();
        setErrorMsg(
          `${raw} (The paused session may have expired.) You can save your transcript below.`
        );
        setStatus("save_error");
      } else {
        stopTracks();
        setErrorMsg(raw);
        setStatus("error");
      }
    }
  }, [connectWebRtc, status, stopTracks]);

  const handleCloseOverlay = () => {
    popCallHistoryIfNeeded();
    onCloseRef.current();
  };

  const handleCopyUnsaved = async () => {
    const txt = unsavedTurnsRef.current
      .map((t) => `${t.role === "user" ? "You" : "Coach"}: ${t.content}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      // Ignore copy failure
    }
  };

  const isPaused = status === "paused";
  const isBusy = status === "connecting" || status === "reconnecting" || status === "saving";
  const visibleCaptions = captions.slice(-4);
  const nearCap = elapsedSec >= CALL_WARN_SEC && status !== "saving" && status !== "save_error";
  const statusLabel =
    status === "connecting"
      ? "Connecting live call..."
      : status === "reconnecting"
      ? reconnectCountRef.current > 0
        ? `Reconnecting (${reconnectCountRef.current}/${MAX_RECONNECT_ATTEMPTS})...`
        : "Resuming call..."
      : status === "paused"
      ? "Call paused ? tap Resume to continue"
      : status === "saving"
      ? "Saving & reviewing phrasing..."
      : status === "save_error"
      ? "Could not save transcript"
      : status === "speaking"
      ? "Coach speaking (interrupt anytime)"
      : status === "error"
      ? ""
      : muted
      ? "Microphone muted"
      : "Listening \u2014 take your time";

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-b from-[#1e1136] via-[#2e1754] to-[#120a24] px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-white">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Call Header */}
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-purple-100">
          Live Voice &middot; {modeTitle}
          {isPaused ? " \u00b7 Paused" : ""}
        </span>
        <p className="mt-2 font-mono text-sm text-purple-200/80">
          {status === "connecting" || status === "error" ? "\u2014:\u2014" : formatDuration(elapsedSec)}
        </p>
        {voiceLabel && (
          <p className="mt-0.5 text-[11px] font-medium text-purple-200/70">
            {voiceLabel}
          </p>
        )}
        {hasNativeAudio && (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => void toggleAudioRoute()}
              disabled={isBusy || isPaused}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${
                audioRoute === "earpiece"
                  ? "border-emerald-300/40 bg-emerald-500/20 text-emerald-100"
                  : "border-white/25 bg-white/10 text-purple-100 hover:bg-white/20"
              }`}
            >
              {audioRoute === "earpiece" ? (
                <>
                  <Phone className="h-3.5 w-3.5" />
                  Earpiece
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Speaker
                </>
              )}
            </button>
          </div>
        )}
        {nearCap && (
          <p className="mt-1 text-[11px] font-semibold text-amber-300">
            Call auto-saves at 15:00
          </p>
        )}
      </div>

      {/* Center Animated Voice Orb + Live Mic Level + Captions */}
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-7">
        <div className="relative flex h-36 w-36 items-center justify-center">
          {(status === "speaking" || (status === "listening" && !muted)) && (
            <span
              className={`absolute inset-0 rounded-full opacity-35 transition-transform duration-100 ${
                status === "speaking" ? "animate-ping bg-fuchsia-400" : "bg-purple-400"
              }`}
              style={
                status === "listening" && !muted
                  ? { transform: `scale(${1 + micLevel * 0.45})` }
                  : undefined
              }
            />
          )}
          <div
            className={`relative flex h-28 w-28 items-center justify-center rounded-full shadow-2xl transition-transform duration-300 ${
              status === "error" || status === "save_error"
                ? "bg-red-500/80"
                : isPaused
                ? "bg-amber-500/85"
                : status === "speaking"
                ? "scale-105 bg-gradient-to-br from-fuchsia-400 via-purple-500 to-indigo-500"
                : muted
                ? "bg-slate-600/80"
                : "bg-gradient-to-br from-purple-400 via-violet-600 to-indigo-600"
            }`}
          >
            {isBusy ? (
              <Loader2 className="h-10 w-10 animate-spin text-white" />
            ) : isPaused ? (
              <Pause className="h-10 w-10 text-white" />
            ) : status === "speaking" ? (
              <Volume2 className="h-10 w-10 text-white" />
            ) : muted ? (
              <MicOff className="h-10 w-10 text-white" />
            ) : (
              <Mic className="h-10 w-10 text-white" />
            )}
          </div>
        </div>

        <div className="w-full space-y-2.5 text-center">
          <p className="text-sm font-semibold text-purple-100">{statusLabel}</p>

          {status === "listening" && !muted && (
            <div className="mx-auto flex h-1.5 w-28 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-300 transition-all duration-75"
                style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
              />
            </div>
          )}

          {status === "error" || status === "save_error" ? (
            <div className="mx-auto max-w-sm rounded-2xl border border-red-300/40 bg-red-950/60 px-4 py-3 text-xs leading-relaxed text-red-100">
              {errorMsg}
            </div>
          ) : (
            <div className="mx-auto min-h-[96px] max-w-md space-y-2 px-2">
              {visibleCaptions.length === 0 && status === "listening" && (
                <p className="text-xs text-purple-200/75">
                  Say &ldquo;Hi&rdquo; or start speaking naturally. No buttons needed.
                </p>
              )}
              {visibleCaptions.map((c) => (
                <p
                  key={c.id}
                  className={`text-sm leading-snug ${
                    c.role === "user" ? "text-purple-200" : "font-medium text-white"
                  }`}
                >
                  <span className="mr-1.5 text-[11px] font-bold uppercase tracking-wide opacity-70">
                    {c.role === "user" ? "You:" : "Coach:"}
                  </span>
                  <span>{c.text}</span>
                  {c.interim && <span className="italic opacity-65"> {c.interim}</span>}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Call Controls: [Mute] [End] [Pause/Resume] */}
      <div className="mx-auto flex w-full max-w-sm items-start justify-center gap-5">
        {status === "save_error" ? (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void persistTurns(unsavedTurnsRef.current)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-[#2e1754] shadow-lg transition hover:bg-purple-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Save
            </button>
            <button
              type="button"
              onClick={() => void handleCopyUnsaved()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              {copiedTranscript ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Transcript
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCloseOverlay}
              className="rounded-full border border-white/20 px-4 py-2.5 text-xs font-semibold text-purple-200 hover:bg-white/10"
            >
              Close
            </button>
          </div>
        ) : status === "error" ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleCloseOverlay}
              className="rounded-full bg-white/15 px-6 py-3 text-sm font-semibold text-white ring-1 ring-white/25 shadow-lg transition hover:bg-white/25"
            >
              Back to Chat
            </button>
            <button
              type="button"
              onClick={() => {
                handleCloseOverlay();
                router.push("/settings");
              }}
              className="rounded-full bg-purple-500 px-6 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-purple-400"
            >
              Go to Settings
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                disabled={isBusy || isPaused}
                aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition disabled:opacity-45 ${
                  muted
                    ? "border-white/20 bg-white text-[#1e1136]"
                    : "border-white/25 bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              </button>
              <span className="text-[11px] font-medium text-purple-200/90">
                {muted ? "Unmute" : "Mute"}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => void hangUp()}
                disabled={status === "saving"}
                aria-label="End call"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-xl transition hover:bg-red-700 disabled:opacity-50"
              >
                <PhoneOff className="h-7 w-7" />
              </button>
              <span className="text-[11px] font-medium text-purple-200/90">End</span>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => void togglePause()}
                disabled={isBusy}
                aria-label={isPaused ? "Resume call" : "Pause call"}
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition disabled:opacity-45 ${
                  isPaused
                    ? "border-white/20 bg-white text-[#1e1136]"
                    : "border-white/25 bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                {isPaused ? <Play className="h-6 w-6" /> : <Pause className="h-6 w-6" />}
              </button>
              <span className="text-[11px] font-medium text-purple-200/90">
                {isPaused ? "Resume" : "Pause"}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
