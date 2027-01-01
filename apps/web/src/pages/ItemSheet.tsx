import {
  addDays,
  CATEGORY_ORDER,
  categoryKey,
  categoryOfItem,
  displayName,
  cutsOf,
  foodKey,
  FREEZER_DAYS,
  normalizeName,
  getIngredient,
  packsOf,
  per100,
  planIntake,
  planPacks,
  planShoppingAdd,
  resolveIngredientKey,
  restoreInventory,
  unitChoices,
  unitLabel,
  usualCategory,
  uuid,
  type Category,
  type IngredientDef,
  type InventoryItem,
  type InventoryPatch,
  type Location,
  type MessageKey,
  type Mutation,
  readNumber,
} from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo, useWho } from '../store';
import { Icon, Segmented, Sheet, useFeedback } from '../ui';
import { NutrientSheet } from './NutrientSheet';

const QUICK_DATES: Array<[MessageKey, number | null]> = [
  ['item.quick.3d', 3],
  ['item.quick.1w', 7],
  ['item.quick.2w', 14],
  ['item.quick.1m', 30],
  ['item.quick.none', null],
];

/** Units for one ingredient, its usual ones first and the rest grouped by kind. */
export function UnitOptions({ unit, def }: { unit: string; def?: IngredientDef }) {
  const { t, lang } = useI18n();
  return unitChoices(unit, def).map((g) => (
    <optgroup key={g.group} label={t(`unit.${g.group}`)}>
      {g.units.map((u) => (
        <option key={u} value={u}>
          {unitLabel(u, lang)}
        </option>
      ))}
    </optgroup>
  ));
}

