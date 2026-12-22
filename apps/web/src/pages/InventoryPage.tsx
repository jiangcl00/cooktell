import {
  categoryOf,
  CATEGORY_ORDER,
  expiryState,
  parseItemList,
  planIntake,
  planShoppingAdd,
  sortInventory,
  stepFor,
  uuid,
  type InventoryItem,
  type Location,
} from '@cooktell/core';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { useFamily, useRun, useToday, useWho } from '../store';
import { Empty, Icon, Segmented, useFeedback } from '../ui';
import { AddBar } from './AddBar';
import { ItemSheet } from './ItemSheet';

type LocFilter = 'all' | Location;
type SortMode = 'expiry' | 'category';

export function ExpiryBadge({ item }: { item: Pick<InventoryItem, 'expires_on'> }) {
  const { t } = useI18n();
  const today = useToday();
  const { state, days } = expiryState(item, today);
  if (state === 'expired') return <span className="pill tiny bad">{t('inv.expired')}</span>;
  if (state === 'today') return <span className="pill tiny bad">{t('inv.expiresToday')}</span>;
  if (state === 'soon') return <span className="pill tiny warn">{t('inv.expiresIn', { n: days! })}</span>;
  return null;
}

export function InventoryPage() {
  const s = useFamily();
  const { t, name, amount, ago } = useI18n();
  const who = useWho();
  const run = useRun();
  const { toast } = useFeedback();
  const today = useToday();
  const [loc, setLoc] = useState<LocFilter>('all');
  const [sort, setSort] = useState<SortMode>('expiry');
  const [editId, setEditId] = useState<string | null>(null);

  const inStock = s.inventory.filter((i) => i.quantity > 0);
  const usedUp = s.inventory.filter((i) => !(i.quantity > 0));
  const counts = useMemo(() => {
    const c: Record<LocFilter, number> = { all: inStock.length, fridge: 0, freezer: 0, pantry: 0 };
    for (const i of inStock) c[i.location]++;
    return c;
  }, [inStock]);
  const visible = sortInventory(
    inStock.filter((i) => loc === 'all' || i.location === loc),
    sort,
  );

  async function add(text: string): Promise<boolean> {
    const parsed = parseItemList(text);
    if (!parsed.length) return false;
    const ops = planIntake(
      parsed.map((p) => ({ name: p.name, key: p.key, qty: p.qty, unit: p.unit, location: loc === 'all' ? null : loc })),
      s.inventory,
      today,
      uuid,
    );
    const ok = await run({ t: 'intake', ops });
    if (ok) toast(t('inv.added', { n: parsed.length }));
    return ok;
  }

  async function usedUpToList() {
    const plan = planShoppingAdd(usedUp.map((i) => ({ name: i.name, key: i.ingredient_key, qty: null, unit: null })), s.shopping, null, uuid);
    if (plan.inserts.length) {
      if (await run({ t: 'shop.add', items: plan.inserts })) toast(t('shop.added', { n: plan.inserts.length }));
    } else toast(t('recipe.alreadyOnList'));
  }

  const editing = editId ? s.inventory.find((i) => i.id === editId) : undefined;

  const rows = (items: InventoryItem[]) => (
    <ul className="list">
      {items.map((i) => (
        <li key={i.id} className="item">
          <button className="item-main" onClick={() => setEditId(i.id)}>
            <span className="item-name">
              {name(i)} <ExpiryBadge item={i} />
            </span>
            <span className="item-sub muted small">
              {t(`inv.loc.${i.location}` as 'inv.loc.fridge')}
              {i.note ? ` · ${i.note}` : ''}
              {i.updated_by && i.updated_by !== s.userId ? ` · ${t('item.updated', { who: who(i.updated_by), when: ago(i.updated_at) })}` : ''}
            </span>
          </button>
          <div className="qty-stepper">
            <button aria-label="-" onClick={() => void run({ t: 'inv.bump', id: i.id, delta: -stepFor(i.unit) })}>
              <Icon name="minus" size={16} />
            </button>
            <span className="qty">{amount(i.quantity, i.unit)}</span>
            <button aria-label="+" onClick={() => void run({ t: 'inv.bump', id: i.id, delta: stepFor(i.unit) })}>
              <Icon name="plus" size={16} />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="page">
      <AddBar placeholder={t('inv.addPlaceholder')} button={t('inv.add')} onSubmit={add} />

      <Segmented<LocFilter>
        value={loc}
        onChange={setLoc}
        options={(['all', 'fridge', 'freezer', 'pantry'] as LocFilter[]).map((v) => ({
          value: v,
          label: `${t(`inv.loc.${v}` as 'inv.loc.all')} ${counts[v]}`,
        }))}
      />
      <div className="row between">
        <span className="muted small">{t('inv.count', { n: visible.length })}</span>
        <Segmented<SortMode>
          small
          value={sort}
          onChange={setSort}
          options={[
            { value: 'expiry', label: t('inv.sort.expiry') },
            { value: 'category', label: t('inv.sort.category') },
          ]}
        />
      </div>

      {visible.length === 0 && usedUp.length === 0 ? (
        <Empty icon="box">{t('inv.empty')}</Empty>
      ) : sort === 'category' ? (
        CATEGORY_ORDER.map((cat) => {
          const items = visible.filter((i) => categoryOf(i.ingredient_key) === cat);
          if (!items.length) return null;
          return (
            <section key={cat}>
              <h4 className="section-title">{t(`cat.${cat}` as 'cat.veg')}</h4>
              {rows(items)}
            </section>
          );
        })
      ) : (
        rows(visible)
      )}

      {usedUp.length > 0 && (
        <section className="used-up">
          <div className="row between">
            <h4 className="section-title">
              {t('inv.usedUp')} · {usedUp.length}
            </h4>
            <div className="row gap">
              <button className="btn tiny ghost" onClick={() => void run({ t: 'inv.delete', ids: usedUp.map((i) => i.id) })}>
                {t('inv.clearUsedUp')}
              </button>
              <button className="btn tiny primary" onClick={usedUpToList}>
                <Icon name="cart" size={14} /> {t('inv.addAllToList')}
              </button>
            </div>
          </div>
          <div className="chips">
            {usedUp.map((i) => (
              <button key={i.id} className="chip faint" onClick={() => setEditId(i.id)}>
                {name(i)}
              </button>
            ))}
          </div>
        </section>
      )}

      {editing && <ItemSheet item={editing} onClose={() => setEditId(null)} />}
    </div>
  );
}
