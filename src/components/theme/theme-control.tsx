"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type ColorSchemePreference = "system" | "light" | "dark";

interface ThemeContextValue {
  preference: ColorSchemePreference;
  resolved: "light" | "dark";
  setPreference: (pref: ColorSchemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const prefListeners = new Set<() => void>();

function readStoredPreference(): ColorSchemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem("color-scheme");
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage access errors
  }
  return "system";
}

function subscribePreference(onStoreChange: () => void): () => void {
  prefListeners.add(onStoreChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme") {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    prefListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function subscribeSystemDark(onStoreChange: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applySchemeToDom(pref: ColorSchemePreference, systemDark: boolean) {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
  const effectiveDark = pref === "dark" || (pref === "system" && systemDark);
  document.documentElement.classList.toggle("dark", effectiveDark);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preference = useSyncExternalStore(
    subscribePreference,
    readStoredPreference,
    () => "system" as const,
  );
  const systemDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    () => false,
  );

  useEffect(() => {
    applySchemeToDom(preference, systemDark);
  }, [preference, systemDark]);

  const setPreference = useCallback(
    (pref: ColorSchemePreference) => {
      try {
        if (pref === "system") {
          window.localStorage.removeItem("color-scheme");
        } else {
          window.localStorage.setItem("color-scheme", pref);
        }
      } catch {
        // Ignore storage errors
      }
      applySchemeToDom(pref, systemDark);
      prefListeners.forEach((listener) => listener());
    },
    [systemDark],
  );

  const resolved: "light" | "dark" =
    preference === "system" ? (systemDark ? "dark" : "light") : preference;

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemePreference() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useThemePreference must be used within ThemeProvider");
  }
  return ctx;
}

export function ThemeTriStateControl({ className }: { className?: string }) {
  const { preference, resolved, setPreference } = useThemePreference();

  const options: Array<{
    value: ColorSchemePreference;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      value: "system",
      label: `System (${resolved})`,
      icon: <Monitor className="h-3.5 w-3.5" />,
    },
    {
      value: "light",
      label: "Light",
      icon: <Sun className="h-3.5 w-3.5" />,
    },
    {
      value: "dark",
      label: "Dark",
      icon: <Moon className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Color scheme preference"
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/80",
        className,
      )}
    >
      {options.map((opt) => {
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(opt.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition",
              active
                ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
