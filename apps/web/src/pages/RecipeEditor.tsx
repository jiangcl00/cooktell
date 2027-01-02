import { courseOf, COURSES, displayName, formatAmount, getIngredient, impliedUnit, isRecipeHeading, makesOf, parseItemLine, parseItemList, readNumber, splitRecipe, type ParsedLine, uuid, withCourse, withMakes, type Course, type Location, type Recipe, type RecipeIngredient, type RecipeInput, type Lang } from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useRun } from '../store';
import { Segmented, Sheet, Toggle, useDiscard, useFeedback } from '../ui';
import { UnitOptions } from './ItemSheet';

function toLine(i: RecipeIngredient, lang: Lang): string {
  const amt = i.qty == null || i.unit === 'some' ? '' : ' ' + formatAmount(i.qty, i.unit, lang);
  return `${lang === 'en' ? displayName(i, 'en') : i.name}${amt}${i.optional ? '?' : ''}`;
}

/** `before`: lines nobody touched, which stay as they were */
export function parseIngredients(text: string, before?: ReadonlyMap<string, RecipeIngredient>): RecipeIngredient[] {
  return text.split('\n').flatMap((l): RecipeIngredient[] => {
    const same = before?.get(l);
    if (same) return [same];
    if (isRecipeHeading(l)) return [];
    const p = parseItemLine(l);
    if (!p) return [];
    // 生抽2勺 老抽1勺 on one line
    const several = p.key ? [] : parseItemList(l);
    if (several.length > 1 && several.every((x) => x.key)) return several.map(toIngredient);
    return [toIngredient(p)];
  });
}

function toIngredient(p: ParsedLine): RecipeIngredient {
    const def = getIngredient(p.key);
    const unit = p.unit ?? (p.qty == null ? 'some' : impliedUnit(p.qty, def));
    return { key: p.key, name: p.name, qty: unit === 'some' ? null : p.qty, unit, ...(p.optional ? { optional: true } : {}) };
}

