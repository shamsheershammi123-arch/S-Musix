"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";

interface ThemeToggleButtonProps {
  variant?: "icon" | "row" | "switch";
  className?: string;
}

export function ThemeToggleButton({
  variant = "icon",
  className = "",
}: ThemeToggleButtonProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  if (variant === "switch") {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={!isDark}
        aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        onClick={toggleTheme}
        className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
          !isDark ? "bg-emerald-500" : "bg-zinc-700"
        } ${className}`}
      >
        <span
          className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow flex items-center justify-center transition-transform ${
            !isDark ? "translate-x-5 text-amber-500" : "translate-x-0 text-indigo-500"
          }`}
        >
          {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
        </span>
      </button>
    );
  }

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition cursor-pointer bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800 dark:bg-white/[0.04] dark:hover:bg-white/[0.09] dark:border-white/[0.07] dark:text-zinc-300 dark:hover:text-white ${className}`}
      >
        <span className="inline-flex items-center gap-2.5">
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-500" />
          )}
          <span>{isDark ? "Light Mode" : "Dark Mode"}</span>
        </span>
        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-zinc-500">
          {isDark ? "Dark" : "Light"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:text-amber-300 dark:border-transparent ${className}`}
    >
      {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4 text-indigo-600" />}
    </button>
  );
}
