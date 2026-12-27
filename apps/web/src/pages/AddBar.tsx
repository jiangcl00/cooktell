import { cutsOf, searchIngredients } from '@cooktell/core';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Icon } from '../ui';

/** Nobody finds the microphone on the keyboard by themselves, or knows it can all be said at once. */
export function SayHint() {
  const { t } = useI18n();
  return (
    <p className="say-hint">
      <Icon name="mic" size={15} /> <span>{t('say.hint')}</span>
    </p>
  );
}

const SEP = /[,，、;；\n]/;

/** One text box that accepts several items at once ("鸡蛋 6个、番茄 3个") with catalog suggestions for the last one. */
export function AddBar({ placeholder, button, onSubmit }: { placeholder: string; button: string; onSubmit(text: string): Promise<boolean> }) {
  const { t, lang } = useI18n();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const parts = text.split(SEP);
  const last = parts[parts.length - 1].trim();
  const lastName = last.replace(/[\d.]+.*$/, '').trim();
  const sugg = lastName && !/\d/.test(last) ? searchIngredients(lastName, lang, 6).filter((i) => i[lang] !== lastName) : [];

  // "牛肉" typed: offer 牛腱, 牛腩 …, also when an amount is already there
  const cuts = lastName ? cutsOf(lastName) : [];

  function pickCut(word: string) {
    const seg = parts[parts.length - 1];
    setText(text.slice(0, text.length - seg.length) + (last === lastName ? `${word} ` : seg.replace(lastName, word)));
  }

  function pick(word: string) {
    const head = text.slice(0, text.length - parts[parts.length - 1].length);
    setText(`${head}${word} `);
  }

  async function submit() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await onSubmit(text);
    setBusy(false);
    if (ok) setText('');
  }

  return (
    <div className="addbar">
      <form
        className="addbar-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} enterKeyHint="done" aria-label={placeholder} />
        <button className="btn primary" type="submit" disabled={busy || !text.trim()}>
          <Icon name="plus" size={18} />
          <span>{button}</span>
        </button>
      </form>
      {cuts.length > 0 && (
        <div className="chips suggest">
          <span className="muted small cuts-lead">{t('cuts.which')}</span>
          {cuts.map((i) => (
            <button key={i.key} type="button" className="chip" onClick={() => pickCut(i[lang])}>
              {i[lang]}
            </button>
          ))}
        </div>
      )}
      {cuts.length === 0 && sugg.length > 0 && (
        <div className="chips suggest">
          {sugg.map((i) => (
            <button key={i.key} type="button" className="chip" onClick={() => pick(i[lang])}>
              {i[lang]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
