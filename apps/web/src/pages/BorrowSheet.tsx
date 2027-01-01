import { familyLabel, fromFamily, normalizeName, recipesOf, report, takenFromFamily, usesAvoided, uuid, type Family, type Recipe } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { Plate } from '../plate';
import { useFamily, useRun, useSettings, useUndo } from '../store';
import { Empty, Icon, Sheet } from '../ui';
import { RecipeSheet } from './RecipeSheet';

/** the other families of whoever is signed in */
export interface Others {
  sb: SupabaseClient;
  families: Family[];
}

/** The recipes of the user's other families, to copy into the one that is open. */
export function BorrowSheet({ others, onClose }: { others: Others; onClose(): void }) {
  const s = useFamily();
  const { avoid } = useSettings();
  const run = useRun();
  const undo = useUndo();
  const { t, name, title, list } = useI18n();
  const [theirs, setTheirs] = useState<Recipe[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  /** one of theirs, or our copy of it */
  const [openId, setOpenId] = useState<string | null>(null);

  const { sb } = others;
  const ids = others.families.map((f) => f.id).join();
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setTheirs(await recipesOf(sb, ids.split(',')));
    } catch (e) {
      report('borrow.load', e);
      setFailed(true);
    }
  }, [sb, ids]);
  useEffect(() => void load(), [load]);

  const taken = useMemo(() => takenFromFamily(theirs ?? [], s.recipes), [theirs, s.recipes]);
  const needle = normalizeName(q);
  const shown = (theirs ?? []).filter((r) => !needle || normalizeName(r.title).includes(needle) || r.ingredients.some((i) => normalizeName(name(i)).includes(needle)));

  async function add(r: Recipe): Promise<string | null> {
    const id = uuid();
    haptic('tick');
    if (!(await run({ t: 'recipe.save', recipe: fromFamily(r, id) }))) return null;
    undo(t('explore.added', { title: r.title }), [{ t: 'recipe.delete', id }]);
    return id;
  }

  const row = (r: Recipe) => {
    const mine = taken.get(r.id);
    const about = [r.minutes != null && t('cook.minutes', { n: r.minutes }), list(r.ingredients.slice(0, 4).map((i) => name(i)))].filter(Boolean).join(' · ');
    return (
      <li key={r.id} className="item explore-row">
        <button className="item-main with-plate" onClick={() => setOpenId(mine?.id ?? r.id)}>
          <Plate recipe={r} size={48} />
          <span className="meal-text">
            <span className="item-name">{title(r)}</span>
            <span className="item-sub muted small">
              {about}
              {usesAvoided(r, avoid) && <span className="lacks"> · {t('borrow.avoided')}</span>}
            </span>
          </span>
        </button>
        {mine ? (
          <span className="explore-mine">
            <Icon name="check" size={14} /> {t('explore.mine')}
          </span>
        ) : (
          <button className="explore-add" aria-label={t('explore.addName', { name: title(r) })} onClick={() => void add(r)}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </li>
    );
  };

  const own = s.recipes.find((r) => r.id === openId);
  const other = theirs?.find((r) => r.id === openId);
  return (
    <Sheet title={t('borrow.title')} onClose={onClose}>
      {s.family && <p className="muted small">{t('borrow.hint', { name: familyLabel(s.family, s.userId) })}</p>}
      {failed ? (
        <>
          <Empty icon="search">{t('borrow.failed')}</Empty>
          <button className="btn ghost wide" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </>
      ) : !theirs ? (
        <p className="muted">{t('common.loading')}</p>
      ) : theirs.length === 0 ? (
        <Empty icon="pot">{t('borrow.none')}</Empty>
      ) : (
        <>
          <div className="search">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('explore.search')} type="search" enterKeyHint="search" />
          </div>
          {shown.length === 0 && <Empty icon="search">{t('explore.none')}</Empty>}
          {others.families.map((f) => {
            const rows = shown.filter((r) => r.family_id === f.id);
            const label = familyLabel(f, s.userId);
            return (
              rows.length > 0 && (
                <section key={f.id} aria-label={label}>
                  <h4 className="section-title">
                    {label} {rows.length}
                  </h4>
                  <ul className="list">{rows.map(row)}</ul>
                </section>
              )
            );
          })}
        </>
      )}

      {own ? (
        <RecipeSheet key={own.id} recipe={own} onClose={() => setOpenId(null)} />
      ) : (
        other && <RecipeSheet key={other.id} recipe={other} onAdd={() => void add(other).then((id) => id && setOpenId(id))} onClose={() => setOpenId(null)} />
      )}
    </Sheet>
  );
}
