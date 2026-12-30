import { useLeague } from '../lib/store';
import { rpc } from '../lib/supabase';
import { useBrand } from '../lib/brand';
import { bestBall, hasFeature, liveRoomOn, moneyShown, type Feature } from '../lib/features';
import { Toggle, useAction } from './ui';
import { said } from '../lib/plainWords';

// commissioner: what the league keeps on the site beyond the game. Each is optional; turning one off hides it and
// keeps everything already recorded, so turning it back on picks up where it left off. The live room starts on.
// `only` shows some of them (a pool's Host page has no money, fund or live room: only the page counts). The store app
// shows no dollars, so its two switches for them stay on the website (docs/DEVELOPMENT.md §9.70).
export function LeagueFeatures({ only }: { only?: string[] } = {}) {
  const { league, refresh } = useLeague();
  const brand = useBrand();
  const { busy, run } = useAction();
  const rows: { k: Feature | 'live_room' | 'usage' | 'bestball' | 'guillotine'; title: string; blurb: string }[] = [
    ...(moneyShown() ? [
      { k: 'money' as const, title: 'League money', blurb: said('Entry fees, the prize pots, payouts and who owes what, for everyone to see.') },
      { k: 'fund' as const, title: `The ${brand.fund}`, blurb: 'Money held for the league (cash, or shares priced each weekday), shared equally by the GMs.' },
    ] : []),
    { k: 'live_room', title: 'The live room', blurb: 'On game nights, the home page and the scoreboard show who’s watching, the night’s swings and the league’s reactions.' },
    { k: 'usage', title: 'Count which pages get opened', blurb: 'A daily count of opens per page, with no names, so the busiest pages get the work. Off, nothing is counted.' },
    // a points league only: categories have no single best lineup
    // a points league played for the season total only: the week's fewest points is what it cuts
    ...(league?.categories?.length || league?.format === 'h2h' ? [] : [{ k: 'guillotine' as const, title: 'The guillotine', blurb: 'Every Monday the team with the fewest points that week is cut, and its players hit free agency. The last team standing wins.' }]),
    ...(league?.categories?.length ? [] : [{ k: 'bestball' as const, title: 'Best ball', blurb: 'Each night counts the best lineup your players allowed, set once the games are over: nobody loses a night to a lineup left unset. It starts with the night being played; nights already scored stay as they were.' }]),
  ];
  return (
    <div className="card divide-y divide-white/[.06]">
      {rows.filter((r) => !only || only.includes(r.k)).map((r) => {
        const on = r.k === 'live_room' ? liveRoomOn(league) : r.k === 'usage' ? league?.features?.usage !== false : r.k === 'bestball' ? bestBall(league) : r.k === 'guillotine' ? league?.features?.guillotine === true : hasFeature(league, r.k);
        return (
          <div key={r.k} className="px-3 py-3">
            <Toggle row on={on} label={<><span className="block font-semibold">{r.title}</span><span className="block text-xs text-mute">{r.blurb}</span></>}
              onChange={(v) => { if (!busy) run(async () => {
                await rpc('commish_update_league', { p: { features: { [r.k]: v } } });
                await refresh(['league']);
              }, `${r.title} is ${v ? 'on' : 'off'}`); }} />
          </div>
        );
      })}
      {!only && <p className="px-3 py-2 text-[11px] text-mute">Turning one off hides it from the league and keeps what’s already recorded.</p>}
    </div>
  );
}
