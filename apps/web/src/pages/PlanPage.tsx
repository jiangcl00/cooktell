import {
  addDays,
  byMeal,
  BUILTIN_RECIPES,
  ANIMAL_ADVICE,
  cookHistory,
  dayLabel,
  dayPortion,
  dayShort,
  lackingGroups,
  makesOf,
  suggestDishes,
  eatersOn,
  expiryState,
  pairCooking,
  foodKey,
  normalizeName,
  overduePlans,
  planOutlook,
  planShoppingAdd,
  POT_DISHES,
  potKindOf,
  rankRecipes,
  restorePlans,
  uuid,
  settingsOf,
  roundQty,
  thawFor,
  visibleRecipes,
  type DayPortion,
  type FamilyState,
  type Meal,
  type RecipeIngredient,
  type PlannedMeal,
  type PlanItem,
  type FoodGroup,
  type PlanOutlook,
  type Recipe,
} from '@cooktell/core';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo, useWho } from '../store';
import { Empty, Icon, Sheet, useFeedback } from '../ui';
import { animated, haptic, SwipeRow, vt } from '../interact';
import { usePlanDrag } from '../planDrag';
import { Plate } from '../plate';
import { DishPicker } from './DishPicker';
import { RecipeEditor } from './RecipeEditor';
import { ANY_DISH, KindFilter, passes } from './KindFilter';
import { MealChips } from './MealChips';
import { DayIntakeSheet, IntakeLine } from './DayIntakeSheet';
import { PotSheet } from './PotSheet';
import { CookSheet, RecipeSheet, useCookLines, useCookNow } from './RecipeSheet';

export const PLAN_DAYS = 7;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every recipe a plan can point at: the family's own, all built-ins (even when hidden from the cook page), hot pot and the like. */
export function useAllRecipes(): Recipe[] {
  const s = useFamily();
  return useMemo(() => [...s.recipes, ...BUILTIN_RECIPES, ...POT_DISHES], [s.recipes]);
}

