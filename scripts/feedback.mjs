/**
 * Read and answer the feedback people send from the app, and the errors it notes down.
 *
 *   node scripts/feedback.mjs setup                          make the reader token and feedback-setup.local.sql
 *   node scripts/feedback.mjs list [--all]                   new and planned feedback, as JSON
 *   node scripts/feedback.mjs pictures <id>                  save its pictures in feedback-pictures.local/
 *   node scripts/feedback.mjs answer <id> <status> [reply]   status: new | planned | done | declined
 *   node scripts/feedback.mjs errors [--all]                 errors nobody has dealt with, as JSON
 *   node scripts/feedback.mjs error-done <fingerprint> <last_received>   dealt with, as far as that report
 *
 * Every entry says whether it comes from an admin: a sender listed in .feedback-admins.local, a JSON array of the
 * "sender" values this script prints. Only the owner decides who is on it. No file means no admins.
 *
 * The token lives only in .feedback.local (not committed) and can do nothing but this.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const CONFIG = at('.feedback.local');
const ADMINS = at('.feedback-admins.local');
const PICTURES = at('feedback-pictures.local');
const SITE = 'https://jiangcl00.github.io/cooktell/';
const [cmd, ...args] = process.argv.slice(2);

/** the project URL and public key, as the published site uses them */
async function fromSite() {
  const html = await (await fetch(SITE)).text();
  const js = await (await fetch(SITE + html.match(/assets\/index-[^"]+\.js/)[0])).text();
  const url = js.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0];
  const key = js.match(/sb_publishable_[\w-]+/)?.[0];
  if (!url || !key) throw new Error('the published site is not connected to Supabase');
  return { url, key };
}

async function rpc(fn, body) {
  if (!existsSync(CONFIG)) throw new Error('run "node scripts/feedback.mjs setup" first');
  const { url, key, token } = JSON.parse(readFileSync(CONFIG, 'utf8'));
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({ p_token: token, ...body }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

try {
  if (cmd === 'setup') {
    const token = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')).token : randomBytes(32).toString('base64url');
    writeFileSync(CONFIG, JSON.stringify({ ...(await fromSite()), token }, null, 2));
    const hash = createHash('sha256').update(token).digest('hex');
    writeFileSync(
      at('feedback-setup.local.sql'),
      `${readFileSync(at('supabase/migrations/0005_feedback.sql'), 'utf8')}\n-- the review script on this computer may read the inbox (delete this row to stop it)\ninsert into public.feedback_readers (token_sha256) values ('${hash}') on conflict do nothing;\n`,
    );
    console.log('wrote feedback-setup.local.sql: run it once in the Supabase SQL Editor');
  } else if (cmd === 'list') {
    const admins = existsSync(ADMINS) ? JSON.parse(readFileSync(ADMINS, 'utf8')) : [];
    const rows = await rpc('feedback_inbox', { p_all: args.includes('--all') });
    console.log(JSON.stringify(rows.map((r) => ({ admin: admins.includes(r.sender), ...r })), null, 2));
  } else if (cmd === 'errors') {
    const rows = await rpc('error_inbox', {});
    console.log(JSON.stringify(args.includes('--all') ? rows : rows.filter((r) => r.open), null, 2));
  } else if (cmd === 'error-done' && /^[0-9a-f]{32}$/.test(args[0] ?? '') && !Number.isNaN(Date.parse(args[1] ?? ''))) {
    if (!(await rpc('error_answer', { p_fingerprint: args[0], p_seen: args[1] }))) throw new Error('no such error');
    console.log('saved');
  } else if (cmd === 'pictures' && /^[0-9a-f-]{36}$/.test(args[0] ?? '')) {
    mkdirSync(PICTURES, { recursive: true });
    const rows = await rpc('feedback_pictures', { p_id: args[0] });
    for (const r of rows) {
      const file = `${PICTURES}/${args[0]}-${r.n}.jpg`;
      writeFileSync(file, Buffer.from(r.b64, 'base64'));
      console.log(file);
    }
    if (!rows.length) console.log('no pictures');
  } else if (cmd === 'answer' && args.length >= 2) {
    const found = await rpc('feedback_answer', { p_id: args[0], p_status: args[1], p_reply: args[2] ?? null });
    if (!found) throw new Error('no feedback with that id');
    // closed: the server has deleted the pictures, so drop our copies too
    if (['done', 'declined'].includes(args[1]) && existsSync(PICTURES)) {
      for (const f of readdirSync(PICTURES)) if (f.startsWith(`${args[0]}-`)) rmSync(`${PICTURES}/${f}`);
    }
    console.log('saved');
  } else {
    console.error('usage: setup | list [--all] | pictures <id> | answer <id> <new|planned|done|declined> [reply] | errors [--all] | error-done <fingerprint> <last_received>');
    process.exitCode = 2;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
