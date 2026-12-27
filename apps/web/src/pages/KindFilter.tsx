import { courseOf, COURSES, DISH_KINDS, dishKinds, type Course, type DishKind, type FamilySettings, type Recipe } from '@cooktell/core';
import { useI18n } from '../i18n';
import { animated } from '../interact';

export interface DishFilter {
  course: Course | null;
  kind: DishKind | null;
}
export const ANY_DISH: DishFilter = { course: null, kind: null };

export function passes(r: Recipe, f: DishFilter, settings: Pick<FamilySettings, 'dishKinds'>): boolean {
  return (!f.course || courseOf(r) === f.course) && (!f.kind || dishKinds(r, settings).includes(f.kind));
}

/** 主食 / 荤菜 / 素菜 and 大菜 / 家常 / 请客: tap one to see only those, tap it again for everything. One of each can be on. */
export function KindFilter({ value, onChange }: { value: DishFilter; onChange(f: DishFilter): void }) {
  const { t } = useI18n();
  const chip = (label: string, on: boolean, next: DishFilter) => (
    <button key={label} type="button" className={`chip day${on ? ' on' : ''}`} aria-pressed={on} onClick={() => animated(() => onChange(next))}>
      {label}
    </button>
  );
  return (
    <div className="kind-filters">
      <div className="chips kind-filter" role="group" aria-label={t('course.title')}>
        {COURSES.map((c) => chip(t(`course.${c}`), value.course === c, { ...value, course: value.course === c ? null : c }))}
      </div>
      <div className="chips kind-filter" role="group" aria-label={t('kind.title')}>
        {DISH_KINDS.map((k) => chip(t(`kind.${k}`), value.kind === k, { ...value, kind: value.kind === k ? null : k }))}
      </div>
    </div>
  );
}
