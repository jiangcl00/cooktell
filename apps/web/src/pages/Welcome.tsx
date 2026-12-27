import {
  applyMutation,
  emptyData,
  getIngredient,
  matchKeyOf,
  normalizeName,
  parseItemList,
  planIntake,
  rankRecipes,
  settingsOf,
  stepFor,
  uuid,
  visibleRecipes,
  foodAtHome,
  fromPool,
  POOL_PREFIX,
  POOL_RECIPES,
  usesAvoided,
  type FamilyState,
  type IntakeEntry,
  type Mutation,
  type Recipe,
  type RecipeMatch,
} from '@cooktell/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { safeStorage } from '../config';
import { useI18n } from '../i18n';
import { haptic } from '../interact';
import { Plate } from '../plate';
import { useFamily, useRun, useSettings, useToday } from '../store';
import { FoodTile } from '../tile';
import { Icon, useFeedback } from '../ui';
import { AddBar, SayHint } from './AddBar';
import { inviteLink } from './FamilyPage';

/*
 * The first minutes in a family. Whoever starts one answers four small questions, one a screen, and leaves with a
 * filled pantry and tonight's dish; whoever joins one is shown what is already there. Every answer is an ordinary
 * change to the family's data, so nothing here has to be finished.
 */

export type WelcomeKind = 'create' | 'join';

/** the family this device has just created or joined, until its welcome is over (survives closing the app halfway) */
const KEY = 'cooktell.welcome';

export function markWelcome(familyId: string, kind: WelcomeKind): void {
  safeStorage.setItem(KEY, JSON.stringify({ id: familyId, kind }));
}

export function pendingWelcome(): { id: string; kind: WelcomeKind } | null {
  try {
    const v = JSON.parse(safeStorage.getItem(KEY) ?? 'null');
    return typeof v?.id === 'string' && (v.kind === 'create' || v.kind === 'join') ? v : null;
  } catch {
    return null;
  }
}

/** Someone's own family with nothing in it yet, and no word of a welcome from any of their devices. */
export function neverStarted(s: FamilyState): boolean {
  const mine = s.members.some((m) => m.user_id === s.userId && m.role === 'owner');
  return mine && !settingsOf(s.family, s.userId).toured && ![s.inventory, s.recipes, s.shopping, s.plans, s.cooked].some((x) => x.length > 0);
}

export function clearWelcome(): void {
  safeStorage.removeItem(KEY);
}

/** what most kitchens have some of; the amounts are low guesses, asked about as soon as one is ticked */
const FOODS: Array<{ group: 'veg' | 'meat' | 'staple'; items: Array<[key: string, qty: number, unit: string]> }> = [
  {
    group: 'veg',
    items: [
      ['tomato', 2, 'pcs'],
      ['potato', 2, 'pcs'],
      ['bok_choy', 200, 'g'],
      ['cucumber', 1, 'pcs'],
      ['carrot', 1, 'pcs'],
      ['onion', 1, 'pcs'],
      ['green_pepper', 2, 'pcs'],
      ['broccoli', 1, 'pcs'],
      ['scallion', 2, 'stalk'],
      ['ginger', 1, 'piece'],
      ['garlic', 1, 'head'],
      ['napa_cabbage', 1, 'pcs'],
    ],
  },
  {
    group: 'meat',
    items: [
      ['egg', 4, 'pcs'],
      ['pork', 250, 'g'],
      ['minced_pork', 200, 'g'],
      ['beef', 250, 'g'],
      ['chicken_wing', 300, 'g'],
      ['chicken_breast', 250, 'g'],
      ['shrimp', 200, 'g'],
      ['fish', 300, 'g'],
    ],
  },
  {
    group: 'staple',
    items: [
      ['rice', 1, 'kg'],
      ['noodles', 300, 'g'],
      ['tofu', 1, 'box'],
      ['milk', 1, 'bottle'],
    ],
  },
];

