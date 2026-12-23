import {
  addDays,
  BUILTIN_RECIPES,
  ANIMAL_ADVICE,
  dayLabel,
  dayPortion,
  dayShort,
  dishKinds,
  eatersOn,
  normalizeName,
  overduePlans,
  planOutlook,
  planShoppingAdd,
  rankRecipes,
  restorePlans,
  uuid,
  settingsOf,
  visibleRecipes,
  type DayPortion,
  type DishKind,
  type FamilyState,
  type RecipeIngredient,
  type PlannedMeal,
  type PlanItem,
  type PlanOutlook,
  type Recipe,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo } from '../store';
import { Empty, Icon, Sheet, useFeedback } from '../ui';
import { animated, SwipeRow, vt } from '../interact';
import { Plate } from '../plate';
import { DishPicker } from './DishPicker';
import { KindFilter } from './KindFilter';
import { RecipeSheet } from './RecipeSheet';

export const PLAN_DAYS = 7;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every recipe a plan can point at: the family's own plus all built-ins (even when hidden from the cook page). */
export function useAllRecipes(): Recipe[] {
  const s = useFamily();
  return useMemo(() => [...s.recipes, ...BUILTIN_RECIPES], [s.recipes]);
}

/** The plan walked against the inventory for the next PLAN_DAYS days. */
export function outlookOf(s: FamilyState, today: string, nameOf?: (ing: RecipeIngredient) => string): PlanOutlook {
  const settings = settingsOf(s.family);
  return planOutlook(s.plans, [...s.recipes, ...BUILTIN_RECIPES], s.inventory, s.shopping, {
    today,
    days: PLAN_DAYS,
    assumeStaples: settings.assumeStaples,
    assumeAromatics: settings.assumeAromatics,
    nameOf,
  });
}

export function usePlanOutlook(): PlanOutlook {
  const s = useFamily();
  const { name } = useI18n();
  const today = useToday();
  return useMemo(() => outlookOf(s, today, (ing) => name(ing)), [s, today, name]);
}

