import {
  addDays,
  dayIntake,
  dayLabel,
  dishesOn,
  eatersOn,
  NUTRIENT_UNIT,
  roundNutrient,
  shownNutrients,
  type DayIntake,
  type NutrientKey,
  type Recipe,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { Plate } from '../plate';
import { useFamily, useSettings, useToday } from '../store';
import { Icon, Sheet } from '../ui';
import { PLAN_DAYS, useAllRecipes } from './PlanPage';
import { RecipeSheet } from './RecipeSheet';

/** the cooking log on the phone goes back about this far */
const DAYS_BACK = 60;

function useDayIntake(day: string): { intake: DayIntake; people: number } {
  const s = useFamily();
  const settings = useSettings();
  const today = useToday();
  const recipes = useAllRecipes();
  const { nutrients } = settings;
  const intake = useMemo(() => dayIntake(dishesOn(day, s.plans, s.cooked, today), recipes, nutrients), [day, s.plans, s.cooked, today, recipes, nutrients]);
  return { intake, people: eatersOn(day, settings, s.members.length) };
}

/** Under the dishes of a day: the calories for each, and the way to the rest. Only in health mode. */
export function IntakeLine({ day, onOpen }: { day: string; onOpen(): void }) {
  const { health } = useSettings();
  return health ? <Line day={day} onOpen={onOpen} /> : null;
}

function Line({ day, onOpen }: { day: string; onOpen(): void }) {
  const { t, lang } = useI18n();
  const today = useToday();
  const { intake, people } = useDayIntake(day);
  if (!intake.dishes.length) return null;
  const text = intake.known ? t(intake.least ? 'intake.openLeast' : 'intake.open', { n: roundNutrient('kcal', intake.total.kcal / people) }) : t('intake.openNone');
  return (
    <button className="day-intake" onClick={onOpen} aria-label={`${dayLabel(lang, day, today)} · ${text}`}>
      <span>{text}</span>
      <Icon name="chevron" size={14} />
    </button>
  );
}

/** What each person eats on a day; the arrows go to the days before and after. */
export function DayIntakeSheet({ day: first, onClose }: { day: string; onClose(): void }) {
  const { t, lang, title } = useI18n();
  const settings = useSettings();
  const today = useToday();
  const [day, setDay] = useState(first);
  const [open, setOpen] = useState<Recipe | null>(null);
  const { intake, people } = useDayIntake(day);
  const keys = shownNutrients(settings);
  const show = (k: NutrientKey, v: number) => `${roundNutrient(k, v)} ${NUTRIENT_UNIT[k] === 'kcal' ? t('health.unit.kcal') : NUTRIENT_UNIT[k]}`;
  const label = dayLabel(lang, day, today);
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
          <section className="lines-box nutrients" aria-label={t('health.heading')}>
            {intake.known ? (
              <table>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">{t('intake.each', { n: people })}</th>
                    <th scope="col">{t('intake.all')}</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k}>
                      <th scope="row">{t(`health.${k}`)}</th>
                      <td>{show(k, intake.total[k] / people)}</td>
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
          <ul className="list picker">
            {intake.dishes.map(({ dish, recipe, total, least }) => (
              <li key={dish.id} className="item">
                <button className="item-main with-plate" disabled={!recipe} onClick={() => setOpen(recipe)}>
                  <Plate recipe={recipe} size={40} />
                  <span className="meal-text">
                    <span className="item-name">{recipe ? title(recipe) : t('plan.status.unknown')}</span>
                    <span className="item-sub muted small">
                      {total ? t(least ? 'intake.least' : 'intake.about', { n: roundNutrient('kcal', total.kcal / people) }) : t('intake.dishUnknown')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">{t('intake.basis')}</p>
          <p className="muted small">{t('health.basis')}</p>
        </>
      )}
      {open && <RecipeSheet key={open.id} recipe={open} onClose={() => setOpen(null)} />}
    </Sheet>
  );
}
