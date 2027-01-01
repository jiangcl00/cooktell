import { report } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Sheet, useFeedback } from '../ui';

/** Says what goes and what stays, and wants a word typed: there is no way back. */
export function DeleteAccount({ email, remove, onClose }: { email: string; remove(): Promise<void>; onClose(): void }) {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const word = t('account.word');
  const sure = typed.trim().toLowerCase() === word.toLowerCase();

  async function go() {
    if (!sure || busy) return;
    setBusy(true);
    try {
      await remove();
      toast(t('account.deleted'));
    } catch (e) {
      report('account.delete', e);
      toast(t('account.failed'), { tone: 'error' });
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={t('account.delete')}
      onClose={onClose}
      footer={
        <button className="btn danger wide" disabled={!sure || busy} onClick={() => void go()}>
          {t('account.deleteNow')}
        </button>
      }
    >
      <p>{t('account.which', { email })}</p>
      <h4 className="section-title">{t('account.goes')}</h4>
      <ul className="plain-list">
        {(['account.goes1', 'account.goes2', 'account.goes3'] as const).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <h4 className="section-title">{t('account.stays')}</h4>
      <ul className="plain-list">
        {(['account.stays1', 'account.stays2'] as const).map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <label className="field">
        <span>{t('account.type', { word })}</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoComplete="off" placeholder={word} />
      </label>
    </Sheet>
  );
}
