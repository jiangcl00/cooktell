import { MEALS, type Meal } from '@cooktell/core';
import { useI18n } from '../i18n';

/** 早餐 / 午餐 / 晚餐 / 加餐; tapping the chosen one again says nothing about the meal. */
export function MealChips({ value, onChange }: { value: Meal | null; onChange(meal: Meal | null): void }) {
  const { t } = useI18n();
  return (
    <div className="chips meal-chips" role="group" aria-label={t('meal.title')}>
      {MEALS.map((m) => (
        <button key={m} type="button" className={`chip day${value === m ? ' on' : ''}`} aria-pressed={value === m} onClick={() => onChange(value === m ? null : m)}>
          {t(`meal.${m}`)}
        </button>
      ))}
    </div>
  );
}
