import {
  categoryOfItem, formatAmount, getIngredient, matchKeyOf, parseItemList, planIntake, shelves, SHELVES, usualAmount, uuid, type IntakeEntry, type Location, type Shelf, type ShelfFood,
} from '@cooktell/core';
import { useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { useFamily, useSettings, useToday } from '../store';
import { FoodTile } from '../tile';
import { Icon, Segmented, Sheet } from '../ui';
import { AddBar } from './AddBar';
import { FoodPick, HowMuch } from './FoodPick';

/** what is ticked outlives the sheet: a slip of the thumb closes it, and nobody wants to tap thirty things again */
let kept: { family: string; picked: ReadonlyMap<string, IntakeEntry> } | null = null;

/** Back from the shop: tick what was bought, shelf by shelf, and put it all in stock at once. */
export function QuickAddSheet({ location, start, onAdd, onClose }: { location: Location | null; /** the shelf to open at */ start?: Shelf; onAdd(entries: IntakeEntry[]): Promise<boolean>; onClose(): void }) {
  const s = useFamily();
  const today = useToday();
  const { t, lang, name, amount } = useI18n();
  const family = s.family?.id ?? '';
  const { homeGoods } = useSettings();
  const [picked, setPicked] = useState<ReadonlyMap<string, IntakeEntry>>(() => (kept?.family === family ? kept.picked : new Map()));
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** the second step: where each of them goes */
  const [placing, setPlacing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  // the order and the shelves stay as they were when it opened, whatever the family changes meanwhile
  const [byShelf] = useState(() => shelves(s.inventory, homeGoods ? lang : null));
  const listed = useMemo(() => new Map(s.shopping.map((i) => [matchKeyOf(i.name, i.ingredient_key), i])), [s.shopping]);
  const onList: ShelfFood[] = [...listed].map(([key, i]) => ({ key, ingredient_key: getIngredient(key)?.key ?? null, name: i.name }));
  const [shelf, setShelf] = useState<Shelf | 'list'>(start ?? (onList.length ? 'list' : 'veg'));
  const tabs: Array<Shelf | 'list'> = [...(onList.length ? (['list'] as const) : []), ...SHELVES.filter((x) => x !== 'home' || homeGoods)];
  const labelOf = (x: Shelf | 'list') => (x === 'list' ? t('quick.list') : x === 'egg_dairy' ? t('quick.eggSoy') : t(`cat.${x}`));

  const stockOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of s.inventory) {
      const k = matchKeyOf(i.name, i.ingredient_key);
      if (i.quantity > 0 && !m.has(k)) m.set(k, amount(i.quantity, i.unit));
    }
    return m;
  }, [s.inventory, amount]);

  function update(f: (m: Map<string, IntakeEntry>) => void) {
    setPicked((cur) => {
      const map = new Map(cur);
      f(map);
      kept = { family, picked: map };
      return map;
    });
  }
  function put(key: string, entry: IntakeEntry | null) {
    update((m) => (entry ? m.set(key, entry) : m.delete(key)));
    setAsking(entry ? key : null);
  }

  /** as in the welcome: a tap ticks it, a tap on another one goes back to its amount, one more takes it off */
  function tap(f: ShelfFood, el: HTMLElement) {
    haptic('tick');
    if (picked.has(f.key) && asking !== f.key) setAsking(f.key);
    else if (picked.has(f.key)) put(f.key, null);
    else {
      const want = listed.get(f.key);
      const usual = usualAmount(f.ingredient_key, f.name);
      const entry = { name: f.ingredient_key && f.name === getIngredient(f.ingredient_key)!.zh ? getIngredient(f.ingredient_key)![lang] : f.name, key: f.ingredient_key };
      put(f.key, { ...entry, ...(want?.quantity != null && want.unit && want.unit !== 'some' ? { qty: want.quantity, unit: want.unit } : usual) });
    }
    requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }));
  }

  async function typed(text: string): Promise<boolean> {
    const lines = parseItemList(text);
    if (!lines.length) return false;
    for (const p of lines) {
      const entry = { name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: p.location ?? null, ...(p.expires && { expires_on: p.expires }) };
      const { quantity, unit } = planIntake([entry], [], today, uuid)[0].item;
      put(matchKeyOf(p.name, p.key), { ...entry, ...(p.qty == null ? usualAmount(p.key, p.name) : { qty: quantity, unit }) });
    }
    return true;
  }

  async function add() {
    if (busy || !picked.size) return;
    setBusy(true);
    // what was on the shopping list comes off it
    const ok = await onAdd([...picked].map(([key, e]) => ({ ...e, location: isHome(e) ? null : (e.location ?? location), shopping_id: listed.get(key)?.id ?? null })));
    setBusy(false);
    if (!ok) return;
    kept = null;
    onClose();
  }

  /** chosen here, else where it would go by itself */
  const placeOf = (e: IntakeEntry): Location => planIntake([{ ...e, location: e.location ?? location }], s.inventory, today, uuid)[0].item.location;
  // paper and soap are not asked about: they have a page of their own
  const isHome = (e: IntakeEntry) => homeGoods && categoryOfItem({ name: e.name, ingredient_key: e.key }) === 'home';
  const places = placing ? [...picked].filter(([, e]) => !isHome(e)).map(([key, e]) => ({ key, e, at: placeOf(e) })) : [];
  const onlyHome = picked.size > 0 && [...picked.values()].every(isHome);
  const spots = (['fridge', 'freezer', 'pantry'] as const).map((v) => ({ value: v, label: t(`inv.loc.${v}`) }));
  const together = places.length > 0 && places.every((p) => p.at === places[0].at) ? places[0].at : '';

  if (placing)
    return (
      <Sheet
        key="place"
        full
        title={t('quick.placeTitle')}
        onClose={onClose}
        footer={
          <div className="row gap">
            <button className="btn ghost" onClick={() => setPlacing(false)}>
              {t('quick.back')}
            </button>
            <button className="btn primary grow" disabled={busy} onClick={() => void add()}>
              {t('many.add', { n: picked.size })}
            </button>
          </div>
        }
      >
        <div className="quick-places">
          <p className="muted small">{t('quick.placeHint')}</p>
          {places.length > 1 && (
            <div className="place-row place-all" role="group" aria-label={t('quick.placeAll')}>
              <span className="grow">{t('quick.placeAll')}</span>
              <Segmented<Location | ''> small value={together} options={spots} onChange={(v) => v && update((m) => m.forEach((e, k) => !isHome(e) && m.set(k, { ...e, location: v })))} />
            </div>
          )}
          {places.map(({ key, e, at }) => {
            const label = name({ name: e.name, key: e.key });
            return (
              <div key={key} className="place-row" role="group" aria-label={t('quick.placeOf', { name: label })}>
                <FoodTile item={{ name: e.name, ingredient_key: e.key }} label={label} />
                <span className="grow">
                  {label}
                  <small className="muted">{formatAmount(e.qty, e.unit, lang)}</small>
                </span>
                <Segmented<Location> small value={at} options={spots} onChange={(v) => update((m) => m.set(key, { ...e, location: v }))} />
              </div>
            );
          })}
        </div>
      </Sheet>
    );

  const foods = shelf === 'list' ? onList : byShelf[shelf];
  const known = new Set([...onList, ...SHELVES.flatMap((x) => byShelf[x])].map((f) => f.key));
  const extra = [...picked].filter(([k]) => !known.has(k));
  const count = (x: Shelf | 'list') => (x === 'list' ? onList : byShelf[x]).filter((f) => picked.has(f.key)).length;
  const next = tabs[tabs.indexOf(shelf) + 1];
  const asked = asking ? picked.get(asking) : undefined;

  function go(x: Shelf | 'list') {
    setShelf(x);
    setAsking(null);
    if (list.current) list.current.scrollTop = 0;
  }

  return (
    <Sheet
      full
      title={t('quick.title')}
      onClose={onClose}
      footer={
        <>
          {asked ? (
            <HowMuch
              key={asking}
              units
              entry={asked}
              label={name({ name: asked.name, key: asked.key })}
              onChange={(qty, unit) => (qty > 0 ? put(asking!, { ...asked, qty, unit: unit ?? asked.unit }) : put(asking!, null))}
            />
          ) : (
            // holds the place of the amount, so nothing moves when it comes and goes
            <p className="how-much quick-hint">{t('quick.hint')}</p>
          )}
          <button className="btn primary wide" disabled={!picked.size || busy} onClick={() => (onlyHome ? void add() : setPlacing(true))}>
            {onlyHome ? t('many.add', { n: picked.size }) : picked.size ? t('quick.toPlace', { n: picked.size }) : t('quick.none')}
          </button>
        </>
      }
    >
      <div className="quick-cols">
        <div className="quick-shelves" role="group" aria-label={t('quick.shelves')}>
          {tabs.map((x) => (
            <button key={x} className={shelf === x ? 'on' : ''} aria-pressed={shelf === x} onClick={() => go(x)}>
              {labelOf(x)}
              {count(x) > 0 && <span className="quick-n">{count(x)}</span>}
            </button>
          ))}
        </div>
        <div className="quick-foods" ref={list}>
          <div className="food-grid">
            {foods.map((f) => {
              const e = picked.get(f.key);
              const there = stockOf.get(f.key);
              return (
                <FoodPick
                  key={f.key}
                  label={name({ name: f.name, key: f.ingredient_key })}
                  foodKey={f.ingredient_key}
                  note={e ? formatAmount(e.qty, e.unit, lang) : there ? t('recipe.have', { amt: there }) : ''}
                  on={!!e}
                  asking={!!e && asking === f.key}
                  onTap={(ev) => tap(f, ev.currentTarget)}
                />
              );
            })}
          </div>
          {next && (
            <button className="btn ghost wide" onClick={() => go(next)}>
              {t('quick.next', { name: labelOf(next) })} <Icon name="chevron" size={16} />
            </button>
          )}
          <h4 className="section-title">{t('quick.other')}</h4>
          <AddBar placeholder={t('welcome.food.otherHint')} button={t('inv.add')} onSubmit={typed} />
          {extra.length > 0 && (
            <ul className="chips welcome-typed">
              {extra.map(([key, e]) => (
                <li key={key}>
                  <button className="chip day on" onClick={() => put(key, null)} aria-label={`${t('common.delete')} ${e.name}`}>
                    {e.name} {formatAmount(e.qty, e.unit, lang)} <Icon name="x" size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
