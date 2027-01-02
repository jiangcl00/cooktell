import {
  addDays,
  courseOf,
  dayLabel,
  DISH_KINDS,
  dishKinds,
  dishNutrients,
  indexInventory,
  isAvoided,
  isOwnWork,
  isSeasoningLine,
  madeBy,
  matchRecipe,
  missingAsWants,
  netOfList,
  NUTRIENT_UNIT,
  planCook,
  planShoppingAdd,
  restorePlans,
  roundNutrient,
  sameNameInExplore,
  SHARED_PREFIX,
  stockLine,
  undoIntake,
  shownNutrients,
  stockMade,
  undoCooking,
  undoMade,
  uuid,
  type CookLine,
  type LineMatch,
  type Makes,
  type PlanItem,
  type NutrientKey,
  type Recipe,
  type RecipeIngredient,
  readNumber,
  cookingId,
  expiryState,
  idFrom,
  noneLeft,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday, useUndo } from '../store';
import { sayKeeps } from '../say';
import { haptic } from '../interact';
import { useShared } from '../shared';
import { Icon, Sheet, useFeedback } from '../ui';
import { RecipeEditor } from './RecipeEditor';
import { Plate } from '../plate';
import { CookMode, cookProgress } from './CookMode';
import { MealChips } from './MealChips';
import { NutrientSheet } from './NutrientSheet';
import { ReportSheet, ShareHint, ShareSheet, useShareable } from './ShareSheet';

