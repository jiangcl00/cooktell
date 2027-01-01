import {
  applyMutation,
  atHomeOf,
  categoryOfItem,
  CATEGORY_ORDER,
  emptyData,
  homeStock,
  newlyCookable,
  parseItemList,
  planIntake,
  planShoppingAdd,
  restockIdeas,
  restoreShopping,
  shoppingToIntake,
  stockLevel,
  uuid,
  visibleRecipes,
  type Category,
  type RestockIdea,
  type ShoppingItem,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo, useWho } from '../store';
import { animated, haptic, SwipeRow, vt } from '../interact';
import { Empty, Icon, useFeedback } from '../ui';
import { AddBar } from './AddBar';
import { HomeSheet } from './HomeGoods';
import { usePlanOutlook } from './PlanPage';

export function ShoppingPage({ goCook }: { goCook(): void }) {
  const s = useFamily();
  const { t, name, amount, title, list } = useI18n();
  const settings = useSettings();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const today = useToday();
  const [busy, setBusy] = useState(false);
  const undo = useUndo();
  const [glancing, setGlancing] = useState(false);
  const goods = settings.homeGoods ? homeStock(s.inventory) : [];

  /** "12卷", or with its name when that is another one: "维达纸巾 3包" */
  const atHome = (i: { name: string; ingredient_key?: string | null }, named = false) => {
    if (!settings.homeGoods) return '';
    // batches of the same thing count together
    const all = new Map<string, { name: string; ingredient_key: string | null; quantity: number; unit: string }>();
    for (const x of atHomeOf(i, s.inventory)) {
      const k = `${x.name}|${x.unit}`;
      all.set(k, { name: x.name, ingredient_key: x.ingredient_key, unit: x.unit, quantity: Math.round(((all.get(k)?.quantity ?? 0) + x.quantity) * 1000) / 1000 });
    }
    return list([...all.values()].map((x) => (named || x.name !== i.name ? `${name(x)} ${amount(x.quantity, x.unit)}` : amount(x.quantity, x.unit))));
  };

  function remove(items: ShoppingItem[]) {
    const text = items.length === 1 ? t('common.deleted', { name: name(items[0]) }) : t('common.deletedN', { n: items.length });
    animated(() => {
      void run({ t: 'shop.delete', ids: items.map((i) => i.id) }).then((ok) => ok && undo(text, restoreShopping(items, uuid)));
    });
  }

  function toggle(i: ShoppingItem) {
    if (!i.checked) haptic('tap');
    animated(() => void run({ t: 'shop.update', id: i.id, patch: { checked: !i.checked } }));
  }

  const low = goods.filter((i) => stockLevel(i) !== 'ok').length;
  const toBuy = s.shopping.filter((i) => !i.checked);
  const bought = s.shopping.filter((i) => i.checked);
  const groups = useMemo(() => groupByAisle(toBuy), [toBuy]);
  const outlook = usePlanOutlook();
  // each idea shows what one tap would really do: a new item in buying units, or "+1 can" on one already listed
  const ideas = useMemo(
    () =>
      restockIdeas(outlook.wants, s.inventory, s.shopping, 12)
        .map((idea) => {
          const p = planShoppingAdd([idea.want], s.shopping, null, () => '');
          const ins = p.inserts[0];
          const bump = p.bumps[0];
          const onList = bump && s.shopping.find((x) => x.id === bump.id);
          const label = ins ? (ins.quantity != null ? amount(ins.quantity, ins.unit) : '') : onList ? `+${amount(bump.delta, onList.unit)}` : null;
          return label == null ? null : { ...idea, label };
        })
        .filter((x) => x != null)
        .slice(0, 8),
    [outlook.wants, s.inventory, s.shopping, amount],
  );

  /** one tap on a suggestion puts it on the list; the chip leaves and the row slides in */
  function addIdeas(picked: RestockIdea[]) {
    const plan = planShoppingAdd(
      picked.map((i) => i.want),
      s.shopping,
      null,
      uuid,
    );
    for (const ins of plan.inserts) {
      const idea = picked.find((i) => i.want.name === ins.name);
      if (idea?.why === 'plan') ins.source = t('plan.source');
    }
    haptic('tap');
    animated(() => {
      void run(
        plan.inserts.length > 0 && { t: 'shop.add', items: plan.inserts },
        ...plan.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
      ).then((ok) => {
        if (ok && picked.length === 1) toast(t('inv.addedToList', { name: name(picked[0].want) }));
        else if (ok) toast(t('shop.added', { n: picked.length }));
      });
    });
  }

  async function add(text: string): Promise<boolean> {
    const parsed = parseItemList(text);
    if (!parsed.length) return false;
    const plan = planShoppingAdd(
      parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, typed: true })),
      s.shopping,
      null,
      uuid,
    );
    const ok = await run(
      plan.inserts.length > 0 && { t: 'shop.add', items: plan.inserts },
      ...plan.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    );
    if (ok) {
      const merged = plan.bumps.length + plan.already;
      const still = parsed.map((p) => atHome({ name: p.name, ingredient_key: p.key }, true)).filter(Boolean);
      toast(still.length ? t('shop.still', { list: list(still) }) : t('shop.added', { n: plan.inserts.length }) + (merged ? t('shop.merged', { n: merged }) : ''));
    }
    return ok;
  }

  function stock() {
    if (!bought.length || busy) return;
    setBusy(true);
    const ops = planIntake(shoppingToIntake(bought), s.inventory, today, uuid);
    // what the pantry will hold afterwards, to say which dishes the groceries just unlocked
    const after = applyMutation({ ...emptyData(), inventory: s.inventory, shopping: s.shopping }, { t: 'intake', ops }, { now: new Date().toISOString(), userId: null, familyId: '' });
    const fresh = newlyCookable(
      visibleRecipes(s.recipes, settings),
      s.inventory,
      after.inventory,
      { today, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics },
    );
    animated(() => {
      void run({ t: 'intake', ops }).then((ok) => {
        setBusy(false);
        if (!ok) return;
        haptic('success');
        if (fresh.length) {
          const dishes = list(fresh.slice(0, 3).map((r) => title(r))) + (fresh.length > 3 ? '…' : '');
          toast(t('shop.stockedCan', { n: ops.length, dishes }), { action: { label: t('shop.goCook'), run: goCook } });
        } else toast(t('shop.stocked', { n: ops.length }), { action: { label: t('tab.cook'), run: goCook } });
      });
    });
  }

  const row = (i: ShoppingItem) => (
    <SwipeRow
      key={i.id}
      className={`item shop ${i.checked ? 'checked' : ''}`}
      style={vt('shop', i.id)}
      hint={i.id === toBuy[0]?.id}
      start={{ label: i.checked ? t('shop.putBack') : t('shop.gotIt'), icon: i.checked ? 'back' : 'check', tone: 'ok', run: () => toggle(i) }}
      end={{ label: t('common.delete'), icon: 'trash', tone: 'bad', leave: true, run: () => remove([i]) }}
    >
      <button className="check" role="checkbox" aria-checked={i.checked} aria-label={name(i)} onClick={() => toggle(i)}>
        {i.checked && <Icon name="check" size={16} />}
      </button>
      <span className="item-main static">
        <span className="item-name">
          {name(i)} {i.quantity != null && <span className="qty-inline">{amount(i.quantity, i.unit)}</span>}
        </span>
        {(i.source || (i.checked && i.checked_by)) && (
          <span className="item-sub muted small">
            {i.checked && i.checked_by ? t('shop.by', { who: who(i.checked_by) }) : i.source ? t('shop.from', { src: i.source }) : ''}
          </span>
        )}
        {!i.checked && atHome(i) && <span className="item-sub small still-home">{t('shop.atHome', { list: atHome(i) })}</span>}
      </span>
      <button className="icon-btn subtle" aria-label={t('common.delete')} onClick={() => remove([i])}>
        <Icon name="x" size={18} />
      </button>
    </SwipeRow>
  );

  return (
    <div className="page">
      <AddBar placeholder={t('shop.addPlaceholder')} button={t('inv.add')} onSubmit={add} />
      {goods.length > 0 && (
        <button className="pick-me quick-entry" onClick={() => setGlancing(true)}>
          <Icon name="box" size={20} />
          <span>
            {t('home.glance')}
            <small>
              {[t('home.count', { n: goods.filter((i) => i.quantity > 0).length }), low > 0 && t('home.low', { n: low })].filter(Boolean).join(' · ')}
            </small>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}
      {glancing && <HomeSheet onClose={() => setGlancing(false)} />}

      {ideas.length > 0 && (
        <section className="ideas" aria-label={t('shop.ideas')}>
          <div className="row between">
            <h4 className="section-title">{t('shop.ideas')}</h4>
            {ideas.length > 1 && (
              <button className="btn tiny ghost" onClick={() => addIdeas(ideas)}>
                {t('shop.addAll')}
              </button>
            )}
          </div>
          <div className="idea-chips">
            {ideas.map((i) => (
              <button key={`${i.why}:${i.want.key ?? i.want.name}`} className={`chip idea ${i.why}`} style={vt('idea', i.want.key ?? i.want.name)} onClick={() => addIdeas([i])}>
                <Icon name="plus" size={14} />
                <span>{name(i.want)}</span>
                {i.label && <span className="idea-amt">{i.label}</span>}
                <span className="idea-why">{t(i.why === 'plan' ? 'shop.why.plan' : 'shop.why.out')}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {s.shopping.length === 0 ? (
        <Empty icon="cart">{t('shop.empty')}</Empty>
      ) : (
        <>
          {bought.length > 0 ? (
            <div
              className={`shop-progress${toBuy.length === 0 ? ' complete' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={s.shopping.length}
              aria-valuenow={bought.length}
            >
              <span className="shop-progress-text">
                {toBuy.length === 0 ? (
                  <>
                    <Icon name="check" size={16} /> {t('shop.allBought')}
                  </>
                ) : (
                  t('shop.progress', { n: bought.length, total: s.shopping.length })
                )}
              </span>
              <span className="shop-progress-bar">
                <span style={{ transform: `scaleX(${bought.length / s.shopping.length})` }} />
              </span>
            </div>
          ) : (
            <p className="muted small">{t('shop.stockHint')}</p>
          )}
          {toBuy.length > 0 && (
            <section>
              <h4 className="section-title">{t('shop.toBuy', { n: toBuy.length })}</h4>
              <ul className="list">
                {groups.flatMap((g) => [
                  g.cat && (
                    <li key={`aisle-${g.cat}`} className="list-group" role="presentation">
                      {t(`cat.${g.cat}` as 'cat.veg')}
                    </li>
                  ),
                  ...g.items.map(row),
                ])}
              </ul>
            </section>
          )}
          {bought.length > 0 && (
            <section className="bought">
              <div className="row between">
                <h4 className="section-title">{t('shop.bought', { n: bought.length })}</h4>
                <button className="btn tiny ghost" onClick={() => remove(bought)}>
                  {t('shop.clearBought')}
                </button>
              </div>
              <ul className="list">{bought.map(row)}</ul>
              <button className="btn primary wide" disabled={busy} onClick={stock}>
                <Icon name="box" size={18} /> {t('shop.stock', { n: bought.length })}
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** From this many items on, the list is split by aisle (vegetables, meat, …) so a supermarket run goes in one pass. */
const GROUP_FROM = 6;

function groupByAisle(items: ShoppingItem[]): Array<{ cat: Category | null; items: ShoppingItem[] }> {
  if (items.length < GROUP_FROM) return [{ cat: null, items }];
  const by = new Map<Category, ShoppingItem[]>();
  for (const i of items) {
    const cat = categoryOfItem(i);
    by.set(cat, [...(by.get(cat) ?? []), i]);
  }
  // headers only help when aisles bundle items; one header per item would just double the rows
  if (by.size * 1.5 > items.length) return [{ cat: null, items }];
  return CATEGORY_ORDER.filter((c) => by.has(c)).map((cat) => ({ cat, items: by.get(cat)! }));
}
