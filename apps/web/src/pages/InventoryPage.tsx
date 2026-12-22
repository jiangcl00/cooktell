import {
  categoryOf,
  CATEGORY_ORDER,
  expiryState,
  getIngredient,
  matchKeyOf,
  parseItemList,
  planIntake,
  planShoppingAdd,
  restoreInventory,
  sortInventory,
  stepFor,
  uuid,
  type InventoryItem,
  type Location,
} from '@cooktell/core';
import { useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useToday, useUndo, useWho } from '../store';
import { animated, haptic, SwipeRow, useHoldStep, vt } from '../interact';
import { Empty, Icon, Segmented, useFeedback } from '../ui';
import { AddBar } from './AddBar';
import { ItemSheet } from './ItemSheet';

type LocFilter = 'all' | Location;
type SortMode = 'expiry' | 'category';

export function ExpiryBadge({ item }: { item: Pick<InventoryItem, 'expires_on'> }) {
  const { t } = useI18n();
  const today = useToday();
  const { state, days } = expiryState(item, today);
  if (state === 'expired') return <span className="pill tiny bad">{t('inv.expired')}</span>;
  if (state === 'today') return <span className="pill tiny bad">{t('inv.expiresToday')}</span>;
  if (state === 'soon') return <span className="pill tiny warn">{days === 1 ? t('inv.expiresTomorrow') : t('inv.expiresIn', { n: days! })}</span>;
  return null;
}

