import {
  categoryOfItem,
  courseOf,
  dayLabel,
  dishKinds,
  dishNutrients,
  expiryState,
  isMakesTag,
  isPlainStaple,
  lacks,
  lastCooked,
  foodKey,
  normalizeName,
  POT_DISHES,
  rankRecipes,
  roundNutrient,
  visibleRecipes,
  withoutRecipe,
  type LineMatch,
  type RecipeMatch,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday } from '../store';
import { animated, vt } from '../interact';
import { Plate } from '../plate';
import { Icon, Segmented } from '../ui';
import { BorrowSheet, type Others } from './BorrowSheet';
import { RecipeEditor } from './RecipeEditor';
import { DishPicker } from './DishPicker';
import { ExploreSheet, useExplore } from './ExploreSheet';
import { ANY_DISH, KindFilter, passes } from './KindFilter';
import { PotSheet } from './PotSheet';
import { RecipeSheet } from './RecipeSheet';
import { UnwrittenSheet } from './UnwrittenSheet';

/** 'seasoning': all the food is there; 'food': one or two things short, food among them */
type Filter = 'can' | 'seasoning' | 'food' | 'all';
const inFilter = (m: RecipeMatch, f: Filter) =>
  f === 'all' || (f === 'can' ? m.canMake : lacks(m) === f && (f === 'seasoning' || m.missing.length <= 2));

