import { useEffect, useState } from 'react';
import { ProductMark } from '../components/Brand';
import { PRODUCT } from '../lib/brand';
import {
  getAdsConsent,
  getAnalyticsConsent,
  hasGaId,
  setAdsConsent,
  setAnalyticsConsent,
} from '../lib/analytics';

// The privacy note (docs/SUPERPOOLS.md item 14): what the product keeps about a person and why, in plain words, open to
// anyone from the consent banner, the landing page and the sign-in page. It describes what the code does today; when
// the code changes, this page changes in the same pull request.
const SECTIONS: { title: string; body: string[] }[] = [
  { title: 'What we keep', body: [
    'Your name as you gave it, your email address and a password we never see (it is stored hashed by Supabase, which runs our database). The pools and leagues you are in, your team in each, and what you do there: the calls and picks you make, your lineups, your trades, your messages and photos in the pool\'s chat, and the coins you hold. Coins are the pool\'s score, never money: they can\'t be bought, sold or turned into money.',
    'If you join a pool with just your name, we make you an account on a placeholder address that lives on the device you joined on. Add an email and a password from the pool (Keep your place) and it becomes an ordinary account with the same seat and picks; until then, in Safari and in any browser on an iPhone, the sign-in also sits in a cookie on that device, so the seat is still yours when the browser tidies its storage (they do after a week without a visit). The cookie does nothing else, no script can read it, and it goes when you sign out, delete your account or add an email (without a connection, the next time the site opens with one). Clearing that device\'s browser loses the seat.',
    'So the app opens at once, your device or browser keeps a copy of the league or pool as you last saw it (the table, the teams, your alerts, the latest of the chat). It also remembers when you last opened each league or pool there, and where you stood in a pool, so the home page can tell you what moved while you were away. All of it stays on that device, is sent nowhere, and is cleared when you sign out or delete your account. A chat message or a photo you send without a signal waits on that device too, until it can go. In a browser the site keeps its own files there as well, the same for everybody, so it opens without a signal.',
    'If you ask a pool to keep your calendar up to date, we make a private address for your seat that your calendar app reads every few hours. It shows only when that pool’s picks lock and its questions close, never who you are or what you picked. Anyone holding the address can read those dates, so keep it to yourself; it stops working when you give up the seat or delete your account.',
    'In the Super Pools app for iPhone, iPad and Android, the widget (and on Apple devices Siri) keeps itself up to date the same way: the app makes a private address for your seat and keeps it on your device, and the widget reads it about every half hour. It answers only the few words the widget shows (the league or pool\'s name, your place and score, the next deadline or puck drop, and whether your picks aren\'t in or a starter of yours is out tonight), never your name, your email or what you picked. It stops working when you give up the seat or delete your account.',
    'So Siri, Spotlight and Shortcuts can open one of your leagues or pools by name, the iPhone and iPad app keeps their names on the device. They are sent nowhere and are cleared when you sign out.',
    'Your device\'s push subscription if you turn alerts on, so the pool can tell you when a question is closing or your player scored. Turn them off in your profile, or sign out of that browser, and the subscription is ended there and then; what we hold of it is deleted with it, or the next time an alert finds it gone. The browser also keeps which account its alerts are for, so they are never handed to the next person who signs in there. In the Super Pools app for iPhone, iPad or Android it is the device\'s alert token from Apple or Google instead, with the app\'s version; the alert itself goes through Apple or Google, carrying only its title, its line and the page it opens. Which kinds of alert you have switched off is kept with your seat. The token is deleted when you turn alerts off, when you sign out of the app while it has a connection, when your seat passes to someone else and when you delete your account. On an iPhone, the game night on your Lock Screen has a token of its own for the night, kept so the card can change while the app is closed; it carries your points, your place and a line about your players, goes through Apple, and is switched off in your profile. So that the card can come up by itself when your first game starts, the app keeps a second token from Apple with your seat, the few fixed words on the card, your device\'s time zone and the day it last had a card. That one is deleted when you switch the card off or sign out, when your seat passes to someone else and when you delete your account, and it isn\'t used once the app hasn\'t been opened there for a month. The app sends nothing to Google Analytics.',
  ] },
  { title: 'Who sees it', body: [
    'The people in your pool see your name, your team, your calls, your messages and the photos you post, the way a group chat does. Nobody outside the pool does, with one exception you choose: a post you make in a lounge (the chat for a whole league or show, shared by every pool that follows it) is seen by the members of those pools, under your first name and initial. You can block a member so you no longer see what they write, and report a message to your pool\'s host; we keep who you blocked and what you reported (the person you block isn\'t told), and both go when you delete your account. We never sell or rent what we keep. There are no ads in Super Pools. We do advertise Super Pools elsewhere, and if you accept Ads measurement, we measure which of those ads led to a sign-up.',
    'Photos you post in a chat are stored privately and shown only to people who can see the message they are in.',
    'The host of a pool can see who has joined and what they have called, and can settle questions and delete the pool. Deleting a pool deletes everything in it.',
  ] },
  { title: 'The fan zones', body: [
    'The fan zones (every club in the NHL, the NFL, the NBA and the Premier League) are open to everyone. Joining in takes only a name: your account then lives on the device you joined on until you add an email. What you post on a club\'s board or knowledge base is public, under your first name and initial, never more, and is part of the fans\' open data. Your calls and votes are never shown one by one, only in the totals. Who wrote, voted or called what is kept apart from the public posts.',
    'You can take your own posts down at any time. A post reported by other fans goes to the fan zones\' editors, and enough of them take it down; a copy is kept for the editors.',
  ] },
  { title: 'Analytics', body: [
    'Inside the app we keep a daily count of how often each page of a pool is opened and by how many of its members, with no names: a member is counted by a code that changes every day, so no one\'s visits can be followed. It tells us which pages people use. A pool\'s host can switch it off for the pool.',
    'On superpoolsai.com and the start page we also keep a daily total of how many times each page was opened and Start was pressed, with the site or campaign the visit came from (for example a search engine, or a link we posted, and where that link sat, such as a podcast\'s show notes). It is a number per day and nothing else: no cookie, no address, no account and no code for you, so a visit can never be followed or tied to anyone.',
    'When you start a pool, we keep with the pool where it came from: the campaign or site of the link you followed to start it (the last one in seven days, kept in your browser), and of your browser\'s first visit, with the page it landed on and when. We keep the site\'s name only, never the full address you came from, and nothing that says who you are. We use it to count which links bring in new pools.',
    'If you accept Analytics on the banner, we load Google Analytics to count which pools get started, which invite links get shared and which pages get used. We send no names or messages to it. Choosing No thanks turns it off. Your Analytics and Ads choices are stored in your browser and in a cookie on superpoolsai.com so the marketing site and the app remember the same answer. You can change your mind from the banner or the Analytics control on this page.',
  ] },
  { title: 'Ads measurement', body: [
    'If you accept Ads measurement, we load Google\'s Ads tag and send a scrambled one-way code made from your email (never the email itself) so Google Ads can tell whether your sign-up came from one of our ads. We don\'t use it to show you ads or to personalize anything. Choosing No thanks turns it off. Your Analytics and Ads choices are stored in your browser and in a cookie on superpoolsai.com so the marketing site and the app remember the same answer. You can change your mind from the banner or the Ads control on this page. Analytics and Ads are separate choices: you can accept one and refuse the other.',
  ] },
  { title: 'Email and the voice', body: [
    'If you sign in with Google or Apple, they tell us the name and email on that account (Apple lets you hide the email behind one of its own) and nothing else, and we tell them nothing about what you do here. If you set up a passkey, the key itself stays on your device or in your password manager; we keep only its public half, a name for it and when it was last used, and removing it on your profile removes those. We send email to confirm your address with a code when you make an account and to sign you in or reset your password, from no-reply@superpoolsai.com through Resend, and to people who asked for one. Where reminders are switched on, we also send short reminders about a pool you are in: that picks are about to lock and yours aren\'t in, that you joined and haven\'t made a call, or that a pool you started is waiting for its first members. They go only to an address you confirmed, never to a seat taken with just a name, at most one a day, and each has a link that stops them all in one tap; sign-in email is not affected by that link. To learn whether the reminders help, about one person in ten is sent none and we compare the counts, never the people. We do not send newsletters or advertising. If you leave your email on superpoolsai.com\'s fantasy league waitlist, we write to you about what you asked for (your league opening) and nothing else; ask hello@superpoolsai.com and we remove your address. The pool\'s voice (the commentary in the chat) is written by a language model (Grok, from xAI) from the pool\'s own numbers: its questions, picks, table and results, with the names members go by. A message you send it goes to that model to be answered, with the pool\'s board and your name in the pool. So it can remember what a group talks about, the latest messages in the pool\'s chat are read by that model too, with the names on them, including what you wrote to the voice on your private line; direct messages, lounge posts and photos never are. What it has remembered about you is on your profile, where you can remove any of it. In the Super Pools app you are asked before the first thing you write goes to it. If you say no, your messages still reach your group, marked so that model is never given them: the voice answers you from the pool\'s own numbers and remembers nothing from them, and a member who asks to be caught up is told how many messages were left out and can open them. You can say no on the website too, and change your answer on either, on your profile (Let the AI read what I write). It counts for what you write from then on, on that device or browser. A host who asks to have a pool\'s questions written sends that model the description they typed and, if they attach one, a photo of their sheet, and nothing else; the photo is read to write the questions and we do not keep it. When a member taps "Catch me up" in the chat, the main room\'s messages since they last read it go to that model to be written up for them, with the first names on them and nothing else; private lines and photos never do. In the Super Pools app on an iPhone or iPad with Apple Intelligence, that catch-up is written by the device\'s own model instead: the messages are read on your device and sent to no one, and the card says so.',
  ] },
  { title: 'Error reports', body: [
    'When a screen of the app crashes, the app sends a report to Sentry so we can fix it: the error and where in our code it happened, which part of the app you were on (the first part of the page\'s address only, never an invite code or a pool\'s name) and your browser\'s make and version. It carries no name, email, account, cookie or anything you typed, it records nothing of what you did before the crash, and the app does not ask Sentry to record the address your connection came from. It is not used to count or follow anyone.',
  ] },
  { title: 'The help chat', body: [
    'The Help button on superpoolsai.com opens a chat with our support desk. What you type there, the page you were on, your browser\'s language and, if you leave it, your email address are kept by the desk (run by Planetterrian Ventures on Cloudflare) so your question can be answered and so we can see what people ask. It sets no cookie and does not follow you. Common questions are answered automatically from our help text; when that is not enough, a language model may be given your question and that help text to find the answer, and anything it cannot answer goes to a person. Please don\'t put passwords or card numbers in it. To have a conversation deleted, write to hello@superpoolsai.com.',
  ] },
  { title: 'Where it lives', body: [
    'The database runs on Supabase, in the United States, and the site on Cloudflare. Scores and schedules come from public score feeds. Nothing about you goes to a league or a sports site.',
    'So what we keep is held outside Quebec and outside Canada, under the laws of the United States. The companies that hold or handle it for us are Supabase (the database and sign-in), Cloudflare (the site and, where it is switched on, a check that a person rather than a program is making an account), Resend (sign-in email and reminders), Sentry (crash reports, with nothing that names you), Apple and Google (alerts to the app, where you turn them on), xAI (the voice\'s answers, only what is described above) and, only if you accept them, Google Analytics and Google Ads. Each handles it to run its part of Super Pools and for nothing of its own.',
  ] },
  { title: 'How long we keep it', body: [
    'While your account is open. A pool its host deletes, or an account you delete, is gone from the database at once and from its daily backups within seven days. A waitlist address is kept until you ask us to remove it. The daily page counts carry no names and are kept to see how the product is used.',
    'Deleting your account (Delete your account, at the foot of your profile) removes your sign-in and email, your chat posts and photos, your lounge and fan zone posts and calls, your alerts, what the voice remembers about you, the record of reminders sent to you, a Yahoo link and the waitlist entry on your email. Your seats are left without your name, so nobody else\'s standings move: a fantasy team keeps its roster, points and trades and waits for a new GM, and a pool seat keeps its calls and coins as "Former member". A pool or league you host passes to another member, or is deleted with everything in it when nobody else is in it.',
    'If you leave a pool, or its host takes you out, the seat keeps your name, picks and coins so you can come back to it. Deleting your account takes your name off it.',
  ] },
  { title: 'Your rights', body: [
    'You can ask to see what we keep about you, to correct it, to have it deleted, and to get a copy in a common format you can take elsewhere. You can take back a consent at any time (Analytics and Ads above, alerts in your profile, the waitlist by email). You can delete your account yourself from your profile, or write to hello@superpoolsai.com from the address you signed up with; we answer within 30 days, and a deletion asked for by email is done within a week.',
    'If something ever puts what we keep at risk of serious harm, we tell the people affected and, in Quebec, the Commission d\'accès à l\'information. If you think we have handled your information wrongly, you can complain to the Commission d\'accès à l\'information du Québec or the Office of the Privacy Commissioner of Canada.',
  ] },
  { title: 'Who is responsible', body: [
    'Super Pools is operated by Planetterrian Ventures and Patrick Novak, 963 8th Ave W, Vancouver, British Columbia V5Z 1E4, Canada. Patrick Novak, its founder, is the person in charge of protecting personal information. Reach him at hello@superpoolsai.com, or by post at that address. Questions about this page go to the same address.',
  ] },
];

