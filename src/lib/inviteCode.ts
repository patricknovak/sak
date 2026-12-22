// The code inside whatever a friend sent: an invite link (app.superpoolsai.com/j/<code>, the older #/join/<code>, either
// with a ?src= on the end), or the code by itself. Null when it is neither, so the box can say so instead of opening a
// page about an invite that doesn't exist (docs/DEVELOPMENT.md §9.116).
export function inviteCode(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const link = /(?:\/j\/|\/join\/)([a-z0-9-]{4,64})(?=$|[/?#&\s])/i.exec(t);
  if (link) return link[1];
  // a code by itself: one word, with nothing in it a code can't have (no dots, slashes or spaces)
  return /^[a-z0-9-]{6,64}$/i.test(t) ? t : null;
}
