// The store app's one question about the AI (src/lib/aiAllowed.ts, docs/DEVELOPMENT.md §9.130): who the voice is, what
// it is given, and a yes or a no. `AiAsk` sits at the root and opens when something is about to go; `AiRow` is Profile's.
import { MessageCircle, PenLine, Sparkles } from 'lucide-react';
import { answerAi, forgetAi, useAiAllowedBy, useAiAsking } from '../lib/aiAllowed';
import { useBrand } from '../lib/brand';
import { isNativeApp, thisDevice } from '../lib/platform';
import { Sheet, Toggle } from './ui';

export function AiAsk() {
  const open = useAiAsking();
  const brand = useBrand();
  if (!open) return null;
  const rows = [
    [MessageCircle, 'What you write in the chat', `With your name in the pool, so ${brand.bot.name} can answer and remember what the group talks about. What you write to ${brand.bot.name} goes too.`],
    [Sparkles, 'The messages you missed', `When you tap “Catch me up” and this ${thisDevice()} can’t write it by itself.`],
    [PenLine, 'What you give the question writer', 'The sentence you type, and a photo of your sheet if you attach one. The photo isn’t kept.'],
  ] as const;
  return (
    <Sheet open onClose={() => void answerAi(false)} title="Can the AI read this?">
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-slate-200"><b className="text-white">{brand.bot.name}</b>, the voice in your chat, is an AI model: <b className="text-white">Grok, run by xAI</b>, a separate company. If you allow it, xAI is sent:</p>
        <div className="space-y-2">
          {rows.map(([Icon, title, text]) => (
            <div key={title} className="flex items-start gap-3 rounded-2xl bg-white/[.05] px-3 py-2.5 ring-1 ring-white/10">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold" aria-hidden><Icon className="h-4 w-4" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold text-white">{title}</span><span className="block text-xs leading-relaxed text-slate-300">{text}</span></span>
            </div>
          ))}
        </div>
        <p className="text-xs leading-relaxed text-mute">Never your email, your direct messages or your chat photos. Not now sends nothing, and direct messages still work. Change your mind on your profile. <a className="text-sky-300" href="#/privacy" onClick={() => void answerAi(false)}>What we keep about you</a></p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost py-3" onClick={() => void answerAi(false)}>Not now</button>
          <button type="button" className="btn-gold py-3" onClick={() => void answerAi(true)}>Allow</button>
        </div>
      </div>
    </Sheet>
  );
}

export function AiRow({ account }: { account: string | null | undefined }) {
  const by = useAiAllowedBy();
  const brand = useBrand();
  if (!isNativeApp() || !account) return null;
  return (
    <div className="card p-3">
      <Toggle row on={by === account} onChange={(v) => { if (v) void answerAi(true); else forgetAi(); }}
        label={<span>Let the AI read what I write <span className="block text-xs text-mute">{brand.bot.name} is Grok, run by xAI. Off, the app asks before your next message to a chat the voice reads.</span></span>} />
    </div>
  );
}
