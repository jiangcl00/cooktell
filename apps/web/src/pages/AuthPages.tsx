import { BUILTIN_RECIPES, createFamily, familyLabel, joinFamily, primaryFamily, report, sendLoginCode, verifyLoginCode, type Family } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Plate } from '../plate';
import { sayError } from '../say';
import { Icon, Segmented } from '../ui';
import { PrivacyLink } from './PrivacySheet';
import type { WelcomeKind } from './Welcome';

/** three dishes most people know, as the app draws them */
const PLATES = ['pepper-pork', 'tomato-egg', 'mapo-tofu'].map((id) => BUILTIN_RECIPES.find((r) => r.id === `builtin:${id}`)).filter((r) => r != null);

function Centered({ children }: { children: ReactNode }) {
  const { lang, setLang } = useI18n();
  return (
    <div className="auth">
      <div className="auth-lang">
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
      <div className="brand big">
        <img src="./favicon.svg" alt="" width={44} height={44} />
        <span>Cooktell</span>
      </div>
      {children}
    </div>
  );
}

export function Login({ sb, onTryDemo }: { sb: SupabaseClient; onTryDemo(): void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const digits = code.normalize('NFKC').replace(/\D/g, ''); // pasted as "5517 8681"
  const [err, setErr] = useState<string | null>(null);
  const invited = location.hash.startsWith('#join=');

  async function send(again = false) {
    setBusy(true);
    setErr(null);
    setResent(false);
    try {
      await sendLoginCode(sb, email.trim(), `${location.origin}${location.pathname}${location.hash.startsWith('#join=') ? location.hash : ''}`);
      setSent(true);
      setCode('');
      setResent(again);
    } catch (e) {
      report('login.send', e);
      setErr(sayError(t, e));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setErr(null);
    try {
      await verifyLoginCode(sb, email.trim(), digits);
    } catch (e) {
      report('login.verify', e);
      setErr(sayError(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Centered>
      <span className="auth-plates" aria-hidden="true">
        {PLATES.map((r, i) => (
          <Plate key={r.id} recipe={r} size={i === 1 ? 92 : 68} />
        ))}
      </span>
      <h1>{t(invited ? 'auth.invitedTitle' : 'auth.title')}</h1>
      <p className="muted">{t(invited ? 'auth.invitedSubtitle' : 'auth.subtitle')}</p>
      {!sent ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="field">
            <span>{t('auth.email')}</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn primary wide" disabled={busy || !email.includes('@')}>
            {t('auth.sendCode')}
          </button>
        </form>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <p className="banner ok">{t(resent ? 'auth.codeResent' : 'auth.codeSent', { email })}</p>
          <label className="field">
            <span>{t('auth.code')}</span>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          </label>
          <button className="btn primary wide" disabled={busy || digits.length < 6}>
            {t('auth.verify')}
          </button>
          <div className="row between">
            <button type="button" className="btn tiny ghost" onClick={() => setSent(false)}>
              {t('auth.back')}
            </button>
            <button type="button" className="btn tiny ghost" disabled={busy} onClick={() => void send(true)}>
              {t('auth.resend')}
            </button>
          </div>
        </form>
      )}
      {err && <p className="banner bad">{err}</p>}
      <button className="link" onClick={onTryDemo}>
        {t('auth.tryDemo')}
      </button>
      <PrivacyLink />
    </Centered>
  );
}

export function FamilySetup({
  sb,
  userId,
  email,
  families,
  initialCode,
  current,
  onBack,
  onDone,
  onSignOut,
}: {
  sb: SupabaseClient;
  userId: string;
  email: string;
  families: Family[];
  initialCode?: string;
  /** the family that was open before coming here, to go back to */
  current?: Family | null;
  onBack(): void;
  /** `kind` when the family is new to this person, not one picked from the list */
  onDone(f: Family, kind?: WelcomeKind): void;
  onSignOut(): void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'join' | 'create' | null>(initialCode ? null : 'create');
  const [familyName, setFamilyName] = useState(t('setup.defaultFamily'));
  const [myName, setMyName] = useState(email.split('@')[0] ?? '');
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const primary = primaryFamily(families, userId);

  async function submit() {
    if (!mode) return;
    const me = myName.trim() || email.split('@')[0] || '?';
    setBusy(true);
    setErr(null);
    try {
      const f = mode === 'create' ? await createFamily(sb, familyName.trim(), me) : await joinFamily(sb, code, me);
      onDone(f, mode);
    } catch (e) {
      report(`family.${mode}`, e);
      setErr(sayError(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Centered>
      {current && (
        <button className="btn ghost setup-back" onClick={onBack}>
          <Icon name="back" size={18} /> <span>{t('setup.back', { name: familyLabel(current, userId) })}</span>
        </button>
      )}
      {families.length > 0 && (
        <>
          <h2>{t('setup.choose')}</h2>
          <ul className="list">
            {families.map((f) => (
              <li key={f.id} className="item">
                <button className="item-main" onClick={() => onDone(f)}>
                  <span className="item-name">
                    {familyLabel(f, userId)}
                    {f.id === current?.id && <span className="badge soft">{t('setup.current')}</span>}
                    {f.id === primary?.id && <span className="badge soft">{t('setup.primary')}</span>}
                  </span>
                  {familyLabel(f, userId) !== f.name && <span className="item-sub muted small">{f.name}</span>}
                </button>
                <Icon name="chevron" />
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>{t(initialCode ? 'setup.invited' : 'setup.title')}</h2>
      {initialCode ? (
        // an invitation link gets passed on to friends too: say what joining means, and preselect nothing
        <div className="setup-options" role="group" aria-label={t('setup.invited')}>
          {(['join', 'create'] as const).map((m) => (
            <button
              key={m}
              className={mode === m ? 'on' : ''}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setErr(null);
              }}
            >
              <strong>{t(m === 'join' ? 'setup.optJoin' : 'setup.optCreate')}</strong>
              <small>{t(m === 'join' ? 'setup.optJoinHint' : 'setup.optCreateHint')}</small>
            </button>
          ))}
        </div>
      ) : (
        <Segmented<'join' | 'create'>
          value={mode ?? 'create'}
          onChange={setMode}
          options={[
            { value: 'create', label: t('setup.create') },
            { value: 'join', label: t('setup.join') },
          ]}
        />
      )}
      {mode && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode === 'create' ? (
            <label className="field">
              <span>{t('setup.familyName')}</span>
              <input value={familyName} maxLength={60} onChange={(e) => setFamilyName(e.target.value)} />
            </label>
          ) : (
            <label className="field">
              <span>{t('setup.code')}</span>
              <input className="code-input" value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" />
            </label>
          )}
          <label className="field">
            <span>{t('setup.myName')}</span>
            <input value={myName} maxLength={40} onChange={(e) => setMyName(e.target.value)} />
          </label>
          <button className="btn primary wide" disabled={busy || (mode === 'join' ? code.trim().length !== 6 : !familyName.trim())}>
            {mode === 'create' ? t('setup.createBtn') : t('setup.joinBtn')}
          </button>
        </form>
      )}
      {err && <p className="banner bad">{err}</p>}
      <button className="link" onClick={onSignOut}>
        {t('fam.signOut')}
      </button>
    </Centered>
  );
}
