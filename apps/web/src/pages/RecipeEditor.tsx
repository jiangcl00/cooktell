import { courseOf, COURSES, formatAmount, getIngredient, parseItemLine, uuid, withCourse, type Course, type Recipe, type RecipeIngredient } from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useRun } from '../store';
import { Sheet } from '../ui';

function toLine(i: RecipeIngredient): string {
  const amt = i.qty == null || i.unit === 'some' ? '' : ' ' + formatAmount(i.qty, i.unit, 'zh');
  return `${i.name}${amt}${i.optional ? '?' : ''}`;
}

export function parseIngredients(text: string): RecipeIngredient[] {
  return text
    .split('\n')
    .map((l) => parseItemLine(l))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => {
      const def = getIngredient(p.key);
      const unit = p.unit ?? (p.qty == null ? 'some' : def?.unit ?? 'pcs');
      return { key: p.key, name: p.name, qty: unit === 'some' ? null : p.qty, unit, ...(p.optional ? { optional: true } : {}) };
    });
}

export function RecipeEditor({ recipe, startWith, onClose, onSaved }: {
  recipe?: Recipe;
  /** first ingredient of a new recipe */
  startWith?: string;
  onClose(): void;
  onSaved?(id: string): void;
}) {
  const { t, name, amount } = useI18n();
  const run = useRun();
  const [title, setTitle] = useState(recipe?.title ?? '');
  const [servings, setServings] = useState(String(recipe?.servings ?? 2));
  const [minutes, setMinutes] = useState(recipe?.minutes != null ? String(recipe.minutes) : '');
  const [ings, setIngs] = useState(recipe ? recipe.ingredients.map(toLine).join('\n') : startWith ? `${startWith}\n` : '');
  const [steps, setSteps] = useState(recipe ? recipe.steps.join('\n') : '');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseIngredients(ings), [ings]);
  /** chosen by hand; until then the name and ingredients decide */
  const [chosen, setChosen] = useState<Course | null>(null);
  const tags = chosen ? withCourse(recipe?.tags ?? [], chosen) : (recipe?.tags ?? []);
  const course = courseOf({ title, tags, ingredients: parsed });

  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    const id = recipe?.id ?? uuid();
    const ok = await run({
      t: 'recipe.save',
      recipe: {
        id,
        title: title.trim(),
        servings: Math.max(1, Math.round(Number(servings) || 2)),
        minutes: minutes.trim() ? Math.max(1, Math.round(Number(minutes) || 0)) : null,
        tags,
        ingredients: parsed,
        steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
        note: recipe?.note,
      },
    });
    setBusy(false);
    if (ok) {
      onClose();
      onSaved?.(id);
    }
  }

  return (
    <Sheet
      title={recipe ? t('editor.editTitle') : t('editor.newTitle')}
      onClose={onClose}
      footer={
        <button className="btn primary wide" disabled={busy || !title.trim()} onClick={save}>
          {t('editor.save')}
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
        <textarea rows={6} value={ings} onChange={(e) => setIngs(e.target.value)} placeholder={'鸡蛋 3个\n番茄 2个\n葱 1根?\n盐 适量'} />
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
      <label className="field">
        <span>{t('editor.steps')}</span>
        <textarea rows={6} value={steps} onChange={(e) => setSteps(e.target.value)} />
      </label>
    </Sheet>
  );
}
