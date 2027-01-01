import { adminProblems, handleProblem, report, sortProblems, type Problem } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { useShared } from '../shared';
import { Empty, Icon, Segmented, Sheet, useFeedback } from '../ui';

type List = 'open' | 'network' | 'handled';
const LISTS: List[] = ['open', 'network', 'handled'];
/** bad connections are kept apart: they are many, and seldom anything to repair */
const listOf = (p: Problem): List => (!p.open ? 'handled' : p.level === 'network' ? 'network' : 'open');

const details = (p: Problem) =>
  [
    `${p.level} · ${p.place}`,
    p.message,
    `${p.times}× · ${p.people} signed in · ${p.first_at} – ${p.last_at}`,
    ...Object.entries(p.context).map(([k, v]) => `${k}: ${v}`),
    p.stack ?? '',
  ].join('\n');

/** For the admins: what went wrong on people's phones. The server checks who asks. */
export function ProblemsSheet({ sb, onClose }: { sb: SupabaseClient; onClose(): void }) {
  const { t, ago } = useI18n();
  const { toast } = useFeedback();
  const { refresh } = useShared();
  const [all, setAll] = useState<Problem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState<List>('open');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setAll(sortProblems(await adminProblems(sb)));
    } catch (e) {
      report('admin.problems', e);
      setFailed(true);
    }
  }, [sb]);
  useEffect(() => void load(), [load]);

  async function mark(p: Problem, handled: boolean) {
    try {
      await handleProblem(sb, p, handled);
      await load();
      void refresh();
    } catch (e) {
      report('admin.problemDone', e);
      toast(t('share.err.other'), { tone: 'error' });
    }
  }
  async function copy(p: Problem) {
    try {
      await navigator.clipboard.writeText(details(p));
      toast(t('fam.copied'));
    } catch (e) {
      report('copyProblem', e);
      window.prompt(t('problems.copy'), details(p));
    }
  }

  const shown = (all ?? []).filter((p) => listOf(p) === list);
  return (
    <Sheet title={t('problems.title')} onClose={onClose} full="scroll">
      <Segmented<List> value={list} onChange={setList} options={LISTS.map((l) => ({ value: l, label: t(`problems.${l}`), count: all?.filter((p) => listOf(p) === l).length }))} />
      {failed ? (
        <>
          <Empty icon="alert">{t('admin.failed')}</Empty>
          <button className="btn ghost wide" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </>
      ) : !all ? (
        <p className="muted">{t('common.loading')}</p>
      ) : shown.length === 0 ? (
        <Empty icon="check">{t(`problems.none.${list}`)}</Empty>
      ) : (
        <ul className="list problems">
          {shown.map((p) => {
            const open = openId === p.fingerprint;
            return (
              <li key={p.fingerprint} className="item problem">
                <button className="item-main" aria-expanded={open} onClick={() => setOpenId(open ? null : p.fingerprint)}>
                  <span className="meal-text">
                    <span className="problem-place">
                      {p.level === 'crash' && <span className="badge warn">{t('problems.crash')}</span>}
                      {p.handled_at && p.open && <span className="badge warn">{t('problems.back')}</span>}
                      <span>{p.place}</span>
                    </span>
                    <span className="problem-message">{p.message}</span>
                    <span className="muted small">
                      {t('problems.times', { n: p.times })}
                      {p.people > 0 && ` · ${t('problems.people', { n: p.people })}`} · {ago(p.last_at)}
                    </span>
                  </span>
                </button>
                {open && (
                  <div className="problem-more">
                    <pre>{details(p)}</pre>
                    <div className="row gap wrap">
                      <button className="btn tiny primary" onClick={() => void mark(p, p.open)}>
                        {t(p.open ? 'problems.done' : 'problems.reopen')}
                      </button>
                      <button className="btn tiny ghost" onClick={() => void copy(p)}>
                        <Icon name="copy" size={14} /> {t('problems.copy')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
