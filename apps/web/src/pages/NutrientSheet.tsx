import { matchKeyOf, NUTRIENT_MAX, NUTRIENT_UNIT, per100, readNumber, shownNutrients, type NutrientKey, type NutrientValues } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useRun, useSettings } from '../store';
import { Icon, Sheet, useFeedback } from '../ui';

/** What 100 g of an ingredient holds: the values the app came with, or the family's own. */
export function NutrientSheet({ ing, onClose }: { ing: { name: string; key: string | null }; onClose(): void }) {
  const settings = useSettings();
  const { t, name } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const key = matchKeyOf(ing.name, ing.key);
  const usual = per100(key);
  const own = settings.nutrients[key];
  const keys = shownNutrients(settings);
  // only what was typed here; the rest follows the family's values, which may change while this is open
  const [text, setText] = useState<Partial<Record<NutrientKey, string>>>({});
  const shown = (k: NutrientKey) => text[k] ?? (own?.[k] != null ? String(own[k]) : '');
  const [busy, setBusy] = useState(false);

  async function store(values: NutrientValues | null) {
    setBusy(true);
    const ok = await run({ t: 'nutrients.set', key, values });
    setBusy(false);
    if (ok) onClose();
  }

  function save() {
    const next: NutrientValues = { ...own }; // values that are not shown now stay as they are
    for (const k of keys) {
      delete next[k];
      const raw = shown(k).trim();
      if (!raw) continue;
      const v = readNumber(raw) ?? NaN;
      if (!(v >= 0 && v <= NUTRIENT_MAX[k])) return toast(t('health.own.bad', { what: t(`health.${k}`), max: NUTRIENT_MAX[k] }), { tone: 'error' });
      if (v !== usual?.[k]) next[k] = v;
    }
    void store(Object.keys(next).length ? next : null);
  }

  return (
    <Sheet
      title={t('health.own.title', { name: name(ing) })}
      onClose={onClose}
      footer={
        <div className="row gap">
          {own && (
            <button className="btn ghost grow" disabled={busy} onClick={() => void store(null)}>
              {usual ? t('health.own.reset') : t('health.own.clear')}
            </button>
          )}
          <button className="btn primary grow" disabled={busy} onClick={save}>
            <Icon name="check" size={18} /> {t('common.save')}
          </button>
        </div>
      }
    >
      <p className="muted small">{usual ? t('health.own.hint') : t('health.own.hintNone')}</p>
      <ul className="lines own-nutrients">
        {keys.map((k) => {
          const unit = NUTRIENT_UNIT[k] === 'kcal' ? t('health.unit.kcal') : NUTRIENT_UNIT[k];
          return (
            <li key={k} className="line">
              <label>
                <span className="grow">
                  {t(`health.${k}`)}
                  {usual && own?.[k] != null && <small className="muted"> · {t('health.own.usual', { n: usual[k] })}</small>}
                </span>
                <input inputMode="decimal" value={shown(k)} placeholder={String(usual?.[k] ?? 0)} onChange={(e) => setText((x) => ({ ...x, [k]: e.target.value }))} />
                <span className="unit">{unit}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
