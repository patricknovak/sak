// The game night (a pool's game day, §9.83) on the Lock Screen, on or off (the iPhone app only, src/lib/liveNight.ts). On unless switched off
// here; the phone's own Settings can also keep Live Activities off for the app.
import { useState } from 'react';
import { useLeague } from '../lib/store';
import { lockNightHere, lockNightOn, setLockNight, useStartsItself } from '../lib/liveNight';
import { haptic } from '../lib/native';

export function LockNightRow() {
  const { kind } = useLeague();
  const [on, setOn] = useState(lockNightOn);
  const byItself = useStartsItself();
  if (!lockNightHere()) return null;
  const pool = kind === 'predict';
  const flip = () => { setLockNight(!on); setOn(!on); haptic('light'); };
  return (
    <button type="button" role="switch" aria-checked={on} onClick={flip} className="card mt-2 flex w-full items-center gap-3 px-3 py-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{pool ? 'Game day on your Lock Screen' : 'Game night on your Lock Screen'}</span>
        <span className="mt-0.5 block text-xs text-mute">{pool ? 'Your place in the pool and the scores while its games are on, without opening the app.' : 'Your points and your place while your players are on the ice, without opening the app.'}{on && byItself ? (pool ? ' It comes up by itself when the first game starts.' : ' It comes up by itself when the first of them plays.') : ''}</span>
      </span>
      <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-gold' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}
