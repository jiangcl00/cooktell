/**
 * A stand-in for Supabase on this computer, for the browser tests: sign-in by e-mailed code, the REST calls the app
 * makes, and realtime. The database is a real Postgres (PGlite, in memory) with the project's own migrations, so
 * row level security and the functions are the real ones. No real family, no e-mail and no internet are involved.
 *
 * Only what the app uses is here. It cannot tell whether the real project is set up correctly.
 * The "mailbox" for the tests: GET /test/code?email=… returns the last code sent to that address.
 * GET /test/admin?email=… makes that person an admin, which the app itself cannot do.
 */
import { PGlite } from '@electric-sql/pglite';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PORT = 4198;
const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url);
const TABLES = ['families', 'family_members', 'inventory_items', 'shopping_items', 'recipes', 'meal_plans', 'cook_log'];

// ---- database -------------------------------------------------------------------------------------------------

const db = new PGlite();
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text unique);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
// every change is noted down, to pass on to the devices that are listening
await db.exec(`
  create schema e2e;
  create table e2e.changes (n bigserial primary key, tbl text, type text, rec jsonb, old jsonb);
  create function e2e.note() returns trigger language plpgsql security definer as $$
  begin
    insert into e2e.changes (tbl, type, rec, old) values (tg_table_name, tg_op,
      case when tg_op <> 'DELETE' then to_jsonb(new) end, case when tg_op <> 'INSERT' then to_jsonb(old) end);
    return null;
  end $$;
  ${TABLES.map((t) => `create trigger e2e_note after insert or update or delete on public.${t} for each row execute function e2e.note();`).join('\n')}
`);

const columns = {}; // table → column → type
for (const c of (
  await db.query(`select c.relname t, a.attname name, format_type(a.atttypid, a.atttypmod) type
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped`)
).rows)
  (columns[c.t] ??= {})[c.name] = c.type;

/** Run as this user (null = not signed in), under row level security, in one transaction. */
const as = (user, work) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return work(tx);
  });

const known = (table, col) => {
  if (!columns[table]?.[col]) throw Object.assign(new Error(`unknown column ${table}.${col}`), { code: '42703' });
  return `"${col}"`;
};

/** ?family_id=eq.…&day=gte.…&order=…&limit=… as SQL; anything the app does not use today is refused, not ignored */
function filters(table, query, params) {
  const where = [];
  let tail = '';
  for (const [k, v] of query) {
    if (['select', 'on_conflict', 'columns'].includes(k)) continue;
    if (k === 'order') {
      tail = ` order by ${v.split(',').map((o) => `${known(table, o.split('.')[0])} ${o.includes('.desc') ? 'desc' : 'asc'}`)}${tail}`;
    } else if (k === 'limit') tail += ` limit ${Number(v)}`;
    else {
      const [, op, value] = /^(eq|gte|lte|in)\.(.*)$/s.exec(v) ?? [];
      if (!op) throw Object.assign(new Error(`filter not supported: ${k}=${v}`), { code: 'PGRST100' });
      const col = known(table, k);
      const one = (x) => `$${params.push(x)}::text::${columns[table][k]}`;
      const list = () => value.slice(1, -1).split(',').map((x) => one(x.replace(/^"|"$/g, '')));
      where.push(op === 'in' ? `${col} in (${list()})` : `${col} ${{ eq: '=', gte: '>=', lte: '<=' }[op]} ${one(value)}`);
    }
  }
  return (where.length ? ` where ${where.join(' and ')}` : '') + tail;
}

async function rest(user, method, table, query, prefer, body) {
  if (!columns[table]) throw Object.assign(new Error(`no table ${table}`), { code: '42P01' });
  const params = [];
  let sql;
  if (method === 'GET') sql = `select to_jsonb(x) j from (select * from public.${table}${filters(table, query, params)}) x`;
  else {
    const rows = Array.isArray(body) ? body : [body ?? {}];
    const cols = [...new Set(rows.flatMap(Object.keys))].map((c) => known(table, c));
    if (method === 'POST') {
      params.push(JSON.stringify(rows));
      sql = `insert into public.${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::public.${table}, $1::text::jsonb)`;
      const key = (query.get('on_conflict') ?? 'id').split(',').map((c) => known(table, c));
      if (/ignore-duplicates/.test(prefer)) sql += ` on conflict (${key}) do nothing`;
      if (/merge-duplicates/.test(prefer)) sql += ` on conflict (${key}) do update set ${cols.map((c) => `${c} = excluded.${c}`)}`;
    } else if (method === 'PATCH') {
      params.push(JSON.stringify(rows[0]));
      sql = `update public.${table} set (${cols}) = (select ${cols} from jsonb_populate_record(null::public.${table}, $1::text::jsonb))${filters(table, query, params)}`;
      if (cols.length === 1) sql = sql.replace(`set (${cols}) =`, `set ${cols} =`);
    } else sql = `delete from public.${table}${filters(table, query, params)}`;
    if (/return=representation/.test(prefer)) sql += ` returning to_jsonb(${table}.*) j`;
  }
  return (await as(user, (tx) => tx.query(sql, params))).rows.map((r) => r.j);
}

