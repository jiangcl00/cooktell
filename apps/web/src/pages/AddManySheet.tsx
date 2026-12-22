import {
  categoryKey,
  defaultLocation,
  getIngredient,
  isFrozenName,
  looksLikeReceipt,
  parseItemList,
  parseReceipt,
  resolveIngredientKey,
  type IntakeEntry,
  type Location,
} from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Icon, Segmented, Sheet, useFeedback } from '../ui';
import { UnitOptions } from './ItemSheet';

interface Row {
  id: number;
  name: string;
  qty: string;
  unit: string;
}
type Where = 'auto' | Location;

/** Put a whole shop away: type or paste a list or the text of a receipt, check what was understood, then add it all. */
export function AddManySheet({
  location,
  onAdd,
  onClose,
}: {
  location: Location | null;
  onAdd(entries: IntakeEntry[], where: Where): Promise<boolean>;
  onClose(): void;
}) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [where, setWhere] = useState<Where>(location ?? 'auto');
  const [busy, setBusy] = useState(false);

  function read() {
    const found = looksLikeReceipt(text) ? parseReceipt(text) : parseItemList(text);
    if (!found.length) return toast(t('many.nothing'), { tone: 'error' });
    setRows(
      found.map((p, id) => ({
        id,
        name: p.name.slice(0, 80),
        qty: String(p.qty ?? 1),
        unit: p.unit && p.unit !== 'some' ? p.unit : p.qty == null ? (getIngredient(p.key)?.unit ?? 'pcs') : 'pcs',
      })),
    );
  }

  const set = (id: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const amountOf = (r: Row) => Number(r.qty.replace(',', '.'));
  const good = (rows ?? []).filter((r) => r.name.trim() && amountOf(r) > 0);

  async function add() {
    if (busy || !good.length) return;
    setBusy(true);
    const ok = await onAdd(
      good.map((r) => ({
        name: r.name.trim(),
        key: resolveIngredientKey(r.name),
        qty: amountOf(r),
        unit: r.unit,
        location: where === 'auto' ? null : where,
      })),
      where,
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      title={t('many.title')}
      onClose={onClose}
      footer={
        rows ? (
          <div className="row gap">
            <button className="btn ghost" onClick={() => setRows(null)}>
              {t('many.back')}
            </button>
            <button className="btn primary grow" onClick={() => void add()} disabled={busy || !good.length}>
              {t('many.add', { n: good.length })}
            </button>
          </div>
        ) : (
          <button className="btn primary wide" onClick={read} disabled={!text.trim()}>
            {t('many.read')}
          </button>
        )
      }
    >
      {rows ? (
        <>
          <p className="muted small">{t('many.check')}</p>
          <ul className="many-rows">
            {rows.map((r) => {
              const key = resolveIngredientKey(r.name);
              const place = where !== 'auto' ? where : isFrozenName(r.name) ? 'freezer' : defaultLocation(categoryKey(r));
              return (
                <li key={r.id}>
                  <div className="many-name">
                    <input value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} maxLength={80} aria-label={t('item.name')} />
                    <small className="muted">{t(`inv.loc.${place}`)}</small>
                  </div>
                  <input
                    className="many-qty"
                    inputMode="decimal"
                    value={r.qty}
                    onChange={(e) => set(r.id, { qty: e.target.value })}
                    aria-label={t('item.qty')}
                    aria-invalid={!(amountOf(r) > 0)}
                  />
                  <select value={r.unit} onChange={(e) => set(r.id, { unit: e.target.value })} aria-label={t('item.unit')}>
                    <UnitOptions unit={r.unit} def={getIngredient(key)} />
                  </select>
                  <button className="icon-btn" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} aria-label={t('common.delete')}>
                    <Icon name="x" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="field">
            <span>{t('item.location')}</span>
            <Segmented<Where>
              value={where}
              onChange={setWhere}
              options={(['auto', 'fridge', 'freezer', 'pantry'] as Where[]).map((v) => ({
                value: v,
                label: v === 'auto' ? t('many.auto') : t(`inv.loc.${v}`),
              }))}
            />
          </div>
        </>
      ) : (
        <>
          <label className="field">
            <span>{t('many.label')}</span>
            <textarea rows={8} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('many.placeholder')} />
          </label>
          <p className="muted small">{t('many.receipt')}</p>
        </>
      )}
    </Sheet>
  );
}