export function ItemSheet({ item, onClose }: { item: InventoryItem; onClose(): void }) {
  const s = useFamily();
  const { t, lang, ago, amount, list } = useI18n();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const undo = useUndo();
  const today = useToday();
  // Only what was changed here; everything else follows the item, which a family member may be changing right now.
  const [edit, setEdit] = useState<{ name?: string; qty?: string; unit?: string; location?: Location; expires?: string; note?: string }>({});
  const change = (patch: typeof edit) => setEdit((e) => ({ ...e, ...patch }));
  const { name, qty, unit, location, expires, note } = {
    name: edit.name ?? item.name,
    qty: edit.qty ?? String(item.quantity),
    unit: edit.unit ?? item.unit,
    location: edit.location ?? item.location,
    expires: edit.expires ?? item.expires_on ?? '',
    note: edit.note ?? item.note ?? '',
  };

  const { nicknames, aliases, health, nutrients, homeGoods } = useSettings();
  const [showNutrients, setShowNutrients] = useState(false);
  const typed = name.trim() || item.name;
  const key = typed === item.name ? (item.ingredient_key ?? resolveIngredientKey(typed)) : resolveIngredientKey(typed);
  const def = getIngredient(key);
  const food = foodKey(typed, key);
  const per = per100(food, nutrients);
  const own = aliases[food] ?? [];
  // the names it goes by without anyone adding them
  const known = (def ? [def[lang], ...(def.alias ?? [])] : [food.slice(2)]).filter((n) => normalizeName(n) !== normalizeName(typed));
  const [other, setOther] = useState('');

  /** the names typed in the box; false when one is taken and nothing was saved */
  async function addAliases(): Promise<boolean> {
    const add: Mutation[] = [];
    let linked: IngredientDef | undefined;
    for (const n of other.split(/[,，、;；]+/).map((x) => x.trim()).filter(Boolean)) {
      const k = foodKey(n);
      const taken = getIngredient(k);
      if (k === food) {
        if (normalizeName(n) !== normalizeName(typed) && !own.includes(n)) toast(t('alias.already', { name: n }));
      } else if (taken && def) {
        toast(t('item.nickTaken', { name: n, other: taken[lang] }), { tone: 'error' });
        return false;
      } else if (taken) linked = taken; // 青江菜 is also 小青菜: then it is the one in the catalog
      else add.push({ t: 'alias.set', key: food, name: n, on: true });
    }
    if (linked) add.push({ t: 'alias.set', key: linked.key, name: typed, on: true });
    if (!(await run(...add))) return false;
    setOther('');
    if (linked) toast(t('alias.linked', { name: typed, other: linked[lang] }));
    return true;
  }
  const cuts = cutsOf(typed, key);
  const [nick, setNick] = useState<string | null>(null); // null = not touched
  const itemNow = { name: typed, ingredient_key: key };
  const usualCat = usualCategory(itemNow);
  const savedCat = categoryOfItem(itemNow);
  const [cat, setCat] = useState<Category | null>(null); // null = not touched
  /** paper and soap have a page of their own: no shelf to choose, no portions, nothing to eat */
  const atHome = homeGoods && (cat ?? savedCat) === 'home';
  const savedNick = (key && nicknames[key]) || '';

  /** Food put in the freezer keeps for months; the date moves along unless someone has set it here. */
  function moveTo(next: Location) {
    const frozen = addDays(today, FREEZER_DAYS);
    const before = item.expires_on ?? '';
    if (next === 'freezer' && item.location !== 'freezer' && expires === before && (!before || (before >= today && before < frozen))) change({ expires: frozen });
    if (next !== 'freezer' && location === 'freezer' && expires === frozen) change({ expires: undefined });
    change({ location: next });
  }

  /** portions, one line per size, and the item they were made from; null = not touched */
  const [packEdit, setPackEdit] = useState<{ from: InventoryItem; lines: Array<{ size: string; count: string }> } | null>(null);
  const packs = packEdit?.lines;
  const setPacks = (lines: Array<{ size: string; count: string }>) => setPackEdit({ from: packEdit?.from ?? item, lines });
  const canPack = s.connection === 'local' || item.pack !== undefined; // the database may not know portions yet
  const packLines = packs ?? (item.pack ? [{ size: String(item.pack), count: String(packsOf(item).count) }] : []);
  const num = (v: string) => readNumber(v) ?? 0;
  // compared with the item as it was: a line nobody changed here must not put back a portion someone just took
  const packPlan = planPacks(packEdit?.from ?? item, num(qty), packLines.map((l) => ({ size: num(l.size), count: Math.floor(num(l.count)) })));
  const packTotal = packLines.reduce((sum, l) => sum + num(l.size) * Math.floor(num(l.count)), 0);
  const setPack = (i: number, patch: Partial<{ size: string; count: string }>) => setPacks(packLines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const [part, setPart] = useState('');
  const partQty = readNumber(part) ?? 0;

  /** Put some of it somewhere else: half of the meat into the freezer. It becomes a row of its own there. */
  async function movePart(to: Location) {
    if (!(partQty > 0)) return;
    if (partQty >= item.quantity) return toast(t('item.partTooMuch', { amt: amount(item.quantity, item.unit) }), { tone: 'error' });
    const frozen = to === 'freezer' || item.location === 'freezer';
    const ops = planIntake(
      [{ name: item.name, key: item.ingredient_key, qty: partQty, unit: item.unit, location: to, ...(frozen ? {} : { expires_on: item.expires_on }) }],
      s.inventory,
      today,
      uuid,
    );
    const { name: itemName, ingredient_key, unit: itemUnit, pack } = item;
    const there = item.pack && s.inventory.find((i) => i.name === itemName && i.unit === itemUnit && i.pack === pack && i.location === to && i.quantity > 0);
    const moved = !item.pack
      ? { t: 'intake' as const, ops }
      : there
        ? { t: 'inv.bump' as const, id: there.id, delta: partQty }
        : { t: 'inv.add' as const, items: [{ id: uuid(), name: itemName, ingredient_key, quantity: partQty, unit: itemUnit, pack, location: to, expires_on: ops[0].item.expires_on }] };
    if (!(await run(moved, { t: 'inv.bump', id: item.id, delta: -partQty }))) return;
    onClose();
    toast(t('item.partMoved', { amt: amount(partQty, item.unit), to: t(`inv.loc.${to}`) }));
  }

  async function save() {
    // an empty or odd amount is not "none left"
    if (readNumber(qty) == null || packs?.some((l) => (l.size.trim() && readNumber(l.size) == null) || (l.count.trim() && readNumber(l.count) == null))) return toast(t('common.badNumber'), { tone: 'error' });
    if (other.trim() && !(await addAliases())) return;
    // Only send what was changed here (see `edit`), so a family member's change to anything else stays.
    const n = name.trim() || item.name;
    const patch: InventoryPatch = {};
    if (n !== item.name) {
      patch.name = n;
      patch.ingredient_key = resolveIngredientKey(n);
    }
    const q = Math.max(0, num(qty));
    if (q !== item.quantity) patch.quantity = q;
    if (packs) Object.assign(patch, packPlan.patch);
    const more = packs ? packPlan.more : [];
    if (unit !== item.unit) patch.unit = unit;
    if (location !== item.location) patch.location = location;
    if ((expires || null) !== item.expires_on) patch.expires_on = expires || null;
    if ((note.trim() || null) !== item.note) patch.note = note.trim() || null;
    const rows = more.map((l) => ({
      ...{ id: uuid(), name: n, ingredient_key: patch.name ? (patch.ingredient_key ?? null) : item.ingredient_key },
      ...{ ...l, unit, location, expires_on: expires || null, note: note.trim() || null },
    }));
    const newNick = def && nick != null && nick.trim() !== savedNick ? nick.trim() : null;
    if (newNick) {
      const other = resolveIngredientKey(newNick);
      if (other && other !== key) return toast(t('item.nickTaken', { name: newNick, other: getIngredient(other)![lang] }), { tone: 'error' });
    }
    const ok = await run(
      Object.keys(patch).length > 0 && { t: 'inv.update', id: item.id, patch },
      rows.length > 0 && { t: 'inv.add', items: rows },
      cat != null && cat !== savedCat && { t: 'cat.set', key: categoryKey(itemNow), cat: cat === usualCat ? null : cat },
      newNick != null && { t: 'name.set', key: def!.key, name: newNick || null },
    );
    if (ok) onClose();
  }

  async function remove() {
    onClose(); // first, or the page takes it for somebody else's doing
    if (!(await run({ t: 'inv.delete', ids: [item.id] }))) return;
    undo(t('common.deleted', { name: displayName(item, lang) }), restoreInventory([item], uuid));
  }

  async function toList() {
    const plan = planShoppingAdd([{ name: item.name, key: item.ingredient_key, qty: null, unit: null }], s.shopping, null, uuid);
    if (plan.inserts.length && !(await run({ t: 'shop.add', items: plan.inserts }))) return;
    toast(plan.inserts.length ? t('item.addedToList') : t('recipe.alreadyOnList'));
  }

  return (
    <Sheet
      title={t(atHome ? 'home.edit' : 'item.edit')}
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
        <input value={name} onChange={(e) => change({ name: e.target.value })} maxLength={80} />
      </label>
      {cuts.length > 0 && (
        <div className="chips">
          <span className="muted small cuts-lead">{t('cuts.which')}</span>
          {cuts.map((c) => (
            <button key={c.key} type="button" className="chip day" onClick={() => change({ name: c[lang] })}>
              {c[lang]}
            </button>
          ))}
        </div>
      )}
      <div className="field hidden-recipes">
        <span>{t('alias.title')}</span>
        <form
          className="part-row"
          onSubmit={(e) => {
            e.preventDefault();
            void addAliases();
          }}
        >
          <input value={other} onChange={(e) => setOther(e.target.value)} placeholder={t('alias.placeholder')} maxLength={80} aria-label={t('alias.title')} />
          <button className="btn" type="submit" disabled={!other.trim()}>
            {t('inv.add')}
          </button>
        </form>
        {own.length > 0 && (
          <ul className="chips">
            {own.map((n) => (
              <li key={n}>
                <button type="button" className="chip day" onClick={() => void run({ t: 'alias.set', key: food, name: n, on: false })} aria-label={`${t('common.delete')} ${n}`}>
                  {n} <Icon name="x" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <small className="muted">
          {t('alias.hint')} {known.length > 0 && t('alias.known', { names: list(known) })}
        </small>
      </div>
      {def && (
        <label className="field">
          <span>{t('item.nick')}</span>
          <input value={nick ?? savedNick} onChange={(e) => setNick(e.target.value)} maxLength={20} placeholder={def[lang]} />
          <small className="muted">{t('item.nickHint', { name: def[lang] })}</small>
        </label>
      )}
      <label className="field">
        <span>{t('item.category')}</span>
        <select value={cat ?? savedCat} onChange={(e) => setCat(e.target.value as Category)}>
          {CATEGORY_ORDER.filter((c) => c !== 'unsorted' || usualCat === 'unsorted').map((c) => (
            <option key={c} value={c}>
              {t(`cat.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="row gap">
        <label className="field grow">
          <span>{t('item.qty')}</span>
          {item.pack && packTotal > 0 ? (
            <input value={amount(packs ? packTotal : item.quantity, unit)} readOnly />
          ) : (
            <input inputMode="decimal" value={qty} onChange={(e) => change({ qty: e.target.value })} />
          )}
        </label>
        <label className="field grow">
          <span>{t('item.unit')}</span>
          <select value={unit} onChange={(e) => change({ unit: e.target.value })}>
            <UnitOptions unit={unit} def={def} />
          </select>
        </label>
      </div>
      {canPack && !atHome && (item.quantity > 0 || packLines.length > 0) && (
        <div className="field pack-field" role="group" aria-label={t('pack.title')}>
          <span>{t('pack.title')}</span>
          {packLines.map((l, i) => (
            <div key={i} className="pack-row">
              <input inputMode="decimal" value={l.size} onChange={(e) => setPack(i, { size: e.target.value })} aria-label={t('pack.size')} placeholder={t('pack.size')} />
              <span className="muted">{unitLabel(unit, lang)} ×</span>
              <input inputMode="numeric" value={l.count} onChange={(e) => setPack(i, { count: e.target.value })} aria-label={t('pack.count')} placeholder={t('pack.count')} />
              <span className="muted">{lang === 'zh' ? '份' : ''}</span>
              <button type="button" className="icon-btn" onClick={() => setPacks(packLines.filter((_, j) => j !== i))} aria-label={t('pack.remove')}>
                <Icon name="x" size={16} />
              </button>
            </div>
          ))}
          {packLines.length < 8 && (
            <button type="button" className="btn ghost" onClick={() => setPacks([...packLines, { size: '', count: '' }])}>
              <Icon name="plus" size={16} /> {packLines.length ? t('pack.more') : t('pack.start')}
            </button>
          )}
          {packLines.length > 0 && (
            <small className="muted">
              {packTotal > 0 && `${t('pack.total', { amt: amount(packTotal, unit) })}${packPlan.loose > 0 ? ` · ${t('pack.loose', { amt: amount(packPlan.loose, unit) })}` : ''} · `}
              {t('pack.hint')}
            </small>
          )}
        </div>
      )}
      {!atHome && <div className="field">
        <span>{t('item.location')}</span>
        <Segmented<Location>
          value={location}
          onChange={moveTo}
          options={(['fridge', 'freezer', 'pantry'] as Location[]).map((v) => ({ value: v, label: t(`inv.loc.${v}` as 'inv.loc.fridge') }))}
        />
      </div>}
      {item.quantity > 0 && !atHome && (
        <div className="field">
          <span>{t('item.part')}</span>
          <div className="part-row">
            <input inputMode="decimal" value={part} onChange={(e) => setPart(e.target.value)} placeholder={amount(item.quantity, item.unit)} aria-label={t('item.part')} />
            <span className="muted">{unitLabel(item.unit, lang)}</span>
            {(['fridge', 'freezer', 'pantry'] as Location[])
              .filter((v) => v !== item.location)
              .map((v) => (
                <button key={v} type="button" className="btn ghost" disabled={!(partQty > 0)} onClick={() => void movePart(v)}>
                  {t('item.partTo', { to: t(`inv.loc.${v}`) })}
                </button>
              ))}
          </div>
        </div>
      )}
      <label className="field">
        <span>{t('item.expires')}</span>
        <input type="date" value={expires} onChange={(e) => change({ expires: e.target.value })} />
      </label>
      <div className="chips quick-dates" role="group" aria-label={t('item.expires')}>
        {QUICK_DATES.map(([key, days]) => {
          const value = days == null ? '' : addDays(today, days);
          return (
            <button key={key} type="button" className={`chip day ${expires === value ? 'on' : ''}`} aria-pressed={expires === value} onClick={() => change({ expires: value })}>
              {t(key)}
            </button>
          );
        })}
      </div>
      <label className="field">
        <span>{t('item.note')}</span>
        <input value={note} onChange={(e) => change({ note: e.target.value })} maxLength={120} />
      </label>
      {health && !atHome && (
        <button type="button" className="nutrients-open" onClick={() => setShowNutrients(true)}>
          <span className="grow">{t('health.own.open')}</span>
          <span className="muted small">
            {per ? `${per.kcal} ${t('health.unit.kcal')}${nutrients[food] ? ` · ${t('health.own.mine')}` : ''}` : t('health.own.none')}
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}
      {showNutrients && <NutrientSheet ing={{ name: typed, key }} onClose={() => setShowNutrients(false)} />}
      {item.updated_by && (
        <p className="muted small">{t('item.updated', { who: who(item.updated_by), when: ago(item.updated_at) })}</p>
      )}
    </Sheet>
  );
}