async function rpc(user, name, args) {
  const given = Object.keys(args);
  const { rows } = await db.query(
    `select coalesce(proargnames, '{}') names, pronargs n, pronargdefaults d, prorettype = 'void'::regtype void, proretset many,
       array(select format_type(t, null) from unnest(proargtypes) t) types
     from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`,
    [name],
  );
  const f = rows.find((r) => {
    const names = r.names.slice(0, r.n);
    return given.every((g) => names.includes(g)) && names.slice(0, r.n - r.d).every((x) => given.includes(x));
  });
  if (!f) throw Object.assign(new Error(`no function ${name}(${given})`), { code: 'PGRST202' });
  const params = [];
  const call = given.map((g) => {
    const type = f.types[f.names.indexOf(g)];
    const v = args[g];
    if (type.endsWith('[]')) return `${g} => array(select jsonb_array_elements_text($${params.push(JSON.stringify(v))}::text::jsonb))::${type}`;
    return `${g} => $${params.push(v == null ? null : typeof v === 'object' ? JSON.stringify(v) : String(v))}::text::${type}`;
  });
  const sql = f.void ? `select public.${name}(${call})` : `select to_jsonb(r) j from public.${name}(${call}) r`;
  const res = await as(user, (tx) => tx.query(sql, params));
  return f.void ? undefined : f.many ? res.rows.map((r) => r.j) : (res.rows[0]?.j ?? null);
}

// ---- sign-in ---------------------------------------------------------------------------------------------------

const codes = new Map(); // e-mail → last code
const refresh = new Map(); // refresh token → user
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function session(user) {
  const now = Math.floor(Date.now() / 1000);
  const refresh_token = randomUUID();
  refresh.set(refresh_token, user);
  return {
    access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', iat: now, exp: now + 3600 })}.e2e`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token,
    user: { ...user, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
}

function userOf(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return claims.exp * 1000 > Date.now() ? claims.sub : null;
  } catch {
    return null; // the public key: nobody is signed in
  }
}

async function auth(path, body) {
  const bad = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });
  if (path === 'otp') {
    codes.set(body.email, String(randomInt(1e7, 1e8)));
    return { status: 200, body: {} };
  }
  if (path === 'verify') {
    if (!body.token || codes.get(body.email) !== body.token) return bad(403, 'otp_expired', 'Token has expired or is invalid');
    codes.delete(body.email);
    const { rows } = await db.query(
      `insert into auth.users values ($1, $2) on conflict (email) do update set email = excluded.email returning id, email`,
      [randomUUID(), body.email],
    );
    return { status: 200, body: session(rows[0]) };
  }
  if (path === 'token') {
    const user = refresh.get(body.refresh_token);
    refresh.delete(body.refresh_token);
    return user ? { status: 200, body: session(user) } : bad(400, 'refresh_token_not_found', 'Invalid Refresh Token');
  }
  if (path === 'logout') return { status: 204 };
  return bad(404, 'not_found', path);
}

// ---- realtime --------------------------------------------------------------------------------------------------

const listeners = new Set(); // { send, topic, joinRef, user, wants: [{ id, event, table, filter }] }

/** Tell every listening device what changed, but only rows it may see. */
let telling = Promise.resolve();
const tell = () => (telling = telling.then(broadcast, broadcast));
async function broadcast() {
  const { rows } = await db.query('delete from e2e.changes returning *');
  for (const c of rows.sort((a, b) => Number(a.n) - Number(b.n))) {
    for (const l of [...listeners]) {
      const row = c.rec ?? c.old;
      const ids = l.wants
        .filter((w) => w.table === c.tbl && (w.event === '*' || w.event === c.type))
        .filter((w) => {
          if (!w.filter || c.type === 'DELETE') return true;
          const [, col, value] = /^(\w+)=eq\.(.*)$/.exec(w.filter);
          return String(row[col]) === value;
        })
        .map((w) => w.id);
      if (!ids.length) continue;
      if (c.type !== 'DELETE') {
        const [col, value] = c.tbl === 'families' ? ['id', row.id] : ['family_id', row.family_id];
        const may = await as(l.user, (tx) => tx.query(`select 1 from public.${c.tbl} where ${col} = $1 limit 1`, [value])).catch(() => ({ rows: [] }));
        if (!may.rows.length) continue;
      }
      // like the real one, a deletion only says which row it was
      const old = c.type === 'DELETE' ? (row.id ? { id: row.id } : { family_id: row.family_id, user_id: row.user_id }) : {};
      const data = { schema: 'public', table: c.tbl, type: c.type, commit_timestamp: new Date().toISOString(), columns: [], record: c.rec ?? {}, old_record: old, errors: null };
      l.send([l.joinRef, null, l.topic, 'postgres_changes', { ids, data }]);
    }
  }
}

