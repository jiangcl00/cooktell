import {
  indexInventory,
  matchRecipe,
  missingAsWants,
  planCook,
  planShoppingAdd,
  uuid,
  type LineMatch,
  type Recipe,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useSettings, useToday } from '../store';
import { Icon, Sheet, useFeedback } from '../ui';
import { RecipeEditor } from './RecipeEditor';

export function RecipeSheet({ recipe, onClose }: { recipe: Recipe; onClose(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, name, amount, title, steps } = useI18n();
  const { toast, confirm } = useFeedback();
  const run = useRun();
  const today = useToday();
  const [servings, setServings] = useState(recipe.servings);
  const [cooking, setCooking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const scale = servings / recipe.servings;
  const m = useMemo(
    () => matchRecipe(recipe, indexInventory(s.inventory), { today, scale, assumeStaples: settings.assumeStaples, assumeAromatics: settings.assumeAromatics }),
    [recipe, s.inventory, today, scale, settings.assumeStaples, settings.assumeAromatics],
  );
  const lineName = (l: LineMatch) => name(l.ing);
  const dishTitle = title(recipe);

  async function addMissing() {
    setBusy(true);
    const wants = missingAsWants(m, lineName);
    const plan = planShoppingAdd(wants, s.shopping, dishTitle, uuid);
    const ok = await run(
      plan.inserts.length > 0 && { t: 'shop.add', items: plan.inserts },
      ...plan.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    );
    setBusy(false);
    if (!ok) return;
    if (plan.inserts.length + plan.bumps.length === 0) toast(t('recipe.alreadyOnList'));
    else toast(t('recipe.addedMissing', { names: wants.map((w) => w.name).join('、') }));
  }

  async function remove() {
    if (!(await confirm(t('recipe.deleteConfirm', { title: dishTitle }), { danger: true, ok: t('common.delete') }))) return;
    if (await run({ t: 'recipe.delete', id: recipe.id })) onClose();
  }

  return (
    <Sheet
      title={dishTitle}
      onClose={onClose}
      actions={
        recipe.family_id ? (
          <>
            <button className="icon-btn" onClick={() => setEditing(true)} aria-label={t('recipe.edit')}>
              <Icon name="edit" />
            </button>
            <button className="icon-btn" onClick={remove} aria-label={t('recipe.delete')}>
              <Icon name="trash" />
            </button>
          </>
        ) : undefined
      }
      footer={
        <div className="row gap">
          <button className="btn ghost grow" disabled={busy || m.missing.length === 0} onClick={addMissing}>
            <Icon name="cart" size={18} /> {t('recipe.addMissing', { n: m.missing.length })}
          </button>
          <button className={`btn grow ${m.canMake ? 'primary' : 'soft'}`} onClick={() => setCooking(true)}>
            <Icon name="check" size={18} /> {t('recipe.cooked')}
          </button>
        </div>
      }
    >
      <div className="row between wrap gap">
        <div className="meta">
          {recipe.minutes != null && (
            <span>
              <Icon name="clock" size={14} /> {t('cook.minutes', { n: recipe.minutes })}
            </span>
          )}
          {m.canMake ? (
            <span className="pill ok">
              <Icon name="check" size={14} /> {t('cook.ready')}
            </span>
          ) : (
            <span className="pill warn">{t('cook.missingN', { n: m.missing.length })}</span>
          )}
        </div>
        <div className="stepper" aria-label={t('recipe.servingsN', { n: servings })}>
          <button onClick={() => setServings((v) => Math.max(1, v - 1))} aria-label="-">
            <Icon name="minus" size={16} />
          </button>
          <span>{t('recipe.servingsN', { n: servings })}</span>
          <button onClick={() => setServings((v) => Math.min(20, v + 1))} aria-label="+">
            <Icon name="plus" size={16} />
          </button>
        </div>
      </div>

      <h4 className="section-title">{t('recipe.ingredients')}</h4>
      <ul className="lines">
        {m.lines.map((l, i) => (
          <li key={i} className={`line ${l.state}`}>
            <span className="dot" aria-hidden="true">
              {l.state === 'ok' || l.state === 'assumed' ? <Icon name="check" size={14} /> : l.state === 'skip' ? '·' : <Icon name="x" size={14} />}
            </span>
            <span className="grow">
              {lineName(l)}
              {l.ing.optional && <span className="muted small"> · {t('recipe.optional')}</span>}
            </span>
            <span className="need">{amount(l.need, l.ing.unit)}</span>
            <span className="status small">
              {l.state === 'ok' &&
                (l.uncertain
                  ? t('recipe.uncertain')
                  : l.need != null && l.have != null
                    ? t('recipe.have', { amt: amount(l.have, l.ing.unit) })
                    : t('recipe.have', { amt: amount(l.items.reduce((sum, it) => sum + (it.unit === l.items[0].unit ? it.quantity : 0), 0), l.items[0]?.unit) }))}
              {l.state === 'assumed' && t('recipe.assumed')}
              {l.state === 'short' && t('recipe.short', { amt: amount(l.deficit, l.ing.unit) })}
              {l.state === 'missing' && t('recipe.missing')}
            </span>
          </li>
        ))}
      </ul>

      <h4 className="section-title">{t('recipe.steps')}</h4>
      {steps(recipe).length ? (
        <ol className="steps">
          {steps(recipe).map((st, i) => (
            <li key={i}>{st}</li>
          ))}
        </ol>
      ) : (
        <p className="muted">{t('recipe.noSteps')}</p>
      )}

      {cooking && <CookSheet recipe={recipe} servings={servings} onClose={() => setCooking(false)} onDone={onClose} />}
      {editing && <RecipeEditor recipe={recipe} onClose={() => setEditing(false)} />}
    </Sheet>
  );
}

function CookSheet({ recipe, servings, onClose, onDone }: { recipe: Recipe; servings: number; onClose(): void; onDone(): void }) {
  const s = useFamily();
  const settings = useSettings();
  const { t, name, amount, title } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const today = useToday();
  const [busy, setBusy] = useState(false);

  // plan once when the sheet opens; amounts are then the user's to edit
  const [lines] = useState(() =>
    planCook(
      matchRecipe(recipe, indexInventory(s.inventory), {
        today,
        scale: servings / recipe.servings,
        assumeStaples: settings.assumeStaples,
        assumeAromatics: settings.assumeAromatics,
      }),
    ),
  );
  const [amounts, setAmounts] = useState(() => lines.map((l) => String(l.amount)));

  async function confirmCook() {
    setBusy(true);
    const deductions = lines
      .map((l, i) => ({ inventory_id: l.inventory_id, amount: Math.max(0, Number(amounts[i]) || 0) }))
      .filter((d) => d.amount > 0);
    const ok = await run({ t: 'cook', recipe_id: recipe.id, title: recipe.title, servings, deductions });
    setBusy(false);
    if (!ok) return;
    const usedUp = lines.filter((l, i) => (Number(amounts[i]) || 0) >= l.item.quantity - 1e-9 && l.item.quantity > 0).map((l) => l.item);
    onClose();
    onDone();
    const plan = planShoppingAdd(
      usedUp.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })),
      s.shopping,
      recipe.title,
      uuid,
    );
    if (plan.inserts.length) {
      toast(`${t('cookSheet.done')} ${t('cookSheet.usedUp', { names: usedUp.map((i) => name(i)).join('、') })}`, {
        action: { label: t('cookSheet.addUsedUp'), run: () => void run({ t: 'shop.add', items: plan.inserts }) },
      });
    } else toast(t('cookSheet.done'));
  }

  return (
    <Sheet
      title={`${t('cookSheet.title')} · ${title(recipe)}`}
      onClose={onClose}
      footer={
        <button className="btn primary wide" disabled={busy} onClick={confirmCook}>
          <Icon name="check" size={18} /> {t('cookSheet.confirm')}
        </button>
      }
    >
      {lines.length === 0 ? (
        <p className="muted">{t('cookSheet.nothing')}</p>
      ) : (
        <>
          <p className="muted small">{t('cookSheet.hint')}</p>
          <ul className="lines deduct">
            {lines.map((l, i) => (
              <li key={i} className="line">
                <span className="grow">
                  {name(l.item)}
                  <span className="muted small">
                    {' '}
                    · {l.manual ? t('cookSheet.manual') : t('cookSheet.left', { amt: amount(l.item.quantity, l.item.unit) })}
                  </span>
                </span>
                <span className="qty-input">
                  <span>−</span>
                  <input
                    inputMode="decimal"
                    value={amounts[i]}
                    onChange={(e) => setAmounts((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
                    aria-label={name(l.item)}
                  />
                  <span className="unit">{amount(null, l.item.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
