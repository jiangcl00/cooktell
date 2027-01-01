import {
  categoryKey,
  categoryOfItem,
  CATEGORY_ORDER,
  expiryState,
  getIngredient,
  homeStock,
  matchKeyOf,
  moveInventory,
  NUTRIENT_ORDER,
  nutrientOf,
  packsOf,
  parseItemList,
  planIntake,
  planShoppingAdd,
  restoreInventory,
  sortInventory,
  stepFor,
  uuid,
  type Category,
  type IntakeEntry,
  type InventoryItem,
  type Location,
  type Nutrient,
  readNumber,
} from '@cooktell/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo } from '../store';
import { animated, haptic, SwipeRow, useHoldStep, vt } from '../interact';
import { Empty, Icon, Segmented, useFeedback } from '../ui';
import { AddBar, SayHint } from './AddBar';
import { AddManySheet } from './AddManySheet';
import { categoryColor, FoodTile } from '../tile';
import { HomeGoods } from './HomeGoods';
import { sayKeeps } from '../say';
import { ItemSheet } from './ItemSheet';
import { QuickAddSheet } from './QuickAddSheet';

/** 'home': paper and soap, when the family keeps track of them */
type LocFilter = 'all' | Location | 'home';
type SortMode = 'expiry' | 'category' | 'nutrition';
/** a food category stands in for each group's color */
const NUTRIENT_COLOR: Record<Nutrient, Category> = { carb: 'grain', protein: 'meat', fiber: 'veg', rest: 'other' };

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
  const { t, name, amount, list } = useI18n();
  const run = useRun();
  const { toast } = useFeedback();
  const undo = useUndo();
  const today = useToday();
  const { homeGoods } = useSettings();
  const [chosenLoc, setLoc] = useState<LocFilter>('all');
  const loc: LocFilter = chosenLoc === 'home' && !homeGoods ? 'all' : chosenLoc;
  const place: Location | null = loc === 'all' || loc === 'home' ? null : loc;
  const isHome = (i: { name: string; ingredient_key?: string | null }) => homeGoods && categoryOfItem(i) === 'home';
  const [sort, setSort] = useState<SortMode>('expiry');
  const [editId, setEditId] = useState<string | null>(null);
  const [addingMany, setAddingMany] = useState(false);
  const [quick, setQuick] = useState(false);
  /** ids ticked to be moved together; null = not selecting */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  /** rows that were just added: lit up for a moment, and scrolled to when they are out of sight */
  const [fresh, setFresh] = useState<string[]>([]);

  useEffect(() => {
    if (!fresh.length) return;
    const rows = fresh.map((id) => document.querySelector(`[data-inv="${id}"]`)).filter((el): el is Element => !!el);
    const seen = (el: Element) => {
      const r = el.getBoundingClientRect();
      // the phone keyboard is usually still up here, and only visualViewport knows about it
      const bottom = Math.min(window.innerHeight - 90, window.visualViewport?.height ?? Infinity);
      return r.top >= 80 && r.bottom <= bottom;
    };
    if (rows.length && !rows.some(seen)) {
      rows[0].scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    const timer = window.setTimeout(() => setFresh([]), 3500);
    return () => window.clearTimeout(timer);
  }, [fresh]);

  const inStock = s.inventory.filter((i) => i.quantity > 0);
  // the same thing kept in several places: every row says what is in the others
  const byKey = new Map<string, InventoryItem[]>();
  for (const i of inStock) byKey.set(categoryKey(i), [...(byKey.get(categoryKey(i)) ?? []), i]);
  const elsewhere = (i: InventoryItem) => {
    const rest = (byKey.get(categoryKey(i)) ?? []).filter((x) => x.id !== i.id && x.location !== i.location);
    return rest.length ? t('inv.alsoIn', { list: list(rest.map((x) => `${t(`inv.loc.${x.location}`)} ${amount(x.quantity, x.unit)}`)) }) : null;
  };
  /** every row that ran out; one food may have had several batches */
  const usedUpRows = s.inventory.filter((i) => !(i.quantity > 0) && !byKey.has(categoryKey(i)) && !isHome(i));
  const usedUp = usedUpRows.filter((i, n) => usedUpRows.findIndex((x) => categoryKey(x) === categoryKey(i)) === n);
  const counts = useMemo(() => {
    const c: Record<LocFilter, number> = { all: inStock.length, fridge: 0, freezer: 0, pantry: 0, home: 0 };
    for (const i of inStock) c[isHome(i) ? 'home' : i.location]++;
    return c;
  }, [inStock, homeGoods]);
  const visible = sortInventory(
    inStock.filter((i) => !place || (i.location === place && !isHome(i))),
    sort === 'category' ? 'category' : 'expiry',
  );

  async function add(text: string): Promise<boolean> {
    const parsed = parseItemList(text);
    if (!parsed.length) return false;
    if (loc === 'home') {
      // written on this page, so it is one of these, whatever its name sounds like; food we know stays food
      const odd = parsed.filter((p) => !p.key && !p.location && !isHome(p));
      if (!(await run(...odd.map((p) => ({ t: 'cat.set' as const, key: categoryKey(p), cat: 'home' as const }))))) return false;
      if (parsed.some((p) => p.key || p.location)) setLoc('all');
      return intake(parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: p.location ?? null, ...(p.expires && { expires_on: p.expires }), ...(p.key || p.location ? {} : { location: 'pantry' as const, expires_on: null }) })));
    }
    if (place && parsed.some((p) => p.location && p.location !== place)) setLoc('all'); // show where it went
    return intake(parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: p.location ?? place, ...(p.expires && { expires_on: p.expires }) })));
  }

  async function intake(entries: IntakeEntry[]): Promise<boolean> {
    const ops = planIntake(entries, s.inventory, today, uuid);
    if (!(await run({ t: 'intake', ops }))) return false;
    setFresh(ops.map((o) => o.inventory_id ?? o.item.id));
    // 地瓜 typed, 红薯 already there: say where it went
    const into = entries.length === 1 && ops[0].inventory_id ? name(ops[0].item) : null;
    // more eggs, and two rows of them: say why
    const apart = entries.length === 1 && !ops[0].inventory_id && ops[0].item.expires_on && inStock.some((i) => !i.pack && i.location === ops[0].item.location && matchKeyOf(i.name, i.ingredient_key) === matchKeyOf(ops[0].item.name, ops[0].item.ingredient_key));
    if (apart) toast(t('inv.addedApart', { name: name(ops[0].item) }));
    else toast(into && into !== entries[0].name ? t('inv.addedInto', { name: entries[0].name, into }) : t('inv.added', { n: entries.length }));
    return true;
  }

  async function clearUsedUp() {
    const gone = usedUpRows;
    if (!(await run({ t: 'inv.delete', ids: gone.map((i) => i.id) }))) return;
    undo(t('common.deletedN', { n: usedUp.length }), restoreInventory(gone, uuid));
  }

  async function usedUpToList() {
    const plan = planShoppingAdd(usedUp.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })), s.shopping, null, uuid);
    if (plan.inserts.length) {
      if (await run({ t: 'shop.add', items: plan.inserts })) toast(t('shop.added', { n: plan.inserts.length }));
    } else toast(t('recipe.alreadyOnList'));
  }

  // someone in the family may have used one up meanwhile
  const picked = chosen ? visible.filter((i) => chosen.has(i.id)) : [];

  function toggle(id: string) {
    haptic('tick');
    setChosen((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function moveTo(to: Location) {
    const { move, undo: back } = moveInventory(picked, to, today);
    const where = t(`inv.loc.${to}`);
    if (!move.length) return toast(t('pick.there', { to: where }));
    if (!(await run(...move))) return;
    haptic('success');
    setChosen(null);
    undo(t('pick.moved', { n: move.length, to: where }), back);
  }

  const editing = editId ? s.inventory.find((i) => i.id === editId) : undefined;
  // somebody else deleted it while it was open here: say so, rather than let the form vanish
  const lastEdited = useRef<InventoryItem | undefined>(undefined);
  useEffect(() => {
    if (editing) lastEdited.current = editing;
    else if (editId && lastEdited.current?.id === editId) {
      toast(t('item.goneMeanwhile', { name: name(lastEdited.current) }), { tone: 'error' });
      setEditId(null);
    }
  });

  /** how long it still keeps; the last days have a badge of their own */
  const keeps = (i: InventoryItem) => {
    return expiryState(i, today).state === 'ok' ? sayKeeps(t, i, today) : null;
  };
  const portions = (i: InventoryItem) => {
    const { count, rest } = packsOf(i);
    if (!i.pack || !count) return null;
    return [t('pack.each', { amt: amount(i.pack, i.unit) }), rest > 0 ? t('pack.opened', { amt: amount(rest, i.unit) }) : null].filter(Boolean).join(' · ');
  };

  // the sub line says only what the row does not: portions, where it is (when every place is listed), how long it keeps, a note
  const subOf = (i: InventoryItem) =>
    [
      portions(i),
      !place ? (isHome(i) ? t('cat.home') : t(`inv.loc.${i.location}` as 'inv.loc.fridge')) : null,
      keeps(i),
      elsewhere(i),
      i.note,
    ]
      .filter(Boolean)
      .join(' · ');

  const rows = (items: InventoryItem[]) => (
    <ul className="list">
      {items.map((i) =>
        chosen ? (
          <li key={i.id}>
            <button className="item pick-row" role="checkbox" aria-checked={chosen.has(i.id)} aria-label={name(i)} onClick={() => toggle(i.id)}>
              <span className="pick-box">{chosen.has(i.id) && <Icon name="check" size={16} />}</span>
              <span className="item-main with-tile">
                <FoodTile item={i} label={name(i)} />
                <span className="item-name">
                  {name(i)} <ExpiryBadge item={i} />
                </span>
                <span className="item-sub muted small">{[t(`inv.loc.${i.location}`), amount(i.quantity, i.unit), keeps(i)].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          </li>
        ) : (
        <InventoryRow key={i.id} item={i} sub={subOf(i)} fresh={fresh.includes(i.id)} onOpen={() => setEditId(i.id)} hint={i.id === visible[0]?.id} />
        ),
      )}
    </ul>
  );

  return (
    <div className="page">
      <AddBar placeholder={t(loc === 'home' ? 'home.addPlaceholder' : 'inv.addPlaceholder')} button={t('inv.add')} onSubmit={add} />
      {loc !== 'home' && inStock.length < STARTER_UNTIL && <SayHint />}
      <button className="pick-me quick-entry" onClick={() => setQuick(true)}>
        <Icon name="box" size={20} />
        <span>
          {t('quick.title')}
          <small>{t('quick.text')}</small>
        </span>
        <Icon name="chevron" size={16} />
      </button>
      {quick && <QuickAddSheet location={place} start={loc === 'home' ? 'home' : undefined} onAdd={async (entries) => {
        // the new rows must be on the page that is showing
        if (place && entries.some((e) => e.location !== place)) setLoc('all');
        if (loc === 'home' && entries.some((e) => !isHome({ name: e.name, ingredient_key: e.key }))) setLoc('all');
        return intake(entries);
      }} onClose={() => setQuick(false)} />}
      <button className="btn ghost add-many" onClick={() => setAddingMany(true)}>
        <Icon name="plus" size={18} /> {t('many.open')}
      </button>

      {loc !== 'home' && inStock.length < STARTER_UNTIL && <StarterPicks inStock={inStock} location={place} />}

      <Segmented<LocFilter>
        tabs
        value={loc}
        onChange={(v) => {
          setLoc(v);
          if (chosen) setChosen(v === 'home' ? null : new Set()); // nothing out of sight stays ticked
        }}
        options={(['all', 'fridge', 'freezer', 'pantry', ...(homeGoods ? ['home'] : [])] as LocFilter[]).map((v) => ({
          value: v,
          label: v === 'home' ? t('cat.home') : t(`inv.loc.${v}` as 'inv.loc.all'),
          count: counts[v],
        }))}
      />
      {loc === 'home' ? (
        <HomeGoods items={homeStock(s.inventory)} fresh={fresh} onOpen={setEditId} picks />
      ) : (
      <>
      <div className="row between wrap gap">
        <span className="pick-lead">
          <span className="muted small">{t('inv.count', { n: visible.length })}</span>
          {visible.length > 0 && (
            <button className="btn tiny ghost" aria-pressed={!!chosen} onClick={() => setChosen(chosen ? null : new Set())}>
              {chosen ? t('common.cancel') : t('pick.many')}
            </button>
          )}
          {chosen && visible.length > 0 && (
            <button className="btn tiny ghost" onClick={() => setChosen(new Set(picked.length === visible.length ? [] : visible.map((i) => i.id)))}>
              {picked.length === visible.length ? t('pick.none') : t('pick.all')}
            </button>
          )}
        </span>
        <Segmented<SortMode>
          small
          value={sort}
          onChange={setSort}
          options={[
            { value: 'expiry', label: t('inv.sort.expiry') },
            { value: 'category', label: t('inv.sort.category') },
            { value: 'nutrition', label: t('inv.sort.nutrition') },
          ]}
        />
      </div>

      {visible.length === 0 && usedUp.length === 0 ? (
        <Empty icon="box">{t('inv.empty')}</Empty>
      ) : sort === 'category' ? (
        // the ones waiting for a category come first, or nobody would find them
        [...new Set<Category>(['unsorted', ...CATEGORY_ORDER])].map((cat) => {
          const items = visible.filter((i) => categoryOfItem(i) === cat);
          if (!items.length) return null;
          return (
            <section key={cat}>
              <h4 className="section-title">
                <span className="cat-dot" style={{ backgroundColor: categoryColor(cat) }} aria-hidden="true" />
                {t(`cat.${cat}`)} · {items.length}
              </h4>
              {cat === 'unsorted' && <p className="muted small unsorted-hint">{t('cat.unsortedHint')}</p>}
              {rows(items)}
            </section>
          );
        })
      ) : sort === 'nutrition' ? (
        NUTRIENT_ORDER.map((n) => {
          const items = visible.filter((i) => nutrientOf(i) === n);
          if (!items.length) return null;
          return (
            <section key={n}>
              <h4 className="section-title">
                <span className="cat-dot" style={{ backgroundColor: categoryColor(NUTRIENT_COLOR[n]) }} aria-hidden="true" />
                {t(`nut.${n}`)} · {items.length}
              </h4>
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
      </>
      )}

      {addingMany && (
        <AddManySheet
          location={place}
          onAdd={async (entries, where) => {
            // the new rows must be on the page that is showing
            if (loc !== 'all' && where !== place) setLoc('all');
            return intake(entries);
          }}
          onClose={() => setAddingMany(false)}
        />
      )}
      {chosen && (
        <div className="pick-bar" role="region" aria-label={t('pick.many')}>
          <span>{picked.length ? t('pick.n', { n: picked.length }) : t('pick.start')}</span>
          <div className="row gap">
            {(['fridge', 'freezer', 'pantry'] as const).map((v) => (
              <button key={v} className="btn soft grow" disabled={!picked.length} onClick={() => void moveTo(v)}>
                {t(`inv.loc.${v}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {editing && <ItemSheet key={editing.id} item={editing} onClose={() => setEditId(null)} />}
    </div>
  );
}

/** One pantry row: tap to edit, hold +/- to step, swipe right to put it on the list, left to delete. */
function InventoryRow({ item, sub, fresh, onOpen, hint }: { item: InventoryItem; sub: string; fresh: boolean; onOpen(): void; hint: boolean }) {
  const s = useFamily();
  const { t, name, amount } = useI18n();
  const run = useRun();
  const undo = useUndo();
  const { toast } = useFeedback();
  // food in portions is counted in portions, until only an opened one is left
  const pack = item.pack && packsOf(item).count > 0 ? item.pack : null;
  const step = pack ?? stepFor(item.unit);
  const { pending, button } = useHoldStep((delta) => {
    const d = Math.max(delta, -item.quantity);
    if (!d) return;
    const commit = () => void run({ t: 'inv.bump', id: item.id, delta: d });
    // running out moves the row down to "used up": let it glide there
    if (item.quantity + d <= 0) animated(commit);
    else commit();
  });
  const shown = Math.max(0, Math.round((item.quantity + pending) * 1000) / 1000);
  const shownText = pack ? t('pack.n', { n: packsOf({ quantity: shown, pack }).count }) : amount(shown, item.unit);
  const [typing, setTyping] = useState(false);
  const cancelTyping = useRef(false);

  /** typed amounts are absolute ("I have 5 left"), unlike the relative +/- steps */
  function setAmount(text: string) {
    setTyping(false);
    if (cancelTyping.current) return void (cancelTyping.current = false);
    const n = readNumber(text);
    if (n == null) return void (text.trim() && toast(t('common.badNumber'), { tone: 'error' }));
    if (pack && n === packsOf(item).count) return;
    const v = Math.round(n * (pack ?? 1) * 1000) / 1000;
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
      className={`item${fresh ? ' fresh' : ''}`}
      data-inv={item.id}
      style={vt('inv', item.id)}
      hint={hint}
      start={{ label: t('inv.toList'), icon: 'cart', tone: 'brand', run: () => void toList() }}
      end={{ label: t('common.delete'), icon: 'trash', tone: 'bad', leave: true, run: remove }}
    >
      <button className="item-main with-tile" onClick={onOpen}>
        <FoodTile item={item} label={name(item)} />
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
              defaultValue={String(pack ? packsOf(item).count : item.quantity)}
              aria-label={t('inv.typeAmount', { name: name(item) })}
              onKeyDown={(e) => {
                if (e.key === 'Escape') cancelTyping.current = true;
                if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
              }}
              onBlur={(e) => setAmount(e.currentTarget.value)}
            />
            <span className="qty-unit">{pack ? t('pack.n', { n: '' }) : amount(null, item.unit)}</span>
          </span>
        ) : (
          <button
            className={`qty${pending ? ' holding' : ''}`}
            key={shown}
            onClick={() => setTyping(true)}
            aria-label={t('inv.typeAmount', { name: name(item) })}
            title={t('inv.typeAmount', { name: name(item) })}
          >
            {shownText}
          </button>
        )}
        <button aria-label="+" {...button(step)}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </SwipeRow>
  );
}

/** A nearly empty pantry offers the usual staples, each in a small amount that is easily raised. */
const STARTERS: Array<{ key: string; qty: number; unit: string }> = [
  { key: 'egg', qty: 4, unit: 'pcs' },
  { key: 'tomato', qty: 2, unit: 'pcs' },
  { key: 'scallion', qty: 2, unit: 'stalk' },
  { key: 'ginger', qty: 1, unit: 'piece' },
  { key: 'garlic', qty: 1, unit: 'head' },
  { key: 'potato', qty: 2, unit: 'pcs' },
  { key: 'onion', qty: 1, unit: 'pcs' },
  { key: 'bok_choy', qty: 200, unit: 'g' },
  { key: 'pork', qty: 250, unit: 'g' },
  { key: 'tofu', qty: 1, unit: 'box' },
  { key: 'milk', qty: 1, unit: 'bottle' },
  { key: 'rice', qty: 1, unit: 'kg' },
  { key: 'noodles', qty: 300, unit: 'g' },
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
