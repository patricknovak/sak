// Voice and video for draft night. Two ways in: a call link the commish pasted (Google Meet, FaceTime,
// Discord, whatever the group uses) or the built-in room, which is a Jitsi Meet call embedded in the draft
// page (free, no account or app needed, works in the phone browser). Jitsi's public server asks the first
// person in to sign in with Google or GitHub so the room has a moderator (the sign-in popup is blocked inside an
// iframe on some phones, so the commish gets a "Host the room" link that opens the room in its own tab); everyone
// after just joins.
import { useEffect, useRef, useState } from 'react';
import { Mic, PhoneOff, Video, ExternalLink } from 'lucide-react';
import { useLeague } from '../lib/store';
import { useBrand } from '../lib/brand';
import { callRoomShown } from '../lib/features';

declare global { interface Window { JitsiMeetExternalAPI?: new (domain: string, opts: Record<string, unknown>) => { dispose: () => void; executeCommand: (c: string, ...a: unknown[]) => void } } }

// the commissioner can name the room; otherwise it is the league's own (SaK keeps the name it has always had, every
// other league gets one with its id in it, so two leagues drafting the same night never meet in one call)
export const jitsiRoom = (info: Record<string, unknown> | undefined, season: string | undefined, league?: number) => {
  if (typeof info?.call_room === 'string' && info.call_room) return info.call_room;
  const yr = (season ?? '').replace(/[^0-9]/g, '');
  return !league || league === 1 ? `SaKKeeperLeagueDraft${yr}` : `SuperPoolsDraft${league}x${yr}`;
};
export const callLink = (info: Record<string, unknown> | undefined) => (typeof info?.call_url === 'string' && info.call_url ? info.call_url : null);

// is there a call to offer here: the commissioner's own link anywhere, the built-in room on the site only
export const callOffered = (info: Record<string, unknown> | undefined) => !!callLink(info) || callRoomShown();

let scriptLoading: Promise<void> | null = null;
const loadJitsi = () => scriptLoading ??= new Promise<void>((res, rej) => {
  if (window.JitsiMeetExternalAPI) return res();
  const s = document.createElement('script'); s.src = 'https://meet.jit.si/external_api.js'; s.async = true;
  s.onload = () => res(); s.onerror = () => { scriptLoading = null; rej(new Error('Couldn’t load the call. Open it in a new tab instead.')); };
  document.head.appendChild(s);
});

export function DraftCall({ tall }: { tall?: boolean }) {
  const { me, league } = useLeague();
  const brand = useBrand();
  const link = callLink(league?.info);
  const room = jitsiRoom(league?.info, league?.season, league?.league_id);
  const [joined, setJoined] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{ dispose: () => void } | null>(null);
  const jitsiUrl = `https://meet.jit.si/${room}#userInfo.displayName="${encodeURIComponent(me?.gm_name ?? 'GM')}"&config.startWithVideoMuted=true`;

  useEffect(() => {
    if (!joined || !box.current) return;
    let dead = false;
    loadJitsi().then(() => {
      if (dead || !box.current || !window.JitsiMeetExternalAPI) return;
      api.current = new window.JitsiMeetExternalAPI('meet.jit.si', {
        roomName: room, parentNode: box.current, width: '100%', height: '100%',
        userInfo: { displayName: me?.gm_name ?? 'GM' },
        configOverwrite: { startWithVideoMuted: true, startWithAudioMuted: false, prejoinConfig: { enabled: false }, disableDeepLinking: true, subject: `${brand.short} draft night`, toolbarButtons: ['microphone', 'camera', 'hangup', 'tileview', 'settings', 'fullscreen', 'participants-pane'] },
        interfaceConfigOverwrite: { MOBILE_APP_PROMO: false, SHOW_JITSI_WATERMARK: false, SHOW_CHROME_EXTENSION_BANNER: false },
      });
    }).catch((e: Error) => setErr(e.message));
    return () => { dead = true; api.current?.dispose(); api.current = null; };
  }, [joined, room]); // eslint-disable-line react-hooks/exhaustive-deps

  if (link) {
    return (
      <div className="card flex items-center gap-3 p-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300"><Video size={20} /></div>
        <div className="min-w-0 flex-1 text-sm"><div className="font-semibold">Draft night call</div><div className="truncate text-xs text-mute">{link.replace(/^https?:\/\//, '')}</div></div>
        <a href={link} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm shrink-0"><Mic size={14} /> Join <ExternalLink size={11} className="opacity-60" /></a>
      </div>
    );
  }
  if (!callRoomShown()) return null;
  return (
    <div className={`card overflow-hidden ${tall && joined ? 'flex min-h-[320px] flex-1 flex-col' : ''}`}>
      {!joined ? (
        // the words get the card's width; the buttons sit beside them on a wide screen and under them on a phone
        <div className="flex flex-wrap items-center gap-3 p-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300"><Video size={20} /></div>
          <div className="min-w-0 flex-1 basis-56 text-sm">
            <div className="font-semibold">Draft night voice & video</div>
            <div className="text-xs text-mute">Built-in room, no app needed. Camera starts off, mic on.{me?.is_commish ? ' You open the room: tap “Host the room”, choose “I am the host” and sign in with Google. After that everyone just joins.' : ' The commish opens the room first; if you see “waiting for a moderator”, hang tight, it starts the moment they sign in.'}</div>
          </div>
          <div className="flex w-full flex-wrap gap-1.5 sm:w-auto sm:flex-col sm:gap-1 [&>*]:flex-1 sm:[&>*]:flex-none">
            {me?.is_commish && <a href={jitsiUrl} target="_blank" rel="noopener noreferrer" className="btn-gold btn-sm"><Mic size={14} /> Host the room <ExternalLink size={11} className="opacity-60" /></a>}
            <button className={`${me?.is_commish ? 'btn-ghost' : 'btn-primary'} btn-sm`} onClick={() => { setErr(null); setJoined(true); }}><Mic size={14} /> Join here</button>
            {!me?.is_commish && <a href={jitsiUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm text-xs">New tab <ExternalLink size={11} /></a>}
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-white/[.08] px-3 py-1.5 text-xs">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /><span className="font-semibold">On the call</span>
            <a href={jitsiUrl} target="_blank" rel="noopener noreferrer" className="ml-auto text-sky-300">Pop out</a>
            <button className="btn-ghost btn-sm text-red-300" onClick={() => setJoined(false)}><PhoneOff size={14} /> Leave</button>
          </div>
          {err ? <div className="p-3 text-sm text-red-300">{err} <a href={jitsiUrl} target="_blank" rel="noopener noreferrer" className="underline">Open in a new tab</a></div>
            : <div ref={box} className={tall ? 'min-h-0 flex-1' : 'h-[460px]'} />}
        </>
      )}
    </div>
  );
}
