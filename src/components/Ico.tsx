import { createLucideIcon, AlarmClock, Ambulance, Apple, Armchair, ArrowLeftRight, Axe, Backpack, Ban, Bandage, Banknote, Beer, Bell, BicepsFlexed, Bookmark, BookOpen, Bot, Brain, BrickWall, Calculator, CalendarDays, CalendarRange, Camera, ChartColumn, CircleCheck, CircleQuestionMark, Clapperboard, ClipboardList, Coins, Compass, CreditCard, Crown, Dices, FlaskConical, Flame, Gift, Glasses, Globe, GraduationCap, Hand, Handshake, HeartPulse, Hourglass, House, IdCard, Inbox, Joystick, KeyRound, Landmark, Library, Lightbulb, Link, ListOrdered, Lock, LockOpen, Mail, MapPin, Medal, Megaphone, MessageCircle, Mic, Minus, Monitor, Moon, Newspaper, NotebookPen, Package, Palette, Pause, Pencil, PenLine, Pin, Play, Plus, Pointer, Popcorn, Puzzle, Receipt, Repeat2, Ruler, SatelliteDish, Scale, Scissors, ScrollText, Search, Send, Settings, Shield, Shuffle, Signal, Siren, SlidersHorizontal, Smartphone, Snowflake, Sparkle, Sparkles, Star, Stethoscope, Swords, Target, Telescope, ThumbsDown, ThumbsUp, Ticket, Timer, TrendingDown, TrendingUp, TriangleAlert, Trophy, Tv, Undo2, Users, VolumeX, Volume1, Volume2, Vote, Wallet, Wind, Wrench, Zap, type LucideIcon, EyeOff, ShoppingCart, Waypoints, DoorOpen, ArrowRight, Download, ArrowUp, Bomb, Fish, CircleHelp, Bird, Frown, Annoyed, BellOff, Brush, Gem, Heart, LifeBuoy, Luggage, Magnet, Printer, Rewind, Sword, Trash2, Upload } from 'lucide-react';
import type { ReactNode } from 'react';

// The interface's own icons (28 December 2026, docs/DEVELOPMENT.md §9.144). The site grew up drawing a button's or a
// title's icon with an emoji, which every phone draws its own way and which reads as a message rather than an app. A
// title, a tab, a button and a row now draw it here: one set of line icons, the shapes with an inside lightly filled, in
// a colour that says what kind of thing it is. The emoji stays the name of the icon, so what the database, a shared
// picture or a chat line calls it is what the page asks for, and one with no icon here is drawn as the emoji.
// What people pick for themselves stays theirs: a team's own logo, a reaction, a league's coin, anything typed.

