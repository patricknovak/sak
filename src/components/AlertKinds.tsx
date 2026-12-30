// What rings your phone (migration 400, docs/DEVELOPMENT.md §9.78): a switch per group of alert, for this seat on
// every phone and browser that has alerts on. Off silences the buzz only; the bell in the app still lists it. Shows
// nothing before the database has the table.
import { useEffect, useState } from 'react';
import { useLeague } from '../lib/store';
import { rpc, supabase } from '../lib/supabase';
import { ALERT_GROUPS } from '../../supabase/functions/_shared/alertGroups';
import { haptic } from '../lib/native';
import { useToast } from './ui';
import { thisDevice } from '../lib/platform';
import { said } from '../lib/plainWords';

export function AlertKinds() {
  const { me, kind, league } = useLeague();
  const toast = useToast();
  const [muted, setMuted] = useState<string[] | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    if (!me) return;
    let live = true;
    supabase.from('push_prefs').select('muted').eq('team_id', me.id).maybeSingle()
      .then(({ data, error }) => { if (live) setMuted(error ? null : ((data?.muted as string[] | undefined) ?? [])); }, () => {});
    return () => { live = false; };
  }, [me?.id, league?.league_id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me || muted === null) return null;
  const groups = ALERT_GROUPS.filter((g) => g.for === 'both' || g.for === (kind === 'predict' ? 'predict' : 'fantasy'));
  const flip = async (id: string) => {
    if (busy) return;
    const next = muted.includes(id) ? muted.filter((x) => x !== id) : [...muted, id];
    setBusy(id); setMuted(next); haptic('light');
    try { setMuted((await rpc<string[]>('push_prefs_set', { p_muted: next })) ?? next); }
    catch (e) { setMuted(muted); toast((e as Error).message.replace(/^.*?ERROR:\s*/, ''), 'err'); }
    finally { setBusy(''); }
  };
  return (
    <div className="card mt-2 overflow-hidden">
      <div className="px-3 pb-1 pt-3">
        <div className="text-sm font-bold">What rings your {thisDevice()}</div>
        <p className="mt-0.5 text-xs text-mute">For every device where you’ve turned alerts on. Switched off, it still shows under the bell in the app.</p>
      </div>
      <div className="divide-y divide-white/[.06]">
        {groups.map((g) => {
          const on = !muted.includes(g.id);
          return (
            <button key={g.id} type="button" role="switch" aria-checked={on} aria-label={g.title} onClick={() => flip(g.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-white/[.03]">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{g.title}</span>
                <span className="mt-0.5 block text-xs leading-snug text-mute">{kind === 'predict' && g.id === 'results' ? 'A question settles, and the week’s winners.' : said(g.blurb)}</span>
              </span>
              <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-gold' : 'bg-white/15'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
