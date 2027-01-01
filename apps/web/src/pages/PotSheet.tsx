import {
  CATEGORY_ORDER,
  categoryOfItem,
  isAvoided,
  planShoppingAdd,
  sortInventory,
  undoCooking,
  uuid,
  type InventoryItem,
  readNumber,
  noneLeft,
} from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday } from '../store';
import { sayKeeps } from '../say';
import { FoodTile } from '../tile';
import { Icon, Segmented, Sheet, useFeedback } from '../ui';
import { ExpiryBadge } from './InventoryPage';

const KINDS = ['hotpot', 'malatang', 'bbq', 'mixed'] as const;
type Kind = (typeof KINDS)[number];

/** a first guess at how much goes in; everything can be changed */
function portion(i: InventoryItem): number {
  const most: Record<string, number> = { g: 200, ml: 250, kg: 0.3, l: 0.3, jin: 0.5, liang: 4, pcs: 2, piece: 2, stalk: 2, whole: 2, slice: 4, strip: 1 };
  return Math.min(i.quantity, i.pack ?? most[i.unit] ?? 1);
}

/**
 * Hot pot and the like: no recipe, whatever is at home goes in, also things the app has never heard of. Tick what was
 * used, correct the amounts, and it comes off the pantry like any other dish.
 */
export function PotSheet({ onClose }: { onClose(): void }) {
  const s = useFamily();
  const { avoid } = useSettings();
  const { t, name, amount, list } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const [kind, setKind] = useState<Kind>('hotpot');
  const [used, setUsed] = useState<Record<string, string>>({});
  const today = useToday();
  const [busy, setBusy] = useState(false);

  const stock = sortInventory(
    s.inventory.filter((i) => i.quantity > 0 && !['seasoning', 'home'].includes(categoryOfItem(i)) && !isAvoided(i, avoid)),
    'category',
  );
  const usedOf = (id: string) => readNumber(used[id] ?? '') ?? 0;
  const picked = stock.filter((i) => i.id in used && usedOf(i.id) > 0);
  const toggle = (i: InventoryItem) =>
    setUsed((u) => {
      const { [i.id]: was, ...rest } = u;
      return was === undefined ? { ...u, [i.id]: String(portion(i)) } : rest;
    });

  async function done() {
    if (busy || !picked.length) return;
    setBusy(true);
    const deductions = picked.map((i) => ({ inventory_id: i.id, amount: Math.min(i.quantity, usedOf(i.id)) }));
    const cook = { t: 'cook' as const, recipe_id: `free:${kind}`, title: t(`pot.${kind}`), servings: Math.max(1, s.members.length), deductions, log_id: uuid() };
    const ok = await run(cook);
    setBusy(false);
    if (!ok) return;
    onClose();
    const gone = picked.filter((i) => noneLeft(i, deductions, s.inventory));
    const restock = planShoppingAdd(gone.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })), s.shopping, cook.title, uuid);
    const takeBack = { label: t('common.undo'), run: () => void run(...undoCooking(cook)).then((back) => back && toast(t('cookSheet.undone'))) };
    if (restock.inserts.length) {
      toast(`${t('cookSheet.done')} ${t('cookSheet.usedUp', { names: list(gone.map((i) => name(i))) })}`, {
        action: [{ label: t('cookSheet.addUsedUp'), run: () => void run({ t: 'shop.add', items: restock.inserts }) }, takeBack],
      });
    } else toast(t('cookSheet.done'), { action: takeBack });
  }

  return (
    <Sheet
      title={t('pot.title')}
      onClose={onClose}
      footer={
        <button className="btn primary wide" disabled={busy || !picked.length} onClick={() => void done()}>
          <Icon name="check" size={18} /> {t('pot.done', { n: picked.length })}
        </button>
      }
    >
      <Segmented<Kind> value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t(`pot.${k}`) }))} />
      <p className="muted small">{t('pot.hint')}</p>
      {CATEGORY_ORDER.map((cat) => {
        const items = stock.filter((i) => categoryOfItem(i) === cat);
        if (!items.length) return null;
        return (
          <section key={cat}>
            <h4 className="section-title">{t(`cat.${cat}`)}</h4>
            <ul className="lines">
              {items.map((i) => {
                const on = i.id in used;
                return (
                  <li key={i.id} className={`line pot-line${on ? ' on' : ''}`}>
                    <button type="button" className="pot-pick" role="checkbox" aria-checked={on} onClick={() => toggle(i)}>
                      <span className="pot-check" aria-hidden="true">
                        {on && <Icon name="check" size={14} />}
                      </span>
                      <FoodTile item={i} label={name(i)} />
                      <span className="grow">
                        {name(i)} <ExpiryBadge item={i} />
                        <small className="muted">
                          {[t(`inv.loc.${i.location}`), stock.some((x) => x !== i && x.name === i.name) && sayKeeps(t, i, today)].filter(Boolean).join(' · ')}
                          {i.pack ? ` · ${t('pack.each', { amt: amount(i.pack, i.unit) })}` : ''} · {t('cookSheet.left', { amt: amount(i.quantity, i.unit) })}
                        </small>
                      </span>
                    </button>
                    {on && (
                      <span className="qty-input">
                        <input inputMode="decimal" value={used[i.id]} onChange={(e) => setUsed((u) => ({ ...u, [i.id]: e.target.value }))} aria-label={name(i)} />
                        <span className="unit">{amount(null, i.unit)}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Sheet>
  );
}
