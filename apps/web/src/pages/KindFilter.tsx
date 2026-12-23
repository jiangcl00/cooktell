import { DISH_KINDS, type DishKind } from '@cooktell/core';
import { useI18n } from '../i18n';
import { animated } from '../interact';

/** 大菜 / 家常 / 请客: tap one to see only those, tap it again for everything. */
export function KindFilter({ value, onChange }: { value: DishKind | null; onChange(k: DishKind | null): void }) {
  const { t } = useI18n();
  return (
    <div className="chips kind-filter" role="group" aria-label={t('kind.title')}>
      {DISH_KINDS.map((k) => (
        <button key={k} type="button" className={`chip day${value === k ? ' on' : ''}`} aria-pressed={value === k} onClick={() => animated(() => onChange(value === k ? null : k))}>
          {t(`kind.${k}`)}
        </button>
      ))}
    </div>
  );
}