const AVOID: Array<{ zh: string; en: string }> = [
  { zh: '香菜', en: 'cilantro' },
  { zh: '辣椒', en: 'chili' },
  { zh: '花生', en: 'peanut' },
  { zh: '海鲜', en: 'seafood' },
  { zh: '牛肉', en: 'beef' },
  { zh: '羊肉', en: 'lamb' },
  { zh: '猪肉', en: 'pork' },
  { zh: '牛奶', en: 'milk' },
];

type Step = 'food' | 'avoid' | 'tonight' | 'invite';
/** `skipped`: they asked to be left alone, so no tips on the pages either */
type Leave = (to: 'cook' | 'plan' | 'inventory', skipped?: boolean) => void;

/** What can be cooked from `inventory`, best first. */
function useRanked(extra: Mutation | null, avoid: string[], pool = true): RecipeMatch[] {
  const s = useFamily();
  const settings = useSettings();
  const today = useToday();
  const { hideBuiltin, hiddenRecipes, assumeStaples, assumeAromatics } = settings;
  const avoided = avoid.join('\n');
  return useMemo(() => {
    const stock = extra ? applyMutation({ ...emptyData(), inventory: s.inventory }, extra, { now: new Date().toISOString(), userId: null, familyId: '' }).inventory : s.inventory;
    const recipes = visibleRecipes(s.recipes, { hideBuiltin, hiddenRecipes, avoid: avoided ? avoided.split('\n') : [] });
    const more = pool ? POOL_RECIPES.filter((r) => !usesAvoided(r, avoided ? avoided.split('\n') : [])) : [];
    return rankRecipes([...recipes, ...more], stock, { today, assumeStaples, assumeAromatics });
  }, [extra, pool, s.inventory, s.recipes, hideBuiltin, hiddenRecipes, avoided, today, assumeStaples, assumeAromatics]);
}

export function Welcome({ kind, invite, onDone }: { kind: WelcomeKind; /** there is a real family to invite to */ invite: boolean; onDone: Leave }) {
  return kind === 'join' ? <Joined onDone={onDone} /> : <Start invite={invite} onDone={onDone} />;
}

function Frame({ at, of, onSkip, title, hint, children, foot }: { at?: number; of?: number; onSkip?(): void; title: string; hint: string; children: ReactNode; foot: ReactNode }) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true }); // a screen reader starts at the new question
  }, []);
  return (
    <div className="welcome">
      {of != null && at != null && (
        <header className="welcome-top">
          <div className="welcome-steps" role="img" aria-label={t('welcome.step', { n: at + 1, total: of })}>
            {Array.from({ length: of }, (_, i) => (
              <span key={i} className={i <= at ? 'on' : ''} />
            ))}
          </div>
          <button className="welcome-skip" onClick={onSkip}>
            {t('welcome.skip')}
          </button>
        </header>
      )}
      <main className="welcome-body">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <p className="muted welcome-hint">{hint}</p>
        {children}
      </main>
      <footer className="welcome-foot">{foot}</footer>
    </div>
  );
}

function Start({ invite, onDone }: { invite: boolean; onDone: Leave }) {
  const steps: Step[] = ['food', 'avoid', 'tonight', ...(invite ? (['invite'] as const) : [])];
  const [at, setAt] = useState(0);
  const [planned, setPlanned] = useState(false);
  const s = useFamily();
  const { t } = useI18n();
  const { toast } = useFeedback();

  const leave = (hasPlan: boolean, skipped = false) => onDone(hasPlan ? 'plan' : s.inventory.some((i) => i.quantity > 0) ? 'cook' : 'inventory', skipped);
  const next = (hasPlan = planned) => {
    haptic('tap');
    if (at + 1 >= steps.length) return leave(hasPlan);
    setAt(at + 1);
  };
  const frame = {
    at,
    of: steps.length,
    onSkip: () => {
      leave(planned, true);
      toast(t('welcome.skipped'));
    },
  };
  const step = steps[at];
  if (step === 'food') return <FoodStep key={step} frame={frame} next={() => next()} />;
  if (step === 'avoid') return <AvoidStep key={step} frame={frame} next={() => next()} />;
  if (step === 'tonight')
    return (
      <TonightStep
        key={step}
        frame={frame}
        last={at + 1 >= steps.length}
        next={(chosen) => {
          setPlanned(chosen);
          next(chosen);
        }}
      />
    );
  return <InviteStep key={step} frame={frame} next={() => next()} />;
}

