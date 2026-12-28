// The league's chat beside a page, on a screen with room for it (docs/DEVELOPMENT.md §9.100): game night on an iPad
// on its side or a laptop is the scoreboard and the talk about it, and until now that was two pages. The same feed as
// the chat page, compact, in a column that stays put while the page scrolls. Loaded only where it is shown, so a
// phone never fetches it.
import { Link } from 'react-router-dom';
import { Maximize2, X } from 'lucide-react';
import { ChatPanel } from './ChatPanel';
import { Ico } from './Ico';

export default function SideChat({ onHide }: { onHide: () => void }) {
  return (
    <aside aria-label="League chat" className="sticky top-[calc(var(--banner,0px)+max(1.5rem,env(safe-area-inset-top)+.75rem))] flex h-[calc(100dvh-var(--banner,0px)-max(1.5rem,env(safe-area-inset-top)+.75rem)-1.5rem)] w-[340px] shrink-0 flex-col 2xl:w-[380px]">
      <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-1 border-b border-line py-1.5 pl-3 pr-1.5 text-sm font-semibold">
          <span className="min-w-0 flex-1 truncate"><Ico e="💬" /> Chat</span>
          <Link to="/chat" aria-label="Open the chat page" title="Open the chat page" className="grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-white/[.06] hover:text-white"><Maximize2 size={14} /></Link>
          <button type="button" onClick={onHide} aria-label="Hide the chat" title="Hide the chat" className="grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-white/[.06] hover:text-white"><X size={15} /></button>
        </div>
        <ChatPanel channel="feed" compact className="flex-1" />
      </div>
    </aside>
  );
}