function onMessage(conn, [joinRef, ref, topic, event, payload]) {
  const reply = (response = {}) => conn.send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]);
  if (event === 'phx_join') {
    const wants = (payload.config?.postgres_changes ?? []).map((w, i) => ({ ...w, id: i + 1 }));
    const l = { send: conn.send, topic, joinRef, user: userOf(payload.access_token ?? ''), wants };
    conn.topics.set(topic, l);
    listeners.add(l);
    return reply({ postgres_changes: wants });
  }
  const l = conn.topics.get(topic);
  if (event === 'access_token' && l) l.user = userOf(payload.access_token ?? '');
  if (event === 'phx_leave' && l) {
    listeners.delete(l);
    conn.topics.delete(topic);
  }
  if (event === 'phx_leave' || event === 'heartbeat') reply();
}

/** The few parts of the WebSocket protocol that text messages need. */
function webSocket(req, socket) {
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const frame = (op, data) => {
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.alloc(10);
    if (n >= 65536) {
      head[0] = 0x80 | op;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(n), 2);
    }
    if (socket.writable) socket.write(Buffer.concat([head, data]));
  };
  const conn = { topics: new Map(), send: (m) => frame(1, Buffer.from(JSON.stringify(m))) };
  const gone = () => conn.topics.forEach((l) => listeners.delete(l));
  let buf = Buffer.alloc(0);
  let parts = [];
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 6) {
      let n = buf[1] & 127;
      let at = 2;
      if (n === 126) [n, at] = [buf.readUInt16BE(2), 4];
      else if (n === 127) {
        if (buf.length < 10) return;
        [n, at] = [Number(buf.readBigUInt64BE(2)), 10];
      }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4);
      const data = Buffer.from(buf.subarray(at + 4, at + 4 + n)).map((b, i) => b ^ mask[i & 3]);
      const [op, last] = [buf[0] & 15, buf[0] & 128];
      buf = buf.subarray(at + 4 + n);
      if (op === 8) return socket.end(Buffer.from([0x88, 0]));
      if (op === 9) frame(10, data);
      if (op > 2) continue;
      parts.push(data);
      if (!last) continue;
      onMessage(conn, JSON.parse(Buffer.concat(parts).toString()));
      parts = [];
    }
  });
  socket.on('close', gone);
  socket.on('error', gone);
}

// ---- http ------------------------------------------------------------------------------------------------------

const STATUS = { 42501: 403, 28000: 403, 23505: 409, 23503: 409, '42P01': 404, PGRST202: 404 };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const answer = (status, body) => {
    res.writeHead(status, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-max-age': '600',
      'content-type': 'application/json',
    });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  try {
    if (req.method === 'OPTIONS') return answer(204);
    let text = '';
    for await (const part of req.setEncoding('utf8')) text += part;
    const body = text ? JSON.parse(text) : undefined;
    const [, area, , what, name] = url.pathname.split('/');
    if (url.pathname === '/test/code') return answer(200, codes.get(url.searchParams.get('email')) ?? null);
    if (url.pathname === '/test/admin') {
      await db.query('insert into public.app_admins (user_id) select id from auth.users where email = $1', [url.searchParams.get('email')]);
      return answer(200, null);
    }
    if (area === 'auth') {
      const r = await auth(what, body);
      return answer(r.status, r.body);
    }
    if (area !== 'rest') return answer(url.pathname === '/' ? 200 : 404, {});
    const user = userOf((req.headers.authorization ?? '').replace('Bearer ', ''));
    const result = what === 'rpc' ? await rpc(user, name, body ?? {}) : await rest(user, req.method, what, url.searchParams, req.headers.prefer ?? '', body);
    if (req.method !== 'GET') void tell();
    if (result === undefined || (req.method !== 'GET' && what !== 'rpc' && !/return=representation/.test(req.headers.prefer ?? ''))) return answer(204);
    answer(req.method === 'POST' && what !== 'rpc' ? 201 : 200, result);
  } catch (e) {
    answer(STATUS[e.code] ?? 400, { code: e.code ?? 'e2e', message: e.message, details: null, hint: null });
  }
});
server.on('upgrade', webSocket);
server.listen(PORT, 'localhost', () => console.log(`stand-in cloud on ${PORT}`));