export function RecipeEditor({ recipe, startWith, startTitle, saveLabel, onSave, onClose, onSaved }: {
  recipe?: Recipe;
  /** first ingredient of a new recipe */
  startWith?: string;
  /** name of a new recipe, to be changed if need be */
  startTitle?: string;
  saveLabel?: string;
  /** where it goes instead of the family's recipes */
  onSave?(r: RecipeInput): Promise<boolean>;
  onClose(): void;
  onSaved?(id: string): void;
}) {
  const { t, name, amount, lang } = useI18n();
  const [lines] = useState(() => (recipe?.ingredients ?? []).map((i): [string, RecipeIngredient] => [toLine(i, lang), i]));
  const before = useMemo(() => new Map(lines), [lines]);
  const run = useRun();
  const { toast } = useFeedback();
  const [title, setTitle] = useState(recipe?.title ?? startTitle ?? '');
  const [servings, setServings] = useState(String(recipe?.servings ?? 2));
  const [minutes, setMinutes] = useState(recipe?.minutes != null ? String(recipe.minutes) : '');
  const [ings, setIngs] = useState(recipe ? lines.map(([l]) => l).join('\n') : startWith ? `${startWith}\n` : '');
  const [steps, setSteps] = useState(recipe ? recipe.steps.join('\n') : '');
  const [busy, setBusy] = useState(false);
  const now = JSON.stringify([title, servings, minutes, ings, steps]);
  const [first] = useState(now);
  const close = useDiscard(now !== first, onClose);

  /** a whole recipe pasted into the ingredients goes where it belongs */
  function typeIngredients(text: string) {
    const all = text.length - ings.length > 12 ? splitRecipe(text) : null;
    if (!all) return setIngs(text);
    setIngs(all.ingredients.join('\n'));
    setSteps([steps.trim(), ...all.steps].filter(Boolean).join('\n'));
    if (all.title && !title.trim()) setTitle(all.title.slice(0, 80));
    if (all.servings && !recipe) setServings(String(all.servings));
    if (all.minutes && !minutes.trim()) setMinutes(String(all.minutes));
    toast(t('editor.sorted', { n: all.ingredients.length, m: all.steps.length }));
  }
  const parsed = useMemo(() => parseIngredients(ings, before), [ings, before]);
  /** chosen by hand; until then the name and ingredients decide */
  const [chosen, setChosen] = useState<Course | null>(null);
  const made = recipe ? makesOf(recipe) : null;
  const [keeps, setKeeps] = useState(!!made);
  const [madeQty, setMadeQty] = useState(made ? String(made.qty) : '');
  const [madeUnit, setMadeUnit] = useState(made?.unit ?? 'pcs');
  const [madeLoc, setMadeLoc] = useState<Location>(made?.location ?? 'freezer');
  const batch = readNumber(madeQty) ?? 0;
  const tags = withMakes(
    chosen ? withCourse(recipe?.tags ?? [], chosen) : (recipe?.tags ?? []),
    keeps && batch > 0 ? { qty: batch, unit: madeUnit, location: madeLoc } : null,
  );
  const course = courseOf({ title, tags, ingredients: parsed });

  async function save() {
    if (!title.trim()) return;
    if ([servings, minutes].some((v) => v.trim() && !(readNumber(v)! > 0)) || (keeps && !(batch > 0))) return toast(t('common.badNumber'), { tone: 'error' });
    setBusy(true);
    const id = recipe?.id ?? uuid();
    const next: RecipeInput = {
      id,
      title: title.trim(),
      servings: Math.max(1, Math.round(readNumber(servings) ?? 2)),
      minutes: minutes.trim() ? Math.max(1, Math.round(readNumber(minutes) ?? 0)) : null,
      tags,
      ingredients: parsed,
      steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
      note: recipe?.note,
    };
    const ok = await (onSave ? onSave(next) : run({ t: 'recipe.save', recipe: next }));
    setBusy(false);
    if (ok) {
      onClose();
      onSaved?.(id);
    }
  }

  return (
    <Sheet
      title={recipe ? t('editor.editTitle') : t('editor.newTitle')}
      onClose={close}
      footer={
        <button className="btn primary wide" disabled={busy || !title.trim()} onClick={save}>
          {saveLabel ?? t('editor.save')}
        </button>
      }
    >
      <label className="field">
        <span>{t('editor.title')}</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
      </label>
      <div className="row gap">
        <label className="field grow">
          <span>{t('editor.servings')}</span>
          <input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} />
        </label>
        <label className="field grow">
          <span>{t('editor.minutes')}</span>
          <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>{t('editor.ingredients')}</span>
        <textarea rows={6} value={ings} onChange={(e) => typeIngredients(e.target.value)} placeholder={t('editor.ingredientsExample')} />
      </label>
      {parsed.length > 0 && (
        <div className="chips">
          {parsed.map((p, i) => (
            <span key={i} className={`chip ${p.key ? 'have' : 'faint'}`} title={p.key ? undefined : t('editor.unknown')}>
              {name(p)} {p.qty != null ? amount(p.qty, p.unit) : ''}
              {p.optional ? ' ?' : ''}
            </span>
          ))}
        </div>
      )}
      {(title.trim() || parsed.length > 0) && (
        <div className="plan-chips">
          <span className="small muted">{t('course.title')}</span>
          <div className="chips" role="group" aria-label={t('course.title')}>
            {COURSES.map((c) => (
              <button key={c} type="button" className={`chip day${course === c ? ' on' : ''}`} aria-pressed={course === c} onClick={() => setChosen(c)}>
                {t(`course.${c}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      <Toggle checked={keeps} onChange={setKeeps} label={t('makes.toggle')} />
      <p className="muted small">{t('makes.hint')}</p>
      {keeps && (
        <>
          <div className="row gap">
            <label className="field grow">
              <span>{t('makes.qty')}</span>
              <input inputMode="decimal" value={madeQty} onChange={(e) => setMadeQty(e.target.value)} />
            </label>
            <label className="field grow">
              <span>{t('makes.unit')}</span>
              <select value={madeUnit} onChange={(e) => setMadeUnit(e.target.value)}>
                <UnitOptions unit={madeUnit} />
              </select>
            </label>
          </div>
          <div className="field">
            <span>{t('item.location')}</span>
            <Segmented<Location>
              value={madeLoc}
              onChange={setMadeLoc}
              options={(['freezer', 'fridge', 'pantry'] as const).map((l) => ({ value: l, label: t(`inv.loc.${l}`) }))}
            />
          </div>
        </>
      )}
      <label className="field">
        <span>{t('editor.steps')}</span>
        <textarea rows={6} value={steps} onChange={(e) => setSteps(e.target.value)} />
      </label>
    </Sheet>
  );
}
