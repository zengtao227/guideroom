'use client';

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { type Locale, type Translations, translations } from '@/lib/translations';

const STORAGE_KEY = 'guideroom-locale';
const DEFAULT_LOCALE: Locale = 'en';

type LanguageContextValue = {
  locale: Locale;
  t: Translations;
  setLocale: (locale: Locale) => void;
};

const LanguageContext = createContext<LanguageContextValue>({
  locale: DEFAULT_LOCALE,
  t: translations[DEFAULT_LOCALE],
  setLocale: () => undefined,
});

const listeners = new Set<() => void>();
let currentLocale: Locale | undefined;

function isLocale(value: string | null): value is Locale {
  return value !== null && value in translations;
}

function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (isLocale(stored)) return stored;

  const browserLocales = navigator.languages.map((language) => language.split('-')[0].toLowerCase());
  return browserLocales.find(isLocale) ?? DEFAULT_LOCALE;
}

function getLocale(): Locale {
  currentLocale ??= detectLocale();
  return currentLocale;
}

function setLocale(next: Locale) {
  currentLocale = next;
  listeners.forEach((listener) => listener());
  localStorage.setItem(STORAGE_KEY, next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(subscribe, getLocale, () => DEFAULT_LOCALE);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <LanguageContext.Provider value={{ locale, t: translations[locale], setLocale }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation(): LanguageContextValue {
  return useContext(LanguageContext);
}
