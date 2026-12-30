import { explorePool, foodKey, fromPool, matchKeyOf, needsFood, normalizeName, sameNameInExplore, SHARED_PREFIX, takenFromPool, uuid, type ExploreGroup, type Found } from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { animated, haptic } from '../interact';
import { Plate } from '../plate';
import { useShared } from '../shared';
import { useFamily, useRun, useSettings, useToday, useUndo } from '../store';
import { Empty, Icon, Sheet } from '../ui';
import { RecipeEditor } from './RecipeEditor';
import { RecipeSheet } from './RecipeSheet';
import { MySharedSheet, ShareHint, useShareable } from './ShareSheet';

const GROUPS: ExploreGroup[] = ['now', 'near', 'more'];
const TAGS = ['quick', 'veg', 'meat', 'seafood', 'spicy', 'soup', 'staple'] as const;
const HOME_CHIPS = 12;

/** The dishes to explore, what is at home first, and which of them the family has already. */
export function useExplore() {
  const s = useFamily();
  const today = useToday();
  const { avoid, assumeStaples, assumeAromatics, nicknames, aliases } = useSettings();
  const { published } = useShared();
  const found = useMemo(
    () => explorePool(s.inventory, { avoid }, { today, assumeStaples, assumeAromatics }, published),
    [published, s.inventory, avoid, today, assumeStaples, assumeAromatics, nicknames, aliases],
  );
  const taken = useMemo(() => takenFromPool(s.recipes, published), [s.recipes, published]);
  return { found, taken };
}