export function CookPage({ goPantry, others }: { goPantry(): void; /** when the user is in more families than this one */ others?: Others }) {
  const s = useFamily();
  const run = useRun();
  const settings = useSettings();
  const { t, lang, name, title, list } = useI18n();
  const today = useToday();
  const last = useMemo(() => lastCooked(s.cooked), [s.cooked]);
  const nextPlanned = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of s.plans) {
      if (p.done || p.day < today) continue;
      const cur = m.get(p.recipe_id);
      if (!cur || p.day < cur) m.set(p.recipe_id, p.day);
    }
    return m;
  }, [s.plans, today]);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pot, setPot] = useState(false);
  const [writing, setWriting] = useState(false);
  const [borrowing, setBorrowing] = useState(false);
  /** open, with what was searched for */
  const [exploring, setExploring] = useState<string | null>(null);
  const pool = useExplore();
  const fresh = pool.found.filter((f) => !pool.taken.has(f.match.recipe.id));
  const freshNow = fresh.filter((f) => f.group === 'now').length;
  const unwritten = useMemo(() => withoutRecipe(s.inventory, s.recipes), [s.inventory, s.recipes]);

  const { hideBuiltin, hiddenRecipes, avoid } = settings;
  const recipes = useMemo(() => visibleRecipes(s.recipes, { hideBuiltin, hiddenRecipes, avoid }), [s.recipes, hideBuiltin, hiddenRecipes, avoid]);
  const [only, setOnly] = useState(ANY_DISH);
  const kind = only.kind || only.course;
  const everything = useMemo(
    () => rankRecipes(recipes, s.inventory, { today, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics }),
    [recipes, s.inventory, today, settings.assumeStaples, settings.assumeAromatics, settings.nicknames, settings.aliases],
  );
  const ranked = useMemo(() => everything.filter((m) => passes(m.recipe, only, settings)), [everything, only, settings]);
  const can = ranked.filter((m) => m.canMake).length;
  const noSeasoning = ranked.filter((m) => inFilter(m, 'seasoning')).length;
  const noFood = ranked.filter((m) => inFilter(m, 'food')).length;
  /** the nearest thing to a dish that is ready */
  const next: Filter = noSeasoning > 0 ? 'seasoning' : noFood > 0 ? 'food' : 'all';
  const [filter, setFilter] = useState<Filter | null>(null);
  const active: Filter = filter ?? (can > 0 ? 'can' : next);

  const expiring = useMemo(
    () => s.inventory.filter((i) => i.quantity > 0 && categoryOfItem(i) !== 'home' && ['expired', 'today', 'soon'].includes(expiryState(i, today, 2).state)),
    [s.inventory, today],
  );

  const needle = normalizeName(q);
  const matches = (m: (typeof ranked)[number], n: string) =>
    normalizeName(m.recipe.title).includes(n) ||
    normalizeName(m.recipe.title_en ?? '').includes(n) ||
    m.lines.some((l) => foodKey(l.ing.name, l.ing.key) === foodKey(n) || normalizeName(l.ing.name).includes(n) || normalizeName(name(l.ing)).includes(n));
  const shown = ranked.filter((m) => {
    if (!inFilter(m, active)) return false;
    return !needle || matches(m, needle);
  });

  const potAsked = !!needle && POT_DISHES.some((r) => [r.title, r.title_en ?? ''].some((x) => normalizeName(x).includes(needle)));

  const open = openId ? everything.find((m) => m.recipe.id === openId) : undefined;

  // "pick one for me": what you can make (or nearly), anything cooked in the last two days last
  const pickPool = useMemo(() => {
    // nobody needs a draw to end up with plain rice
    const dishes = ranked.filter((m) => !isPlainStaple(m.recipe));
    const can = dishes.filter((m) => m.canMake);
    const base = can.length >= 2 ? can : dishes.filter((m) => m.canMake || m.missing.length <= 2);
    const recent = (id: string) => {
      const at = last.get(id);
      return !!at && Date.now() - Date.parse(at) < 2 * 86_400_000;
    };
    return [...base.filter((m) => !recent(m.recipe.id)), ...base.filter((m) => recent(m.recipe.id))];
  }, [ranked, last]);

  return (
    <div className="page">
      {expiring.length > 0 && everything.length > 0 && (
        <div className="banner warn use-soon">
          <Icon name="clock" size={18} />
          <div>
            <span>{t('cook.useSoonLead')}</span>
            <span className="use-soon-chips">
              {uniqueNames(expiring.map((i) => name(i))).map((n) => (
                <button
                  key={n}
                  className={`chip soon-pick${q === n ? ' on' : ''}`}
                  aria-pressed={q === n}
                  onClick={() =>
                    animated(() => {
                      setQ(q === n ? '' : n);
                      setFilter(q === n ? null : 'all');
                    })
                  }
                >
                  {n}
                </button>
              ))}
            </span>
            <span className="use-soon-hint">{t('cook.useSoonHint')}</span>
          </div>
        </div>
      )}

      {everything.length > 0 && (
        <>
          <div className="search">
            <Icon name="search" size={18} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cook.search')} type="text" enterKeyHint="search" />
            {q && (
              <button className="icon-btn subtle search-clear" aria-label={t('common.clear')} onClick={() => animated(() => setQ(''))}>
                <Icon name="x" size={16} />
              </button>
            )}
          </div>

          <Segmented<Filter>
            tabs
            value={active}
            onChange={(v) => animated(() => setFilter(v))}
            options={[
              { value: 'can', label: t('cook.filter.can'), count: can },
              { value: 'seasoning', label: t('cook.filter.seasoning'), count: noSeasoning },
              { value: 'food', label: t('cook.filter.food'), count: noFood },
              { value: 'all', label: t('cook.filter.all'), count: ranked.length },
            ]}
          />
          <KindFilter value={only} onChange={setOnly} />
        </>
      )}

      {!needle && fresh.length > 0 && (
        <button className="pick-me explore-entry" onClick={() => setExploring('')}>
          <Icon name="sparkle" size={20} />
          <span>
            {t('explore.entry')}
            <small>{freshNow > 0 ? t('explore.entryCan', { n: freshNow }) : t('explore.entryAll', { n: fresh.length })}</small>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}

      {shown.length === 0 ? (
        <CookEmpty
          ownOnly={!!hideBuiltin && everything.length === 0}
          noKind={!!kind && ranked.length === 0 ? list([only.course && t(`course.${only.course}`), only.kind && t(`kind.${only.kind}`)].filter((x) => !!x) as string[]) : null}
          onAnyKind={() => animated(() => setOnly(ANY_DISH))}
          needle={q.trim()}
          active={active}
          next={next}
          nextCount={next === 'seasoning' ? noSeasoning : noFood}
          inAll={needle ? ranked.filter((m) => matches(m, needle)).length : ranked.length}
          onShowBuiltin={() => animated(() => void run({ t: 'family.update', settings: { hideBuiltin: false } }))}
          onAdd={() => setEditing(true)}
          onExplore={() => setExploring(q.trim())}
          onClear={() => animated(() => setQ(''))}
          onFilter={(f) => animated(() => setFilter(f))}
          goPantry={goPantry}
        />
      ) : (
        <ul className="cards">
          {shown.map((m, i) => (
            <li key={m.recipe.id} style={vt('dish', m.recipe.id)}>
              <RecipeCard
                m={m}
                featured={i === 0 && active === 'can' && !needle}
                onOpen={() => setOpenId(m.recipe.id)}
                title={title(m.recipe)}
                lastCooked={last.get(m.recipe.id)}
                showReady={active !== 'can'}
                planned={nextPlanned.has(m.recipe.id) ? dayLabel(lang, nextPlanned.get(m.recipe.id)!, today) : undefined}
              />
            </li>
          ))}
        </ul>
      )}

      {everything.length > 0 && (
        <button className="btn ghost wide" onClick={() => setEditing(true)}>
          <Icon name="plus" size={18} /> {t('cook.addRecipe')}
        </button>
      )}

      {/* handy now and then: after the dishes, not in front of them */}
      <div className="cook-more">
        {others && !needle && (
          <button onClick={() => setBorrowing(true)}>
            <Icon name="users" size={18} />
            <span>{t('borrow.button')}</span>
            <Icon name="chevron" size={16} />
          </button>
        )}
        {pickPool.length >= 2 && !needle && shown.length > 0 && (
          <button onClick={() => setPicking(true)}>
            <Icon name="shuffle" size={18} />
            <span>{t('pick.button')}</span>
            <Icon name="chevron" size={16} />
          </button>
        )}
        {(!needle || potAsked) && !kind && everything.length > 0 && s.inventory.some((i) => i.quantity > 0) && (
          <button onClick={() => setPot(true)}>
            <Icon name="pot" size={18} />
            <span>{t('pot.button')}</span>
            <Icon name="chevron" size={16} />
          </button>
        )}
        {!needle && !kind && unwritten.length > 0 && (
          <button onClick={() => setWriting(true)}>
            <Icon name="edit" size={18} />
            <span>{t('unwritten.button', { n: unwritten.length })}</span>
            <Icon name="chevron" size={16} />
          </button>
        )}
      </div>

      {open && <RecipeSheet key={open.recipe.id} recipe={open.recipe} onClose={() => setOpenId(null)} />}
      {editing && <RecipeEditor onClose={() => setEditing(false)} onSaved={(id) => setOpenId(id)} />}
      {writing && <UnwrittenSheet items={unwritten} onClose={() => setWriting(false)} />}
      {exploring != null && <ExploreSheet startSearch={exploring} onClose={() => setExploring(null)} />}
      {borrowing && others && <BorrowSheet others={others} onClose={() => setBorrowing(false)} />}
      {pot && <PotSheet onClose={() => setPot(false)} />}
      {picking && (
        <DishPicker
          heading={t('pick.heading')}
          pool={pickPool}
          chooseLabel={t('pick.take')}
          onClose={() => setPicking(false)}
          onChoose={(m) => {
            setPicking(false);
            setOpenId(m.recipe.id);
          }}
        />
      )}
    </div>
  );
}

