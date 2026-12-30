// Is the live line taken? (docs/DEVELOPMENT.md §9.168) A line is taken whole or not at all, so one table on it that can't be
// listened to leaves every open app without live numbers, and all a member sees of it is a chip that says Not live. This asks
// the live project for every table the site listens to, on the site's public key, and waits for the database's own answer.
// Run by .github/workflows/uptime.yml; it hears no rows (a stranger is told nothing) and changes none.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listenedTo } from './live-tables.mjs';

const env = readFileSync(fileURLToPath(new URL('../.env', import.meta.url)), 'utf8');
const said = (k) => process.env[k] || new RegExp(`^${k}=(.*)$`, 'm').exec(env)?.[1].trim();
const url = said('VITE_SUPABASE_URL'), key = said('VITE_SUPABASE_ANON_KEY'), { tables } = listenedTo();

const answer = await new Promise((done) => {
  const line = new WebSocket(`${url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`);
  let told = false; // closing it says it closed, which is no news by then
  const over = (why) => { if (told) return; told = true; clearTimeout(late); done(why); line.close(); };
  const late = setTimeout(() => over('no answer in 30 seconds'), 30_000);
  line.onerror = () => over('couldn’t be opened');
  line.onclose = () => over('closed before it was answered');
  line.onopen = () => line.send(JSON.stringify({ topic: 'realtime:live-line-check', event: 'phx_join', ref: '1', join_ref: '1',
    payload: { config: { broadcast: { ack: false, self: false }, presence: { key: '', enabled: false }, private: false,
      postgres_changes: tables.map((table) => ({ event: '*', schema: 'public', table })), postgres_changes_options: { wait: true } } } }));
  line.onmessage = (m) => {
    const { event, ref, payload } = JSON.parse(m.data);
    if (event !== 'phx_reply' || ref !== '1') return;
    over(payload.status === 'ok' && payload.response?.postgres_changes?.length === tables.length ? null : payload.response?.reason ?? 'turned down without a reason');
  };
});
if (answer) { console.error(`the live line is down: ${answer}`); process.exit(1); }
console.log(`the live line is taken, all ${tables.length} tables of it: ${tables.join(', ')}`);
