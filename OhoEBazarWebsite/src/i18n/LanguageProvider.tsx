import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { dictionary, type Dictionary, type Lang } from "./dictionary";

const STORAGE_KEY = "oho-lang";

type LanguageContextValue = {
  lang: Lang;
  t: Dictionary;
  setLang: (lang: Lang) => void;
  /** Localised display name for an API category, falling back to the API value. */
  categoryName: (name: string) => string;
  translate: (english: string, hindi: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function initialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "hi") return saved;
  } catch {
    // Use the route default when browser storage is unavailable.
  }
  return window.location.pathname.replace(/\/$/, "") === "/story" ? "hi" : "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Keep the chosen language in memory when storage is unavailable.
    }
  }, []);

  const value = useMemo<LanguageContextValue>(() => {
    const t = dictionary[lang];
    return {
      lang,
      t,
      setLang,
      categoryName: (name) => t.categoryNames[name] ?? name,
      translate: (english, hindi) => lang === "hi" ? hindi : english,
    };
  }, [lang, setLang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useI18n must be used inside LanguageProvider");
  return ctx;
}

/** Shared storefront language, including the existing API category translations. */
export function useStoreI18n() {
  return useI18n();
}
