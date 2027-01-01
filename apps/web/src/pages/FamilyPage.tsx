import { BUILTIN_RECIPES, EXTRA_NUTRIENTS, familyLabel, leaveFamily, primaryFamily, removeMember, report, rotateInviteCode, setDisplayName, type Family, type FamilySettings, type Member, type PersonalSettings } from '@cooktell/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { APP_VERSION, safeStorage } from '../config';
import { useI18n } from '../i18n';
import { InstallButton } from '../install';
import { NewsButton } from '../news';
import { useShared } from '../shared';
import { useFamily, useRepo, useRun, useSettings } from '../store';
import { Empty, Icon, Segmented, Sheet, Toggle, useFeedback } from '../ui';
import { AdminSheet } from './AdminSheet';
import { DeleteAccount } from './DeleteAccount';
import { PrivacyLink } from './PrivacySheet';
import { ProblemsSheet } from './ProblemsSheet';

export type Account =
  | { mode: 'local'; reset(): void; signIn?: () => void }
  | { mode: 'cloud'; sb: SupabaseClient; email: string; userId: string; families: Family[]; switchFamily(): void; signOut(): void; afterLeave(): void; deleteAccount(): Promise<void> };

/** whether this device last left the invitation open or closed */
const INVITE_KEY = 'cooktell.invite';

export function inviteLink(code: string): string {
  return `${location.origin}${location.pathname}#join=${code}`;
}

