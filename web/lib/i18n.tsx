'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { common } from './dict/common';
import { customer } from './dict/customer';
import { courier } from './dict/courier';
import { admin } from './dict/admin';

export type Locale = 'ar' | 'en';
const dict = {
  en: { ...common.en, ...customer.en, ...courier.en, ...admin.en } as Record<string, string>,
  ar: { ...common.ar, ...customer.ar, ...courier.ar, ...admin.ar } as Record<string, string>,
};
type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (k: string, v?: Record<string, string | number>) => string; num: (n: number | string) => string };
const I18n = createContext<Ctx>(null as any);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setL] = useState<Locale>('ar');
  useEffect(() => { const s = localStorage.getItem('locale') as Locale | null; if (s) setL(s); }, []);
  useEffect(() => { document.documentElement.lang = locale; document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'; }, [locale]);
  const setLocale = useCallback((l: Locale) => { localStorage.setItem('locale', l); setL(l); }, []);
  const t = useCallback((k: string, v?: Record<string, string | number>) => {
    let s = dict[locale][k] ?? dict.en[k] ?? k;
    if (v) for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b));
    return s;
  }, [locale]);
  const num = useCallback((n: number | string) => String(n), []); // Western digits in both languages (decision in design review)
  const value = useMemo(() => ({ locale, setLocale, t, num }), [locale, setLocale, t, num]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}
export const useI18n = () => useContext(I18n);