const PLAN_CHIP_DAYS = 7;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** A recipe's detail; `plan` when opened from the meal plan (servings then follow the planned meal). */
export function RecipeSheet({ recipe, plan, onAdd, onClose }: { recipe: Recipe; plan?: PlanItem; /** a dish of the pool, only looked at so far: this makes it the family's own */ onAdd?(): void; onClose(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, lang, name, amount, title, steps, ago, list } = useI18n();
  const { toast, confirm } = useFeedback();
  const undo = useUndo();
  const run = useRun();
  const today = useToday();
  const [servings, setServingsState] = useState(plan?.servings ?? recipe.servings);
  const [cooking, setCooking] = useState(false);
  const [guided, setGuided] = useState(false);
  const resumeAt = cookProgress(recipe.id);
  const guideLabel = resumeAt > 0 ? t('cookMode.resume', { n: resumeAt }) : t('cookMode.start');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { mine, published } = useShared();
  /** what became of it, when the user offered it for Explore */
  const offered = mine?.find((x) => x.recipe_id === recipe.id);
  const byline = published.find((r) => r.id === recipe.id)?.byline;
  const [sharing, setSharing] = useState(false);
  const [reporting, setReporting] = useState(false);

  const scale = servings / recipe.servings;
  const m = useMemo(
    () => matchRecipe(recipe, indexInventory(s.inventory), { today, scale, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics }),
    [recipe, s.inventory, today, scale, settings.assumeStaples, settings.assumeAromatics, settings.nicknames, settings.aliases],
  );
  const lineName = (l: LineMatch) => name(l.ing);
  const dishTitle = title(recipe);
  const kinds = dishKinds(recipe, settings);
  const made = madeBy(recipe, servings);
  const history = s.cooked.filter((c) => c.recipe_id === recipe.id);
  /** made again: worth telling others about, unless they have a dish of that name */
  const worthSharing = useShareable().some((x) => x.recipe.id === recipe.id && x.times >= 2) && !sameNameInExplore(recipe.title, published);
  const hidden = !recipe.family_id && settings.hiddenRecipes.includes(recipe.id);

  async function setHidden(next: boolean) {
    if (!(await run({ t: 'recipe.hide', id: recipe.id, hidden: next }))) return;
    if (next) undo(t('recipe.hidden', { title: dishTitle }), [{ t: 'recipe.hide', id: recipe.id, hidden: false }]);
    else toast(t('recipe.unhidden', { title: dishTitle }));
  }
  const planned = s.plans.filter((p) => p.recipe_id === recipe.id && !p.done && p.day >= today);
  const chipDays = Array.from({ length: PLAN_CHIP_DAYS }, (_, i) => addDays(today, i));

  function setServings(next: number) {
    setServingsState(next);
    if (plan && next !== plan.servings) void run({ t: 'plan.update', id: plan.id, patch: { servings: next } });
  }

  async function togglePlan(day: string) {
    const label = dayLabel(lang, day, today);
    const existing = planned.filter((p) => p.day === day);
    if (existing.length) {
      if (!(await run({ t: 'plan.delete', ids: existing.map((p) => p.id) }))) return;
      undo(t('plan.removed', { title: dishTitle }), restorePlans(existing, uuid));
    } else if (await run({ t: 'plan.add', items: [{ id: uuid(), day, recipe_id: recipe.id, servings }] })) {
      toast(t('plan.added', { day: label }));
    }
  }

  // only what the list does not cover yet, so pressing "add missing" twice does not double the amounts
  const unlisted = netOfList(missingAsWants(m, lineName), s.shopping);

  async function addMissing() {
    setBusy(true);
    const wants = unlisted;
    const add = planShoppingAdd(wants, s.shopping, dishTitle, uuid);
    const ok = await run(
      add.inserts.length > 0 && { t: 'shop.add', items: add.inserts },
      ...add.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    );
    setBusy(false);
    if (!ok) return;
    if (add.inserts.length + add.bumps.length === 0) toast(t('recipe.alreadyOnList'));
    else toast(t('recipe.addedMissing', { names: list(wants.map((w) => w.name)) }));
  }

  /** what one missing line would put on the list, and whether the list already covers it */
  function wantOf(l: LineMatch) {
    const [want] = netOfList(missingAsWants({ ...m, missing: [l] }, lineName), s.shopping);
    return { want, listed: !want };
  }

  /** 牛肉糜 200 g, stored in several sizes: which ones to take out */
  const cookLines = planCook(m).filter((c) => c.portions > 0);
  const portionsFor = (l: LineMatch) => {
    const what = cookLines.filter((c) => c.line === l).map((c) => t('pack.of', { n: c.portions, amt: amount(c.item.pack, c.item.unit) }));
    return what.length ? t('pack.take', { what: list(what) }) : null;
  };

  function addOne(l: LineMatch) {
    const { want } = wantOf(l);
    if (!want) return;
    const add = planShoppingAdd([want], s.shopping, dishTitle, uuid);
    haptic('tap');
    void run(
      add.inserts.length > 0 && { t: 'shop.add', items: add.inserts },
      ...add.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    ).then((ok) => ok && toast(t('inv.addedToList', { name: want.name })));
  }

  async function atHome(l: LineMatch) {
    const ops = stockLine(l, lineName(l), s.inventory, today, uuid);
    haptic('tick');
    if (!(await run({ t: 'intake', ops }))) return;
    undo(t('recipe.atHomeDone', { name: lineName(l), amt: amount(ops[0].add, ops[0].item.unit) }), undoIntake(ops));
  }

  async function remove() {
    if (!(await confirm(t('recipe.deleteConfirm', { title: dishTitle }), { danger: true, ok: t('common.delete') }))) return;
    if (await run({ t: 'recipe.delete', id: recipe.id })) onClose();
  }

  /** it counts as being there, but whoever cooks should know */
  const expiredOf = (l: LineMatch) => {
    const old = l.items.filter((it) => expiryState(it, today).state === 'expired').length;
    return !old ? null : old === l.items.length ? 'inv.expired' : 'recipe.partExpired';
  };

  const lineRow = (l: LineMatch, i: number) => (
    <li key={i} className={`line ${l.state}`}>
      <span className="dot" aria-hidden="true">
        {l.state === 'ok' || l.state === 'assumed' ? <Icon name="check" size={14} /> : l.state === 'skip' ? '·' : <Icon name="x" size={14} />}
      </span>
      <span className="grow">
        {lineName(l)}
        {expiredOf(l) && <span className="pill tiny bad expired-mark">{t(expiredOf(l)!)}</span>}
        {l.state === 'ok' && portionsFor(l) && <small className="take-portions">{portionsFor(l)}</small>}
        {m.missing.includes(l) && (
          <button className="at-home" onClick={() => void atHome(l)} aria-label={t('recipe.atHomeName', { name: lineName(l) })}>
            {t('recipe.atHome')}
          </button>
        )}
        {l.ing.optional && (
          <span className="muted small"> · {isAvoided(l.ing, settings.avoid) ? t('avoid.leaveOut') : t('recipe.optional')}</span>
        )}
      </span>
      <span className="need">{amount(l.need, l.ing.unit)}</span>
      <span className="status small">
        {l.state === 'ok' &&
          (l.uncertain
            ? t('recipe.uncertain')
            : l.need != null && l.have != null
              ? t('recipe.have', { amt: amount(l.have, l.ing.unit) })
              : t('recipe.have', { amt: amount(l.items.reduce((sum, it) => sum + (it.unit === l.items[0].unit ? it.quantity : 0), 0), l.items[0]?.unit) }))}
        {l.state === 'assumed' && t('recipe.assumed')}
        {l.state === 'short' && t('recipe.short', { amt: amount(l.deficit, l.ing.unit) })}
        {l.state === 'missing' && t('recipe.missing')}
        {m.missing.includes(l) &&
        (wantOf(l).listed ? (
          <span className="line-listed" title={t('recipe.onList')} aria-label={t('recipe.onList')}>
            <Icon name="cart" size={15} />
            <Icon name="check" size={11} />
          </span>
        ) : (
          <button className="line-add" onClick={() => addOne(l)} aria-label={t('recipe.addOne', { name: lineName(l) })} title={t('recipe.addOne', { name: lineName(l) })}>
            <Icon name="cart" size={15} />
            <Icon name="plus" size={11} />
          </button>
        ))}
      </span>
    </li>
  );

  return (
    <Sheet
      title={
        <span className="sheet-dish">
          <Plate recipe={recipe} size={52} />
          <span>{dishTitle}</span>
        </span>
      }
      onClose={onClose}
      actions={
        onAdd ? undefined : recipe.family_id ? (
          <>
            <button className="icon-btn" onClick={() => setEditing(true)} aria-label={t('recipe.edit')}>
              <Icon name="edit" />
            </button>
            <button className="icon-btn" onClick={remove} aria-label={t('recipe.delete')}>
              <Icon name="trash" />
            </button>
          </>
        ) : (
          <button
            className="icon-btn"
            onClick={() => void setHidden(!hidden)}
            aria-label={hidden ? t('recipe.unhide') : t('recipe.hide')}
            title={hidden ? t('recipe.unhide') : t('recipe.hide')}
          >
            <Icon name={hidden ? 'eye' : 'eyeOff'} />
          </button>
        )
      }
      footer={
        onAdd ? (
          <button className="btn primary wide" onClick={onAdd}>
            <Icon name="plus" size={18} /> {t('explore.add')}
          </button>
        ) : (
          <div className="row gap">
            {unlisted.length > 0 ? (
              <button className="btn ghost grow" disabled={busy} onClick={addMissing}>
                <Icon name="cart" size={18} /> {t('recipe.addMissing', { n: unlisted.length })}
              </button>
            ) : (
              steps(recipe).length > 0 && (
                <button className="btn ghost" onClick={() => setGuided(true)}>
                  <Icon name="play" size={16} /> {guideLabel}
                </button>
              )
            )}
            <button className={`btn grow ${m.canMake ? 'primary' : 'soft'}`} onClick={() => setCooking(true)}>
              <Icon name="check" size={18} /> {t('recipe.cooked')}
            </button>
          </div>
        )
      }
    >
      <div className="row between wrap gap">
        <div className="meta">
          <span className="chip">{t(`course.${courseOf(recipe)}`)}</span>
          {recipe.minutes != null && (
            <span>
              <Icon name="clock" size={14} /> {t('cook.minutes', { n: recipe.minutes })}
            </span>
          )}
          {m.canMake ? (
            <span className="pill ok">
              <Icon name="check" size={14} /> {t('cook.ready')}
            </span>
          ) : (
            <span className="pill warn">{t('cook.missingN', { n: m.missing.length })}</span>
          )}
        </div>
        <div className="stepper" aria-label={t('recipe.servingsN', { n: servings })}>
          <button onClick={() => setServings(Math.max(1, servings - 1))} aria-label="-">
            <Icon name="minus" size={16} />
          </button>
          <span>{t('recipe.servingsN', { n: servings })}</span>
          <button onClick={() => setServings(Math.min(20, servings + 1))} aria-label="+">
            <Icon name="plus" size={16} />
          </button>
        </div>
      </div>

      {hidden && (
        <p className="muted small history-line">
          <Icon name="eyeOff" size={14} /> {t('recipe.isHidden')}
        </p>
      )}

      {history.length > 0 && (
        <p className="muted small history-line">
          <Icon name="clock" size={14} /> {t('cook.lastCooked', { when: ago(history[0].cooked_at) })} · {t('cook.timesCooked', { n: history.length })}
        </p>
      )}

      {worthSharing && <ShareHint what={recipe.id} text={t('share.hintDish', { n: history.length })} action={t('share.hintGo')} onGo={() => setSharing(true)} />}

      {made && (
        <p className="muted small history-line">
          <Icon name="home" size={14} /> {t('makes.goes', { amt: amount(made.qty, made.unit), loc: t(`inv.loc.${made.location}`) })}
        </p>
      )}

      {onAdd && <p className="muted small">{t('explore.hint')}</p>}

      {plan && (
        <div className="plan-chips">
          <span className="small muted">{t('meal.title')}</span>
          <MealChips value={plan.meal ?? null} onChange={(meal) => void run({ t: 'plan.update', id: plan.id, patch: { meal } })} />
        </div>
      )}

      {!onAdd && (
        <div className="plan-chips">
          <span className="small muted">{t('kind.title')}</span>
          <div className="chips">
            {DISH_KINDS.map((k) => {
              const on = kinds.includes(k);
              return (
                <button
                  key={k}
                  className={`chip day ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => void run({ t: 'kind.set', id: recipe.id, kinds: on ? kinds.filter((x) => x !== k) : [...kinds, k] })}
                >
                  {on && <Icon name="check" size={12} />}
                  {t(`kind.${k}`)}
                </button>
              );
            })}
          </div>
        </div>

      )}

      {!onAdd && (
        <div className="plan-chips">
          <span className="small muted">
            <Icon name="calendar" size={14} /> {t('plan.addTo')}
          </span>
          <div className="chips">
            {chipDays.map((day) => {
              const on = planned.some((p) => p.day === day);
              return (
                <button key={day} className={`chip day ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => void togglePlan(day)}>
                  {on && <Icon name="check" size={12} />}
                  {cap(dayLabel(lang, day, today).replace(/ \d+\/\d+$/, ''))}
                </button>
              );
            })}
          </div>
        </div>

      )}

      {[
        { heading: t('recipe.ingredients'), lines: m.lines.filter((l) => !isSeasoningLine(l)) },
        { heading: t('cat.seasoning'), lines: m.lines.filter(isSeasoningLine) },
      ]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <section key={g.heading} className="lines-box" aria-label={g.heading}>
            <h4 className="section-title">{g.heading}</h4>
            <ul className="lines">{g.lines.map(lineRow)}</ul>
          </section>
        ))}

      <Nutrients recipe={recipe} servings={servings} />

      <div className="row between steps-head">
        <h4 className="section-title">{t('recipe.steps')}</h4>
        {!onAdd && steps(recipe).length > 0 && (
          <button className="btn tiny soft" onClick={() => setGuided(true)}>
            <Icon name="play" size={14} /> {guideLabel}
          </button>
        )}
      </div>
      {steps(recipe).length ? (
        <ol className="steps">
          {steps(recipe).map((st, i) => (
            <li key={i}>{st}</li>
          ))}
        </ol>
      ) : (
        <p className="muted">{t('recipe.noSteps')}</p>
      )}

      {onAdd && recipe.id.startsWith(SHARED_PREFIX) && (
        <div className="row between from-user">
          <span className="muted small">{t('explore.fromUser', { name: byline || t('share.anonymous') })}</span>
          <button className="btn tiny ghost" onClick={() => setReporting(true)}>
            {t('report.button')}
          </button>
        </div>
      )}
      {mine && isOwnWork(recipe) && (
        <div className="cook-more share-entry">
          <button onClick={() => setSharing(true)}>
            <Icon name="share" size={18} />
            <span>
              {t('share.title')}
              {offered && <small className={`share-word ${offered.status}`}>{t(`share.status.${offered.status}`)}</small>}
            </span>
            <Icon name="chevron" size={16} />
          </button>
        </div>
      )}
      {sharing && <ShareSheet recipe={recipe} sub={offered} onClose={() => setSharing(false)} />}
      {reporting && <ReportSheet id={recipe.id.slice(SHARED_PREFIX.length)} title={dishTitle} onClose={() => setReporting(false)} />}

      {guided && (
        <CookMode
          recipe={recipe}
          lines={m.lines.filter((l) => l.state !== 'skip')}
          onClose={() => setGuided(false)}
          onFinish={() => {
            setGuided(false);
            setCooking(true);
          }}
        />
      )}
      {cooking && <CookSheet recipe={recipe} servings={servings} plan={plan} onClose={() => setCooking(false)} onDone={onClose} />}
      {editing && <RecipeEditor recipe={recipe} onClose={() => setEditing(false)} />}
    </Sheet>
  );
}

