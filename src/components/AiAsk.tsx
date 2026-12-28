// The one question about the AI (src/lib/aiAllowed.ts, docs/DEVELOPMENT.md §9.130 and §9.164): who the voice is, what it is
// given, and a yes or a no. `AiAsk` sits at the root and opens when something is about to go; `AiRow` is Profile's. A message
// goes with either answer; what only the AI can do waits for a yes.
import { MessageCircle, PenLine, Sparkles } from 'lucide-react';
import { answerAi, useAiAnswer, useAiAsking, type AiAsked } from '../lib/aiAllowed';
import { useBrand } from '../lib/brand';
import { isNativeApp, thisDevice } from '../lib/platform';
import { useLeague } from '../lib/store';
import { Sheet, Toggle, useToast } from './ui';

export function AiAsk() {
  const how = useAiAsking();
  return <Sheet open={!!how} onClose={() => answerAi(null)} title="Can the AI read this?">{how && <Asked how={how} />}</Sheet>;
}

function Asked({ how }: { how: AiAsked }) {
  const { bot } = useBrand();
  const { kind } = useLeague();
  const toast = useToast();
  const pool = kind === 'predict', message = how === 'message';
  const rows = [
    [MessageCircle, 'What you write in the chat', `With your name in the ${pool ? 'pool' : 'league'}, so ${bot.name} can answer and remember what the group talks about. What you write to ${bot.name} goes too.`],
    [Sparkles, 'The messages you missed', `When you tap “Catch me up” and this ${thisDevice()} can’t write it by itself.`],
    [PenLine, 'What you give the question writer', 'The sentence you type, and a photo of your sheet if you attach one. The photo isn’t kept.'],
  ] as const;
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-slate-200"><b className="text-white">{bot.name}</b>, the voice in your chat, is an AI model: <b className="text-white">Grok, run by xAI</b>, a separate company. It writes about the {pool ? 'pool from its questions, picks, table' : 'league from its scores, trades, challenges'} and results, with the names members go by. If you allow it, xAI is also sent:</p>
      <div className="space-y-2">
        {rows.map(([Icon, title, text]) => (
          <div key={title} className="flex items-start gap-3 rounded-2xl bg-white/[.05] px-3 py-2.5 ring-1 ring-white/10">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold" aria-hidden><Icon className="h-4 w-4" /></span>
            <span className="min-w-0"><span className="block text-sm font-semibold text-white">{title}</span><span className="block text-xs leading-relaxed text-slate-300">{text}</span></span>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-mute">Never your email, your direct messages or your chat photos. {message
        ? `Without it your messages still reach everyone, marked so the AI never reads them, and ${bot.name} answers you from the ${pool ? 'pool' : 'league'}’s own numbers.`
        : 'Not now leaves this undone. The chat works with either answer.'} Change your mind on your profile. <a className="link" href="#/privacy" onClick={() => answerAi(null)}>What we keep about you</a></p>
      {/* the two answers stay in sight however small the screen or large the words: nobody has to scroll to say no */}
      <div className="sticky bottom-0 -mx-4 -mb-5 grid grid-cols-2 gap-2 border-t border-white/[.07] bg-rink/92 px-4 pb-4 pt-3 backdrop-blur-xl">
        {message
          ? <button type="button" className="btn-ghost px-2 py-3" onClick={() => { answerAi('no'); toast('Your messages go without the AI now. Change that on your profile.'); }}>Send without it</button>
          : <button type="button" className="btn-ghost py-3" onClick={() => answerAi(null)}>Not now</button>}
        <button type="button" className="btn-gold py-3" onClick={() => answerAi('yes')}>Allow</button>
      </div>
    </div>
  );
}

// Profile's switch. On the web it stands on until it is turned off, since nobody is asked there; in the app it is on once
// they have said yes. It is about this phone or this browser, and what is written from now on
export function AiRow({ account }: { account: string | null | undefined }) {
  const said = useAiAnswer(account);
  const { bot } = useBrand();
  const { kind } = useLeague();
  if (!account) return null;
  return (
    <div className="card mb-2 p-3">
      <Toggle row on={isNativeApp() ? said === 'yes' : said !== 'no'} onChange={(v) => answerAi(v ? 'yes' : 'no')}
        label={<span>Let the AI read what I write <span className="block text-xs text-mute">{bot.name} is Grok, run by xAI. Off, what you send from this {thisDevice()} still reaches everyone, the AI is never given it, and {bot.name} answers you from the {kind === 'predict' ? 'pool' : 'league'}’s own numbers.</span></span>} />
    </div>
  );
}
