import { HOME_GOODS, homeGoodName, homeKind, homeStock, matchKeyOf, planIntake, planShoppingAdd, stepFor, stockLevel, unitLabel, uuid, type InventoryItem } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { animated, haptic, useHoldStep, vt } from '../interact';
import { useFamily, useRun, useToday } from '../store';
import { FoodTile } from '../tile';
import { Empty, Icon, Sheet, useFeedback } from '../ui';
import { ExpiryBadge } from './InventoryPage';
import { ItemSheet } from './ItemSheet';

/** the picks step aside once there are this many */
const PICKS_UNTIL = 6;
const PICKS = 12;

/** All the household goods on one screen, what needs buying first. */
export function HomeGoods({ items, fresh = [], picks, onOpen }: { items: InventoryItem[]; fresh?: string[]; /** offer the usual ones while there are few */ picks?: boolean; onOpen(id: string): void }) {
  const s = useFamily();
  const { t, lang } = useI18n();
  const run = useRun();
  const today = useToday();
  // the order stays while the page is open: a card must not slip away from under a thumb that is counting down
  const [order] = useState(() => new Map(items.map((i, n) => [i.id, n])));
  const shown = [...items].sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1));
  const have = new Set(items.map((i) => homeKind(i.name)));
  const offered = picks && items.length < PICKS_UNTIL ? HOME_GOODS.filter((g) => !have.has(g)).slice(0, PICKS) : [];

  function add(g: (typeof HOME_GOODS)[number]) {
    const ops = planIntake([{ name: homeGoodName(g, lang), key: null, qty: 1, unit: g.unit }], s.inventory, today, uuid);
    haptic('tap');
    animated(() => void run({ t: 'intake', ops }));
  }

  return (
    <>
      {items.length === 0 && <Empty icon="box">{t('home.empty')}</Empty>}
      {items.length > 0 && (
        <ul className="home-grid">
          {shown.map((i) => (
            <HomeCard key={i.id} item={i} fresh={fresh.includes(i.id)} onOpen={() => onOpen(i.id)} />
          ))}
        </ul>
      )}
      {offered.length > 0 && (
        <section className="starter" aria-label={t('home.starter')}>
          <h4 className="section-title">{t('home.starter')}</h4>
          <div className="idea-chips">
            {offered.map((g) => (
              <button key={g.zh} className="chip idea" onClick={() => add(g)}>
                <Icon name="plus" size={14} />
                <span>{homeGoodName(g, lang)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function HomeCard({ item, fresh, onOpen }: { item: InventoryItem; fresh: boolean; onOpen(): void }) {
  const s = useFamily();
  const { t, lang, name, amount } = useI18n();
  const run = useRun();
  const { toast } = useFeedback();
  const { pending, button } = useHoldStep((delta) => {
    const d = Math.max(delta, -item.quantity);
    if (d) animated(() => void run({ t: 'inv.bump', id: item.id, delta: d }));
  });
  const step = stepFor(item.unit);
  const shown = Math.max(0, Math.round((item.quantity + pending) * 1000) / 1000);
  const level = stockLevel({ quantity: shown });
  const key = matchKeyOf(item.name, item.ingredient_key);
  const listed = s.shopping.some((x) => matchKeyOf(x.name, x.ingredient_key) === key);

  async function toList() {
    const { inserts } = planShoppingAdd([{ name: item.name, key: item.ingredient_key, qty: null, unit: null }], s.shopping, null, uuid);
    if (inserts.length && (await run({ t: 'shop.add', items: inserts }))) toast(t('inv.addedToList', { name: name(item) }));
  }

  return (
    <li className={`home-card ${level}${fresh ? ' fresh' : ''}`} data-inv={item.id} style={vt('inv', item.id)}>
      <button className="home-main" onClick={onOpen}>
        <FoodTile item={item} label={name(item)} />
        <span className="home-name">{name(item)}</span>
      </button>
      <span className="home-state">
        {level === 'out' && <span className="pill tiny bad">{t('home.out')}</span>}
        {level === 'last' && <span className="pill tiny warn">{shown === 1 ? t('home.last', { unit: unitLabel(item.unit, lang) }) : t('home.little')}</span>}
        <ExpiryBadge item={item} />
        {level !== 'ok' &&
          (listed ? (
            <span className="muted small">{t('home.listed')}</span>
          ) : (
            <button className="icon-btn home-buy" onClick={() => void toList()} aria-label={`${t('inv.toList')} ${name(item)}`} title={t('inv.toList')}>
              <Icon name="cart" size={17} />
            </button>
          ))}
      </span>
      <div className="qty-stepper">
        <button aria-label="-" disabled={shown <= 0} {...button(-step)}>
          <Icon name="minus" size={16} />
        </button>
        <span className="qty">{amount(shown, item.unit)}</span>
        <button aria-label="+" {...button(step)}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </li>
  );
}

/** The same in a sheet, for a look while standing in the shop. */
export function HomeSheet({ onClose }: { onClose(): void }) {
  const s = useFamily();
  const { t } = useI18n();
  const [editId, setEditId] = useState<string | null>(null);
  const editing = editId ? s.inventory.find((i) => i.id === editId) : undefined;
  return (
    <>
      <Sheet title={t('home.glance')} onClose={onClose}>
        <HomeGoods items={homeStock(s.inventory)} onOpen={setEditId} />
      </Sheet>
      {editing && <ItemSheet key={editing.id} item={editing} onClose={() => setEditId(null)} />}
    </>
  );
}
