import {
  addDays,
  displayName,
  isUnit,
  PICKER_UNITS,
  planShoppingAdd,
  resolveIngredientKey,
  restoreInventory,
  unitLabel,
  uuid,
  type InventoryItem,
  type InventoryPatch,
  type Location,
  type MessageKey,
} from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useToday, useUndo, useWho } from '../store';
import { Icon, Segmented, Sheet, useFeedback } from '../ui';

const QUICK_DATES: Array<[MessageKey, number | null]> = [
  ['item.quick.3d', 3],
  ['item.quick.1w', 7],
  ['item.quick.2w', 14],
  ['item.quick.1m', 30],
  ['item.quick.none', null],
];

export function ItemSheet({ item, onClose }: { item: InventoryItem; onClose(): void }) {
  const s = useFamily();
  const { t, lang, ago } = useI18n();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const undo = useUndo();
  const today = useToday();
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(String(item.quantity));
  const [unit, setUnit] = useState(item.unit);
  const [location, setLocation] = useState<Location>(item.location);
  const [expires, setExpires] = useState(item.expires_on ?? '');
  const [note, setNote] = useState(item.note ?? '');

  const units = isUnit(unit) && PICKER_UNITS.includes(unit) ? PICKER_UNITS : [unit, ...PICKER_UNITS];

  async function save() {
    // Only send fields the user actually changed, so a family member's concurrent +/- on the
    // quantity (or any other field) is not overwritten by the stale values in this form.
    const n = name.trim() || item.name;
    const patch: InventoryPatch = {};
    if (n !== item.name) {
      patch.name = n;
      patch.ingredient_key = resolveIngredientKey(n);
    }
    const q = Math.max(0, Number(qty) || 0);
    if (q !== item.quantity) patch.quantity = q;
    if (unit !== item.unit) patch.unit = unit;
    if (location !== item.location) patch.location = location;
    if ((expires || null) !== item.expires_on) patch.expires_on = expires || null;
    if ((note.trim() || null) !== item.note) patch.note = note.trim() || null;
    if (Object.keys(patch).length === 0) return onClose();
    if (await run({ t: 'inv.update', id: item.id, patch })) onClose();
  }

  async function remove() {
    if (!(await run({ t: 'inv.delete', ids: [item.id] }))) return;
    onClose();
    undo(t('common.deleted', { name: displayName(item, lang) }), restoreInventory([item], uuid));
  }

  async function toList() {
    const plan = planShoppingAdd([{ name: item.name, key: item.ingredient_key, qty: null, unit: null }], s.shopping, null, uuid);
    if (plan.inserts.length && !(await run({ t: 'shop.add', items: plan.inserts }))) return;
    toast(plan.inserts.length ? t('item.addedToList') : t('recipe.alreadyOnList'));
  }

  return (
    <Sheet
      title={t('item.edit')}
      onClose={onClose}
      actions={
        <button className="icon-btn" onClick={remove} aria-label={t('common.delete')}>
          <Icon name="trash" />
        </button>
      }
      footer={
        <div className="row gap">
          <button className="btn ghost grow" onClick={toList}>
            <Icon name="cart" size={18} /> {t('item.toList')}
          </button>
          <button className="btn primary grow" onClick={save}>
            {t('common.save')}
          </button>
        </div>
      }
    >
      <label className="field">
        <span>{t('item.name')}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </label>
      <div className="row gap">
        <label className="field grow">
          <span>{t('item.qty')}</span>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="field grow">
          <span>{t('item.unit')}</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {units.map((u) => (
              <option key={u} value={u}>
                {unitLabel(u, lang)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="field">
        <span>{t('item.location')}</span>
        <Segmented<Location>
          value={location}
          onChange={setLocation}
          options={(['fridge', 'freezer', 'pantry'] as Location[]).map((v) => ({ value: v, label: t(`inv.loc.${v}` as 'inv.loc.fridge') }))}
        />
      </div>
      <label className="field">
        <span>{t('item.expires')}</span>
        <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      <div className="chips quick-dates" role="group" aria-label={t('item.expires')}>
        {QUICK_DATES.map(([key, days]) => {
          const value = days == null ? '' : addDays(today, days);
          return (
            <button key={key} type="button" className={`chip day ${expires === value ? 'on' : ''}`} aria-pressed={expires === value} onClick={() => setExpires(value)}>
              {t(key)}
            </button>
          );
        })}
      </div>
      <label className="field">
        <span>{t('item.note')}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
      </label>
      {item.updated_by && (
        <p className="muted small">{t('item.updated', { who: who(item.updated_by), when: ago(item.updated_at) })}</p>
      )}
    </Sheet>
  );
}