/** Foods the family does not eat: dishes that need them are not offered. */
function AvoidField({ avoid }: { avoid: string[] }) {
  const { t } = useI18n();
  const run = useRun();
  const [text, setText] = useState('');
  async function add() {
    const names = text.split(/[,，、;；\s]+/).filter(Boolean);
    for (const name of names) if (!(await run({ t: 'avoid.set', name, on: true }))) return;
    setText('');
  }
  return (
    <div className="field hidden-recipes">
      <span>{t('avoid.title')}</span>
      <form
        className="part-row"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('avoid.placeholder')} maxLength={80} aria-label={t('avoid.title')} />
        <button className="btn" type="submit" disabled={!text.trim()}>
          {t('inv.add')}
        </button>
      </form>
      {avoid.length > 0 && (
        <ul className="chips">
          {avoid.map((n) => (
            <li key={n}>
              <button className="chip day" onClick={() => void run({ t: 'avoid.set', name: n, on: false })} aria-label={`${t('common.delete')} ${n}`}>
                {n} <Icon name="x" size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">{t('avoid.hint')}</small>
    </div>
  );
}

/** the recorded walk through the welcome; made outside the app, see VIDEO_MB when it is replaced */
const VIDEO = './video/welcome.mp4';
const VIDEO_MB = 2;

/** The video is asked for only here, once someone wants to see it. */
function VideoSheet({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  return (
    <Sheet title={t('welcome.video')} onClose={onClose}>
      {failed ? (
        <Empty icon="play">{t('welcome.videoFailed')}</Empty>
      ) : (
        <video className="help-video" src={VIDEO} controls autoPlay muted playsInline onError={() => setFailed(true)} />
      )}
    </Sheet>
  );
}

export function FamilyPage({ account, replayWelcome }: { account: Account; replayWelcome(): void }) {
  const s = useFamily();
  const repo = useRepo();
  const { t, lang, setLang, title } = useI18n();
  const { toast, confirm } = useFeedback();
  const run = useRun();
  const settings = useSettings();
  const [watching, setWatching] = useState(false);
  const { waiting, problems } = useShared();
  const [reviewing, setReviewing] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const hiddenRecipes = settings.hiddenRecipes.map((id) => BUILTIN_RECIPES.find((r) => r.id === id)).filter((r) => r != null);
  const me = s.members.find((m) => m.user_id === s.userId);
  const [familyName, setFamilyName] = useState(s.family?.name ?? '');
  const [myName, setMyName] = useState(me?.display_name ?? '');
  const [nick, setNick] = useState(settings.familyNick);
  // the open family as it is on this phone, which may be ahead of the list
  const families = account.mode === 'cloud' ? account.families.map((f) => (f.id === s.family?.id ? s.family : f)) : [];
  const primary = primaryFamily(families, s.userId);
  // open while there is nobody else yet; afterwards the invitation is rarely needed
  const [inviting, setInviting] = useState(() => {
    const saved = safeStorage.getItem(INVITE_KEY);
    return saved ? saved === 'open' : s.members.length <= 1;
  });
  const toggleInvite = () => {
    safeStorage.setItem(INVITE_KEY, inviting ? 'closed' : 'open');
    setInviting(!inviting);
  };

  useEffect(() => setFamilyName(s.family?.name ?? ''), [s.family?.name]);
  useEffect(() => setMyName(me?.display_name ?? ''), [me?.display_name]);

  useEffect(() => setNick(settings.familyNick), [settings.familyNick]);

  const setMine = (patch: PersonalSettings) => void (s.userId && run({ t: 'mine.set', user: s.userId, settings: patch }));
  const setSetting = (patch: FamilySettings) => void run({ t: 'family.update', settings: patch });

  const invitation = s.family ? inviteLink(s.family.invite_code) : '';
  /** the app's address without the invitation code: whoever opens it starts a family of their own */
  const address = `${location.origin}${location.pathname}`;

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast(t('fam.copied'));
    } catch (e) {
      report('copyLink', e);
      window.prompt(t('fam.copyLink'), link);
    }
  }

  async function share(url: string, text: string) {
    try {
      await navigator.share({ title: 'Cooktell', text, url });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') report('shareLink', e); // that one: changed their mind
    }
  }

  async function signOut() {
    if (account.mode !== 'cloud') return;
    if (s.pending > 0 && !(await confirm(t('fam.signOutPending', { n: s.pending }), { ok: t('fam.signOut') }))) return;
    account.signOut();
  }

  async function rotate() {
    if (account.mode !== 'cloud' || !s.family) return;
    try {
      await rotateInviteCode(account.sb, s.family.id);
      await repo.refresh();
      toast(t('fam.rotated'));
    } catch (e) {
      report('family.newCode', e);
      toast(t('common.error', { msg: (e as Error).message }), { tone: 'error' });
    }
  }

  async function remove(m: Member) {
    if (account.mode !== 'cloud' || !s.family) return;
    if (!(await confirm(t('fam.removeConfirm', { name: m.display_name || '—' }), { danger: true, ok: t('fam.remove') }))) return;
    try {
      await removeMember(account.sb, s.family.id, m.user_id);
      await repo.refresh();
      toast(t('fam.removeDone'));
    } catch (e) {
      report('family.remove', e);
      toast(t('common.error', { msg: (e as Error).message }), { tone: 'error' });
    }
  }

  async function saveMyName() {
    if (account.mode !== 'cloud' || !s.family || myName.trim() === (me?.display_name ?? '')) return;
    try {
      await setDisplayName(account.sb, s.family.id, account.userId, myName.trim());
      await repo.refresh();
    } catch (e) {
      report('family.myName', e);
      toast(t('common.error', { msg: (e as Error).message }), { tone: 'error' });
    }
  }

  async function leave() {
    if (account.mode !== 'cloud' || !s.family) return;
    if (!(await confirm(t('fam.leaveConfirm', { name: familyLabel(s.family, s.userId) }), { danger: true, ok: t('fam.leave') }))) return;
    try {
      await leaveFamily(account.sb, s.family.id, account.userId);
      account.afterLeave();
    } catch (e) {
      report('family.leave', e);
      toast(t('common.error', { msg: (e as Error).message }), { tone: 'error' });
    }
  }

  return (
    <div className="page">
      <NewsButton card />
      {account.mode === 'cloud' && waiting != null && (
        <button className="pick-me quick-entry" onClick={() => setReviewing(true)}>
          <Icon name="check" size={20} />
          <span>
            {t('admin.entry')}
            <small>{waiting > 0 ? t('admin.waiting', { n: waiting }) : t('admin.nothing')}</small>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}
      {reviewing && account.mode === 'cloud' && <AdminSheet sb={account.sb} onClose={() => setReviewing(false)} />}
      {account.mode === 'cloud' && problems != null && (
        <button className="pick-me quick-entry" onClick={() => setFixing(true)}>
          <Icon name="alert" size={20} />
          <span>
            {t('problems.title')}
            <small>{problems > 0 ? t('problems.count', { n: problems }) : t('problems.nothing')}</small>
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}
      {fixing && account.mode === 'cloud' && <ProblemsSheet sb={account.sb} onClose={() => setFixing(false)} />}
      {account.mode === 'local' && (
        <section className="card info">
          <h3>{t('fam.demoTitle')}</h3>
          <p className="muted">{t('fam.demoBody')}</p>
          <div className="row gap wrap">
            <button
              className="btn ghost"
              onClick={async () => {
                if (await confirm(t('fam.resetConfirm'), { danger: true })) account.reset();
              }}
            >
              {t('fam.resetDemo')}
            </button>
            {account.signIn && (
              <button className="btn primary" onClick={account.signIn}>
                {t('auth.verify')}
              </button>
            )}
          </div>
        </section>
      )}

      <section className="card">
        <label className="field">
          <span>{t('fam.name')}</span>
          <input
            value={familyName}
            maxLength={60}
            onChange={(e) => setFamilyName(e.target.value)}
            onBlur={() => familyName.trim() && familyName.trim() !== s.family?.name && void run({ t: 'family.update', name: familyName.trim() })}
          />
        </label>

        {account.mode === 'cloud' && s.family && (
          <div className="invite">
            <button className="invite-head" aria-expanded={inviting} onClick={toggleInvite}>
              <span>{t('fam.invite')}</span>
              <Icon name="chevron" size={18} />
            </button>
            {inviting && (
              <>
                <div className="invite-code" aria-label="invite code">
                  {s.family.invite_code}
                </div>
                <p className="muted small">{t('fam.inviteHint')}</p>
                <div className="row gap wrap">
                  <button className="btn primary" onClick={() => void copy(invitation)}>
                    <Icon name="copy" size={16} /> {t('fam.copyLink')}
                  </button>
                  {'share' in navigator && (
                    <button className="btn ghost" onClick={() => void share(invitation, t('fam.inviteText', { name: s.family?.name ?? '' }))}>
                      <Icon name="share" size={16} /> {t('fam.share')}
                    </button>
                  )}
                  <button className="btn ghost" onClick={rotate}>
                    {t('fam.rotate')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <h4 className="section-title">{t('fam.members')}</h4>
        <ul className="members">
          {s.members.map((m) => (
            <li key={m.user_id}>
              <span className="avatar" aria-hidden="true">
                {(m.display_name || '?').slice(0, 1)}
              </span>
              <span className="grow">
                {m.display_name || '—'}
                {m.user_id === s.userId && <span className="muted small"> · {t('fam.me')}</span>}
              </span>
              {m.role === 'owner' && <span className="badge soft">{t('fam.owner')}</span>}
              {account.mode === 'cloud' && me?.role === 'owner' && m.user_id !== s.userId && (
                <button className="btn tiny ghost danger-text" aria-label={t('fam.removeName', { name: m.display_name || '—' })} onClick={() => void remove(m)}>
                  {t('fam.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>

      </section>

      <section className="card">
        <h4 className="section-title">{t('fam.mine')}</h4>
        <p className="muted small">{t('fam.mineHint')}</p>
        {account.mode === 'cloud' && (
          <label className="field">
            <span>{t('fam.myName')}</span>
            <input value={myName} maxLength={40} onChange={(e) => setMyName(e.target.value)} onBlur={saveMyName} />
          </label>
        )}
        {account.mode === 'cloud' && s.family && (
          <label className="field">
            <span>{t('fam.nick')}</span>
            <input
              value={nick}
              maxLength={60}
              placeholder={s.family.name}
              onChange={(e) => setNick(e.target.value)}
              onBlur={() => nick.trim() !== settings.familyNick && setMine({ familyNick: nick.trim() })}
            />
            <small className="muted">{t('fam.nickHint', { name: s.family.name })}</small>
          </label>
        )}
        {families.length > 1 && primary && s.family && (
          <div className="field">
            <span>{t('fam.primary')}</span>
            <div className="row gap primary-family">
              <b>{familyLabel(primary, s.userId)}</b>
              {primary.id !== s.family.id && (
                <button className="btn tiny soft" onClick={() => setMine({ primary: true, primaryAt: Date.now() })}>
                  {t('fam.primarySet', { name: familyLabel(s.family, s.userId) })}
                </button>
              )}
            </div>
            <small className="muted">{t(primary.id === s.family.id ? 'fam.primaryHere' : 'fam.primaryHint')}</small>
          </div>
        )}
        <Toggle checked={settings.health} onChange={(v) => setMine({ health: v })} label={`${t('health.title')} · ${t('health.toggle')}`} />
        {settings.health && (
          <div className="field hidden-recipes">
            <span>{t('health.more')}</span>
            <div className="chips">
              {EXTRA_NUTRIENTS.map((k) => {
                const on = settings.healthExtras.includes(k);
                return (
                  <button
                    key={k}
                    className={`chip day ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => setMine({ healthExtras: on ? settings.healthExtras.filter((x) => x !== k) : [...settings.healthExtras, k] })}
                  >
                    {on && <Icon name="check" size={12} />}
                    {t(`health.${k}`)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <small className="muted">{t('health.hint')}</small>
        <div className="field">
          <span>{t('fam.language')}</span>
          <Segmented
            value={lang}
            onChange={setLang}
            options={[
              { value: 'zh', label: '中文' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>
      </section>

      <section className="card">
        <h4 className="section-title">{t('fam.prefs')}</h4>
        <p className="muted small">{t('fam.prefsHint')}</p>
        <Toggle checked={settings.assumeStaples} onChange={(v) => setSetting({ assumeStaples: v })} label={t('fam.assumeStaples')} />
        <Toggle checked={settings.assumeAromatics} onChange={(v) => setSetting({ assumeAromatics: v })} label={t('fam.assumeAromatics')} />
        <Toggle
          checked={settings.homeGoods}
          onChange={(v) => setSetting({ homeGoods: v })}
          label={
            <>
              {t('home.toggle')}
              <small className="muted toggle-hint">{t('home.toggleHint')}</small>
            </>
          }
        />
        <Toggle checked={settings.hideBuiltin} onChange={(v) => setSetting({ hideBuiltin: v })} label={t('fam.hideBuiltin')} />
        <AvoidField avoid={settings.avoid} />
        {hiddenRecipes.length > 0 && (
          <div className="field hidden-recipes">
            <span>{t('fam.hiddenRecipes', { n: hiddenRecipes.length })}</span>
            <ul className="chips">
              {hiddenRecipes.map((r) => (
                <li key={r.id}>
                  <button
                    className="chip day"
                    onClick={() => void run({ t: 'recipe.hide', id: r.id, hidden: false })}
                    aria-label={`${t('fam.unhide')} ${title(r)}`}
                  >
                    {title(r)} <Icon name="eye" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {account.mode === 'cloud' && (
        <section className="card">
          <h4 className="section-title">{t('fam.account')}</h4>
          <p className="muted small">{t('fam.signedInAs', { email: account.email })}</p>
          <div className="row gap wrap">
            <button className="btn ghost" onClick={account.switchFamily}>
              {t('fam.switch')}
            </button>
            <button className="btn ghost" onClick={() => void signOut()}>
              {t('fam.signOut')}
            </button>
            <button className="btn ghost danger-text" onClick={leave}>
              {t('fam.leave')}
            </button>
          </div>
        </section>
      )}

      {account.mode === 'cloud' && (
        <section className="card">
          <h4 className="section-title">{t('fam.friend')}</h4>
          <p className="muted small">{t('fam.friendHint')}</p>
          <div className="row gap wrap">
            {'share' in navigator && (
              <button className="btn ghost" onClick={() => void share(address, t('fam.friendText'))}>
                <Icon name="share" size={16} /> {t('fam.share')}
              </button>
            )}
            <button className="btn ghost" onClick={() => void copy(address)}>
              <Icon name="copy" size={16} /> {t('fam.friendCopy')}
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h4 className="section-title">{t('fam.help')}</h4>
        <div className="row gap wrap">
          <button className="btn ghost" onClick={() => setWatching(true)}>
            <Icon name="play" size={16} /> {t('welcome.video')}
          </button>
          <button className="btn ghost" onClick={replayWelcome}>
            {t('welcome.replay')}
          </button>
          <NewsButton />
        </div>
        <small className="muted">{t('welcome.videoHint', { mb: VIDEO_MB })}</small>
        <InstallButton account={account.mode === 'cloud'} />
      </section>
      {deleting && account.mode === 'cloud' && <DeleteAccount email={account.email} remove={account.deleteAccount} onClose={() => setDeleting(false)} />}
      {watching && <VideoSheet onClose={() => setWatching(false)} />}

      <p className="muted small center">
        Cooktell {APP_VERSION} · {t('fam.aboutBody')}
      </p>
      <p className="small center page-links">
        <PrivacyLink />
        {account.mode === 'cloud' && (
          <button className="link danger-text" onClick={() => setDeleting(true)}>
            {t('account.delete')}
          </button>
        )}
      </p>
    </div>
  );
}