/** The plan walked against the inventory for the next PLAN_DAYS days. */
export function outlookOf(s: FamilyState, today: string, nameOf?: (ing: RecipeIngredient) => string): PlanOutlook {
  const settings = settingsOf(s.family);
  return planOutlook(s.plans, [...s.recipes, ...BUILTIN_RECIPES, ...POT_DISHES], s.inventory, s.shopping, {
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
  const { t, lang, title, list, name, amount } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const undo = useUndo();
  const today = useToday();
  const recipes = useAllRecipes();
  const titleOf = (r: Recipe | null, fallback = t('plan.status.unknown')) => (r ? title(r) : fallback);
  const outlook = usePlanOutlook();
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const history = useMemo(() => cookHistory(s.cooked, s.plans, today), [s.cooked, s.plans, today]);
  const [eating, setEating] = useState<string | null>(null);
  const [counting, setCounting] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [cookingId, setCookingId] = useState<string | null>(null);
  const [eatenPot, setEatenPot] = useState<{ log: string; recipe_id: string } | null>(null);
  const logOf = useMemo(() => new Map(pairCooking(s.cooked, s.plans).flatMap((r) => (r.plan && r.entry ? [[r.plan.id, r.entry.id] as const] : []))), [s.cooked, s.plans]);
  const cookLines = useCookLines();
  const cookNow = useCookNow();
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
  const thaw = (['today', 'tomorrow'] as const)
    .map((when, i) => ({ when, items: thawFor(outlook, addDays(today, i)) }))
    .filter((x) => x.items.length > 0);
  const moving = movingId ? s.plans.find((p) => p.id === movingId && !p.done) : undefined;
  const cooking = cookingId ? s.plans.find((p) => p.id === cookingId && !p.done) : undefined;
  const cookingRecipe = cooking ? recipeOf(cooking.recipe_id) : null;
  const { root, drag } = usePlanDrag(move);
  // a sheet was open for it when somebody else said it is eaten: it closes, and that needs a word
  const atWork = s.plans.find((p) => p.id === (cookingId ?? (open && potKindOf(open.recipe_id) ? openId : null)));
  const beaten = !!atWork?.done && !!atWork.updated_by && atWork.updated_by !== s.userId;
  useEffect(() => {
    if (!beaten) return;
    toast(t('sync.cookedAlready', { title: titleOf(recipeOf(atWork!.recipe_id)) }), { life: 9000 });
    setCookingId(null);
    setOpenId(null);
  }, [beaten]);

  function move(id: string, day: string) {
    const p = s.plans.find((x) => x.id === id);
    if (!p || p.done || p.day === day) return;
    haptic('tap');
    const text = t('plan.moved', { title: titleOf(recipeOf(p.recipe_id)), day: dayLabel(lang, day, today) });
    animated(() => {
      void run({ t: 'plan.update', id, patch: { day } }).then((ok) => ok && undo(text, [{ t: 'plan.update', id, patch: { day: p.day } }]));
    });
  }

  /** one tap when the amounts are clear; something short or in another unit is for the cook to check first */
  async function deduct(p: PlanItem) {
    const recipe = recipeOf(p.recipe_id);
    if (!recipe || busy) return;
    if (potKindOf(recipe.id)) return setCookingId(p.id);
    const { lines, canMake } = cookLines(recipe, p.servings);
    // what it makes goes into the stock too, and only the cook knows how much came out
    const old = lines.some((l) => expiryState(l.item, today).state === 'expired');
    if (old || makesOf(recipe) || !canMake || !lines.length || lines.some((l) => l.manual) || lines.every((l) => l.line.ing.optional)) return setCookingId(p.id);
    setBusy(true);
    if (await cookNow(recipe, p.servings, lines.map((line) => ({ line, amount: line.amount })), p, true)) haptic('success');
    setBusy(false);
  }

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
    <div className={`page${drag ? ' plan-dragging' : ''}`} ref={root}>
      {outlook.meals.some((m) => !potKindOf(m.plan.recipe_id)) &&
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

      {thaw.length > 0 && (
        <div className="banner thaw">
          <Icon name="snow" size={18} />
          <div>
            {thaw.map(({ when, items }) => (
              <p key={when}>
                <span className="small muted">{t(`plan.thaw.${when}`)}</span>
                <strong>{list(items.map((x) => [name(x.item), x.qty != null && amount(roundQty(x.qty), x.item.unit)].filter(Boolean).join(' ')))}</strong>
              </p>
            ))}
          </div>
        </div>
      )}

      {s.plans.length === 0 && <Empty icon="calendar">{t('plan.empty')}</Empty>}

      {history.length > 0 && (
        <button className="history-open" onClick={() => setShowHistory(true)}>
          <Icon name="clock" size={18} />
          <span className="grow">
            <strong>{t('history.title')}</strong>
            <small>
              {t('history.last', {
                title: titleOf(recipeOf(history[0].dishes[0].recipe_id), history[0].dishes[0].title ?? undefined),
                day: dayLabel(lang, history[0].day, today),
              })}
            </small>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}

      {overdue.length > 0 && (
        <section>
          <h4 className="section-title">{t('plan.overdue')}</h4>
          <ul className="list">
            {overdue.map((p) => {
              const r = recipeOf(p.recipe_id);
              return (
                <li key={p.id} className={`item overdue${drag?.id === p.id ? ' lifted' : ''}`} data-plan={p.id}>
                  <Grip title={titleOf(r)} onMove={() => setMovingId(p.id)} />
                  <span className="item-main static">
                    <span className="item-name">{titleOf(r)}</span>
                    <span className="item-sub muted small">{cap(dayLabel(lang, p.day, today))}</span>
                  </span>
                  <button className="icon-btn subtle" aria-label={t('plan.remove')} data-nodrag onClick={() => void remove(p)}>
                    <Icon name="x" size={18} />
                  </button>
                  <span className="overdue-actions" data-nodrag>
                    {r && (
                      <button className="btn tiny soft" disabled={busy} onClick={() => void deduct(p)}>
                        {t('plan.deduct')}
                      </button>
                    )}
                    <button className="btn tiny ghost" onClick={() => animated(() => void run({ t: 'plan.update', id: p.id, patch: { day: today } }))}>
                      {t('plan.moveToday')}
                    </button>
                    <button className="btn tiny ghost" onClick={() => animated(() => void run({ t: 'plan.update', id: p.id, patch: { done: true } }).then((ok) => ok && undo(t('plan.done'), [{ t: 'plan.update', id: p.id, patch: { done: false } }])))}>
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
            <li key={day} data-day={day} className={`agenda-day${day === today ? ' today' : ''}${free ? ' free' : ''}${drag?.day === day ? ' drop' : ''}`}>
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
                    {byMeal([...meals.map((due) => ({ plan: due.plan, due })), ...done.map((plan) => ({ plan, due: null }))], (x) => x.plan.meal).flatMap(({ meal, items }) => [
                      meal && (
                        <li key={meal} className="meal-head">
                          {t(`meal.${meal}`)}
                        </li>
                      ),
                      ...items.map(({ plan: p, due }) => {
                        if (due)
                          return (
                            <MealRow
                              key={p.id}
                              meal={due}
                              lifted={drag?.id === p.id}
                              busy={busy}
                              onOpen={() => setOpenId(p.id)}
                              onRemove={() => remove(p)}
                              onMove={() => setMovingId(p.id)}
                              onDeduct={() => void deduct(p)}
                            />
                          );
                        const r = recipeOf(p.recipe_id);
                        const log = logOf.get(p.id);
                        const text = (
                          <>
                            <Plate recipe={r} size={40} />
                            <span className="meal-text">
                              <span className="meal-name">{titleOf(r)}</span>
                              {log && settings.pots[log] && <span className="meal-sub">{t('pot.see')}</span>}
                            </span>
                          </>
                        );
                        return (
                          <li key={p.id} className="meal done" style={vt('meal', p.id)}>
                            {log && settings.pots[log] ? (
                              <button className="meal-main" onClick={() => setEatenPot({ log, recipe_id: p.recipe_id })}>
                                {text}
                              </button>
                            ) : (
                              <span className="meal-main">{text}</span>
                            )}
                            <span className="meal-status ok">
                              <Icon name="check" size={13} /> {t('plan.done')}
                            </span>
                          </li>
                        );
                      }),
                    ])}
                  </ul>
                )}
                {portion?.much && (
                  <button className="day-much" onClick={() => setCounting(day)}>
                    <Icon name="users" size={15} />
                    <span>{t(`portion.much.${portion.much}`, { n: portion.people, g: portion[portion.much] })}</span>
                  </button>
                )}
                {day === today && meals.length > 0 && portion && (
                  <BalanceTip lacking={lackingGroups(s.plans.filter((p) => p.day === day), recipes, portion.people)} day={day} />
                )}
                {!free && <IntakeLine day={day} onOpen={() => setEating(day)} />}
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

      {open &&
        openRecipe &&
        (potKindOf(openRecipe.id) ? (
          !open.done && <PotSheet key={open.id} plan={open} onClose={() => setOpenId(null)} />
        ) : (
          <RecipeSheet key={open.id} recipe={openRecipe} plan={open} onClose={() => setOpenId(null)} />
        ))}
      {eatenPot && <PotSheet key={eatenPot.log} eaten={eatenPot} onClose={() => setEatenPot(null)} />}
      {showHistory && <HistorySheet history={history} onClose={() => setShowHistory(false)} />}
      {cooking &&
        cookingRecipe &&
        (potKindOf(cookingRecipe.id) ? (
          <PotSheet key={cooking.id} plan={cooking} onClose={() => setCookingId(null)} />
        ) : (
          <CookSheet key={cooking.id} recipe={cookingRecipe} servings={cooking.servings} plan={cooking} onClose={() => setCookingId(null)} />
        ))}
      {moving && (
        <Sheet title={t('plan.moveTitle', { title: titleOf(recipeOf(moving.recipe_id)) })} onClose={() => setMovingId(null)}>
          <div className="move-days">
            {days.map((day) => (
              <button
                key={day}
                className={`btn ${day === moving.day ? 'soft' : 'ghost'}`}
                disabled={day === moving.day}
                onClick={() => {
                  setMovingId(null);
                  move(moving.id, day);
                }}
              >
                {cap(dayLabel(lang, day, today))}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {eating && <DayIntakeSheet key={eating} day={eating} onClose={() => setEating(null)} />}
      {counting && <PortionSheet key={counting} day={counting} portion={portionOf(counting)} onClose={() => setCounting(null)} />}
      {picking && <RecipePicker key={picking} day={picking} onClose={() => setPicking(null)} />}
    </div>
  );
}

/** Every dish the family has cooked, by day; tap one to see the recipe or plan it again. */
function HistorySheet({ history, onClose }: { history: ReturnType<typeof cookHistory>; onClose(): void }) {
  const { t, lang, title } = useI18n();
  const who = useWho();
  const today = useToday();
  const recipes = useAllRecipes();
  const [open, setOpen] = useState<Recipe | null>(null);
  const [eating, setEating] = useState<string | null>(null);
  const { pots } = useSettings();
  const [pot, setPot] = useState<{ log: string; recipe_id: string } | null>(null);
  return (
    <Sheet title={t('history.title')} onClose={onClose}>
      {history.map(({ day, dishes }) => (
        <section key={day} className="history-day">
          <h4 className="section-title">{cap(dayLabel(lang, day, today))}</h4>
          <ul className="list picker">
            {dishes.map((d) => {
              const r = recipes.find((x) => x.id === d.recipe_id) ?? null;
              return (
                <li key={d.id} className="item">
                  <button className="item-main with-plate" disabled={!r || (!!potKindOf(r.id) && !pots[d.id])} onClick={() => (pots[d.id] ? setPot({ log: d.id, recipe_id: d.recipe_id }) : setOpen(r))}>
                    <Plate recipe={r} size={40} />
                    <span className="meal-text">
                      <span className="item-name">{r ? title(r) : (d.title ?? t('plan.status.unknown'))}</span>
                      <span className="item-sub muted small">
                        {[t('plan.servings', { n: d.servings }), d.by && t('history.by', { who: who(d.by) }), pots[d.id] && t('pot.see')].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <IntakeLine day={day} onOpen={() => setEating(day)} />
        </section>
      ))}
      {eating && <DayIntakeSheet key={eating} day={eating} onClose={() => setEating(null)} />}
      {open && <RecipeSheet key={open.id} recipe={open} onClose={() => setOpen(null)} />}
      {pot && <PotSheet key={pot.log} eaten={pot} onClose={() => setPot(null)} />}
    </Sheet>
  );
}

/** What today's dishes leave out, and up to three dishes that bring it; tap one to put it on the menu. */
function BalanceTip({ lacking, day }: { lacking: FoodGroup[]; day: string }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, title, list } = useI18n();
  const run = useRun();
  const undo = useUndo();
  const { hideBuiltin, hiddenRecipes, avoid, assumeStaples, assumeAromatics } = settings;
  const ranked = useMemo(
    () => (lacking.length ? rankRecipes(visibleRecipes(s.recipes, { hideBuiltin, hiddenRecipes, avoid }), s.inventory, { today: day, assumeStaples, assumeAromatics }) : []),
    [lacking.length, s.recipes, s.inventory, hideBuiltin, hiddenRecipes, avoid, day, assumeStaples, assumeAromatics, settings.nicknames, settings.aliases],
  );
  if (!lacking.length) return null;
  const week = addDays(day, PLAN_DAYS);
  const ideas = suggestDishes(lacking, ranked, new Set(s.plans.filter((p) => p.day >= day && p.day < week).map((p) => p.recipe_id)));

  async function add(r: Recipe) {
    const id = uuid();
    if (await run({ t: 'plan.add', items: [{ id, day, recipe_id: r.id, servings: r.servings }] })) {
      undo(t('balance.added', { title: title(r) }), [{ t: 'plan.delete', ids: [id] }]);
    }
  }

  return (
    <div className="balance">
      <span>{t('balance.lack', { what: list(lacking.map((g) => t(`balance.${g}`))) })}</span>
      {ideas.length > 0 && (
        <>
          <span className="small muted">{t('balance.try')}</span>
          <div className="chips">
            {ideas.map((m) => (
              <button key={m.recipe.id} className="chip idea" onClick={() => void add(m.recipe)}>
                <Icon name="plus" size={13} />
                {title(m.recipe)}
                {!m.canMake && <span className="muted small">{t('cook.missingN', { n: m.missing.length })}</span>}
              </button>
            ))}
          </div>
        </>
      )}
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
      {/* always takes its room, or it would slide under the finger that is tapping + */}
      <button
        className="btn ghost wide"
        style={n === usual ? { visibility: 'hidden' } : undefined}
        onClick={() => void run({ t: 'family.update', settings: { people: n } }, { t: 'people.set', day, n: null })}
      >
        {t('portion.always', { n })}
      </button>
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

/** Pull it to drag the dish to another day, or tap it to choose the day from a list. */
function Grip({ title, onMove }: { title: string; onMove(): void }) {
  const { t } = useI18n();
  return (
    <button className="grip" data-grip data-noswipe aria-label={t('plan.move', { title })} title={t('plan.move', { title })} onClick={onMove}>
      <Icon name="grip" size={18} />
    </button>
  );
}

function MealRow({
  meal,
  lifted,
  busy,
  onOpen,
  onRemove,
  onMove,
  onDeduct,
}: {
  meal: PlannedMeal;
  lifted: boolean;
  busy: boolean;
  onOpen(): void;
  onRemove(): void;
  onMove(): void;
  onDeduct(): void;
}) {
  const { t, title, name, list } = useI18n();
  const { plan, recipe, status, missing } = meal;
  return (
    <SwipeRow
      className={`meal ${status}${lifted ? ' lifted' : ''}`}
      data-plan={plan.id}
      style={vt('meal', plan.id)}
      end={{ label: t('plan.removeShort'), icon: 'x', tone: 'bad', leave: true, run: onRemove }}
    >
      <Grip title={recipe ? title(recipe) : t('plan.status.unknown')} onMove={onMove} />
      <button className="meal-main" onClick={onOpen} disabled={!recipe}>
        <Plate recipe={recipe} size={40} />
        <span className="meal-text">
          <span className="meal-name">{recipe ? title(recipe) : t('plan.status.unknown')}</span>
          <span className="meal-sub">
            {!(recipe && potKindOf(recipe.id)) && <span>{t('plan.servings', { n: plan.servings })}</span>}
            {recipe && potKindOf(recipe.id) ? <span className="pot-later">{t('pot.later')}</span> : status === 'ready' && <span className="meal-status ok">{t('plan.status.ready')}</span>}
            {status === 'listed' && <span className="meal-status warn">{t('plan.status.listed')}</span>}
            {status === 'missing' && (
              <span className="meal-status bad">{t('cook.missingList', { names: list(missing.map((l) => name(l.ing))) })}</span>
            )}
          </span>
        </span>
      </button>
      {recipe && (
        <button className="btn tiny soft deduct-now" disabled={busy} data-nodrag onClick={onDeduct}>
          {t('plan.deduct')}
        </button>
      )}
      <button className="icon-btn subtle" aria-label={t('plan.remove')} data-nodrag onClick={onRemove}>
        <Icon name="x" size={16} />
      </button>
    </SwipeRow>
  );
}

/** whoever plans several dinners in a row says so once */
let lastMeal: Meal | null = null;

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
    [recipes, s.inventory, today, settings.assumeStaples, settings.assumeAromatics, settings.nicknames, settings.aliases],
  );
  const needle = normalizeName(q);
  const isNamed = (r: Recipe) => [r.title, r.title_en ?? ''].some((x) => normalizeName(x).includes(needle));
  const [only, setOnly] = useState(ANY_DISH);
  const pool = useMemo(() => ranked.filter((m) => passes(m.recipe, only, settings)), [ranked, only, settings]);
  const shown = needle
    ? pool.filter(
        (m) =>
          normalizeName(m.recipe.title).includes(needle) ||
          normalizeName(m.recipe.title_en ?? '').includes(needle) ||
          m.lines.some((l) => foodKey(l.ing.name, l.ing.key) === foodKey(needle) || normalizeName(l.ing.name).includes(needle) || normalizeName(name(l.ing)).includes(needle)),
      )
    : pool;
  // called that before made with that
  if (needle) shown.sort((a, b) => Number(isNamed(b.recipe)) - Number(isNamed(a.recipe)));
  const label = dayLabel(lang, day, today);
  const [lucky, setLucky] = useState(false);
  const [meal, setMealState] = useState(lastMeal);
  const setMeal = (m: Meal | null) => setMealState((lastMeal = m));

  // the picker skips dishes already on this week's plan, unless that leaves too little to pick from
  const pickPool = useMemo(() => {
    const week = addDays(today, PLAN_DAYS);
    const planned = new Set(s.plans.filter((p) => !p.done && p.day >= today && p.day < week).map((p) => p.recipe_id));
    const near = pool.filter((m) => m.canMake || m.missing.length <= 2);
    const fresh = near.filter((m) => !planned.has(m.recipe.id));
    return fresh.length >= 2 ? fresh : near;
  }, [pool, s.plans, today]);

  // a name no dish has yet: writing it down comes first, before dishes that merely use it as an ingredient
  const typed = q.trim();
  const pots = only.kind || only.course ? [] : POT_DISHES.filter(isNamed);
  const known = [...recipes, ...POT_DISHES].some((r) => [r.title, r.title_en ?? ''].some((x) => normalizeName(x) === needle));
  const [writing, setWriting] = useState(false);
  const write = (
    <button className="pick-me" onClick={() => setWriting(true)}>
      <Icon name="plus" size={18} />
      <span>{needle && !known ? t('plan.newDishNamed', { title: typed }) : t('plan.newDish')}</span>
      <Icon name="chevron" size={16} />
    </button>
  );

  async function pick(r: Pick<Recipe, 'id' | 'servings'>) {
    if (!(await run({ t: 'plan.add', items: [{ id: uuid(), day, recipe_id: r.id, servings: r.servings, ...(meal && { meal }) }] }))) return;
    toast(t('plan.added', { day: label }));
    onClose();
  }

  return (
    <Sheet title={cap(t('plan.pickTitle', { day: label }))} onClose={onClose}>
      <MealChips value={meal} onChange={setMeal} />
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
      <KindFilter value={only} onChange={setOnly} />
      {needle && !known && write}
      {writing && (
        <RecipeEditor
          startTitle={known ? '' : typed.slice(0, 80)}
          saveLabel={t('plan.saveTo', { day: label })}
          onClose={() => setWriting(false)}
          onSave={async (r) => {
            if (!(await run({ t: 'recipe.save', recipe: r }))) return false;
            // written down by now: if planning it fails, it is in the list to be tapped, not to be written again
            await pick(r);
            return true;
          }}
        />
      )}
      {pots.length > 0 && (
        <div className="balance">
          <span className="small muted">{t('pot.plan')}</span>
          <div className="chips">
            {pots.map((r) => (
              <button key={r.id} className="chip idea" onClick={() => void pick({ id: r.id, servings: eatersOn(day, settings, s.members.length) })}>
                <Icon name="plus" size={13} />
                {title(r)}
              </button>
            ))}
          </div>
        </div>
      )}
      {shown.length === 0 && pots.length === 0 && <p className="muted">{t('kind.none')}</p>}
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
      {(!needle || known) && write}
    </Sheet>
  );
}
