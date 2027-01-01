import {
  addDays,
  byMeal,
  dayIntake,
  dayLabel,
  dishesOn,
  eaters,
  eatersOn,
  NUTRIENT_UNIT,
  potKindOf,
  roundNutrient,
  shownNutrients,
  splitDish,
  type DayIntake,
  type Eater,
  type IntakeDish,
  type NutrientKey,
  type Recipe,
  type Split,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { Plate } from '../plate';
import { useFamily, useRun, useSettings, useToday, useUndo, useWho } from '../store';
import { Icon, Sheet } from '../ui';
import { PLAN_DAYS, useAllRecipes } from './PlanPage';
import { RecipeSheet } from './RecipeSheet';

/** the cooking log on the phone goes back about this far */
const DAYS_BACK = 60;
const STEP = 10;

interface Day {
  intake: DayIntake;
  people: number;
  who: Eater[];
  split(d: IntakeDish): Split;
  /** what one of them ate of a nutrient that day */
  ate(id: string, k: NutrientKey): number;
  /** everyone gets the same */
  equal: boolean;
}

function useDay(day: string): Day {
  const s = useFamily();
  const settings = useSettings();
  const today = useToday();
  const recipes = useAllRecipes();
  const { nutrients } = settings;
  const people = eatersOn(day, settings, s.members.length);
  const usual = eatersOn('', settings, s.members.length);
  return useMemo(() => {
    const intake = dayIntake(dishesOn(day, s.plans, s.cooked, today), recipes, nutrients);
    const who = eaters(s.members, people, usual);
    const splits = new Map(intake.dishes.map((d) => [d.dish.id, splitDish(d.dish.plan?.shares, who)]));
    return {
      intake,
      people,
      who,
      split: (d) => splits.get(d.dish.id)!,
      ate: (id, k) => intake.dishes.reduce((sum, d) => sum + ((d.total?.[k] ?? 0) * (splits.get(d.dish.id)!.of[id] ?? 0)) / 100, 0),
      equal: [...splits.values()].every((x) => !x.said),
    };
  }, [day, s.plans, s.cooked, s.members, today, recipes, nutrients, people, usual]);
}

/** Under the dishes of a day: the calories for each, and the way to the rest. Only in health mode. */
export function IntakeLine({ day, onOpen }: { day: string; onOpen(): void }) {
  const { health } = useSettings();
  return health ? <Line day={day} onOpen={onOpen} /> : null;
}

function Line({ day, onOpen }: { day: string; onOpen(): void }) {
  const { userId } = useFamily();
  const { t, lang } = useI18n();
  const today = useToday();
  const { intake, people, who, ate, equal } = useDay(day);
  if (!intake.dishes.length) return null;
  const me = !equal && who.some((e) => e.id === userId) ? userId : null;
  const kcal = me ? ate(me, 'kcal') : intake.total.kcal / people;
  const key = `intake.open${me ? 'Mine' : ''}${intake.least ? 'Least' : ''}` as 'intake.open';
  const text = intake.known ? t(key, { n: roundNutrient('kcal', kcal) }) : t('intake.openNone');
  return (
    <button className="day-intake" onClick={onOpen} aria-label={`${dayLabel(lang, day, today)} · ${text}`}>
      <span>{text}</span>
      <Icon name="chevron" size={14} />
    </button>
  );
}

/** What each person eats on a day and how much of every dish; the arrows go to the days before and after. */
export function DayIntakeSheet({ day: first, onClose }: { day: string; onClose(): void }) {
  const { userId } = useFamily();
  const { t, lang, title } = useI18n();
  const settings = useSettings();
  const nameOf = useWho();
  const run = useRun();
  const undo = useUndo();
  const today = useToday();
  const [day, setDay] = useState(first);
  const [open, setOpen] = useState<Recipe | null>(null);
  const { intake, people, who, split, ate, equal } = useDay(day);
  const [chosen, setChosen] = useState<string | null>(userId);
  const eater = who.find((e) => e.id === chosen) ?? who[0];
  const keys = shownNutrients(settings);
  const show = (k: NutrientKey, v: number) => `${roundNutrient(k, v)} ${NUTRIENT_UNIT[k] === 'kcal' ? t('health.unit.kcal') : NUTRIENT_UNIT[k]}`;
  const called = (e: Eater) => (e.kind === 'member' ? nameOf(e.id) : t(`intake.${e.kind}`, { n: e.n }));
  const label = dayLabel(lang, day, today);

  async function addGuest() {
    const guest = who.filter((e) => e.kind === 'guest').length + 1;
    if (await run({ t: 'people.set', day, n: people + 1 })) {
      setChosen(`g:${guest}`);
      undo(t('portion.people', { n: people + 1 }), [{ t: 'people.set', day, n: settings.dayPeople[day] ?? null }]);
    }
  }

  function change(d: IntakeDish, by: 1 | -1) {
    const sp = split(d);
    const cur = sp.of[eater.id];
    // to the next ten, and never more than the others have left
    const to = by > 0 ? Math.floor(cur / STEP + 1.001) * STEP : Math.ceil(cur / STEP - 1.001) * STEP;
    haptic('tap');
    void run({ t: 'plan.share', id: d.dish.plan!.id, who: eater.id, pct: Math.round(Math.max(0, Math.min(sp.most[eater.id], to))) });
  }

  async function reset() {
    const was = intake.dishes.map((d) => d.dish.plan).filter((p) => p && Object.keys(p.shares ?? {}).length > 0);
    if (await run(...was.map((p) => ({ t: 'plan.update' as const, id: p!.id, patch: { shares: {} } }))))
      undo(t('intake.resetDone'), was.map((p) => ({ t: 'plan.update' as const, id: p!.id, patch: { shares: p!.shares } })));
  }

  return (
    <Sheet title={t('intake.title')} onClose={onClose} full="scroll">
      <div className="day-nav">
        <button className="icon-btn" aria-label={t('intake.prev')} disabled={day <= addDays(today, -DAYS_BACK)} onClick={() => setDay(addDays(day, -1))}>
          <Icon name="chevron" size={18} />
        </button>
        <strong aria-live="polite">{label.charAt(0).toUpperCase() + label.slice(1)}</strong>
        <button className="icon-btn" aria-label={t('intake.next')} disabled={day >= addDays(today, PLAN_DAYS - 1)} onClick={() => setDay(addDays(day, 1))}>
          <Icon name="chevron" size={18} />
        </button>
      </div>
      {intake.dishes.length === 0 ? (
        <p className="muted">{t('intake.none')}</p>
      ) : (
        <>
          <div className="chips eaters" role="group" aria-label={t('intake.who')}>
            {who.map((e) => (
              <button key={e.id} className={`chip day${e.id === eater.id ? ' on' : ''}`} aria-pressed={e.id === eater.id} onClick={() => setChosen(e.id)}>
                {called(e)}
              </button>
            ))}
            {people < 30 && (
              <button className="chip day" onClick={() => void addGuest()}>
                <Icon name="plus" size={13} /> {t('intake.addGuest')}
              </button>
            )}
          </div>
          <section className="lines-box nutrients" aria-label={t('health.heading')}>
            {intake.known ? (
              <table>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">{called(eater)}</th>
                    <th scope="col">{t('intake.all')}</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k}>
                      <th scope="row">{t(`health.${k}`)}</th>
                      <td>{show(k, ate(eater.id, k))}</td>
                      <td>{show(k, intake.total[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted small">{t('intake.unknown')}</p>
            )}
            {intake.known && intake.least && <p className="not-counted">{t('intake.leastWhy')}</p>}
          </section>
          <h4 className="section-title">{t('intake.dishes')}</h4>
          <p className="muted small">{t('intake.shareHint')}</p>
          {byMeal(intake.dishes, (d) => d.dish.plan?.meal).map(({ meal, items }) => (
            <ul key={meal ?? ''} className="list picker" aria-label={meal ? t(`meal.${meal}`) : undefined}>
              {meal && <li className="list-group">{t(`meal.${meal}`)}</li>}
              {items.map((d) => {
                const { dish, recipe, total, least } = d;
                const sp = split(d);
                const pct = sp.of[eater.id];
                const name = recipe ? title(recipe) : t('plan.status.unknown');
                return (
                  <li key={dish.id} className="item">
                    <button className="item-main with-plate" disabled={!recipe || !!potKindOf(recipe.id)} onClick={() => setOpen(recipe)}>
                      <Plate recipe={recipe} size={40} />
                      <span className="meal-text">
                        <span className="item-name">{name}</span>
                        <span className="item-sub muted small">
                          {total ? t(least ? 'intake.least' : 'intake.about', { n: roundNutrient('kcal', (total.kcal * pct) / 100) }) : t('intake.dishUnknown')}
                          {sp.left > 0 && ` · ${t('intake.left', { n: sp.left })}`}
                          {!dish.plan && ` · ${t('intake.unplanned')}`}
                        </span>
                      </span>
                    </button>
                    {dish.plan ? (
                      <div className="stepper share" role="group" aria-label={t('intake.share', { who: called(eater), title: name })}>
                        <button aria-label={t('intake.less')} disabled={pct <= 0} onClick={() => change(d, -1)}>
                          <Icon name="minus" size={16} />
                        </button>
                        <span>{Math.round(pct)}%</span>
                        <button aria-label={t('intake.more')} disabled={pct >= sp.most[eater.id]} onClick={() => change(d, 1)}>
                          <Icon name="plus" size={16} />
                        </button>
                      </div>
                    ) : (
                      <span className="muted small">{Math.round(pct)}%</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}
          {!equal && (
            <button className="btn ghost wide" onClick={() => void reset()}>
              {t('intake.reset')}
            </button>
          )}
          <p className="muted small">{t('intake.basis')}</p>
          <p className="muted small">{t('health.basis')}</p>
        </>
      )}
      {open && <RecipeSheet key={open.id} recipe={open} onClose={() => setOpen(null)} />}
    </Sheet>
  );
}
