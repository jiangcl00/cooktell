import {
  CATEGORY_ORDER,
  categoryOfItem,
  cookingId,
  correctPot,
  eatersOn,
  isAvoided,
  planShoppingAdd,
  POT_KINDS,
  potId,
  potKindOf,
  sortInventory,
  undoCooking,
  uuid,
  type InventoryItem,
  type PlanItem,
  type PotKind,
  type PotUse,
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
import { MealChips } from './MealChips';

/** ticked, but the sheet was closed before it was eaten, or the eating was taken back: still there when it is opened again */
const kept = new Map<string, Record<string, string>>();

/** soup base and dips are used up along with the food, unlike salt */
const FOR_THE_POT = /底料|汤底|锅底|蘸料|火锅|麻辣烫|烧烤|烤肉|hot ?pot|soup base|dipping|bbq|barbecue/i;

/** a first guess at how much goes in; everything can be changed */
function portion(i: InventoryItem): number {
  const most: Record<string, number> = { g: 200, ml: 250, kg: 0.3, l: 0.3, jin: 0.5, liang: 4, pcs: 2, piece: 2, stalk: 2, whole: 2, slice: 4, strip: 1 };
  return Math.min(i.quantity, i.pack ?? most[i.unit] ?? 1);
}

/**
 * Hot pot and the like: no recipe, whatever is at home goes in, also things the app has never heard of. Tick what was
 * used, correct the amounts, and it comes off the pantry like any other dish. `plan` when opened from the menu;
 * `eaten` for a meal that is over: the entry of the cooking log, to see and correct what went in.
 */
export function PotSheet({ plan, eaten, onClose }: { plan?: PlanItem; eaten?: { log: string; recipe_id: string }; onClose(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { avoid } = settings;
  const { t, name, amount, list } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const [kind, setKind] = useState<PotKind>(potKindOf((eaten ?? plan)?.recipe_id ?? '') ?? 'hotpot');
  // as it was when the sheet was opened: what somebody else corrects meanwhile adds up with what is changed here
  const [record] = useState(() => (eaten && settings.pots[eaten.log]) || null);
  const wasOf = (i: InventoryItem) => record?.uses.find((u) => u.id === i.id && u.unit === i.unit)?.amount ?? 0;
  const fixed = (record?.uses ?? []).filter((u) => !s.inventory.some((i) => i.id === u.id && i.unit === u.unit));
  const keep = plan?.id ?? 'unplanned';
  const [used, setUsedState] = useState<Record<string, string>>(() => (!eaten && kept.get(keep)) || Object.fromEntries((record?.uses ?? []).map((u) => [u.id, String(u.amount)])));
  const setUsed = (next: (u: Record<string, string>) => Record<string, string>) =>
    setUsedState((u) => {
      const now = next(u);
      if (!eaten) kept.set(keep, now);
      return now;
    });
  const today = useToday();
  const [busy, setBusy] = useState(false);

  const stock = sortInventory(
    s.inventory.filter((i) => wasOf(i) > 0 || (i.quantity > 0 && (categoryOfItem(i) !== 'seasoning' || FOR_THE_POT.test(i.name)) && categoryOfItem(i) !== 'home' && !isAvoided(i, avoid))),
    'category',
  );
  const usedOf = (id: string) => readNumber(used[id] ?? '') ?? 0;
  const picked = stock.filter((i) => i.id in used && usedOf(i.id) > 0);
  const toggle = (i: InventoryItem) =>
    setUsed((u) => {
      const { [i.id]: was, ...rest } = u;
      return was === undefined ? { ...u, [i.id]: String(portion(i)) } : rest;
    });

  const unclear = () => stock.some((i) => used[i.id]?.trim() && readNumber(used[i.id]) == null);
  const useOf = (i: InventoryItem): PotUse => ({ id: i.id, name: i.name, key: i.ingredient_key, unit: i.unit, amount: Math.min(i.quantity + wasOf(i), usedOf(i.id)) });

  async function correct() {
    if (busy || !eaten || !record) return;
    if (unclear()) return toast(t('common.badNumber'), { tone: 'error' });
    const was = record.uses.filter((u) => !fixed.includes(u));
    const now = picked.map(useOf);
    const change = correctPot(eaten.log, record.day, was, now, uuid);
    setBusy(true);
    const ok = await run(...change);
    setBusy(false);
    if (!ok) return;
    onClose();
    if (change.length) toast(t('pot.saved'), { action: { label: t('common.undo'), run: () => void run(...correctPot(eaten.log, record.day, now, was, uuid)) } });
  }

  async function done() {
    if (busy || (!plan && !picked.length)) return;
    // left empty: nothing of it was used
    if (unclear()) return toast(t('common.badNumber'), { tone: 'error' });
    setBusy(true);
    const deductions = picked.map((i) => ({ inventory_id: i.id, amount: Math.min(i.quantity, usedOf(i.id)) }));
    // the meal this fulfils: the one it was opened from, else the earliest one due by today
    const meal = plan ?? s.plans.filter((p) => p.recipe_id === potId(kind) && !p.done && p.day <= today).sort((a, b) => a.day.localeCompare(b.day))[0];
    const cook = { t: 'cook' as const, recipe_id: potId(kind), title: t(`pot.${kind}`), servings: eatersOn(meal?.day ?? today, settings, s.members.length), deductions, log_id: meal ? cookingId(meal) : uuid() };
    const ok = await run(
      cook,
      meal && { t: 'plan.update', id: meal.id, patch: { done: true } },
      { t: 'pot.change', log_id: cook.log_id, op: uuid(), day: today, uses: picked.map(useOf), first: true },
    );
    setBusy(false);
    if (!ok) return;
    kept.delete(keep);
    onClose();
    const gone = picked.filter((i) => noneLeft(i, deductions, s.inventory));
    const restock = planShoppingAdd(gone.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })), s.shopping, cook.title, uuid);
    const takeBack = { label: t('common.undo'), run: () => void run(...undoCooking(cook, meal?.id), { t: 'pot.forget', log_id: cook.log_id }).then((back) => {
        if (!back) return;
        kept.set(keep, used);
        toast(t('cookSheet.undone'));
      }),
    };
    if (restock.inserts.length) {
      toast(`${t('cookSheet.done')} ${t('cookSheet.usedUp', { names: list(gone.map((i) => name(i))) })}`, {
        action: [{ label: t('cookSheet.addUsedUp'), run: () => void run({ t: 'shop.add', items: restock.inserts }) }, takeBack],
      });
    } else toast(t('cookSheet.done'), { action: takeBack });
  }

  return (
    <Sheet
      title={plan || eaten ? t(`pot.${kind}`) : t('pot.title')}
      onClose={onClose}
      footer={
        eaten ? (
          <button className="btn primary wide" disabled={busy} onClick={() => void correct()}>
            <Icon name="check" size={18} /> {t('pot.save')}
          </button>
        ) : (
        <button className="btn primary wide" disabled={busy || (!plan && !picked.length)} onClick={() => void done()}>
          <Icon name="check" size={18} /> {plan && !picked.length ? t('pot.doneNone') : t('pot.done', { n: picked.length })}
        </button>
        )
      }
    >
      {eaten ? null : plan ? (
        <MealChips value={plan.meal ?? null} onChange={(meal) => void run({ t: 'plan.update', id: plan.id, patch: { meal } })} />
      ) : (
        <Segmented<PotKind> value={kind} onChange={setKind} options={POT_KINDS.map((k) => ({ value: k, label: t(`pot.${k}`) }))} />
      )}
      <p className="muted small">{t(eaten ? 'pot.eatenHint' : 'pot.hint')}</p>
      {fixed.length > 0 && (
        <ul className="lines">
          {fixed.map((u) => (
            <li key={`${u.id} ${u.unit}`} className="line">
              <span className="grow">
                {name({ name: u.name, ingredient_key: u.key })} <small className="muted">· {t('pot.gone')}</small>
              </span>
              <span className="need">{amount(u.amount, u.unit)}</span>
            </li>
          ))}
        </ul>
      )}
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
