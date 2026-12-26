"use client";

import React from "react";
import { AlignLeft, ListMusic, X } from "lucide-react";
import { LyricsView } from "@/components/LyricsView";
import { QueueView } from "@/components/QueueView";
import { usePlayer } from "@/contexts/PlayerContext";

export function SidePanel() {
  const { sidePanelTab, toggleSidePanel, closeSidePanel } = usePlayer();

  if (!sidePanelTab) return null;

  return (
    <aside className="hidden lg:flex flex-col w-[340px] shrink-0 border-l border-white/[0.08] bg-zinc-950/60 backdrop-blur-xl h-screen sticky top-0 pb-[84px]">
      <div className="flex items-center justify-between px-3 py-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-1 bg-white/[0.05] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => toggleSidePanel("queue")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              sidePanelTab === "queue"
                ? "bg-white/15 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            Queue
          </button>
          <button
            type="button"
            onClick={() => toggleSidePanel("lyrics")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              sidePanelTab === "lyrics"
                ? "bg-white/15 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
            Lyrics
          </button>
        </div>
        <button
          type="button"
          onClick={closeSidePanel}
          aria-label="Close panel"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {sidePanelTab === "lyrics" ? <LyricsView /> : <QueueView />}
      </div>
    </aside>
  );
}
