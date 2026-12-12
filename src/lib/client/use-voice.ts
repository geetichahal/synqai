"use client";
/**
 * Voice typing with the browser's own speech recognition (Chrome, Edge,
 * Safari). The words appear in the message box as you speak; nothing is sent
 * until you press Send. Browsers without it (Firefox) just don't show the mic.
 *
 * Privacy: the browser does the recognition with its maker's speech service
 * (Google for Chrome, Apple for Safari), so the audio goes there, not to us.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Not in TypeScript's DOM types yet.
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** A friendly message for a recognition error, or null to say nothing. */
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Allow it for this site in your browser's settings.";
    case "audio-capture":
      return "No microphone found.";
    case "no-speech":
      return "Didn't hear anything. Try again, a little closer to the mic.";
    case "network":
      return "Voice typing needs an internet connection.";
    case "language-not-supported":
      return "Voice typing doesn't support your browser's language yet.";
    case "aborted":
      return null;
    default:
      return "Voice typing stopped. Try again.";
  }
}

/** Joins the words heard so far: finished phrases, then the one still being spoken. */
export function joinTranscript(results: ArrayLike<{ isFinal: boolean; [alt: number]: { transcript: string } }>): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.isFinal) final += r[0].transcript;
    else interim += r[0].transcript;
  }
  return { final, interim };
}

const noop = () => () => {};

/**
 * `onText(heard)` is called with everything heard since `start()`, as it
 * changes. The caller puts it after whatever was already in the box.
 */
export function useVoice(onText: (heard: string) => void) {
  const supported = useSyncExternalStore(noop, () => !!recognitionClass(), () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(() => {
    const Class = recognitionClass();
    if (!Class || rec.current) return;
    const r = new Class();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      const { final, interim } = joinTranscript(e.results);
      onTextRef.current((final + interim).replace(/\s+/g, " ").trimStart());
    };
    r.onerror = (e) => setError(voiceErrorMessage(e.error));
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    setError(null);
    try {
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      setError("Voice typing couldn't start. Try again.");
    }
  }, []);

  // Stop listening if the page goes away.
  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, error, start, stop, clearError: () => setError(null) };
}