function lineClass(l: LineMatch): string {
  if (l.state === 'ok') return l.uncertain ? 'have uncertain' : 'have';
  if (l.state === 'short') return 'short';
  if (l.state === 'missing') return 'missing';
  return 'faint';
}

function RecipeCard({
  m,
  onOpen,
  title,
  lastCooked,
  planned,
  showReady,
  featured,
}: {
  m: RecipeMatch;
  onOpen(): void;
  title: string;
  lastCooked?: string;
  planned?: string;
  /** off in the "ready" list, where every card would say so */
  showReady: boolean;
  /** the first dish of the "ready" list, shown larger with the reason it comes first */
  featured?: boolean;
}) {
  const { t, name, ago, list } = useI18n();
  const settings = useSettings();
  const kinds = dishKinds(m.recipe, settings);
  const eaten = settings.health ? dishNutrients(m.recipe, settings.nutrients) : null;
  const kcal =
    eaten?.known &&
    t(eaten.noAmount.length + eaten.noData.length ? 'health.cardLeast' : 'health.card', {
      n: roundNutrient('kcal', eaten.total.kcal / (m.recipe.servings || 1)),
    });
  const soon = new Set(m.expiring.map((i) => i.id));
  const usesSoon = (l: LineMatch) => l.state === 'ok' && l.items.some((it) => soon.has(it.id));
  // show the "real" ingredients and whatever is missing; staples stay in the detail view
  const main = m.lines.filter((l) => m.missing.includes(l) || (l.def?.staple !== 'seasoning' && l.state !== 'assumed'));
  const soonUsed = main.filter(usesSoon);
  return (
    <button className={`card recipe${featured ? ' featured' : ''}`} onClick={onOpen}>
      <div className="recipe-body">
        {featured && (
          <span className="eyebrow">
            {t('cook.pick')} · {soonUsed.length ? t('cook.pick.useSoon', { names: list(soonUsed.map((l) => name(l.ing))) }) : t('cook.pick.ready')}
          </span>
        )}
        <h3>
          {title}
          {m.recipe.family_id && <span className="badge soft">{t('cook.mine')}</span>}
        </h3>
        <div className="meta">
          {m.recipe.minutes != null && (
            <span>
              <Icon name="clock" size={13} /> {t('cook.minutes', { n: m.recipe.minutes })}
            </span>
          )}
          {kcal && <span>{kcal}</span>}
          {planned && (
            <span className="pill tiny plan">
              <Icon name="calendar" size={12} /> {t('cook.planned', { day: planned })}
            </span>
          )}
          {lastCooked && <span>{t('cook.lastCooked', { when: ago(lastCooked) })}</span>}
          {[
            t(`course.${courseOf(m.recipe)}`),
            ...(kinds.includes('main') ? [t('kind.main')] : []),
            ...m.recipe.tags.filter((tag) => !isMakesTag(tag) && !['staple', 'meat', 'veg'].includes(tag)).filter((tag) => tag !== 'home' || kinds.includes('home')).map((tag) => t(`tag.${tag}` as 'tag.quick')),
          ]
            .slice(0, 2)
            .map((label) => (
              <span key={label} className="tag">
                {label}
              </span>
            ))}
        </div>
        <p className="ings">
          {main.map((l, i) => (
            <span key={i} className={`ing ${lineClass(l)}${usesSoon(l) ? ' soon' : ''}`} title={usesSoon(l) ? t('cook.useSoon') : undefined}>
              {usesSoon(l) && <Icon name="clock" size={11} />}
              {name(l.ing)}
            </span>
          ))}
        </p>
      </div>
      <div className="recipe-side">
        <Plate recipe={m.recipe} size={featured ? 96 : 58} />
        {m.canMake ? (
          showReady && <span className="recipe-status ok">{t('cook.ready')}</span>
        ) : (
          <span className={`recipe-status ${m.missing.length <= 2 ? 'warn' : 'bad'}`}>{t('cook.missingN', { n: m.missing.length })}</span>
        )}
      </div>
    </button>
  );
}

