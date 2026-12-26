"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { translations } from "./translations";

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState("en");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("pujaconnect-language");
    setLanguage(saved === "en" || saved === "or" ? saved : "en");
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("pujaconnect-language", language);
    document.documentElement.lang = language;
  }, [language, hydrated]);

  const t = (path, variables = {}) => {
    const resolve = (locale) => path.split(".").reduce((value, key) => value?.[key], translations[locale]);
    const current = resolve(language);
    const template = typeof current === "string" ? current : (typeof resolve("en") === "string" ? resolve("en") : "");
    return Object.entries(variables).reduce(
      (value, [key, replacement]) => value.replaceAll(`{{${key}}}`, String(replacement)),
      template
    );
  };

  const tUi = (text) => {
    const translated = translations[language]?.ui?.[text];
    return typeof translated === "string" ? translated : (typeof translations.en?.ui?.[text] === "string" ? translations.en.ui[text] : text);
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, tUi, hydrated }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
