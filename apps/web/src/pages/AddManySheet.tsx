import {
  categoryKey,
  defaultLocation,
  getIngredient,
  homeGoodName,
  homeKind,
  impliedUnit,
  isFrozenName,
  looksLikeReceipt,
  parseItemList,
  parseReceipt,
  resolveIngredientKey,
  type IntakeEntry,
  type Location,
  report,
  readNumber,
  unsaidAmount,
} from '@cooktell/core';
import { useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useSettings } from '../store';
import { Icon, Segmented, Sheet, useDiscard, useFeedback } from '../ui';
import { readReceipt, type OcrStage } from '../ocr';
import { SayHint } from './AddBar';
import { UnitOptions } from './ItemSheet';

interface Row {
  id: number;
  name: string;
  qty: string;
  unit: string;
  /** chosen for this one alone; otherwise wherever it usually goes */
  loc?: Location;
  /** the date said along with it */
  expires?: string;
  /** what the receipt says, to compare with the paper */
  printed?: string;
}
const said = (a: { qty: number; unit: string }) => ({ qty: String(a.qty), unit: a.unit });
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
  const { t, name, lang } = useI18n();
  const { homeGoods } = useSettings();
  const { toast } = useFeedback();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [where, setWhere] = useState<Where>(location ?? 'auto');
  const [busy, setBusy] = useState(false);

  const [stage, setStage] = useState<OcrStage | null>(null);
  const photo = useRef<HTMLInputElement>(null);
  const closed = useRef(false);

  const close = useDiscard(!!text.trim() || !!rows, () => {
    closed.current = true;
    onClose();
  });

  async function readPhoto(file: File | undefined) {
    if (!file || stage) return;
    setStage('load');
    try {
      const found = await readReceipt(file, setStage);
      if (closed.current) return;
      setText(found);
      if (!looksLikeReceipt(found) || !read(found)) {
        report('receipt.nothing', new Error('no items found in the photo'));
        toast(t('many.photoNothing'), { tone: 'error' });
      }
    } catch (e) {
      report('receipt.photo', e);
      if (!closed.current) toast(t('many.photoFailed'), { tone: 'error' });
    } finally {
      setStage(null);
    }
  }

  function read(text: string): boolean {
    const receipt = looksLikeReceipt(text);
    const found = receipt ? parseReceipt(text, { home: homeGoods }) : parseItemList(text);
    if (!found.length) return false;
    const paper = (p: (typeof found)[number]) => (receipt && !p.key && !p.unit ? homeKind(p.name) : undefined);
    setRows(
      found.map((p, id) => {
        const home = paper(p);
        return {
        id,
        loc: p.location,
        expires: p.expires,
        // what the till calls BNLS CK BRST goes in as what the family calls it
        name: (receipt && p.key ? name({ name: p.name, key: p.key }) : home ? homeGoodName(home, lang) : p.name).slice(0, 80),
        printed: receipt && (p.key || home) ? p.name : undefined,
        ...(home ? said({ qty: home.qty * (p.qty ?? 1), unit: home.unit }) : p.unit && p.unit !== 'some' ? { qty: String(p.qty ?? 1), unit: p.unit } : p.qty != null ? { qty: String(p.qty), unit: impliedUnit(p.qty, getIngredient(p.key)) } : said(unsaidAmount(p.key, p.name))),
        };
      }),
    );
    return true;
  }

  const set = (id: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const amountOf = (r: Row) => readNumber(r.qty) ?? 0;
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
        ...(r.expires && { expires_on: r.expires }),
        location: r.loc ?? (where === 'auto' ? null : where),
      })),
      good.every((r) => !r.loc || r.loc === where) ? where : 'auto',
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet
      title={t('many.title')}
      onClose={close}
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
          <button className="btn primary wide" onClick={() => read(text) || toast(t('many.nothing'), { tone: 'error' })} disabled={!text.trim() || !!stage}>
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
              const place = r.loc ?? (where !== 'auto' ? where : isFrozenName(r.name) ? 'freezer' : defaultLocation(categoryKey(r)));
              return (
                <li key={r.id}>
                  <div className="many-name">
                    <input value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} maxLength={80} aria-label={t('item.name')} />
                    {r.expires && <small className="muted many-printed">{t('many.until', { date: r.expires.slice(5).split('-').map(Number).join('/') })}</small>}
                    {r.printed && <small className="muted many-printed">{r.printed}</small>}
                    <select className="many-place" value={place} onChange={(e) => set(r.id, { loc: e.target.value as Location })} aria-label={t('item.location')}>
                      {(['fridge', 'freezer', 'pantry'] as Location[]).map((v) => (
                        <option key={v} value={v}>
                          {t(`inv.loc.${v}`)}
                        </option>
                      ))}
                    </select>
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
              onChange={(v) => {
                setWhere(v);
                setRows(rows.map((r) => ({ ...r, loc: undefined }))); // one place for all of them
              }}
              options={(['auto', 'fridge', 'freezer', 'pantry'] as Where[]).map((v) => ({
                value: v,
                label: v === 'auto' ? t('many.auto') : t(`inv.loc.${v}`),
              }))}
            />
          </div>
        </>
      ) : (
        <>
          <input
            ref={photo}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void readPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button className="btn soft wide" onClick={() => photo.current?.click()} disabled={!!stage} aria-busy={!!stage}>
            <Icon name="camera" size={18} /> {stage ? t(`many.photo.${stage}`) : t('many.photo')}
          </button>
          <p className="muted small">{t('many.photoHint')}</p>
          <SayHint />
          <label className="field">
            <span>{t('many.label')}</span>
            <textarea rows={8} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('many.placeholder')} />
          </label>
        </>
      )}
    </Sheet>
  );
}