export function InventoryPage() {
  const s = useFamily();
  const { t, name, ago } = useI18n();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const undo = useUndo();
  const today = useToday();
  const [loc, setLoc] = useState<LocFilter>('all');
  const [sort, setSort] = useState<SortMode>('expiry');
  const [editId, setEditId] = useState<string | null>(null);

  const inStock = s.inventory.filter((i) => i.quantity > 0);
  const usedUp = s.inventory.filter((i) => !(i.quantity > 0));
  const counts = useMemo(() => {
    const c: Record<LocFilter, number> = { all: inStock.length, fridge: 0, freezer: 0, pantry: 0 };
    for (const i of inStock) c[i.location]++;
    return c;
  }, [inStock]);
  const visible = sortInventory(
    inStock.filter((i) => loc === 'all' || i.location === loc),
    sort,
  );

  async function add(text: string): Promise<boolean> {
    const parsed = parseItemList(text);
    if (!parsed.length) return false;
    const ops = planIntake(
      parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: loc === 'all' ? null : loc })),
      s.inventory,
      today,
      uuid,
    );
    const ok = await run({ t: 'intake', ops });
    if (ok) toast(t('inv.added', { n: parsed.length }));
    return ok;
  }

  async function clearUsedUp() {
    const gone = usedUp;
    if (!(await run({ t: 'inv.delete', ids: gone.map((i) => i.id) }))) return;
    undo(t('common.deletedN', { n: gone.length }), restoreInventory(gone, uuid));
  }

  async function usedUpToList() {
    const plan = planShoppingAdd(usedUp.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })), s.shopping, null, uuid);
    if (plan.inserts.length) {
      if (await run({ t: 'shop.add', items: plan.inserts })) toast(t('shop.added', { n: plan.inserts.length }));
    } else toast(t('recipe.alreadyOnList'));
  }

  const editing = editId ? s.inventory.find((i) => i.id === editId) : undefined;

  // the sub line says only what the row does not: where it is (when every place is listed), a note, who changed it
  const subOf = (i: InventoryItem) =>
    [
      loc === 'all' ? t(`inv.loc.${i.location}` as 'inv.loc.fridge') : null,
      i.note,
      i.updated_by && i.updated_by !== s.userId ? t('item.updated', { who: who(i.updated_by), when: ago(i.updated_at) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  const rows = (items: InventoryItem[]) => (
    <ul className="list">
      {items.map((i) => (
        <InventoryRow key={i.id} item={i} sub={subOf(i)} onOpen={() => setEditId(i.id)} hint={i.id === visible[0]?.id} />
      ))}
    </ul>
  );

  return (
    <div className="page">
      <AddBar placeholder={t('inv.addPlaceholder')} button={t('inv.add')} onSubmit={add} />

      {inStock.length < STARTER_UNTIL && <StarterPicks inStock={inStock} location={loc === 'all' ? null : loc} />}

      <Segmented<LocFilter>
        tabs
        value={loc}
        onChange={setLoc}
        options={(['all', 'fridge', 'freezer', 'pantry'] as LocFilter[]).map((v) => ({
          value: v,
          label: t(`inv.loc.${v}` as 'inv.loc.all'),
          count: counts[v],
        }))}
      />
      <div className="row between">
        <span className="muted small">{t('inv.count', { n: visible.length })}</span>
        <Segmented<SortMode>
          small
          value={sort}
          onChange={setSort}
          options={[
            { value: 'expiry', label: t('inv.sort.expiry') },
            { value: 'category', label: t('inv.sort.category') },
          ]}
        />
      </div>

      {visible.length === 0 && usedUp.length === 0 ? (
        <Empty icon="box">{t('inv.empty')}</Empty>
      ) : sort === 'category' ? (
        CATEGORY_ORDER.map((cat) => {
          const items = visible.filter((i) => categoryOf(i.ingredient_key) === cat);
          if (!items.length) return null;
          return (
            <section key={cat}>
              <h4 className="section-title">{t(`cat.${cat}` as 'cat.veg')}</h4>
              {rows(items)}
            </section>
          );
        })
      ) : (
        rows(visible)
      )}

      {usedUp.length > 0 && (
        <section className="used-up">
          <div className="row between">
            <h4 className="section-title">
              {t('inv.usedUp')} · {usedUp.length}
            </h4>
            <div className="row gap">
              <button className="btn tiny ghost" onClick={() => void clearUsedUp()}>
                {t('inv.clearUsedUp')}
              </button>
              <button className="btn tiny primary" onClick={usedUpToList}>
                <Icon name="cart" size={14} /> {t('inv.addAllToList')}
              </button>
            </div>
          </div>
          <div className="chips">
            {usedUp.map((i) => (
              <button key={i.id} className="chip faint" onClick={() => setEditId(i.id)}>
                {name(i)}
              </button>
            ))}
          </div>
        </section>
      )}

      {editing && <ItemSheet item={editing} onClose={() => setEditId(null)} />}
    </div>
  );
}

/** One pantry row: tap to edit, hold +/- to step, swipe right to put it on the list, left to delete. */
function InventoryRow({ item, sub, onOpen, hint }: { item: InventoryItem; sub: string; onOpen(): void; hint: boolean }) {
  const s = useFamily();
  const { t, name, amount } = useI18n();
  const run = useRun();
  const undo = useUndo();
  const { toast } = useFeedback();
  const step = stepFor(item.unit);
  const { pending, button } = useHoldStep((delta) => {
    const d = Math.max(delta, -item.quantity);
    if (!d) return;
    const commit = () => void run({ t: 'inv.bump', id: item.id, delta: d });
    // running out moves the row down to "used up": let it glide there
    if (item.quantity + d <= 0) animated(commit);
    else commit();
  });
  const shown = Math.max(0, Math.round((item.quantity + pending) * 1000) / 1000);
  const [typing, setTyping] = useState(false);
  const cancelTyping = useRef(false);

  /** typed amounts are absolute ("I have 5 left"), unlike the relative +/- steps */
  function setAmount(text: string) {
    setTyping(false);
    if (cancelTyping.current) return void (cancelTyping.current = false);
    const v = Math.round(parseFloat(text.replace(',', '.')) * 1000) / 1000;
    if (!Number.isFinite(v) || v < 0 || v === item.quantity) return;
    const commit = () => void run({ t: 'inv.update', id: item.id, patch: { quantity: v } });
    if (v === 0) animated(commit);
    else commit();
  }

  function remove() {
    animated(() => {
      void run({ t: 'inv.delete', ids: [item.id] }).then((ok) => ok && undo(t('common.deleted', { name: name(item) }), restoreInventory([item], uuid)));
    });
  }

  async function toList() {
    const add = planShoppingAdd([{ name: item.name, key: item.ingredient_key, qty: null, unit: null }], s.shopping, null, uuid);
    if (!add.inserts.length) return toast(t('inv.alreadyOnList', { name: name(item) }));
    if (await run({ t: 'shop.add', items: add.inserts })) toast(t('inv.addedToList', { name: name(item) }));
  }

  return (
    <SwipeRow
      className="item"
      style={vt('inv', item.id)}
      hint={hint}
      start={{ label: t('inv.toList'), icon: 'cart', tone: 'brand', run: () => void toList() }}
      end={{ label: t('common.delete'), icon: 'trash', tone: 'bad', leave: true, run: remove }}
    >
      <button className="item-main" onClick={onOpen}>
        <span className="item-name">
          {name(item)} <ExpiryBadge item={item} />
        </span>
        {sub && <span className="item-sub muted small">{sub}</span>}
      </button>
      <div className="qty-stepper" data-noswipe="">
        <button aria-label="-" disabled={shown <= 0} {...button(-step)}>
          <Icon name="minus" size={16} />
        </button>
        {typing ? (
          <span className="qty qty-typing">
            <input
              ref={(el) => {
                // focused with the old number selected, so typing replaces it
                if (el && document.activeElement !== el) {
                  el.focus();
                  el.select();
                }
              }}
              inputMode="decimal"
              enterKeyHint="done"
              defaultValue={String(item.quantity)}
              aria-label={t('inv.typeAmount', { name: name(item) })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') cancelTyping.current = true;
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
              }}
              onBlur={(e) => setAmount(e.currentTarget.value)}
            />
            <span className="qty-unit">{amount(null, item.unit)}</span>
          </span>
        ) : (
          <button
            className={`qty${pending ? ' holding' : ''}`}
            key={shown}
            onClick={() => setTyping(true)}
            aria-label={t('inv.typeAmount', { name: name(item) })}
            title={t('inv.typeAmount', { name: name(item) })}
          >
            {amount(shown, item.unit)}
          </button>
        )}
        <button aria-label="+" {...button(step)}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </SwipeRow>
  );
}

/** A nearly empty pantry offers the usual staples, each in a typical household amount. */
const STARTERS: Array<{ key: string; qty: number; unit: string }> = [
  { key: 'egg', qty: 10, unit: 'pcs' },
  { key: 'tomato', qty: 4, unit: 'pcs' },
  { key: 'scallion', qty: 5, unit: 'stalk' },
  { key: 'ginger', qty: 1, unit: 'piece' },
  { key: 'garlic', qty: 1, unit: 'head' },
  { key: 'potato', qty: 3, unit: 'pcs' },
  { key: 'onion', qty: 2, unit: 'pcs' },
  { key: 'bok_choy', qty: 300, unit: 'g' },
  { key: 'pork', qty: 500, unit: 'g' },
  { key: 'tofu', qty: 1, unit: 'box' },
  { key: 'milk', qty: 1, unit: 'bottle' },
  { key: 'rice', qty: 5, unit: 'kg' },
  { key: 'noodles', qty: 500, unit: 'g' },
];
/** the picks step aside once the pantry has this many things in it */
const STARTER_UNTIL = 6;

function StarterPicks({ inStock, location }: { inStock: InventoryItem[]; location: Location | null }) {
  const s = useFamily();
  const { t, lang, name, amount } = useI18n();
  const run = useRun();
  const today = useToday();
  const have = new Set(inStock.map((i) => matchKeyOf(i.name, i.ingredient_key)));
  const picks = STARTERS.filter((p) => !have.has(p.key) && getIngredient(p.key));
  if (!picks.length) return null;

  function add(p: (typeof STARTERS)[number]) {
    const def = getIngredient(p.key)!;
    const ops = planIntake([{ name: def[lang], key: p.key, qty: p.qty, unit: p.unit, location }], s.inventory, today, uuid);
    haptic('tap');
    animated(() => void run({ t: 'intake', ops }));
  }

  return (
    <section className="starter" aria-label={t('inv.starter')}>
      <h4 className="section-title">{t('inv.starter')}</h4>
      <div className="idea-chips">
        {picks.map((p) => (
          <button key={p.key} className="chip idea" style={vt('starter', p.key)} onClick={() => add(p)}>
            <Icon name="plus" size={14} />
            <span>{name({ name: getIngredient(p.key)![lang], key: p.key })}</span>
            <span className="idea-amt">{amount(p.qty, p.unit)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
