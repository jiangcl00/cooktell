import { PRIVACY, PRIVACY_DATE } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Segmented, Sheet } from '../ui';

function PrivacyText() {
  const { t, lang } = useI18n();
  return (
    <div className="privacy">
      <p className="muted small">{t('privacy.date', { date: PRIVACY_DATE })}</p>
      {PRIVACY[lang].map((s) => (
        <section key={s.title}>
          <h3>{s.title}</h3>
          <ul>
            {s.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A link that opens the text over whatever is there. */
export function PrivacyLink() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>
        {t('privacy.title')}
      </button>
      {open && (
        <Sheet title={t('privacy.title')} onClose={() => setOpen(false)}>
          <PrivacyText />
        </Sheet>
      )}
    </>
  );
}

/** The address to give to others, such as an app store. */
export const PRIVACY_HASH = '#/privacy';

/** The text on a page of its own, for whoever comes by that address. */
export function PrivacyPage() {
  const { t, lang, setLang } = useI18n();
  return (
    <main className="privacy-page">
      <div className="row between">
        <h1>{t('privacy.title')}</h1>
        <Segmented
          small
          value={lang}
          onChange={setLang}
          options={[
            { value: 'zh', label: '中文' },
            { value: 'en', label: 'EN' },
          ]}
        />
      </div>
      <PrivacyText />
      <button className="btn ghost" onClick={() => (location.hash = '#/cook')}>
        {t('privacy.toApp')}
      </button>
    </main>
  );
}
