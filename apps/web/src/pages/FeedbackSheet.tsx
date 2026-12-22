import { uuid, type FeedbackEntry, type FeedbackKind } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { APP_VERSION } from '../config';
import { useI18n } from '../i18n';
import { useRun } from '../store';
import { Segmented, Sheet, useFeedback } from '../ui';

const KINDS: FeedbackKind[] = ['bug', 'idea', 'other'];

/** Write to the people who make the app, and see what became of earlier messages. `sb` is null in the local demo. */
export function FeedbackSheet({ sb, page, onClose }: { sb: SupabaseClient | null; page: string; onClose(): void }) {
  const { t, lang, ago } = useI18n();
  const { toast } = useFeedback();
  const run = useRun();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<FeedbackEntry[]>([]);

  useEffect(() => {
    if (!sb) return;
    let gone = false;
    void sb
      .from('feedback')
      .select('id, kind, body, status, reply, created_at')
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (!gone && data) setMine(data as FeedbackEntry[]);
      });
    return () => {
      gone = true;
    };
  }, [sb]);

  async function send() {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    const ok = await run({
      t: 'feedback.send',
      id: uuid(),
      kind,
      body: text,
      context: {
        version: APP_VERSION,
        page,
        lang,
        screen: `${window.innerWidth}x${window.innerHeight}`,
        installed: String(matchMedia('(display-mode: standalone)').matches),
        device: navigator.userAgent.slice(0, 200),
      },
    });
    setBusy(false);
    if (!ok) return; // the text stays, so nothing has to be typed again
    toast(t('fb.sent'));
    onClose();
  }

  return (
    <Sheet
      title={t('fb.title')}
      onClose={onClose}
      footer={
        <button className="btn primary wide" onClick={() => void send()} disabled={!body.trim() || busy}>
          {t('fb.send')}
        </button>
      }
    >
      <Segmented<FeedbackKind> value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t(`fb.kind.${k}`) }))} />
      <label className="field">
        <span>{t('fb.body')}</span>
        <textarea rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t(kind === 'bug' ? 'fb.hintBug' : 'fb.hintIdea')} />
      </label>
      <p className="muted small">{t('fb.attached')}</p>
      {mine.length > 0 && (
        <>
          <h4 className="section-title">{t('fb.mine')}</h4>
          <ul className="fb-list">
            {mine.map((f) => (
              <li key={f.id}>
                <p className="fb-body">{f.body}</p>
                <p className="muted small">
                  <span className={`fb-status ${f.status}`}>{t(`fb.status.${f.status}`)}</span> · {ago(f.created_at)}
                </p>
                {f.reply && <p className="fb-reply">{f.reply}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