export function PlanPage({ goShopping }: { goShopping(): void }) {
  const s = useFamily();
  const { t, lang, title, list } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const undo = useUndo();
  const today = useToday();
  const recipes = useAllRecipes();
  const titleOf = (r: Recipe | null, fallback = t('plan.status.unknown')) => (r ? title(r) : fallback);
  const outlook = usePlanOutlook();
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [counting, setCounting] = useState<string | null>(null);
  const settings = useSettings();
  const portionOf = (day: string) =>
    dayPortion(s.plans.filter((p) => p.day === day), recipes, eatersOn(day, settings, s.members.length));
  const [busy, setBusy] = useState(false);

  const days = useMemo(() => Array.from({ length: PLAN_DAYS }, (_, i) => addDays(today, i)), [today]);
  const overdue = overduePlans(s.plans, today);
  const recipeOf = (id: string) => recipes.find((r) => r.id === id) ?? null;
  const open = openId ? s.plans.find((p) => p.id === openId) : undefined;
  const openRecipe = open ? recipeOf(open.recipe_id) : null;
  const wants = outlook.wants;

  async function addWants() {
    setBusy(true);
    const plan = planShoppingAdd(wants, s.shopping, t('plan.source'), uuid);
    const ok = await run(
      plan.inserts.length > 0 && { t: 'shop.add', items: plan.inserts },
      ...plan.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    );
    setBusy(false);
    if (ok) toast(t('plan.addedWants', { names: list(wants.map((w) => w.name)) }), { action: { label: t('tab.shopping'), run: goShopping } });
  }

  function remove(p: PlanItem) {
    const r = recipeOf(p.recipe_id);
    animated(() => {
      void run({ t: 'plan.delete', ids: [p.id] }).then((ok) => ok && undo(t('plan.removed', { title: titleOf(r) }), restorePlans([p], uuid)));
    });
  }

  return (
    <div className="page">
      {outlook.meals.length > 0 &&
        (wants.length > 0 ? (
          <button className="btn primary wide" disabled={busy} onClick={addWants}>
            <Icon name="cart" size={18} /> {t('plan.addWants', { n: wants.length })}
          </button>
        ) : (
          <div className="banner ok">
            <Icon name="check" size={18} />
            <span>{outlook.meals.some((m) => m.status === 'listed') ? t('plan.allListed') : t('plan.allSet')}</span>
          </div>
        ))}

      {s.plans.length === 0 && <Empty icon="calendar">{t('plan.empty')}</Empty>}

      {overdue.length > 0 && (
        <section>
          <h4 className="section-title">{t('plan.overdue')}</h4>
          <ul className="list">
            {overdue.map((p) => {
              const r = recipeOf(p.recipe_id);
              return (
                <li key={p.id} className="item overdue">
                  <span className="item-main static">
                    <span className="item-name">{titleOf(r)}</span>
                    <span className="item-sub muted small">{cap(dayLabel(lang, p.day, today))}</span>
                  </span>
                  <button className="icon-btn subtle" aria-label={t('plan.remove')} onClick={() => void remove(p)}>
                    <Icon name="x" size={18} />
                  </button>
                  <span className="overdue-actions">
                    <button className="btn tiny ghost" onClick={() => animated(() => void run({ t: 'plan.update', id: p.id, patch: { day: today } }))}>
                      {t('plan.moveToday')}
                    </button>
                    <button className="btn tiny ghost" onClick={() => animated(() => void run({ t: 'plan.update', id: p.id, patch: { done: true } }))}>
                      {t('plan.markDone')}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ol className="agenda">
        {days.map((day) => {
          const meals = outlook.meals.filter((m) => m.plan.day === day);
          const done = s.plans.filter((p) => p.day === day && p.done);
          const free = meals.length + done.length === 0;
          const portion = free ? null : portionOf(day);
          const label = cap(dayLabel(lang, day, today));
          return (
            <li key={day} className={`agenda-day${day === today ? ' today' : ''}${free ? ' free' : ''}`}>
              <div className="agenda-date" aria-label={label}>
                <span className="agenda-num" aria-hidden="true">
                  {Number(day.slice(8))}
                </span>
                <span className="agenda-wd" aria-hidden="true">
                  {cap(dayShort(lang, day, today))}
                </span>
              </div>
              <div className="agenda-body">
                {!free && (
                  <ul className="agenda-meals">
                    {meals.map((m) => (
                      <MealRow key={m.plan.id} meal={m} onOpen={() => setOpenId(m.plan.id)} onRemove={() => remove(m.plan)} />
                    ))}
                    {done.map((p) => {
                      const r = recipeOf(p.recipe_id);
                      return (
                        <li key={p.id} className="meal done" style={vt('meal', p.id)}>
                          <span className="meal-main">
                            <Plate recipe={r} size={40} />
                            <span className="meal-text">
                              <span className="meal-name">{titleOf(r)}</span>
                            </span>
                          </span>
                          <span className="meal-status ok">
                            <Icon name="check" size={13} /> {t('plan.done')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {portion?.much && (
                  <button className="day-much" onClick={() => setCounting(day)}>
                    <Icon name="users" size={15} />
                    <span>{t(`portion.much.${portion.much}`, { n: portion.people, g: portion[portion.much] })}</span>
                  </button>
                )}
                <div className="agenda-foot">
                  <button className="agenda-add" onClick={() => setPicking(day)} aria-label={`${label} · ${t('plan.addDish')}`}>
                    <Icon name="plus" size={15} /> {t('plan.addDish')}
                  </button>
                  {portion && (
                    <button className="agenda-people" onClick={() => setCounting(day)} aria-label={`${label} · ${t('portion.title')}`}>
                      {t('portion.people', { n: portion.people })}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {open && openRecipe && <RecipeSheet recipe={openRecipe} plan={open} onClose={() => setOpenId(null)} />}
      {counting && <PortionSheet day={counting} portion={portionOf(counting)} onClose={() => setCounting(null)} />}
      {picking && <RecipePicker day={picking} onClose={() => setPicking(null)} />}
    </div>
  );
}

/** How many eat that day, and what the menu comes to for each of them. */
function PortionSheet({ day, portion, onClose }: { day: string; portion: DayPortion; onClose(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, lang } = useI18n();
  const run = useRun();
  const today = useToday();
  const { people: n } = portion;
  const usual = eatersOn('', settings, s.members.length);
  const set = (next: number) => void run({ t: 'people.set', day, n: next === usual ? null : next });
  return (
    <Sheet title={cap(t('portion.sheetTitle', { day: dayLabel(lang, day, today) }))} onClose={onClose}>
      <div className="row between">
        <span>{t('portion.title')}</span>
        <div className="stepper">
          <button onClick={() => set(n - 1)} disabled={n <= 1} aria-label="-">
            <Icon name="minus" size={16} />
          </button>
          <span>{t('portion.count', { n })}</span>
          <button onClick={() => set(n + 1)} disabled={n >= 30} aria-label="+">
            <Icon name="plus" size={16} />
          </button>
        </div>
      </div>
      {n !== usual && (
        <button className="btn ghost wide" onClick={() => void run({ t: 'family.update', settings: { people: n } }, { t: 'people.set', day, n: null })}>
          {t('portion.always', { n })}
        </button>
      )}
      <ul className="lines">
        <li className="line">
          <span className="grow">{t('portion.animal')}</span>
          <span className={`need${portion.much === 'animal' ? ' much' : ''}`}>{t('portion.each', { g: portion.animal })}</span>
        </li>
        <li className="line">
          <span className="grow">{t('portion.total')}</span>
          <span className={`need${portion.much === 'total' ? ' much' : ''}`}>{t('portion.each', { g: portion.total })}</span>
        </li>
      </ul>
      {portion.much && <p className="banner warn">{t('portion.advice')}</p>}
      <p className="muted small">
        {t('portion.basis', { from: ANIMAL_ADVICE[0], to: ANIMAL_ADVICE[1] })}
        {portion.unknown > 0 && ' ' + t('portion.unknown', { n: portion.unknown })}
      </p>
    </Sheet>
  );
}

function MealRow({ meal, onOpen, onRemove }: { meal: PlannedMeal; onOpen(): void; onRemove(): void }) {
  const { t, title, name, list } = useI18n();
  const { plan, recipe, status, missing } = meal;
  return (
    <SwipeRow
      className={`meal ${status}`}
      style={vt('meal', plan.id)}
      end={{ label: t('plan.removeShort'), icon: 'x', tone: 'bad', leave: true, run: onRemove }}
    >
      <button className="meal-main" onClick={onOpen} disabled={!recipe}>
        <Plate recipe={recipe} size={40} />
        <span className="meal-text">
          <span className="meal-name">{recipe ? title(recipe) : t('plan.status.unknown')}</span>
          <span className="meal-sub">
            <span>{t('plan.servings', { n: plan.servings })}</span>
            {status === 'ready' && <span className="meal-status ok">{t('plan.status.ready')}</span>}
            {status === 'listed' && <span className="meal-status warn">{t('plan.status.listed')}</span>}
            {status === 'missing' && (
              <span className="meal-status bad">{t('cook.missingList', { names: list(missing.map((l) => name(l.ing))) })}</span>
            )}
          </span>
        </span>
      </button>
      <button className="icon-btn subtle" aria-label={t('plan.remove')} onClick={onRemove}>
        <Icon name="x" size={16} />
      </button>
    </SwipeRow>
  );
}

/** Choose a dish for a day; cookable ones first. */
function RecipePicker({ day, onClose }: { day: string; onClose(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, lang, title, name, list } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const today = useToday();
  const [q, setQ] = useState('');
  const { hideBuiltin, hiddenRecipes, avoid } = settings;
  const recipes = useMemo(() => visibleRecipes(s.recipes, { hideBuiltin, hiddenRecipes, avoid }), [s.recipes, hideBuiltin, hiddenRecipes, avoid]);
  const ranked = useMemo(
    () => rankRecipes(recipes, s.inventory, { today, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics }),
    [recipes, s.inventory, today, settings.assumeStaples, settings.assumeAromatics],
  );
  const needle = normalizeName(q);
  const [kind, setKind] = useState<DishKind | null>(null);
  const pool = useMemo(() => (kind ? ranked.filter((m) => dishKinds(m.recipe, settings).includes(kind)) : ranked), [ranked, kind, settings]);
  const shown = needle
    ? pool.filter(
        (m) =>
          normalizeName(m.recipe.title).includes(needle) ||
          normalizeName(m.recipe.title_en ?? '').includes(needle) ||
          m.lines.some((l) => normalizeName(l.ing.name).includes(needle) || normalizeName(name(l.ing)).includes(needle)),
      )
    : pool;
  const label = dayLabel(lang, day, today);
  const [lucky, setLucky] = useState(false);

  // the picker skips dishes already on this week's plan, unless that leaves too little to pick from
  const pickPool = useMemo(() => {
    const week = addDays(today, PLAN_DAYS);
    const planned = new Set(s.plans.filter((p) => !p.done && p.day >= today && p.day < week).map((p) => p.recipe_id));
    const near = pool.filter((m) => m.canMake || m.missing.length <= 2);
    const fresh = near.filter((m) => !planned.has(m.recipe.id));
    return fresh.length >= 2 ? fresh : near;
  }, [pool, s.plans, today]);

  async function pick(r: Recipe) {
    if (!(await run({ t: 'plan.add', items: [{ id: uuid(), day, recipe_id: r.id, servings: r.servings }] }))) return;
    toast(t('plan.added', { day: label }));
    onClose();
  }

  return (
    <Sheet title={cap(t('plan.pickTitle', { day: label }))} onClose={onClose}>
      {pickPool.length >= 2 && !needle && (
        <button className="pick-me" onClick={() => setLucky(true)}>
          <Icon name="shuffle" size={18} />
          <span>{t('pick.button')}</span>
          <Icon name="chevron" size={16} />
        </button>
      )}
      {lucky && (
        <DishPicker
          heading={t('pick.heading')}
          pool={pickPool}
          chooseLabel={cap(t('pick.planFor', { day: label }))}
          onClose={() => setLucky(false)}
          onChoose={(m) => void pick(m.recipe)}
        />
      )}
      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cook.search')} type="search" enterKeyHint="search" />
      </div>
      <KindFilter value={kind} onChange={setKind} />
      {shown.length === 0 && <p className="muted">{t('kind.none')}</p>}
      <ul className="list picker">
        {shown.map((m) => (
          <li key={m.recipe.id} className="item">
            <button className="item-main with-plate" onClick={() => void pick(m.recipe)}>
              <Plate recipe={m.recipe} size={40} />
              <span className="meal-text">
                <span className="item-name">{title(m.recipe)}</span>
                {!m.canMake && (
                  <span className="item-sub muted small">{t('cook.missingList', { names: list(m.missing.map((l) => name(l.ing))) })}</span>
                )}
              </span>
            </button>
            {m.canMake ? (
              <span className="meal-status ok">{t('cook.ready')}</span>
            ) : (
              <span className={`meal-status ${m.missing.length <= 2 ? 'warn' : 'bad'}`}>{t('cook.missingN', { n: m.missing.length })}</span>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