export function ExploreSheet({ startSearch = '', food: startFood, onClose }: { startSearch?: string; /** show dishes with this only */ food?: { key: string; name: string }; onClose(): void }) {
  const s = useFamily();
  const run = useRun();
  const undo = useUndo();
  const { t, lang, name, title, list } = useI18n();
  const { found, taken } = useExplore();
  const [q, setQ] = useState(startSearch);
  const [food, setFood] = useState(startFood ?? null);
  const [tag, setTag] = useState<(typeof TAGS)[number] | null>(null);
  /** a dish of the pool, or the family's copy of one */
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const { mine: offered, published } = useShared();
  const ready = useShareable();
  /** new to Explore; only suggested to those who never offered anything */
  const news = offered?.length ? 0 : ready.filter((x) => !sameNameInExplore(x.recipe.title, published)).length;
  const [showMine, setShowMine] = useState(false);
  const returned = offered?.filter((x) => x.status === 'returned').length ?? 0;

  // the food at home that the dishes here use, what has to go first in front
  const atHome = useMemo(() => {
    const m = new Map<string, { key: string; name: string; dishes: number; soon: boolean }>();
    if (startFood) m.set(startFood.key, { ...startFood, dishes: 999, soon: true });
    for (const f of found) {
      for (const l of f.uses) {
        if (l.ing.optional) continue;
        const it = l.items[0];
        const key = matchKeyOf(it.name, it.ingredient_key);
        const cur = m.get(key) ?? { key, name: name(it), dishes: 0, soon: false };
        cur.dishes++;
        cur.soon ||= f.match.expiring.includes(it);
        m.set(key, cur);
      }
    }
    return [...m.values()].sort((a, b) => Number(b.soon) - Number(a.soon) || b.dishes - a.dishes).slice(0, HOME_CHIPS);
  }, [found, name, startFood]);

  const needle = normalizeName(q);
  const shown = found.filter(
    ({ match: m }) =>
      (!food || needsFood(m, food.key)) &&
      (!tag || m.recipe.tags.includes(tag)) &&
      (!needle ||
        normalizeName(m.recipe.title).includes(needle) ||
        normalizeName(m.recipe.title_en ?? '').includes(needle) ||
        m.lines.some((l) => foodKey(l.ing.name, l.ing.key) === foodKey(needle) || normalizeName(name(l.ing)).includes(needle))),
  );

  async function add(f: Found): Promise<string | null> {
    const id = uuid();
    haptic('tick');
    if (!(await run({ t: 'recipe.save', recipe: fromPool(f.match.recipe, lang, id) }))) return null;
    undo(t('explore.added', { title: title(f.match.recipe) }), [{ t: 'recipe.delete', id }]);
    return id;
  }

  const row = (f: Found) => {
    const r = f.match.recipe;
    const mine = taken.get(r.id);
    const uses = [...new Set(f.uses.map((l) => name(l.items[0])))];
    return (
      <li key={r.id} className="item explore-row">
        <button className="item-main with-plate" onClick={() => setOpenId(mine?.id ?? r.id)}>
          <Plate recipe={r} size={48} />
          <span className="meal-text">
            <span className="item-name">{title(r)}</span>
            <span className="item-sub muted small">
              {[r.id.startsWith(SHARED_PREFIX) && t('explore.shared'), r.minutes != null && t('cook.minutes', { n: r.minutes }), uses.length > 0 && t('explore.uses', { names: list(uses.slice(0, 3)) })].filter(Boolean).join(' · ')}
              {f.group === 'near' && (
                <>
                  {' · '}
                  <span className="lacks">{t('explore.lacks', { names: list(f.match.missing.map((l) => name(l.ing))) })}</span>
                </>
              )}
            </span>
          </span>
        </button>
        {mine ? (
          <span className="explore-mine">
            <Icon name="check" size={14} /> {t('explore.mine')}
          </span>
        ) : (
          <button className="explore-add" aria-label={t('explore.addName', { name: title(r) })} onClick={() => void add(f)}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </li>
    );
  };

  const inPool = found.find((f) => f.match.recipe.id === openId);
  const own = s.recipes.find((r) => r.id === openId);
  return (
    <Sheet title={t('explore.title')} onClose={onClose}>
      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('explore.search')} type="search" enterKeyHint="search" />
      </div>
      {news > 0 && !needle && !startFood && (
        <ShareHint what="explore" text={t('share.hintExplore', { n: news })} action={t('share.hintPick')} onGo={() => setShowMine(true)} />
      )}
      {atHome.length > 0 && (
        <div className="explore-chips" role="group" aria-label={t('explore.home')}>
          <span className="small muted">{t('explore.home')}</span>
          {atHome.map((h) => {
            const on = food?.key === h.key;
            return (
              <button key={h.key} className={`chip day${on ? ' on' : ''}`} aria-pressed={on} onClick={() => animated(() => setFood(on ? null : h))}>
                {h.soon && !(startFood?.key === h.key) && <Icon name="clock" size={12} />}
                {h.name}
              </button>
            );
          })}
        </div>
      )}
      <div className="explore-chips" role="group" aria-label={t('explore.kind')}>
        {TAGS.map((x) => (
          <button key={x} className={`chip day${tag === x ? ' on' : ''}`} aria-pressed={tag === x} onClick={() => animated(() => setTag(tag === x ? null : x))}>
            {t(`tag.${x}`)}
          </button>
        ))}
      </div>

      {shown.length === 0 && <Empty icon="search">{t('explore.none')}</Empty>}
      {GROUPS.map((g) => {
        const rows = shown.filter((f) => f.group === g);
        return (
          rows.length > 0 && (
            <section key={g} aria-label={t(`explore.${g}`)}>
              <h4 className="section-title">
                {t(`explore.${g}`)} {rows.length}
              </h4>
              <ul className="list">{rows.map(row)}</ul>
            </section>
          )
        );
      })}
      <button className="btn ghost wide" onClick={() => setWriting(true)}>
        <Icon name="edit" size={16} /> {t('explore.write')}
      </button>
      {offered && (
        <button className="btn ghost wide" onClick={() => setShowMine(true)}>
          <Icon name="share" size={16} /> {t(returned ? 'share.mineReturned' : offered.length ? 'share.mineN' : 'share.entry', { n: returned || offered.length })}
        </button>
      )}
      {showMine && <MySharedSheet recipes={s.recipes} onClose={() => setShowMine(false)} />}

      {own ? (
        <RecipeSheet key={own.id} recipe={own} onClose={() => setOpenId(null)} />
      ) : (
        inPool && (
          <RecipeSheet
            key={inPool.match.recipe.id}
            recipe={inPool.match.recipe}
            onAdd={() => void add(inPool).then((id) => id && setOpenId(id))}
            onClose={() => setOpenId(null)}
          />
        )
      )}
      {writing && <RecipeEditor startWith={food?.name} onClose={() => setWriting(false)} onSaved={onClose} />}
    </Sheet>
  );
}
