// "Got an invite?": a box for the link or the code a friend sent, for the two places someone can be standing with one
// and no pool to open: the welcome before the sign-in form (docs/DEVELOPMENT.md §9.116) and the screen for an account
// that isn't in a pool yet. It reads what was pasted (src/lib/inviteCode.ts) and opens the invite's own page, which
// does the rest signed in or not; words that aren't an invite are told so and open nothing.
import { useState } from 'react';
import { inviteCode } from '../lib/inviteCode';

export function InviteBox({ className = '' }: { className?: string }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const open = (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCode(text);
    if (!code) { setBad(true); return; }
    location.hash = `#/join/${code}`;
  };
  return (
    <form onSubmit={open} className={`card p-4 text-left ${className}`}>
      <label htmlFor="invite" className="text-sm font-bold text-white">Got an invite?</label>
      <p className="mt-0.5 text-xs text-white/60">Paste the link or the code a friend sent you.</p>
      <div className="mt-2 flex gap-2">
        <input id="invite" className="input min-w-0 flex-1" value={text} onChange={(e) => { setText(e.target.value); setBad(false); }}
          placeholder="app.superpoolsai.com/j/…" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={bad} />
        <button className="btn-blue shrink-0 px-4" disabled={!text.trim()}>Join</button>
      </div>
      {bad && <p role="alert" className="mt-2 text-xs text-amber-200">That doesn’t look like an invite. The link starts with app.superpoolsai.com/j/ and the code is the part after it.</p>}
    </form>
  );
}