/** Health mode: what a serving and the whole dish come to, and what could not be counted. */
function Nutrients({ recipe, servings }: { recipe: Recipe; servings: number }) {
  const settings = useSettings();
  const { t, name, list } = useI18n();
  const keys = shownNutrients(settings);
  const n = useMemo(() => dishNutrients(recipe, settings.nutrients), [recipe, settings.nutrients]);
  const [filling, setFilling] = useState<RecipeIngredient | null>(null);
  if (!keys.length) return null;
  const amountOf = (k: NutrientKey, times: number) => {
    const unit = NUTRIENT_UNIT[k];
    return `${roundNutrient(k, (n.total[k] / (recipe.servings || 1)) * times)} ${unit === 'kcal' ? t('health.unit.kcal') : unit}`;
  };
  const names = (ings: typeof n.noData) => list([...new Set(ings.map((i) => name(i)))]);
  return (
    <section className="lines-box nutrients" aria-label={t('health.heading')}>
      <h4 className="section-title">{t('health.heading')}</h4>
      {n.known ? (
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">{t('health.each')}</th>
              <th scope="col">
                {t('health.whole')}
                <small>{t('recipe.servingsN', { n: servings })}</small>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <th scope="row">{t(`health.${k}`)}</th>
                <td>{amountOf(k, 1)}</td>
                <td>{amountOf(k, servings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">{t('health.unknown')}</p>
      )}
      {n.known && n.noAmount.length > 0 && (
        <p className="not-counted">
          {t('health.noAmount', { names: names(n.noAmount) })} {recipe.family_id && t('health.tip')}
        </p>
      )}
      {n.noData.length > 0 && (
        <>
          <p className="not-counted">{t('health.noData', { names: names(n.noData) })}</p>
          <div className="chips">
            {n.noData.map((i, at) => (
              <button key={at} className="chip day" onClick={() => setFilling(i)}>
                <Icon name="edit" size={12} /> {t('health.own.fill', { name: name(i) })}
              </button>
            ))}
          </div>
        </>
      )}
      {filling && <NutrientSheet key={filling.name} ing={filling} onClose={() => setFilling(null)} />}
      <p className="muted small">{t('health.basis')}</p>
    </section>
  );
}

/** What cooking a dish would take from the stock right now. */
export function useCookLines() {
  const s = useFamily();
  const settings = useSettings();
  const today = useToday();
  return (recipe: Recipe, servings: number) => {
    const { assumeStaples, assumeAromatics } = settings;
    const m = matchRecipe(recipe, indexInventory(s.inventory), { today, scale: servings / recipe.servings, assumeStaples, assumeAromatics });
    return { lines: planCook(m), canMake: m.canMake };
  };
}

/** Take the amounts from the stock, tick the dish off the plan and offer to undo it. Resolves to true on success. */
export function useCookNow() {
  const s = useFamily();
  const { t, name, amount, list, title } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const today = useToday();
  return async (recipe: Recipe, servings: number, taken: { line: CookLine; amount: number }[], plan?: PlanItem, tell?: boolean, made?: Makes | null): Promise<boolean> => {
    const used = taken.filter((x) => x.amount > 0);
    const deductions = used.map((x) => ({ inventory_id: x.line.inventory_id, amount: x.amount }));
    // the meal this cooking fulfils: the one it was opened from, else the earliest one due by today
    const meal =
      (plan && !plan.done ? plan : undefined) ??
      s.plans.filter((p) => p.recipe_id === recipe.id && !p.done && p.day <= today).sort((a, b) => a.day.localeCompare(b.day))[0];
    const cook = { t: 'cook' as const, recipe_id: recipe.id, title: recipe.title, servings, deductions, log_id: meal ? cookingId(meal) : uuid() };
    const before = s.inventory;
    const stocked = made ? stockMade(recipe, made, before, today, uuid) : [];
    if (!(await run(cook, meal && { t: 'plan.update', id: meal.id, patch: { done: true } }, stocked.length > 0 && { t: 'intake', ops: stocked, once: idFrom(`made:${cook.log_id}`) }))) return false;
    const usedUp = used.map((x) => x.line.item).filter((i) => noneLeft(i, deductions, s.inventory));
    const restock = planShoppingAdd(
      usedUp.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })),
      s.shopping,
      recipe.title,
      uuid,
    );
    const what = used.map((x) => `${name(x.line.item)} ${amount(x.amount, x.line.item.unit)}`);
    const done = made && stocked.length
      ? t('makes.stocked', { what: `${title(recipe)} ${amount(made.qty, made.unit)}` })
      : tell ? t('cookSheet.took', { what: list(what) }) : t('cookSheet.done');
    // cooked the wrong dish, or tapped too soon: one tap puts everything back
    const takeBack = { label: t('common.undo'), run: () => void run(...undoCooking(cook, meal?.id), ...undoMade(stocked, before)).then((ok) => ok && toast(t('cookSheet.undone'))) };
    if (restock.inserts.length) {
      toast(`${done} ${t('cookSheet.usedUp', { names: list(usedUp.map((i) => name(i))) })}`, {
        action: [{ label: t('cookSheet.addUsedUp'), run: () => void run({ t: 'shop.add', items: restock.inserts }) }, takeBack],
      });
    } else toast(done, { action: takeBack });
    return true;
  };
}