type FrameProps = { at: number; of: number; onSkip(): void };

function FoodStep({ frame, next }: { frame: FrameProps; next(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const today = useToday();
  const run = useRun();
  const { t, lang, name, amount, title, list } = useI18n();
  /** what was ticked or typed, by food */
  const [picked, setPicked] = useState<ReadonlyMap<string, IntakeEntry>>(new Map());
  /** the one whose amount is being asked about */
  const [asking, setAsking] = useState<string | null>(null);
  const asked = asking ? picked.get(asking) : undefined;
  const other = useRef<HTMLElement>(null);
  const { toast } = useFeedback();

  const have = new Set(s.inventory.filter((i) => i.quantity > 0).map((i) => matchKeyOf(i.name, i.ingredient_key)));
  const offered = new Set(FOODS.flatMap((g) => g.items.map(([k]) => k)));
  const typed = [...picked].filter(([k]) => !offered.has(k));
  const intake = useMemo<Mutation | null>(() => (picked.size ? { t: 'intake', ops: planIntake([...picked.values()], s.inventory, today, uuid) } : null), [picked, s.inventory, today]);
  const can = useRanked(intake, settings.avoid).filter((m) => m.canMake);
  const some = picked.size > 0 || have.size > 0;

  function put(key: string, entry: IntakeEntry | null) {
    setPicked((cur) => {
      const map = new Map(cur);
      if (entry) map.set(key, entry);
      else map.delete(key);
      return map;
    });
    setAsking(entry ? key : null);
  }

  /** first tap: have it; a tap on another one: back to its amount; again: do not have it */
  function tap(key: string, entry: IntakeEntry, el: HTMLElement) {
    haptic('tick');
    if (picked.has(key) && asking !== key) setAsking(key);
    else put(key, picked.has(key) ? null : entry);
    // the amount opens at the bottom and must not cover what was tapped
    requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }));
  }

  async function addTyped(text: string): Promise<boolean> {
    const lines = parseItemList(text);
    if (!lines.length) return false;
    for (const p of lines) {
      const entry = { name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: p.location ?? null };
      const { quantity, unit } = planIntake([entry], [], today, uuid)[0].item; // without an amount: the usual one
      put(matchKeyOf(p.name, p.key), { ...entry, qty: quantity, unit });
    }
    // most of them are ticked further up, out of sight
    if (lines.length > 1) toast(t('welcome.food.heard', { names: list(lines.map((p) => name({ name: p.name, key: p.key }))) }));
    return true;
  }

  return (
    <Frame
      {...frame}
      title={t('welcome.food.title')}
      hint={t('welcome.food.hint')}
      foot={
        <>
          {asked && (
            <HowMuch
              key={asking}
              entry={asked}
              label={name({ name: asked.name, key: asked.key })}
              onChange={(qty) => put(asking!, qty > 0 ? { ...asked, qty } : null)}
            />
          )}
          <CanCook can={some ? can.map((m) => m.recipe) : []}>
            {!some ? (
              t('welcome.food.none')
            ) : can.length ? (
              <>
                <strong>{t('welcome.food.can', { n: can.length })}</strong>
                <small>{list(can.slice(0, 3).map((m) => title(m.recipe)))}</small>
              </>
            ) : (
              t('welcome.food.more')
            )}
          </CanCook>
          <button
            className={`btn wide ${some ? 'primary' : 'ghost'}`}
            onClick={() => {
              if (intake) void run(intake);
              next();
            }}
          >
            {some ? t('welcome.next') : t('welcome.food.later')}
          </button>
        </>
      }
    >
      <button
        className="btn soft say-open"
        onClick={() => {
          other.current?.scrollIntoView({ block: 'center' });
          other.current?.querySelector('input')?.focus({ preventScroll: true }); // right in the tap, or an iPhone keeps its keyboard down
        }}
      >
        <Icon name="mic" size={16} /> {t('say.open')}
      </button>
      {FOODS.map((g) => (
        <section key={g.group} className="welcome-group">
          <h2>{t(`welcome.food.${g.group}`)}</h2>
          <div className="food-grid">
            {g.items.map(([key, qty, unit]) => {
              const label = name({ name: getIngredient(key)![lang], key });
              const there = have.has(key);
              const pick = picked.get(key);
              const on = there || !!pick;
              return (
                <button
                  key={key}
                  className={`food-pick${on ? ' on' : ''}${pick && asking === key ? ' asking' : ''}`}
                  aria-pressed={on}
                  aria-label={label}
                  disabled={there}
                  onClick={(e) => tap(key, { name: getIngredient(key)![lang], key, qty, unit }, e.currentTarget)}
                >
                  <FoodTile item={{ name: label, ingredient_key: key }} label={label} />
                  <span className="food-pick-name">{label}</span>
                  <small>{there ? t('welcome.food.there') : pick ? amount(pick.qty, pick.unit) : ' '}</small>
                  {on && (
                    <span className="food-pick-tick">
                      <Icon name="check" size={12} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <section className="welcome-group" ref={other}>
        <h2>{t('welcome.food.other')}</h2>
        <SayHint />
        <AddBar placeholder={t('welcome.food.otherHint')} button={t('inv.add')} onSubmit={addTyped} />
        {typed.length > 0 && (
          <ul className="chips welcome-typed">
            {typed.map(([key, e]) => (
              <li key={key}>
                <button className="chip day on" onClick={() => put(key, null)} aria-label={`${t('common.delete')} ${e.name}`}>
                  {e.name} {e.qty != null && amount(e.qty, e.unit)} <Icon name="x" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Frame>
  );
}

/** 鸡蛋 − 4 个 +: the amount of what was just ticked, next to the thumb. Down to nothing takes the tick away. */
function HowMuch({ entry, label, onChange }: { entry: IntakeEntry; label: string; onChange(qty: number): void }) {
  const { t, amount } = useI18n();
  const [text, setText] = useState<string | null>(null); // null = not being typed in
  const unit = entry.unit ?? 'pcs';
  const qty = entry.qty ?? 0;
  const step = (d: number) => {
    haptic('tick');
    setText(null);
    onChange(Math.max(0, Math.round((qty + d) * 1000) / 1000));
  };
  return (
    <div className="how-much">
      <span className="how-much-name">{t('welcome.food.amount', { name: label })}</span>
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
              const n = parseFloat(e.target.value.replace(',', '.'));
              if (n > 0) onChange(n); // empty or 0 on the way to another number is not an answer yet
            }}
            onBlur={() => setText(null)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <span>{amount(null, unit)}</span>
        </label>
        <button aria-label="+" onClick={() => step(stepFor(unit))}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );
}

/** The line above the button: the first dishes' plates and what they add up to. */
function CanCook({ can, children }: { can: Recipe[]; children: ReactNode }) {
  return (
    <div className="can-cook" aria-live="polite">
      {can.length > 0 && (
        <span className="can-plates" aria-hidden="true">
          {can.slice(0, 3).map((r) => (
            <span key={r.id} className="can-plate">
              <Plate recipe={r} size={36} />
            </span>
          ))}
        </span>
      )}
      <span className="can-text">{children}</span>
    </div>
  );
}

function AvoidStep({ frame, next }: { frame: FrameProps; next(): void }) {
  const settings = useSettings();
  const run = useRun();
  const { t, lang } = useI18n();
  const [avoid, setAvoid] = useState<string[]>(settings.avoid);
  const [text, setText] = useState('');
  const same = (a: string, b: string) => normalizeName(a) === normalizeName(b);
  const usual = AVOID.map((a) => a[lang]);
  const others = avoid.filter((a) => !usual.some((u) => same(u, a)));
  const left = useRanked(null, avoid).length;

  const toggle = (n: string) => {
    haptic('tick');
    setAvoid((cur) => (cur.some((a) => same(a, n)) ? cur.filter((a) => !same(a, n)) : [...cur, n]));
  };
  const withTyped = () => {
    const names = text.split(/[,，、;；\s]+/).filter((n) => n && !avoid.some((a) => same(a, n)));
    return [...avoid, ...new Set(names)];
  };

  function done() {
    const want = withTyped();
    void run(
      ...want.filter((n) => !settings.avoid.some((a) => same(a, n))).map((name) => ({ t: 'avoid.set' as const, name, on: true })),
      ...settings.avoid.filter((n) => !want.some((a) => same(a, n))).map((name) => ({ t: 'avoid.set' as const, name, on: false })),
    );
    next();
  }

  return (
    <Frame
      {...frame}
      title={t('welcome.avoid.title')}
      hint={t('welcome.avoid.hint')}
      foot={
        <>
          <p className="can-cook">
            <span className="can-text">{t('welcome.avoid.left', { n: left })}</span>
          </p>
          <button className="btn primary wide" onClick={done}>
            {withTyped().length ? t('welcome.next') : t('welcome.avoid.nothing')}
          </button>
        </>
      }
    >
      <div className="avoid-picks">
        {[...usual, ...others].map((n) => {
          const on = avoid.some((a) => same(a, n));
          return (
            <button key={n} className={`avoid-pick${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(n)}>
              {n}
            </button>
          );
        })}
      </div>
      <form
        className="part-row welcome-form"
        onSubmit={(e) => {
          e.preventDefault();
          setAvoid(withTyped());
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('welcome.avoid.other')} maxLength={80} aria-label={t('welcome.avoid.other')} />
        <button className="btn" type="submit" disabled={!text.trim()}>
          {t('inv.add')}
        </button>
      </form>
      <p className="muted small">{t('welcome.avoid.allergy')}</p>
    </Frame>
  );
}

function TonightStep({ frame, last, next }: { frame: FrameProps; last: boolean; next(chosen: boolean): void }) {
  const settings = useSettings();
  const today = useToday();
  const run = useRun();
  const { t, lang, title, name, list } = useI18n();
  const ranked = useRanked(null, settings.avoid);
  // the same few while this is open, whatever else changes at home
  const [dishes] = useState(() => ranked.filter((m) => foodAtHome(m).length > 0).slice(0, 5));
  const [id, setId] = useState<string | null>(null);
  const can = dishes.some((m) => m.canMake);
  const chosen = dishes.find((m) => m.recipe.id === id);

  function done() {
    if (chosen) {
      const r = chosen.recipe;
      const own = r.id.startsWith(POOL_PREFIX) ? fromPool(r, lang, uuid()) : null; // a dish of the pool becomes the family's first
      void run(own && { t: 'recipe.save', recipe: own }, { t: 'plan.add', items: [{ id: uuid(), day: today, recipe_id: own?.id ?? r.id, servings: r.servings }] });
    }
    next(!!chosen);
  }

  return (
    <Frame
      {...frame}
      title={t('welcome.tonight.title')}
      hint={t(can ? 'welcome.tonight.hint' : 'welcome.tonight.hintNone')}
      foot={
        <button className={`btn wide ${chosen ? 'primary' : 'ghost'}`} onClick={done}>
          {chosen ? t('welcome.tonight.take') : t(last ? 'welcome.tonight.laterLast' : 'welcome.tonight.later')}
        </button>
      }
    >
      <ul className="tonight" role="radiogroup" aria-label={t('welcome.tonight.title')}>
        {dishes.map((m) => {
          const on = m.recipe.id === id;
          return (
            <li key={m.recipe.id}>
              <button
                className={`tonight-dish${on ? ' on' : ''}`}
                role="radio"
                aria-checked={on}
                onClick={() => {
                  haptic('tick');
                  setId(on ? null : m.recipe.id);
                }}
              >
                <Plate recipe={m.recipe} size={58} />
                <span className="grow">
                  <span className="tonight-name">{title(m.recipe)}</span>
                  <span className="tonight-meta">
                    {m.recipe.minutes != null && t('cook.minutes', { n: m.recipe.minutes })}
                    <span className={m.canMake ? 'ok' : 'warn'}>
                      {m.canMake ? t('cook.ready') : t('welcome.tonight.lacks', { names: list(m.missing.slice(0, 2).map((l) => name(l.ing))) })}
                    </span>
                  </span>
                </span>
                <span className="tonight-tick">{on && <Icon name="check" size={14} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Frame>
  );
}

function InviteStep({ frame, next }: { frame: FrameProps; next(): void }) {
  const s = useFamily();
  const { t } = useI18n();
  const { toast } = useFeedback();
  const [sent, setSent] = useState(false);
  const link = s.family ? inviteLink(s.family.invite_code) : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast(t('fam.copied'));
    } catch {
      window.prompt(t('fam.copyLink'), link);
    }
    setSent(true);
  }
  async function share() {
    try {
      await navigator.share({ title: 'Cooktell', text: t('fam.inviteText', { name: s.family?.name ?? '' }), url: link });
      setSent(true);
    } catch {
      /* cancelled */
    }
  }

  return (
    <Frame
      {...frame}
      title={t('welcome.invite.title')}
      hint={t('welcome.invite.hint')}
      foot={
        <button className={`btn wide ${sent ? 'primary' : 'ghost'}`} onClick={next}>
          {sent ? t('welcome.start') : t('welcome.invite.alone')}
        </button>
      }
    >
      <div className="welcome-invite">
        <span className="muted small">{t('setup.code')}</span>
        <div className="invite-code">{s.family?.invite_code}</div>
        <div className="row gap">
          {'share' in navigator && (
            <button className="btn primary grow" onClick={() => void share()}>
              <Icon name="share" size={16} /> {t('fam.share')}
            </button>
          )}
          <button className={`btn grow ${'share' in navigator ? 'ghost' : 'primary'}`} onClick={() => void copy()}>
            <Icon name="copy" size={16} /> {t('fam.copyLink')}
          </button>
        </div>
      </div>
      <Points of={['welcome.invite.a', 'welcome.invite.b', 'welcome.invite.c']} icons={['cart', 'box', 'calendar']} />
    </Frame>
  );
}

function Points({ of, icons }: { of: Array<'welcome.invite.a' | 'welcome.invite.b' | 'welcome.invite.c'>; icons: string[] }) {
  const { t } = useI18n();
  return (
    <ul className="welcome-points">
      {of.map((k, i) => (
        <li key={k}>
          <span className="point-icon">
            <Icon name={icons[i]} size={20} />
          </span>
          <span>{t(k)}</span>
        </li>
      ))}
    </ul>
  );
}

/** For someone who joins: what the family already has, and where it is. */
function Joined({ onDone }: { onDone: Leave }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, title, list } = useI18n();
  const can = useRanked(null, settings.avoid, false).filter((m) => m.canMake);
  const stock = s.inventory.filter((i) => i.quantity > 0).length;
  const buy = s.shopping.filter((i) => !i.checked).length;
  const family = s.family?.name ?? '';
  const others = s.members.filter((m) => m.user_id !== s.userId && m.display_name).map((m) => m.display_name);
  const rows = [
    { icon: 'box', n: stock, label: t('tab.inventory'), text: stock ? t('welcome.join.stock') : t('welcome.join.stockNone') },
    { icon: 'pot', n: stock ? can.length : 0, label: t('welcome.join.can'), text: stock && can.length ? list(can.slice(0, 3).map((m) => title(m.recipe))) : t('welcome.join.canNone') },
    { icon: 'cart', n: buy, label: t('welcome.join.buy'), text: t('welcome.join.buyText') },
  ];
  return (
    <Frame
      title={t('welcome.join.title')}
      hint={others.length ? t('welcome.join.with', { names: list(others), family }) : t('welcome.join.hint', { family })}
      foot={
        <button className="btn primary wide" onClick={() => onDone(stock ? 'cook' : 'inventory')}>
          {t('welcome.start')}
        </button>
      }
    >
      <ul className="joined">
        {rows.map((r) => (
          <li key={r.icon}>
            <span className="point-icon">
              <Icon name={r.icon} size={20} />
            </span>
            <span className="grow">
              <strong>{r.label}</strong>
              <span className="muted small">{r.text}</span>
            </span>
            <span className="joined-n">{r.n}</span>
          </li>
        ))}
      </ul>
      <p className="muted small">{t('welcome.join.sync')}</p>
    </Frame>
  );
}
