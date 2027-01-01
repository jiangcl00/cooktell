import {
  BYLINE_MAX, canShare, REPORT_KINDS, reportRecipe, sameContent, shareable, sharedContent, submitRecipe, uuid, withdrawRecipe,
  type MessageKey, type Recipe, type ReportKind, type SharedContent, type Submission,
  report,
} from '@cooktell/core';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { shareHints } from '../config';
import { useShared } from '../shared';
import { useFamily } from '../store';
import { Empty, Icon, Sheet, useFeedback } from '../ui';

/** A recipe as plain text to read: exactly what is or would be public. */
export function RecipeText({ content }: { content: SharedContent }) {
  const { t, name, amount } = useI18n();
  return (
    <div className="recipe-text">
      <h3>{content.title}</h3>
      <p className="muted small">
        {[t('recipe.servingsN', { n: content.servings }), content.minutes != null && t('cook.minutes', { n: content.minutes })].filter(Boolean).join(' · ')}
      </p>
      <ul className="lines">
        {content.ingredients.map((i, n) => (
          <li key={n} className="line">
            <span className="grow">
              {name(i)}
              {i.optional && <span className="muted small"> · {t('recipe.optional')}</span>}
            </span>
            <span className="need">{amount(i.qty, i.unit)}</span>
          </li>
        ))}
      </ul>
      <ol className="steps">
        {content.steps.map((s, n) => (
          <li key={n}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

const PROBLEMS: Record<string, MessageKey> = { 23505: 'share.err.family', 42501: 'share.err.notSynced', 54000: 'share.err.many' };

/** Offer a recipe for Explore, see what became of it, take it back. `recipe` is missing once it is deleted at home. */
export function ShareSheet({ recipe, sub, onClose }: { recipe?: Recipe; sub?: Submission; onClose(): void }) {
  const { t } = useI18n();
  const { toast, confirm } = useFeedback();
  const { sb, refresh } = useShared();
  const [byline, setByline] = useState(sub?.byline ?? '');
  const [busy, setBusy] = useState(false);

  const differs = !!recipe && !!sub && !sameContent(recipe, sub.content);
  const offering = !!recipe && (!sub || sub.status === 'returned' || differs);
  const complete = !!recipe && canShare(recipe);
  const content = offering ? sharedContent(recipe) : sub?.content;

  async function act(work: () => Promise<void>, done: MessageKey) {
    setBusy(true);
    try {
      await work();
      await refresh();
      toast(t(done));
      onClose();
    } catch (e) {
      report('share.act', e);
      toast(t(PROBLEMS[(e as { code?: string }).code ?? ''] ?? 'share.err.other'), { tone: 'error' });
      setBusy(false);
    }
  }
  const submit = () => recipe && sb && void act(() => submitRecipe(sb, sub?.id ?? uuid(), recipe.id, byline, recipe), 'share.sent');
  async function takeBack() {
    if (!sb || !sub) return;
    if (!(await confirm(t(sub.status === 'published' ? 'share.unpublishConfirm' : 'share.withdrawConfirm', { title: sub.content.title }), { danger: true, ok: t('share.withdraw') }))) return;
    await act(() => withdrawRecipe(sb, sub.id), 'share.withdrawn');
  }

  return (
    <Sheet
      title={t('share.title')}
      onClose={onClose}
      footer={
        (offering || sub) && (
          <div className="row gap">
            {sub && (
              <button className="btn ghost grow" disabled={busy} onClick={() => void takeBack()}>
                {t('share.withdraw')}
              </button>
            )}
            {offering && (
              <button className="btn primary grow" disabled={busy || !complete} onClick={submit}>
                {t(sub ? 'share.again' : 'share.submit')}
              </button>
            )}
          </div>
        )
      }
    >
      {sub && (
        <div className={`share-status ${sub.status}`} role="status">
          <b>
            {t(`share.status.${sub.status}`)}
            {sub.status === 'published' && !!sub.families && ` · ${t('share.families', { n: sub.families })}`}
          </b>
          {sub.reason && <p className="share-reason">{sub.reason}</p>}
          {differs && sub.status !== 'returned' && <p className="small">{t(sub.status === 'published' ? 'share.differsPublished' : 'share.differs')}</p>}
        </div>
      )}
      {offering && !sub && <p className="muted small">{t('share.intro')}</p>}
      {offering && !complete && <p className="share-status returned">{t('share.incomplete')}</p>}
      {offering && (
        <label className="field">
          <span>{t('share.byline')}</span>
          <input value={byline} maxLength={BYLINE_MAX} onChange={(e) => setByline(e.target.value)} placeholder={t('share.anonymous')} />
          <small className="muted">{t('share.bylineHint')}</small>
        </label>
      )}
      {content && (
        <section aria-label={t('share.preview')}>
          <h4 className="section-title">{t('share.preview')}</h4>
          <RecipeText content={content} />
        </section>
      )}
      {offering && <p className="muted small">{t('share.rules')}</p>}
    </Sheet>
  );
}

/** What could be offered next; nothing in the demo, or while it is not known what was offered before. */
export function useShareable() {
  const s = useFamily();
  const { mine, published } = useShared();
  return useMemo(() => (mine ? shareable(s.recipes, mine, published, s.cooked) : []), [s.recipes, s.cooked, mine, published]);
}

/** A suggestion to share, gone for good once turned down. `what`: see shareHints */
export function ShareHint({ what, text, action, onGo }: { what: string; text: string; action: string; onGo(): void }) {
  const { t } = useI18n();
  const [on, setOn] = useState(() => shareHints.wanted(what));
  if (!on) return null;
  return (
    <div className="banner share-hint" role="note">
      <Icon name="share" size={18} />
      <div className="grow">
        <span>{text}</span>
        <div className="row gap">
          <button className="btn primary tiny" onClick={onGo}>
            {action}
          </button>
          <button
            className="btn ghost tiny"
            onClick={() => {
              shareHints.decline(what);
              setOn(false);
            }}
          >
            {t('share.hintNo')}
          </button>
        </div>
      </div>
    </div>
  );
}

const NEWS_SHOWN = 3;

/** What became of the dishes the user shared, until they have seen it. */
export function ShareNewsBanner() {
  const { t } = useI18n();
  const s = useFamily();
  const { news, heard } = useShared();
  const [open, setOpen] = useState(false);
  return (
    <>
      {news.length > 0 && !open && (
        <section className="install-banner" aria-label={t('share.news')}>
          <Icon name="share" size={22} />
          <div>
            {news.slice(0, NEWS_SHOWN).map(({ sub, kind }) => (
              <p key={sub.id} className="share-news">
                {t(`share.news.${kind}`, { title: sub.content.title, reason: sub.reason ?? '', n: sub.families ?? 0 })}
              </p>
            ))}
            {news.length > NEWS_SHOWN && <small>{t('share.news.more', { n: news.length - NEWS_SHOWN })}</small>}
            <button className="btn tiny soft" onClick={() => setOpen(true)}>
              {t('share.news.go')}
            </button>
          </div>
          <button className="icon-btn" aria-label={t('share.news.close')} onClick={heard}>
            <Icon name="x" size={18} />
          </button>
        </section>
      )}
      {open && <MySharedSheet recipes={s.recipes} onClose={() => setOpen(false)} />}
    </>
  );
}

/** All the user offered, also what is not among the family's recipes any more, and what could be offered next. */
export function MySharedSheet({ recipes, onClose }: { recipes: Recipe[]; onClose(): void }) {
  const { t, title } = useI18n();
  const { mine, heard } = useShared();
  // every status is in the list, so nothing here is news any more
  useEffect(heard, [heard]);
  const ready = useShareable();
  const [offerId, setOfferId] = useState<string | null>(null);
  const offer = recipes.find((r) => r.id === offerId);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = mine?.find((x) => x.id === openId);
  return (
    <Sheet title={t(mine?.length ? 'share.mine' : 'share.entry')} onClose={onClose}>
      {!mine?.length ? (
        !ready.length && <Empty icon="share">{t('share.mineNone')}</Empty>
      ) : (
        <ul className="list">
          {mine.map((x) => (
            <li key={x.id} className="item explore-row">
              <button className="item-main" onClick={() => setOpenId(x.id)}>
                <span className="meal-text">
                  <span className="item-name">{x.content.title}</span>
                  <span className={`item-sub small share-word ${x.status}`}>
                    {t(`share.status.${x.status}`)}
                    {x.status === 'published' && !!x.families && ` · ${t('share.families', { n: x.families })}`}
                  </span>
                </span>
              </button>
              <Icon name="chevron" size={16} />
            </li>
          ))}
        </ul>
      )}
      {ready.length > 0 ? (
        <section aria-label={t('share.ready')}>
          <h4 className="section-title">
            {t('share.ready')} {ready.length}
          </h4>
          <ul className="list">
            {ready.map(({ recipe, times }) => (
              <li key={recipe.id} className="item explore-row">
                <button className="item-main" onClick={() => setOfferId(recipe.id)}>
                  <span className="meal-text">
                    <span className="item-name">{title(recipe)}</span>
                    {times > 0 && <span className="item-sub muted small">{t('share.times', { n: times })}</span>}
                  </span>
                </button>
                <Icon name="chevron" size={16} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="muted small">{t('share.readyNone')}</p>
      )}
      {offer && <ShareSheet key={offer.id} recipe={offer} sub={mine?.find((x) => x.recipe_id === offer.id)} onClose={() => setOfferId(null)} />}
      {open && <ShareSheet key={open.id} sub={open} recipe={recipes.find((r) => r.id === open.recipe_id)} onClose={() => setOpenId(null)} />}
    </Sheet>
  );
}

/** Tell the admins about a published recipe. `id`: without the prefix */
export function ReportSheet({ id, title, onClose }: { id: string; title: string; onClose(): void }) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const { sb } = useShared();
  const [kind, setKind] = useState<ReportKind | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!sb || !kind) return;
    setBusy(true);
    try {
      await reportRecipe(sb, id, [t(`report.${kind}`), text.trim()].filter(Boolean).join('：'));
      toast(t('report.sent'));
      onClose();
    } catch (e) {
      report('share.reportRecipe', e);
      toast(t('share.err.other'), { tone: 'error' });
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={t('report.title', { title })}
      onClose={onClose}
      footer={
        <button className="btn primary wide" disabled={busy || !kind || (kind === 'other' && !text.trim())} onClick={() => void send()}>
          {t('report.send')}
        </button>
      }
    >
      <div className="chips" role="group" aria-label={t('report.why')}>
        {REPORT_KINDS.map((k) => (
          <button key={k} className={`chip day${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {t(`report.${k}`)}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{t('report.more')}</span>
        <textarea rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="muted small">{t('report.hint')}</p>
    </Sheet>
  );
}