export function CookSheet({
  recipe,
  servings,
  plan,
  onClose,
  onDone,
}: {
  recipe: Recipe;
  servings: number;
  plan?: PlanItem;
  onClose(): void;
  onDone?(): void;
}) {
  const { t, name, amount, title } = useI18n();
  const { toast } = useFeedback();
  const cookNow = useCookNow();
  const cookLines = useCookLines();
  const today = useToday();
  const [busy, setBusy] = useState(false);

  // plan once when the sheet opens; amounts are then the user's to edit
  const [lines] = useState(() => cookLines(recipe, servings).lines);
  const [amounts, setAmounts] = useState(() => lines.map((l) => String(l.amount)));
  const [makes] = useState(() => madeBy(recipe, servings));
  const [out, setOut] = useState(() => String(makes?.qty ?? ''));

  async function confirmCook() {
    // left empty: nothing of it was used
    if ([...amounts, out].some((v) => v.trim() && readNumber(v) == null)) return toast(t('common.badNumber'), { tone: 'error' });
    setBusy(true);
    const ok = await cookNow(recipe, servings, lines.map((line, i) => ({ line, amount: Math.max(0, readNumber(amounts[i]) ?? 0) })), plan, false, makes && { ...makes, qty: Math.max(0, readNumber(out) ?? 0) });
    setBusy(false);
    if (!ok) return;
    onClose();
    onDone?.();
  }

  return (
    <Sheet
      title={`${t('cookSheet.title')} · ${title(recipe)}`}
      onClose={onClose}
      footer={
        <button className="btn primary wide" disabled={busy} onClick={confirmCook}>
          <Icon name="check" size={18} /> {t(makes ? 'makes.confirm' : 'cookSheet.confirm')}
        </button>
      }
    >
      {lines.length === 0 ? (
        <p className="muted">{t('cookSheet.nothing')}</p>
      ) : (
        <>
          <p className="muted small">{t('cookSheet.hint')}</p>
          <ul className="lines deduct">
            {lines.map((l, i) => (
              <li key={i} className="line">
                <span className="grow">
                  {name(l.item)}
                  {expiryState(l.item, today).state === 'expired' && <span className="pill tiny bad expired-mark">{t('inv.expired')}</span>}
                  <span className="muted small">
                    {' '}
                    {lines.some((x) => x !== l && x.item.name === l.item.name) && `· ${[t(`inv.loc.${l.item.location}`), sayKeeps(t, l.item, today)].filter(Boolean).join(' · ')} `}
                    {l.portions > 0 && `· ${t('pack.take', { what: t('pack.of', { n: l.portions, amt: amount(l.item.pack, l.item.unit) }) })} `}· {l.manual ? t('cookSheet.manual') : t('cookSheet.left', { amt: amount(l.item.quantity, l.item.unit) })}
                  </span>
                </span>
                <span className="qty-input">
                  <span>−</span>
                  <input
                    inputMode="decimal"
                    value={amounts[i]}
                    onChange={(e) => setAmounts((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
                    aria-label={name(l.item)}
                  />
                  <span className="unit">{amount(null, l.item.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {makes && (
        <section aria-label={t('makes.heading')}>
          <h4 className="section-title">{t('makes.heading')}</h4>
          <ul className="lines deduct">
            <li className="line">
              <span className="grow">
                {title(recipe)}
                <span className="muted small"> · {t(`inv.loc.${makes.location}`)}</span>
              </span>
              <span className="qty-input">
                <span>+</span>
                <input inputMode="decimal" value={out} onChange={(e) => setOut(e.target.value)} aria-label={title(recipe)} />
                <span className="unit">{amount(null, makes.unit)}</span>
              </span>
            </li>
          </ul>
          <p className="muted small">{t('makes.cookHint')}</p>
        </section>
      )}
    </Sheet>
  );
}
