import { adminEntries, asRecipe, report, reviewRecipe, sameNameInExplore, type AdminEntry, type SharedContent } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { useShared } from '../shared';
import { Empty, Icon, Segmented, Sheet, useFeedback } from '../ui';
import { RecipeEditor } from './RecipeEditor';
import { RecipeText } from './ShareSheet';

type List = 'pending' | 'reported' | 'published';
const LISTS: List[] = ['pending', 'reported', 'published'];
const inList = (e: AdminEntry, l: List) => (l === 'reported' ? e.reports.length > 0 : e.status === l);

/** For the admins: what people offered for Explore, and what was reported. The server checks who asks. */
export function AdminSheet({ sb, onClose }: { sb: SupabaseClient; onClose(): void }) {
  const { t, ago } = useI18n();
  const { refresh } = useShared();
  const [entries, setEntries] = useState<AdminEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState<List>('pending');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setEntries(await adminEntries(sb));
    } catch (e) {
      report('admin.list', e);
      setFailed(true);
    }
  }, [sb]);
  useEffect(() => void load(), [load]);

  const shown = (entries ?? []).filter((e) => inList(e, list));
  const open = entries?.find((e) => e.id === openId);
  return (
    <Sheet title={t('admin.title')} onClose={onClose} full="scroll">
      <Segmented<List> value={list} onChange={setList} options={LISTS.map((l) => ({ value: l, label: t(`admin.${l}`), count: entries?.filter((e) => inList(e, l)).length }))} />
      {failed ? (
        <>
          <Empty icon="alert">{t('admin.failed')}</Empty>
          <button className="btn ghost wide" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </>
      ) : !entries ? (
        <p className="muted">{t('common.loading')}</p>
      ) : shown.length === 0 ? (
        <Empty icon="check">{t(`admin.none.${list}`)}</Empty>
      ) : (
        <ul className="list">
          {shown.map((e) => (
            <li key={e.id} className="item explore-row">
              <button className="item-main" onClick={() => setOpenId(e.id)}>
                <span className="meal-text">
                  <span className="item-name">{e.content.title}</span>
                  <span className="item-sub muted small">
                    {e.byline ?? t('share.anonymous')} · {ago(e.submitted_at)}
                    {e.reports.length > 0 && <span className="lacks"> · {t('admin.reports', { n: e.reports.length })}</span>}
                  </span>
                </span>
              </button>
              <Icon name="chevron" size={16} />
            </li>
          ))}
        </ul>
      )}
      {open && (
        <ReviewSheet
          key={`${open.id}-${open.version}`}
          sb={sb}
          entry={open}
          onClose={() => setOpenId(null)}
          onDone={() => {
            setOpenId(null);
            void load();
            void refresh();
          }}
        />
      )}
    </Sheet>
  );
}

function ReviewSheet({ sb, entry, onClose, onDone }: { sb: SupabaseClient; entry: AdminEntry; onClose(): void; onDone(): void }) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const { published } = useShared();
  const [draft, setDraft] = useState<SharedContent | null>(null);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const live = entry.status === 'published';
  const content = draft ?? entry.content;
  const known = !live && sameNameInExplore(content.title, published);

  async function decide(publish: boolean) {
    setBusy(true);
    try {
      const done = await reviewRecipe(sb, entry, publish, reason, publish && draft ? draft : undefined);
      toast(t(!done ? 'admin.changed' : publish ? (live ? 'admin.kept' : 'admin.approved') : live ? 'admin.removed' : 'admin.returned'), done ? undefined : { tone: 'error' });
      onDone();
    } catch (e) {
      report('admin.review', e);
      toast(t('share.err.other'), { tone: 'error' });
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={t(live ? 'admin.look' : 'admin.review')}
      onClose={onClose}
      footer={
        <div className="row gap">
          <button className="btn ghost danger-text grow" disabled={busy || !reason.trim()} onClick={() => void decide(false)}>
            {t(live ? 'admin.remove' : 'admin.return')}
          </button>
          {(!live || draft || entry.reports.length > 0) && (
            <button className="btn primary grow" disabled={busy} onClick={() => void decide(true)}>
              {t(!live ? (draft ? 'admin.approveEdited' : 'admin.approve') : draft ? 'admin.saveEdit' : 'admin.keep')}
            </button>
          )}
        </div>
      }
    >
      {entry.reports.length > 0 && (
        <div className="share-status returned">
          <b>{t('admin.reports', { n: entry.reports.length })}</b>
          {entry.reports.map((r, i) => (
            <p key={i} className="share-reason">
              {r}
            </p>
          ))}
        </div>
      )}
      {known && <p className="share-status pending">{t('admin.sameName')}</p>}
      <p className="muted small">{t('admin.byline', { name: entry.byline ?? t('share.anonymous') })}</p>
      <RecipeText content={content} />
      <button className="btn ghost wide" onClick={() => setEditing(true)}>
        <Icon name="edit" size={16} /> {t('admin.edit')}
      </button>
      <label className="field">
        <span>{t('admin.reason')}</span>
        <textarea rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('admin.reasonHint')} />
      </label>
      {editing && (
        <RecipeEditor
          recipe={asRecipe(entry.id, content)}
          onSave={async (r) => {
            const { title, servings, minutes, tags, ingredients, steps } = r;
            setDraft({ title, servings, minutes, tags, ingredients, steps });
            return true;
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </Sheet>
  );
}
