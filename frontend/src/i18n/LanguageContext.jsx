"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { translations } from "./translations";

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState("en");

  useEffect(() => {
    const saved = window.localStorage.getItem("pujaconnect-language");
    if (saved === "en" || saved === "or") setLanguage(saved);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("pujaconnect-language", language);
    document.documentElement.lang = language;
  }, [language]);

  const t = (path) =>
    path.split(".").reduce((value, key) => value?.[key], translations[language]) || path;

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
