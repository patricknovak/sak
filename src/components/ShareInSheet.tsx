// What a member sent to Super Pools from another app's share sheet (src/lib/shareIn.ts, docs/DEVELOPMENT.md §9.96),
// shown with the chat it will go to: the picture, the words to go with it (a shared link or text starts them), and
// Send. It goes to the main room of the pool or league open now, as the member, exactly as if typed in the chat, which
// opens with it at its foot.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, SendHorizontal } from 'lucide-react';
import { useLeague } from '../lib/store';
import { IMAGE_BODY, readyPhoto } from '../lib/chatMedia';
import { say } from '../lib/outbox';
import { checkShareIn, dropShared, shareInHere, useSharedIn } from '../lib/shareIn';
import { aiMayRead } from '../lib/aiAllowed';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { Sheet, useToast } from './ui';

export function ShareInSheet() {
  const { me, league, session } = useLeague();
  const item = useSharedIn();
  const toast = useToast();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const ready = !!me && !!league && !!session;

  // ask the phone on arrival and each time the app comes back to the front (a share brings it there)
  useEffect(() => {
    if (!ready || !shareInHere()) return;
    const look = () => { if (!document.hidden) void checkShareIn(); };
    look();
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look); };
  }, [ready]);

  useEffect(() => { setText(item?.text ?? ''); }, [item]);
  const preview = useMemo(() => (item?.image ? URL.createObjectURL(item.image) : null), [item?.image]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (!item || !me || !league || !session) return null;
  const send = async () => {
    const body = text.trim();
    if ((!body && !item.image) || sending) return;
    if (!mayPost(body)) { toast(POST_REFUSED, 'err'); return; }
    const read = await aiMayRead();
    if (read === null) return;
    setSending(true);
    try {
      const picture = item.image ? await readyPhoto(league.league_id, me.id, item.image) : null;
      say({ user: session.user.id, league: league.league_id, team: me.id, channel: 'general', body: body || IMAGE_BODY, reply_to: null, after: 0, photo: picture?.photo, no_ai: read ? undefined : true }, picture?.blob);
      dropShared();
      nav('/chat');
    } catch (e) { toast((e as Error).message, 'err'); }
    finally { setSending(false); }
  };
  return (
    <Sheet open onClose={() => { if (!sending) dropShared(); }} title="Send to the chat">
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-2xl bg-white/[.05] px-3 py-2.5 ring-1 ring-white/10">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold" aria-hidden><MessageCircle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1 text-sm leading-snug">
            <div className="text-[11px] font-bold uppercase tracking-[.16em] text-mute">Goes to</div>
            <b className="block break-words text-white">{league.name}</b>
            <span className="text-xs text-mute">The main room. Everyone in it sees it, from you.</span>
          </div>
        </div>
        {preview && <img src={preview} alt="What you shared" className="max-h-[38dvh] w-full rounded-2xl bg-black/30 object-contain ring-1 ring-white/10" />}
        <textarea className="input min-h-20 w-full resize-none py-2" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={item.image ? 'Say something about it (or send it as it is)' : 'What do you want to say?'} aria-label="Your message" />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost py-3" disabled={sending} onClick={dropShared}>Not now</button>
          <button type="button" className="btn-gold inline-flex items-center justify-center gap-2 py-3" disabled={sending || (!text.trim() && !item.image)} onClick={() => void send()}>
            <SendHorizontal className="h-4 w-4" /> {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