// the sports and the few things of ours the set has no icon for, on the same 24-point grid
const Stick = createLucideIcon('stick', [['path', { d: 'M4.2 2.8 11 16.6a4.2 4.2 0 0 0 3.8 2.4h4.9a1.6 1.6 0 0 0 1.6-1.6v-.8a1.6 1.6 0 0 0-1.6-1.6h-4.4a1.5 1.5 0 0 1-1.35-.84L8.2 2.8Z', key: 'a' }], ['path', { d: 'M3 18.7c0-.8 1.3-1.4 2.9-1.4s2.9.6 2.9 1.4v1c0 .8-1.3 1.4-2.9 1.4S3 20.5 3 19.7Z', key: 'b' }]]);
const Net = createLucideIcon('net', [['path', { d: 'M3 20V8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12M3 20h1.5M19.5 20H21', key: 'a' }], ['path', { d: 'M7.5 5v13M12 5v13M16.5 5v13M3 10h18M3 15h18', strokeWidth: 1.2, key: 'b' }]]);
const Football = createLucideIcon('football', [['path', { d: 'M20.8 3.2c1 5.4-.6 10.2-3.9 13.5S8.6 21.8 3.2 20.8c-1-5.4.6-10.2 3.9-13.5S15.4 2.2 20.8 3.2Z', key: 'a' }], ['path', { d: 'm9 15 6-6M10.3 11.7l2 2M12.3 9.7l2 2M8.3 13.7l2 2', key: 'b' }]]);
const Soccer = createLucideIcon('soccer', [['circle', { cx: 12, cy: 12, r: 9.5, key: 'a' }], ['path', { d: 'm12 7.8 4 2.9-1.5 4.7h-5L8 10.7Z', key: 'b' }], ['path', { d: 'M12 7.8V2.6M16 10.7l4.9-1.7M14.5 15.4l3 4.2M9.5 15.4l-3 4.2M8 10.7 3.1 9', key: 'c' }]]);
const Basketball = createLucideIcon('basketball', [['circle', { cx: 12, cy: 12, r: 9.5, key: 'a' }], ['path', { d: 'M2.5 12h19M12 2.5v19M5.3 5.3c3.7 3.7 3.7 9.7 0 13.4M18.7 5.3c-3.7 3.7-3.7 9.7 0 13.4', key: 'b' }]]);
const Baseball = createLucideIcon('baseball', [['circle', { cx: 12, cy: 12, r: 9.5, key: 'a' }], ['path', { d: 'M6.2 4.5c2.6 4.6 2.6 10.4 0 15M17.8 4.5c-2.6 4.6-2.6 10.4 0 15', key: 'b' }], ['path', { d: 'M6.3 9.2l2.3-.6M6.3 14.8l2.3.6M17.7 9.2l-2.3-.6M17.7 14.8l-2.3.6', strokeWidth: 1.5, key: 'c' }]]);
const Tennis = createLucideIcon('tennis', [['circle', { cx: 12, cy: 12, r: 9.5, key: 'a' }], ['path', { d: 'M4.8 5.8C8 7.3 10 9.6 10 12s-2 4.7-5.2 6.2M19.2 5.8C16 7.3 14 9.6 14 12s2 4.7 5.2 6.2', key: 'b' }]]);
const Golf = createLucideIcon('golf', [['path', { d: 'M9 18V2.8l8.5 4.1L9 11', key: 'a' }], ['path', { d: 'M14 16.4c3 .3 5.2 1.2 5.2 2.3 0 1.4-3.2 2.5-7.2 2.5s-7.2-1.1-7.2-2.5c0-1.1 1.7-2 4.2-2.3', key: 'b' }]]);
const Glove = createLucideIcon('glove', [['path', { d: 'M7 17.5V21h9.5v-3.5', key: 'a' }], ['path', { d: 'M7 17.5c-2-1.5-3-3.6-3-6.5V8.2A5.2 5.2 0 0 1 9.2 3h5.3A5 5 0 0 1 19.5 8v3.5c0 3-1 4.7-3 6Z', key: 'b' }], ['path', { d: 'M19.5 9c1.7.3 2.2 2 1.5 3.5L19.2 15M4 9.5h8.5', key: 'c' }]]);
const Race = createLucideIcon('race', [['path', { d: 'M4 21V4M4 4.5c5-2.5 8 2 16 0v9c-8 2-11-2.5-16 0', key: 'a' }], ['path', { d: 'M9.3 4v8.5M14.7 5v9M4 9c5-2.5 8 2 16 0', strokeWidth: 1.3, key: 'b' }]]);
const Crystal = createLucideIcon('crystal', [['circle', { cx: 12, cy: 10, r: 7.2, key: 'a' }], ['path', { d: 'M7.3 15.5 6 21h12l-1.3-5.5', key: 'b' }], ['path', { d: 'M8.5 10A3.5 3.5 0 0 1 12 6.5', key: 'c' }]]);
const Bucket = createLucideIcon('bucket', [['path', { d: 'M4.5 9h15l-1.7 10.4A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.6Z', key: 'a' }], ['path', { d: 'M4.5 9C5.2 5.3 8.2 3 12 3s6.8 2.3 7.5 6', key: 'b' }]]);
const Spoon = createLucideIcon('spoon', [['path', { d: 'M12 12.5v9', key: 'a' }], ['path', { d: 'M12 2.5c2.3 0 4 2.3 4 5.2s-1.7 4.8-4 4.8-4-1.9-4-4.8 1.7-5.2 4-5.2Z', key: 'b' }]]);
const Grid = createLucideIcon('grid', [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 3, key: 'a' }], ['path', { d: 'M9 3v18M15 3v18M3 9h18M3 15h18', key: 'b' }]]);
const LetterA = createLucideIcon('letter-a', [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 5, key: 'a' }], ['path', { d: 'm8 17 4-10 4 10M9.5 13.5h5', key: 'b' }]]);
const Dot = createLucideIcon('dot', [['circle', { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', key: 'a' }], ['circle', { cx: 12, cy: 12, r: 10, strokeOpacity: 0.35, key: 'b' }]]);

type Tone = 'gold' | 'fire' | 'ice' | 'rose' | 'win' | 'violet' | 'silver' | 'bronze' | 'quiet' | '';
// [the icon, its colour, 1 when its inside is lightly filled]
const ICONS: Record<string, [LucideIcon, Tone, 1?]> = {
  '🏆': [Trophy, 'gold', 1], '👑': [Crown, 'gold', 1], '🥇': [Medal, 'gold', 1], '🥈': [Medal, 'silver', 1], '🥉': [Medal, 'bronze', 1], '🏅': [Medal, 'gold', 1], '⭐': [Star, 'gold', 1], '✨': [Sparkles, 'gold', 1], '🆕': [Sparkle, 'gold', 1], '⚡': [Zap, 'gold', 1], '💡': [Lightbulb, 'gold', 1], '🪙': [Coins, 'gold'], '🎰': [Coins, 'gold'], '🔔': [Bell, 'gold', 1], '🎟': [Ticket, 'gold', 1],
  '🏒': [Stick, 'ice', 1], '🥅': [Net, 'ice'], '🏈': [Football, 'bronze', 1], '⚽': [Soccer, 'silver'], '🏀': [Basketball, 'fire', 1], '⚾': [Baseball, 'silver'], '🎾': [Tennis, 'win', 1], '⛳': [Golf, 'win', 1], '🥊': [Glove, 'rose', 1], '🏎': [Race, 'silver'], '🏁': [Race, 'silver'], '🕹': [Joystick, 'ice', 1],
  '🔥': [Flame, 'fire', 1], '🧊': [Snowflake, 'ice'], '❄': [Snowflake, 'ice'], '🚨': [Siren, 'rose', 1], '🍎': [Apple, 'win', 1], '🧱': [BrickWall, 'fire'], '🎯': [Target, 'rose'], '⏱': [Timer, 'ice'], '⏰': [AlarmClock, 'fire'], '⏳': [Hourglass, 'quiet', 1], '⌛': [Hourglass, 'quiet', 1], '⏸': [Pause, ''], '▶': [Play, '', 1],
  '📈': [TrendingUp, 'win'], '📉': [TrendingDown, 'rose'], '📊': [ChartColumn, 'ice'], '🧮': [Calculator, 'ice'], '🔢': [ListOrdered, 'ice'],
  '💬': [MessageCircle, 'ice', 1], '📰': [Newspaper, 'ice'], '📺': [Tv, 'ice', 1], '📡': [SatelliteDish, 'ice'], '📶': [Signal, 'ice'], '📣': [Megaphone, 'fire', 1], '📢': [Megaphone, 'fire', 1], '🎙': [Mic, 'gold', 1], '✉': [Mail, 'ice', 1], '📨': [Send, 'ice', 1], '📮': [Send, 'ice', 1], '📬': [Inbox, 'ice', 1], '📭': [Inbox, 'quiet'], '📷': [Camera, 'ice', 1], '🎬': [Clapperboard, 'rose', 1], '📱': [Smartphone, 'ice', 1],
  '🔄': [ArrowLeftRight, 'ice'], '🔁': [Repeat2, 'ice'], '🤝': [Handshake, 'gold'], '↩': [Undo2, ''], '🎲': [Dices, 'violet', 1], '🔮': [Crystal, 'violet', 1], '🧠': [Brain, 'violet', 1], '🌙': [Moon, 'violet', 1], '💤': [Moon, 'quiet', 1], '🎩': [Shuffle, 'violet'], '⚔': [Swords, 'rose'], '⚖': [Scale, 'silver'], '🗳': [Vote, 'ice', 1],
  '🔒': [Lock, 'quiet', 1], '🔓': [LockOpen, 'win', 1], '🔑': [KeyRound, 'gold', 1], '🛡': [Shield, 'ice', 1], '⚠': [TriangleAlert, 'fire', 1], '🚫': [Ban, 'rose'], '⛔': [Ban, 'rose'], '✅': [CircleCheck, 'win', 1], '➕': [Plus, 'win'], '➖': [Minus, 'rose'], '🟢': [Dot, 'win'], '🔴': [Dot, 'rose'], '🔵': [Dot, 'ice'], '❓': [CircleQuestionMark, 'ice', 1],
  '📅': [CalendarDays, 'ice'], '🗓': [CalendarRange, 'ice'], '📋': [ClipboardList, 'ice', 1], '📌': [Pin, 'gold', 1], '📍': [MapPin, 'rose', 1], '📝': [NotebookPen, 'ice', 1], '✍': [PenLine, 'ice', 1], '✏': [Pencil, 'ice', 1], '✂': [Scissors, 'rose'], '📖': [BookOpen, 'gold', 1], '📘': [Bookmark, 'ice', 1], '📚': [Library, 'ice'], '📜': [ScrollText, 'silver', 1], '📇': [IdCard, 'ice', 1], '🧾': [Receipt, 'silver', 1], '📦': [Package, 'bronze', 1],
  '🩹': [Bandage, 'rose', 1], '🚑': [Ambulance, 'rose', 1], '🩺': [Stethoscope, 'win'], '⚕': [HeartPulse, 'rose', 1], '🪑': [Armchair, 'quiet', 1], '🪣': [Bucket, 'ice', 1], '🥄': [Spoon, 'silver', 1], '🪓': [Axe, 'silver', 1], '🍿': [Popcorn, 'fire', 1], '🍺': [Beer, 'gold', 1], '🎒': [Backpack, 'win', 1], '💪': [BicepsFlexed, 'fire', 1], '👋': [Hand, 'gold', 1], '👆': [Pointer, ''], '👍': [ThumbsUp, 'win', 1], '👎': [ThumbsDown, 'rose', 1], '💨': [Wind, 'ice'], '👥': [Users, 'ice', 1], '🤖': [Bot, 'ice', 1], '🎓': [GraduationCap, 'ice', 1],
  '🫣': [EyeOff, 'fire', 1], '🙈': [EyeOff, 'fire', 1], '🛒': [ShoppingCart, 'ice', 1], '🐍': [Waypoints, 'win', 1], '🪪': [IdCard, 'ice', 1], '🔀': [Shuffle, 'ice'], '🚪': [DoorOpen, 'silver', 1], '👉': [ArrowRight, 'gold'], '⬇': [Download, ''], '⬆': [ArrowUp, ''],
  '💥': [Bomb, 'fire', 1], '🐳': [Fish, 'ice', 1], '🤷': [CircleHelp, 'quiet', 1], '🙅': [Ban, 'rose'], '🐔': [Bird, 'gold', 1], '😅': [Annoyed, 'gold', 1], '😬': [Annoyed, 'fire', 1], '🥲': [Frown, 'ice', 1], '↔': [ArrowLeftRight, 'ice'],
  '⚙': [Settings, 'silver'], '🎚': [SlidersHorizontal, 'silver'], '🛠': [Wrench, 'silver', 1], '🧰': [Wrench, 'silver', 1], '🧪': [FlaskConical, 'ice', 1], '🧩': [Puzzle, 'violet', 1], '🧭': [Compass, 'ice', 1], '🔭': [Telescope, 'ice', 1], '🔍': [Search, ''], '🔎': [Search, ''], '🔗': [Link, 'ice'], '🎨': [Palette, 'violet', 1], '📐': [Ruler, 'ice', 1], '🏠': [House, '', 1], '🏛': [Landmark, 'silver', 1], '🏟': [Landmark, 'gold', 1], '🏦': [Landmark, 'gold', 1], '🌐': [Globe, 'ice'], '🌎': [Globe, 'ice'], '🖥': [Monitor, 'ice', 1], '🔲': [Grid, 'ice', 1], '🔇': [VolumeX, 'quiet'], '🔊': [Volume2, 'ice', 1], '🔈': [Volume1, 'ice', 1], '👓': [Glasses, 'ice', 1], '🆓': [Gift, 'win', 1],
  '🌍': [Globe, 'ice'], '📲': [Smartphone, 'ice', 1], '🖨': [Printer, 'ice', 1], '🗞': [Newspaper, 'ice'], '📸': [Camera, 'ice', 1], '⏪': [Rewind, 'ice', 1], '🔕': [BellOff, 'quiet', 1], '🧹': [Brush, 'win', 1], '♥': [Heart, 'rose', 1], '🛟': [LifeBuoy, 'fire', 1],
  '📏': [Ruler, 'ice'], '🧳': [Luggage, 'bronze', 1], '💍': [Gem, 'violet', 1], '🗡': [Sword, 'silver'], '🗑': [Trash2, 'quiet', 1], '📤': [Upload, 'ice'], '🧲': [Magnet, 'rose', 1], '🟣': [Dot, 'violet'], '🅰': [LetterA, 'gold', 1],
  '💵': [Banknote, 'win', 1], '💰': [Wallet, 'gold', 1], '💸': [Banknote, 'win', 1], '💳': [CreditCard, 'ice', 1],
};
const bare = (e: string) => e.replace(/\uFE0F/g, '');
export const hasIco = (e: string | null | undefined): boolean => !!e && bare(e) in ICONS;

// `size` in points; left out, it is as tall as the words beside it. `plain` draws it in the words' own colour, which a
// button, a lit tab and a tile with a colour of its own do by themselves (.ico in src/index.css)
export function Ico({ e, size, className = '', plain }: { e: string | null | undefined; size?: number; className?: string; plain?: boolean }) {
  if (!e) return null;
  const it = ICONS[bare(e)];
  if (!it) return <span aria-hidden className={size ? `still ${className}` : className} style={size ? { fontSize: size * 0.9, lineHeight: 1 } : undefined}>{e}</span>;
  const [Icon, tone, duo] = it;
  return <Icon aria-hidden data-ico={e} strokeWidth={size && size >= 28 ? 1.8 : 2.1} {...(size ? { size } : { width: '1.2em', height: '1.2em' })} className={`ico ${duo ? 'ico-duo' : ''} ${tone && !plain ? `ico-${tone}` : ''} ${className}`} />;
}

// words that open with an icon's emoji ('🏒 Lineup'), the icon drawn and the words as they are; anything else untouched
const LEAD = /^(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u;
// the words alone, for a screen reader's name of the thing
export const words = (x: string): string => (leads(x) ? x.replace(LEAD, '') : x);
export const leads = (x: ReactNode): boolean => typeof x === 'string' && hasIco(LEAD.exec(x)?.[1]);
export function lead(x: ReactNode, plain?: boolean): ReactNode {
  if (typeof x !== 'string') return x;
  const m = LEAD.exec(x);
  if (!m || !hasIco(m[1])) return x;
  const rest = x.slice(m[0].length);
  return rest ? <><Ico e={m[1]} plain={plain} /> {rest}</> : <Ico e={m[1]} plain={plain} />;
}
