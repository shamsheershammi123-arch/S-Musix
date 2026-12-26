"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

interface VoiceSearchButtonProps {
  onTranscript: (text: string) => void;
  lang?: string;
  className?: string;
}

export function VoiceSearchButton({
  onTranscript,
  lang = "en-IN",
  className = "",
}: VoiceSearchButtonProps) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const win = window as WindowWithSpeech;
      setSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    }, 0);
    return () => {
      window.clearTimeout(id);
      recognitionRef.current?.abort();
    };
  }, []);

  if (!supported) return null;

  const toggleListen = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as WindowWithSpeech;
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      setListening(true);

      rec.onresult = (event) => {
        const res = event.results?.[0];
        const transcript = res?.[0]?.transcript?.trim();
        if (transcript) {
          onTranscript(transcript);
        }
      };

      rec.onerror = () => {
        setListening(false);
      };

      rec.onend = () => {
        setListening(false);
        if (recognitionRef.current === rec) recognitionRef.current = null;
      };

      rec.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggleListen}
      aria-label={listening ? "Stop voice search" : "Search with voice"}
      title={listening ? "Listening..." : "Voice search"}
      className={`p-1.5 rounded-full transition cursor-pointer ${
        listening
          ? "bg-rose-500 text-white animate-pulse ring-2 ring-rose-400/50"
          : "text-zinc-400 hover:text-white hover:bg-white/10"
      } ${className}`}
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
    </button>
  );
}
