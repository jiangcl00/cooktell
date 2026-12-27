import { matchKeyOf, needsFood, type InventoryItem } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { FoodTile } from '../tile';
import { Empty, Sheet } from '../ui';
import { ExploreSheet, useExplore } from './ExploreSheet';
import { RecipeEditor } from './RecipeEditor';

/** Food at home that no recipe of the family's own uses; tap one to see dishes with it, or to write the recipe. */
export function UnwrittenSheet({ items, onClose }: { items: InventoryItem[]; onClose(): void }) {
  const { t, name } = useI18n();
  const [startWith, setStartWith] = useState<string | null>(null);
  const [food, setFood] = useState<{ key: string; name: string } | null>(null);
  const { found } = useExplore();

  function open(i: InventoryItem) {
    const key = matchKeyOf(i.name, i.ingredient_key);
    if (found.some((f) => needsFood(f.match, key))) setFood({ key, name: name(i) });
    else setStartWith(name(i));
  }
  return (
    <Sheet title={t('unwritten.title')} onClose={onClose}>
      {items.length === 0 ? (
        <Empty icon="check">{t('unwritten.none')}</Empty>
      ) : (
        <>
          <p className="muted small">{t('unwritten.hint')}</p>
          <div className="idea-chips">
            {items.map((i) => (
              <button key={i.id} className="chip idea" onClick={() => open(i)}>
                <FoodTile item={i} label={name(i)} />
                <span>{name(i)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {food && <ExploreSheet food={food} onClose={() => setFood(null)} />}
      {startWith != null && <RecipeEditor startWith={startWith} onClose={() => setStartWith(null)} />}
    </Sheet>
  );
}
