// What nobody may post in Super Pools (docs/DEVELOPMENT.md §9.130; Apple's rule 1.2 asks for a filter that stops a post
// before it appears, beside the report and the block of §9.71). Slurs and threats only: friends swear at each other in a
// league's chat and that is theirs to do. It would rather miss one than refuse a harmless line ("the transmission",
// "Niger", Kiké Hernández, whose name is why one word isn't here), and a report still takes down what it misses.
// The words are kept turned thirteen letters along, so the list isn't sitting in the open in the code.
const turn = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));

// whole words, and their plurals
const WORDS = ['avttre', 'avttn', 'avttnm', 'snttbg', 'snttbgel', 'fcvp', 'tbbx', 'jrgonpx', 'cnxv', 'genaal', 'genaavr', 'gbjryurnq', 'enturnq'].map(turn);
// said to someone
const LINES = ['xvyy lbhefrys', 'xvyy lbhe frys', 'xvyy hefrys', 'tb xvyy lbhefrys', 'xlf', 'tb qvr va n sver', 'v jvyy encr', 'vyy encr', 'tbaan encr lbh', 'v jvyy xvyy lbh', 'puvyq cbea'].map(turn);
// a letter held down still reads as itself, and a doubled one needs its two (Niger is a country)
const held = (w: string) => w.replace(/([a-z])\1?/g, (m, c: string) => (m.length > 1 ? `${c}{2,}` : `${c}+`));
const FIND = new RegExp(`(?:^| )(?:(?:${WORDS.map(held).join('|')})s*|${LINES.map(held).join('|')})(?= |$)`);

const LOOKS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', $: 's', '7': 't' };

// a line as it is read, not as it is typed: accents off, figures for letters, a word spelt out with dots or spaces
// between its letters put back together
function plain(text: string): string {
  const s = text.normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g, '').toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[013457@$!]/g, (c, i: number, all: string) => {
      const before = /[a-z]/.test(all[i - 1] ?? ''), after = /[a-z]/.test(all[i + 1] ?? '');
      return c === '!' ? (before && after ? 'i' : c) : before || after ? LOOKS[c] : c;
    });
  return s.replace(/[^a-z0-9]+/g, ' ').replace(/(?:^| )(?:[a-z] ){3,}[a-z](?= |$)/g, (m) => ` ${m.replace(/ /g, '')}`).trim();
}

export const POST_REFUSED = 'That has something in it nobody may post in Super Pools. Change it and send it again.';

export const mayPost = (...texts: (string | null | undefined)[]) => !texts.some((t) => !!t && FIND.test(plain(t)));
