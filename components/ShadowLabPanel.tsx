"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, RotateCcw, Volume2 } from "lucide-react";
import { api } from "@/lib/api";

type AudioEvalResult = {
  score: number;
  transcript: string;
  word_count: number;
  wpm: number | null;
  filler_count: number;
  clarity_summary: string;
  mispronounced_words: { word: string; heard: string; tip: string }[];
  stress_tips: string[];
  intonation_tip: string;
};

const SHADOW_SENTENCES = [
  "I am currently developing a full-stack application using Next.js and Python.",
  "Although the problem was challenging, we solved it step by step through clear communication.",
  "I would be excited to contribute to your engineering team and continue learning every day.",
  "Let me briefly explain the architecture, the trade-offs we considered, and the final result.",
  "Could you please repeat that question so I can give you a more structured answer?",
];

function speakText(text: string, rate = 0.95) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en-us"));
    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser speech synthesis errors
  }
}

export default function ShadowLabPanel() {
  const [sentenceIdx, setSentenceIdx] = useState(0);
  const [recording, setRecording] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioB64, setAudioB64] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState("audio/webm");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AudioEvalResult | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startAtRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore
      }
      try {
        recRef.current?.stop();
      } catch {
        // Ignore
      }
    };
  }, [audioUrl]);

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recRef.current?.stop();
    } catch {
      // Ignore
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setResult(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setAudioB64(null);
    setElapsedSec(0);

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Microphone recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const mr = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = mr.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        setAudioMime(mime);
        setAudioUrl(URL.createObjectURL(blob));
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === "string" ? reader.result : "";
          setAudioB64(dataUrl);
        };
        reader.readAsDataURL(blob);
      };
      recRef.current = mr;
      startAtRef.current = Date.now();
      mr.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        if (!startAtRef.current) return;
        const s = (Date.now() - startAtRef.current) / 1000;
        setElapsedSec(s);
        if (s >= 30) stopRecording();
      }, 200);
    } catch {
      setErrorMsg("Could not access microphone. Please allow mic permission and try again.");
    }
  };

  const evaluateRecording = async () => {
    if (!audioB64) {
      setErrorMsg("Record a sentence first (5 to 30 seconds).");
      return;
    }
    setEvaluating(true);
    setErrorMsg(null);
    try {
      const res = await api("/communication/audio-eval", {
        method: "POST",
        body: JSON.stringify({
          audio_b64: audioB64,
          mime_type: audioMime,
          target_text: SHADOW_SENTENCES[sentenceIdx],
          accent_code: "en-IN",
          duration_sec: elapsedSec > 0 ? Math.round(elapsedSec * 10) / 10 : null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || `Evaluation failed (${res.status}).`);
      }
      const data = (await res.json()) as AudioEvalResult;
      setResult(data);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not evaluate recording.");
    } finally {
      setEvaluating(false);
    }
  };

  const targetSentence = SHADOW_SENTENCES[sentenceIdx];

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-purple-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
            Shadow Lab
          </p>
          <button
            type="button"
            onClick={() => {
              stopRecording();
              setSentenceIdx((i) => (i + 1) % SHADOW_SENTENCES.length);
              setResult(null);
              setAudioB64(null);
              if (audioUrl) {
                URL.revokeObjectURL(audioUrl);
                setAudioUrl(null);
              }
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-purple-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-50"
          >
            <RotateCcw className="h-3 w-3" />
            Next
          </button>
        </div>

        <p className="mt-2.5 text-base font-semibold leading-snug text-[#140d29]">
          &ldquo;{targetSentence}&rdquo;
        </p>

        {/* Hear the correct pronunciation before recording */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => speakText(targetSentence, 0.95)}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50/70 px-3 py-1.5 text-xs font-semibold text-[#5b21b6] hover:bg-purple-100"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Hear Sentence
          </button>
          <button
            type="button"
            onClick={() => speakText(targetSentence, 0.72)}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            Slow (0.7x)
          </button>
        </div>

        <p className="mt-2 text-xs text-zinc-500">
          Listen first, then read aloud (5?30s). We check pronunciation, stress, and tone.
        </p>

        {/* Stack buttons cleanly on mobile so Stop never clips */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          {!recording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#5b21b6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4c1d95]"
            >
              <Mic className="h-4 w-4 shrink-0" />
              Record Audio
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
            >
              <MicOff className="h-4 w-4 shrink-0" />
              Stop ({Math.floor(elapsedSec)}s / 30s)
            </button>
          )}

          <button
            type="button"
            disabled={!audioB64 || evaluating || recording}
            onClick={() => void evaluateRecording()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
          >
            {evaluating ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0" />
            )}
            Check Pronunciation
          </button>
        </div>

        {audioUrl && <audio controls src={audioUrl} className="mt-3 w-full" />}

        {errorMsg && <p className="mt-2.5 text-xs font-medium text-rose-600">{errorMsg}</p>}
      </div>

      {result && (
        <div className="space-y-3 rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-emerald-950">Pronunciation Check</h3>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
              {result.score}/100
            </span>
          </div>

          {result.clarity_summary && (
            <p className="text-xs font-medium text-emerald-900">{result.clarity_summary}</p>
          )}

          {result.transcript && (
            <div className="rounded-xl bg-white p-3 text-xs text-zinc-700">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-zinc-500">Heard:</span>
                <button
                  type="button"
                  onClick={() => speakText(targetSentence, 0.85)}
                  className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-100"
                >
                  <Volume2 className="h-3 w-3" />
                  Compare Audio
                </button>
              </div>
              <p className="mt-1">&ldquo;{result.transcript}&rdquo;</p>
            </div>
          )}

          {result.mispronounced_words.length > 0 && (
            <div className="space-y-2 rounded-xl bg-white p-3">
              <p className="text-[11px] font-bold text-[#140d29]">Words to sharpen (tap to hear)</p>
              {result.mispronounced_words.map((m, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-700">
                  <div>
                    <span className="font-semibold text-[#5b21b6]">{m.word}</span>
                    {m.heard ? <span className="text-zinc-500"> (heard: {m.heard})</span> : null}
                    {m.tip ? <span> ? {m.tip}</span> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakText(m.word, 0.72)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-100"
                  >
                    <Volume2 className="h-3 w-3" />
                    Hear
                  </button>
                </div>
              ))}
            </div>
          )}

          {result.stress_tips.length > 0 && (
            <div className="space-y-1.5 rounded-xl bg-white p-3 text-xs text-zinc-700">
              <p className="text-[11px] font-bold text-[#140d29]">Word stress</p>
              <ul className="space-y-1.5">
                {result.stress_tips.map((t, i) => {
                  const cleanWord = t.split("->").pop()?.replace(/[^a-zA-Z\s-]/g, "").replace(/-/g, "").trim() || "";
                  return (
                    <li key={i} className="flex items-center justify-between gap-2">
                      <span>{t}</span>
                      {cleanWord && (
                        <button
                          type="button"
                          onClick={() => speakText(cleanWord, 0.72)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#5b21b6] hover:bg-purple-100"
                        >
                          <Volume2 className="h-3 w-3" />
                          Hear
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {result.intonation_tip && (
            <p className="text-xs text-emerald-900/90">
              <span className="font-semibold">Tone &amp; rhythm: </span>
              {result.intonation_tip}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