function uniqueNames(names: string[]): string[] {
  return [...new Set(names)].slice(0, 6);
}

/** An empty list says why it is empty and offers the one step that fills it. */
function CookEmpty({
  ownOnly,
  noKind,
  onAnyKind,
  needle,
  active,
  next,
  nextCount,
  inAll,
  onShowBuiltin,
  onAdd,
  onExplore,
  onClear,
  onFilter,
  goPantry,
}: {
  ownOnly: boolean;
  /** the chosen kind of dish, when there is none of it at all */
  noKind: string | null;
  onAnyKind(): void;
  needle: string;
  active: Filter;
  /** where to look when nothing is ready, and how many dishes are there */
  next: Filter;
  nextCount: number;
  /** how many dishes the search finds across all of them */
  inAll: number;
  onShowBuiltin(): void;
  onAdd(): void;
  onExplore(): void;
  onClear(): void;
  onFilter(f: Filter): void;
  goPantry(): void;
}) {
  const { t } = useI18n();
  let text: string;
  let actions: Array<{ label: string; run(): void; primary?: boolean }>;
  if (ownOnly) {
    text = t('cook.empty.ownOnly');
    actions = [
      { label: t('cook.addRecipe'), run: onAdd, primary: true },
      { label: t('cook.empty.showBuiltin'), run: onShowBuiltin },
    ];
  } else if (noKind) {
    text = t('kind.empty', { kind: noKind });
    actions = [{ label: t('cook.empty.seeAll'), run: onAnyKind, primary: true }];
  } else if (needle) {
    text = t('cook.empty.search', { q: needle });
    actions = [
      ...(active !== 'all' && inAll > 0 ? [{ label: t('cook.empty.searchAll', { n: inAll }), run: () => onFilter('all'), primary: true }] : []),
      { label: t('explore.find'), run: onExplore, primary: inAll === 0 || active === 'all' },
      { label: t('cook.empty.clear'), run: onClear },
    ];
  } else if (active === 'can') {
    text = t('cook.empty.can');
    actions = [
      ...(next === 'seasoning' || next === 'food'
        ? [{ label: t(`cook.empty.see.${next}`, { n: nextCount }), run: () => onFilter(next), primary: true }]
        : []),
      { label: t('cook.empty.pantry'), run: goPantry },
    ];
  } else if (active === 'seasoning' || active === 'food') {
    text = t(`cook.empty.${active}`);
    actions = [
      { label: t('cook.empty.seeAll'), run: () => onFilter('all'), primary: true },
      { label: t('cook.empty.pantry'), run: goPantry },
    ];
  } else {
    text = t('cook.empty.none');
    actions = [{ label: t('cook.addRecipe'), run: onAdd, primary: true }];
  }
  return (
    <div className="empty cook-empty">
      <Icon name={needle ? 'search' : 'pot'} size={36} />
      <p>{text}</p>
      <div className="row gap center">
        {actions.map((a) => (
          <button key={a.label} className={`btn ${a.primary ? 'primary' : 'ghost'}`} onClick={a.run}>
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}
