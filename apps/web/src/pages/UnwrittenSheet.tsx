import type { InventoryItem } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { FoodTile } from '../tile';
import { Empty, Sheet } from '../ui';
import { RecipeEditor } from './RecipeEditor';

/** Food at home that no recipe of the family's own uses; tap one to write the recipe. */
export function UnwrittenSheet({ items, onClose }: { items: InventoryItem[]; onClose(): void }) {
  const { t, name } = useI18n();
  const [startWith, setStartWith] = useState<string | null>(null);
  return (
    <Sheet title={t('unwritten.title')} onClose={onClose}>
      {items.length === 0 ? (
        <Empty icon="check">{t('unwritten.none')}</Empty>
      ) : (
        <>
          <p className="muted small">{t('unwritten.hint')}</p>
          <div className="idea-chips">
            {items.map((i) => (
              <button key={i.id} className="chip idea" onClick={() => setStartWith(name(i))}>
                <FoodTile item={i} label={name(i)} />
                <span>{name(i)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {startWith != null && <RecipeEditor startWith={startWith} onClose={() => setStartWith(null)} />}
    </Sheet>
  );
}
