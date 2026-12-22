import {
  BUILTIN_RECIPES,
  expiryState,
  normalizeName,
  rankRecipes,
  type LineMatch,
  type RecipeMatch,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useSettings, useToday } from '../store';
import { Empty, Icon, Segmented } from '../ui';
import { RecipeEditor } from './RecipeEditor';
import { RecipeSheet } from './RecipeSheet';

type Filter = 'can' | 'almost' | 'all';

export function CookPage() {
  const s = useFamily();
  const settings = useSettings();
  const { t, name, title } = useI18n();
  const today = useToday();
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const recipes = useMemo(() => [...s.recipes, ...(settings.hideBuiltin ? [] : BUILTIN_RECIPES)], [s.recipes, settings.hideBuiltin]);
  const ranked = useMemo(
    () => rankRecipes(recipes, s.inventory, { today, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics }),
    [recipes, s.inventory, today, settings.assumeStaples, settings.assumeAromatics],
  );
  const can = ranked.filter((m) => m.canMake).length;
  const almost = ranked.filter((m) => !m.canMake && m.missing.length <= 2).length;
  const [filter, setFilter] = useState<Filter | null>(null);
  const active: Filter = filter ?? (can > 0 ? 'can' : almost > 0 ? 'almost' : 'all');

  const expiring = useMemo(
    () => s.inventory.filter((i) => i.quantity > 0 && ['expired', 'today', 'soon'].includes(expiryState(i, today, 2).state)),
    [s.inventory, today],
  );

  const needle = normalizeName(q);
  const shown = ranked.filter((m) => {
    if (active === 'can' && !m.canMake) return false;
    if (active === 'almost' && (m.canMake || m.missing.length > 2)) return false;
    if (!needle) return true;
    if (normalizeName(m.recipe.title).includes(needle) || normalizeName(m.recipe.title_en ?? '').includes(needle)) return true;
    return m.lines.some((l) => normalizeName(l.ing.name).includes(needle) || normalizeName(name(l.ing)).includes(needle));
  });

  const open = openId ? ranked.find((m) => m.recipe.id === openId) : undefined;

  return (
    <div className="page">
      <section className="hero">
        <h1>{t('cook.title')}</h1>
        <p className="muted">{t('cook.summary', { can, almost })}</p>
      </section>

      {expiring.length > 0 && (
        <div className="banner warn">
          <Icon name="clock" size={18} />
          <span>{t('cook.expiringBanner', { names: expiring.slice(0, 3).map((i) => name(i)).join('、') + (expiring.length > 3 ? '…' : '') })}</span>
        </div>
      )}

      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('cook.search')} type="search" enterKeyHint="search" />
      </div>

      <Segmented<Filter>
        value={active}
        onChange={setFilter}
        options={[
          { value: 'can', label: `${t('cook.filter.can')} ${can}` },
          { value: 'almost', label: `${t('cook.filter.almost')} ${almost}` },
          { value: 'all', label: `${t('cook.filter.all')} ${ranked.length}` },
        ]}
      />

      {shown.length === 0 ? (
        <Empty icon="pot">{t('cook.empty')}</Empty>
      ) : (
        <ul className="cards">
          {shown.map((m) => (
            <li key={m.recipe.id}>
              <RecipeCard m={m} onOpen={() => setOpenId(m.recipe.id)} title={title(m.recipe)} />
            </li>
          ))}
        </ul>
      )}

      <button className="btn ghost wide" onClick={() => setEditing(true)}>
        <Icon name="plus" size={18} /> {t('cook.addRecipe')}
      </button>

      {open && <RecipeSheet recipe={open.recipe} onClose={() => setOpenId(null)} />}
      {editing && <RecipeEditor onClose={() => setEditing(false)} onSaved={(id) => setOpenId(id)} />}
    </div>
  );
}

function chipClass(l: LineMatch): string {
  if (l.state === 'ok') return l.uncertain ? 'chip have uncertain' : 'chip have';
  if (l.state === 'short') return 'chip short';
  if (l.state === 'missing') return 'chip missing';
  return 'chip faint';
}

function RecipeCard({ m, onOpen, title }: { m: RecipeMatch; onOpen(): void; title: string }) {
  const { t, name } = useI18n();
  // show the "real" ingredients; staples stay in the detail view
  const main = m.lines.filter((l) => l.def?.staple !== 'seasoning' && l.state !== 'assumed');
  return (
    <button className={`card recipe ${m.canMake ? 'ready' : ''}`} onClick={onOpen}>
      <div className="row between">
        <h3>
          {title}
          {m.recipe.family_id && <span className="badge soft">{t('cook.mine')}</span>}
        </h3>
        {m.canMake ? (
          <span className="pill ok">
            <Icon name="check" size={14} /> {t('cook.ready')}
          </span>
        ) : (
          <span className={`pill ${m.missing.length <= 2 ? 'warn' : 'bad'}`}>{t('cook.missingN', { n: m.missing.length })}</span>
        )}
      </div>
      <div className="meta">
        {m.recipe.minutes != null && (
          <span>
            <Icon name="clock" size={14} /> {t('cook.minutes', { n: m.recipe.minutes })}
          </span>
        )}
        {m.expiring.length > 0 && <span className="pill tiny warn">{t('cook.useSoon')}</span>}
        {m.recipe.tags.slice(0, 2).map((tag) => (
          <span key={tag} className="tag">
            {t(`tag.${tag}` as 'tag.quick')}
          </span>
        ))}
      </div>
      <div className="chips">
        {main.map((l, i) => (
          <span key={i} className={chipClass(l)}>
            {name(l.ing)}
          </span>
        ))}
      </div>
    </button>
  );
}
