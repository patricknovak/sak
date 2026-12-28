// "What did I miss?" written on the phone (docs/DEVELOPMENT.md §9.102). In the iPhone and iPad app, on a phone with
// Apple Intelligence, the catch-up is written by the phone's own model (ios/App/App/OnDeviceModelPlugin.swift) rather
// than by the league's voice on a server: it costs nothing, has no daily limit, and the messages go nowhere. This
// reads the same stretch of the main room the server would, hands it to the model in parts it can hold, and checks
// every line of the answer the way the server's is checked (cleanCatchUp: a line that points at no real message is a
// line the model made up). Anything short of a checked answer returns null, and the card asks the server as before.
import { supabase } from './supabase';
import { nativePlugin } from './nativePlugin';
import { isNativeApp, nativePlatform } from './platform';
import { keptFromAi } from '../../supabase/functions/garry/heard';
import { CATCH_MAX, CATCH_MIN, catchParts, catchSystemLocal, cleanCatchUp, localBudget, mergeCatchUps, type CatchLine, type CatchUp } from '../../supabase/functions/garry/catchup';

type Model = { available: () => Promise<{ ok?: boolean; context?: number }>; catchUp: (a: { instructions: string; prompt: string }) => Promise<unknown> };
let model: Promise<{ ask: Model['catchUp']; context: number } | null> | null = null;

// the phone's model, when this is the iPhone app on a phone that has it ready; asked once a visit
export function phoneModel(): Promise<{ ask: Model['catchUp']; context: number } | null> {
  if (!isNativeApp() || nativePlatform() !== 'ios') return Promise.resolve(null);
  // a way to compare the two on one phone: `sp-catchup` set to `server` keeps the server's
  try { if (localStorage.getItem('sp-catchup') === 'server') return Promise.resolve(null); } catch { /* private mode */ }
  model ??= nativePlugin<Model>('OnDeviceModel', ['available', 'catchUp']).then(async (p) => {
    if (!p) return null;
    const a = await p.available().catch(() => null);
    return a?.ok ? { ask: p.catchUp, context: Number(a.context) || 4096 } : null;
  });
  return model;
}

type Row = { id: number; team_id: number | null; kind: string; body: string | null; created_at: string; meta: unknown };

// `few`: under the number worth a catch-up (the member just reads them); null: not on this phone, too long for it, or
// its answer didn't pass the checking. `kept`: the ones whose writers keep them from the AI (heard.ts), which this one
// isn't given either
export async function catchUpOnPhone(a: { since: number; me: number; reader: string; room: string; bot: string; name: (team: number) => string | undefined }): Promise<{ result: CatchUp | null; few?: boolean; kept: number[] } | null> {
  const phone = await phoneModel();
  if (!phone) return null;
  // the rooms everyone reads, newest first so a long absence keeps its end: the server's own read (garry?task=catchup)
  const { data, error } = await supabase.from('messages').select('id,team_id,kind,body,meta,created_at')
    .gt('id', a.since).in('channel', ['general', 'draft']).eq('deleted', false).order('id', { ascending: false }).limit(CATCH_MAX);
  if (error) return null;
  const theirs = ((data ?? []) as Row[]).filter((m) => (m.body ?? '').trim() && m.team_id !== a.me).reverse(), kept = theirs.filter(keptFromAi).map((m) => m.id);
  const lines: CatchLine[] = theirs.filter((m) => !keptFromAi(m))
    .map((m) => ({ id: m.id, at: m.created_at, body: String(m.body), kind: m.kind === 'user' ? 'post' : m.kind === 'bot' ? 'voice' : 'league',
      who: m.kind === 'bot' ? a.bot : m.kind === 'user' ? a.name(m.team_id ?? 0) ?? 'A member' : 'The league' }));
  if (lines.length < CATCH_MIN) return { result: null, few: true, kept };
  const parts = catchParts(lines, localBudget(phone.context));
  if (!parts) return null;
  const got: CatchUp[] = [];
  for (const part of parts) {
    const raw = await phone.ask({ instructions: catchSystemLocal(a.reader, a.room), prompt: part.text }).catch(() => null);
    if (!raw) return null;
    got.push(cleanCatchUp(raw, part.ids));
  }
  const result = mergeCatchUps(got);
  return result.points.length + result.forYou.length ? { result, kept } : null;
}