function Switch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label}
      onClick={onToggle}
      className={`relative h-8 w-14 shrink-0 rounded-full transition ${on ? 'bg-gold' : 'bg-white/15'}`}>
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition ${on ? 'left-7' : 'left-1'}`} />
    </button>
  );
}

export default function Privacy() {
  const [analytics, setAnalytics] = useState<'granted' | 'denied' | null>(() => getAnalyticsConsent());
  const [ads, setAds] = useState<'granted' | 'denied' | null>(() => getAdsConsent());
  // Banner Accept writes localStorage in the same tab; re-read so the switches match.
  useEffect(() => {
    const sync = () => {
      setAnalytics(getAnalyticsConsent());
      setAds(getAdsConsent());
    };
    window.addEventListener('sp-consent-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('sp-consent-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const analyticsOn = analytics === 'granted';
  const adsOn = ads === 'granted';
  return (
    <div className="bleed-x-4 min-h-dvh pb-16 pt-10" style={{ background: 'radial-gradient(120% 70% at 50% 0%, rgb(var(--gold-rgb)/.16), transparent 60%), #0b1222' }}>
      <div className="mx-auto max-w-xl">
        <div className="text-center">
          <a href="#/" aria-label={PRODUCT.name} className="mx-auto mb-3 inline-block drop-shadow-[0_10px_30px_rgb(var(--gold-rgb)/.35)]"><ProductMark size={56} /></a>
          <div className="text-[11px] font-bold uppercase tracking-[.22em] text-gold">{PRODUCT.name}</div>
          <h1 className="mt-1 font-display text-[36px] font-extrabold italic leading-[.95] text-white">Your privacy, plainly.</h1>
          <p className="mt-3 text-sm text-mute">A pool is a group of friends and a scoreboard. Here is everything we keep to run one, and nothing else.</p>
        </div>
        {hasGaId() && (
          <div className="mt-6 space-y-3">
            <div className="card flex items-center justify-between gap-3 p-4">
              <div>
                <div className="font-display text-lg font-extrabold text-white">Analytics</div>
                <p className="mt-1 text-sm text-slate-300">{analyticsOn ? 'On. Counts how Super Pools is used.' : 'Off. Google Analytics does not load.'}</p>
              </div>
              <Switch on={analyticsOn} label={`Analytics ${analyticsOn ? 'on' : 'off'}`} onToggle={() => {
                const next = !analyticsOn;
                setAnalyticsConsent(next);
                setAnalytics(next ? 'granted' : 'denied');
              }} />
            </div>
            <div className="card flex items-center justify-between gap-3 p-4">
              <div>
                <div className="font-display text-lg font-extrabold text-white">Ads measurement</div>
                <p className="mt-1 text-sm text-slate-300">{adsOn ? 'On. Hashed email may go to Google Ads for conversion measurement.' : 'Off. No Ads tag and no hashed email.'}</p>
              </div>
              <Switch on={adsOn} label={`Ads measurement ${adsOn ? 'on' : 'off'}`} onToggle={() => {
                const next = !adsOn;
                setAdsConsent(next);
                setAds(next ? 'granted' : 'denied');
              }} />
            </div>
          </div>
        )}
        <div className="mt-8 space-y-4">
          {SECTIONS.map((s) => (
            <section key={s.title} className="card p-4">
              <h2 className="font-display text-lg font-extrabold text-white">{s.title}</h2>
              {s.body.map((b, i) => <p key={i} className="mt-2 text-sm leading-relaxed text-slate-200">{b}</p>)}
            </section>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-mute">Last changed 31 December 2026. <a className="link" href="#/terms">Terms of use</a> · © 2026 {PRODUCT.name} · <a className="text-sky-300" href="#/">Back to the app</a></p>
      </div>
    </div>
  );
}
