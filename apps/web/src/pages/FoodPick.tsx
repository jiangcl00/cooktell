import { convert, getIngredient, readNumber, stepFor, type IntakeEntry } from '@cooktell/core';
import { useState, type MouseEvent } from 'react';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { FoodTile } from '../tile';
import { Icon } from '../ui';
import { UnitOptions } from './ItemSheet';

/** One food to tap: its picture, its name, and under it how much. */
export function FoodPick({ label, foodKey, note, on, asking, disabled, onTap }: {
  label: string;
  foodKey: string | null;
  note: string;
  on: boolean;
  asking: boolean;
  disabled?: boolean;
  onTap(e: MouseEvent<HTMLButtonElement>): void;
}) {
  return (
    <button className={`food-pick${on ? ' on' : ''}${asking ? ' asking' : ''}`} aria-pressed={on} aria-label={label} disabled={disabled} onClick={onTap}>
      <FoodTile item={{ name: label, ingredient_key: foodKey }} label={label} />
      <span className="food-pick-name">{label}</span>
      <small>{note || ' '}</small>
      {on && (
        <span className="food-pick-tick">
          <Icon name="check" size={12} />
        </span>
      )}
    </button>
  );
}

/** 鸡蛋 − 4 个 +: the amount of what was just ticked, next to the thumb. Down to nothing takes the tick away. */
export function HowMuch({ entry, label, onChange, units }: { entry: IntakeEntry; label: string; onChange(qty: number, unit?: string): void; /** the unit can be changed too */ units?: boolean }) {
  const { t, amount } = useI18n();
  const [text, setText] = useState<string | null>(null); // null = not being typed in
  const unit = entry.unit ?? 'pcs';
  const qty = entry.qty ?? 0;
  const def = getIngredient(entry.key);
  const step = (d: number) => {
    haptic('tick');
    setText(null);
    onChange(Math.max(0, Math.round((qty + d) * 1000) / 1000));
  };
  return (
    <div className={`how-much${units ? ' with-unit' : ''}`}>
      <span className="how-much-name">{units ? label : t('welcome.food.amount', { name: label })}</span>
      <div className="qty-stepper">
        <button aria-label="-" onClick={() => step(-stepFor(unit))}>
          <Icon name="minus" size={16} />
        </button>
        <label className="qty">
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={text ?? String(qty)}
            aria-label={t('inv.typeAmount', { name: label })}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setText(e.target.value);
              const n = readNumber(e.target.value);
              if (n != null && n > 0) onChange(n); // empty or 0 on the way to another number is not an answer yet
            }}
            onBlur={() => setText(null)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {!units && <span>{amount(null, unit)}</span>}
        </label>
        {units && (
          <select
            className="how-much-unit"
            value={unit}
            aria-label={t('item.unit')}
            onChange={(e) => {
              const to = e.target.value;
              const n = convert(qty, unit, to, def);
              setText(null);
              // 500 g is about 1 lb; to a unit that says nothing about the old one, start at one
              onChange(n == null || n < 0.5 ? 1 : n >= 100 ? Math.round(n / 50) * 50 : Math.round(n * 2) / 2, to);
            }}
          >
            <UnitOptions unit={unit} def={def} />
          </select>
        )}
        <button aria-label="+" onClick={() => step(stepFor(unit))}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );
}
