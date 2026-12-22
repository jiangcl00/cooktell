import { parseItemList, planIntake, planShoppingAdd, shoppingToIntake, uuid, type ShoppingItem } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useToday, useWho } from '../store';
import { Empty, Icon, useFeedback } from '../ui';
import { AddBar } from './AddBar';

export function ShoppingPage({ goCook }: { goCook(): void }) {
  const s = useFamily();
  const { t, name, amount } = useI18n();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const today = useToday();
  const [busy, setBusy] = useState(false);

  const toBuy = s.shopping.filter((i) => !i.checked);
  const bought = s.shopping.filter((i) => i.checked);

  async function add(text: string): Promise<boolean> {
    const parsed = parseItemList(text);
    if (!parsed.length) return false;
    const plan = planShoppingAdd(
      parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit })),
      s.shopping,
      null,
      uuid,
    );
    const ok = await run(
      plan.inserts.length > 0 && { t: 'shop.add', items: plan.inserts },
      ...plan.bumps.map((b) => ({ t: 'shop.bump' as const, id: b.id, delta: b.delta })),
    );
    if (ok) {
      const merged = plan.bumps.length + plan.already;
      toast(t('shop.added', { n: plan.inserts.length }) + (merged ? t('shop.merged', { n: merged }) : ''));
    }
    return ok;
  }

  async function stock() {
    if (!bought.length) return;
    setBusy(true);
    const ops = planIntake(shoppingToIntake(bought), s.inventory, today, uuid);
    const ok = await run({ t: 'intake', ops });
    setBusy(false);
    if (ok) toast(t('shop.stocked', { n: ops.length }), { action: { label: t('tab.cook'), run: goCook } });
  }

  const row = (i: ShoppingItem) => (
    <li key={i.id} className={`item shop ${i.checked ? 'checked' : ''}`}>
      <button
        className="check"
        role="checkbox"
        aria-checked={i.checked}
        aria-label={name(i)}
        onClick={() => void run({ t: 'shop.update', id: i.id, patch: { checked: !i.checked } })}
      >
        {i.checked && <Icon name="check" size={16} />}
      </button>
      <span className="item-main static">
        <span className="item-name">
          {name(i)} {i.quantity != null && <span className="qty-inline">{amount(i.quantity, i.unit)}</span>}
        </span>
        {(i.source || (i.checked && i.checked_by)) && (
          <span className="item-sub muted small">
            {i.checked && i.checked_by ? t('shop.by', { who: who(i.checked_by) }) : i.source ? t('shop.from', { src: i.source }) : ''}
          </span>
        )}
      </span>
      <button className="icon-btn subtle" aria-label={t('common.delete')} onClick={() => void run({ t: 'shop.delete', ids: [i.id] })}>
        <Icon name="x" size={18} />
      </button>
    </li>
  );

  return (
    <div className="page">
      <AddBar placeholder={t('shop.addPlaceholder')} button={t('inv.add')} onSubmit={add} />

      {s.shopping.length === 0 ? (
        <Empty icon="cart">{t('shop.empty')}</Empty>
      ) : (
        <>
          <p className="muted small">{t('shop.stockHint')}</p>
          {toBuy.length > 0 && (
            <section>
              <h4 className="section-title">{t('shop.toBuy', { n: toBuy.length })}</h4>
              <ul className="list">{toBuy.map(row)}</ul>
            </section>
          )}
          {bought.length > 0 && (
            <section className="bought">
              <div className="row between">
                <h4 className="section-title">{t('shop.bought', { n: bought.length })}</h4>
                <button className="btn tiny ghost" onClick={() => void run({ t: 'shop.delete', ids: bought.map((i) => i.id) })}>
                  {t('shop.clearBought')}
                </button>
              </div>
              <ul className="list">{bought.map(row)}</ul>
              <button className="btn primary wide" disabled={busy} onClick={stock}>
                <Icon name="box" size={18} /> {t('shop.stock', { n: bought.length })}
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}
