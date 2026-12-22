import {
  displayName,
  formatAmount,
  recipeSteps,
  recipeTitle,
  relativeTime,
  translate,
  type Lang,
  type MessageKey,
  type Recipe,
} from '@cooktell/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { safeStorage } from './config';

interface I18n {
  lang: Lang;
  setLang(l: Lang): void;
  t(key: MessageKey, params?: Record<string, string | number>): string;
  name(item: { name: string; ingredient_key?: string | null; key?: string | null }): string;
  amount(q: number | null | undefined, unit: string | null | undefined): string;
  title(r: Recipe): string;
  steps(r: Recipe): string[];
  ago(iso: string | null | undefined): string;
  /** names run together the way the language does: 番茄、鸡蛋 / tomato, egg */
  list(items: string[]): string;
}

const Ctx = createContext<I18n | null>(null);

function initialLang(): Lang {
  const saved = safeStorage.getItem('cooktell.lang');
  if (saved === 'zh' || saved === 'en') return saved;
  return 'zh'; // Chinese first
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    safeStorage.setItem('cooktell.lang', l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }, [lang]);
  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t: (key, params) => translate(lang, key, params),
      name: (item) => displayName(item, lang),
      amount: (q, unit) => formatAmount(q, unit, lang),
      title: (r) => recipeTitle(r, lang),
      steps: (r) => recipeSteps(r, lang),
      ago: (iso) => relativeTime(lang, iso),
      list: (items) => items.join(lang === 'zh' ? '、' : ', '),
    }),
    [lang, setLang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('I18nProvider missing');
  return v;
}
