// Alerts to the store app (docs/DEVELOPMENT.md §9.67): the same bell the site sends as web push, delivered to an iPhone
// through Apple (APNs) and to an Android phone through Google (Firebase Cloud Messaging). Both need the store accounts'
// keys, kept only as function secrets; until they are set a phone is simply skipped and web push carries on as before.
//   APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY   the Apple key for push (the .p8 file's text), from the Apple Developer account
//   APNS_TOPIC                            the app's id, com.superpoolsai.app unless set
//   FCM_SERVICE_ACCOUNT                   the Firebase project's service account (its JSON, whole)
// A phone the store says is gone (the app deleted, alerts switched off in Settings) is reported back so its row goes.

// badge: how many alerts the member hasn't read, across every team this phone is signed up for (the number on the app's icon)
// category: which buttons the alert carries (alertActions.ts); base: the league's part of a page's address, for the buttons
export interface NativeAlert { title: string; body: string; route: string; tag: string; urgent?: boolean; badge?: number; category?: string; base?: string }
export type NativeResult = 'sent' | 'gone' | 'failed' | 'off';

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? enc.encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const pemBytes = (pem: string) => {
  const body = pem.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
};
async function signedJwt(header: object, claims: object, key: CryptoKey, alg: AlgorithmIdentifier | EcdsaParams) {
  const head = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg, key, enc.encode(head));
  return `${head}.${b64url(sig)}`;
}

// ───────────── Apple ─────────────
const appId = () => env('APNS_TOPIC') || 'com.superpoolsai.app';
export const apnsReady = () => !!(env('APNS_KEY_ID') && env('APNS_TEAM_ID') && env('APNS_KEY'));
// Apple names the downloaded key file AuthKey_<id>.p8, and the id is easily pasted with the file's name around it. Apple
// then refuses every push (403 InvalidProviderToken) and nothing else says why: the first Lock Screen card on a real
// phone, 21 December 2026, stood still for this. The id is the ten characters in the middle.
export const apnsKeyId = (raw: string) => raw.trim().replace(/^["']|["']$/g, '').replace(/^AuthKey_/i, '').replace(/\.p8$/i, '').trim();
let apnsToken: { jwt: string; at: number } | null = null;
async function apnsJwt() {
  // Apple wants a fresh token at least hourly and no more often than every twenty minutes
  if (apnsToken && Date.now() - apnsToken.at < 40 * 60_000) return apnsToken.jwt;
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(env('APNS_KEY')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const jwt = await signedJwt({ alg: 'ES256', kid: apnsKeyId(env('APNS_KEY_ID')) }, { iss: env('APNS_TEAM_ID'), iat: Math.floor(Date.now() / 1000) }, key, { name: 'ECDSA', hash: 'SHA-256' });
  apnsToken = { jwt, at: Date.now() };
  return jwt;
}

// Apple's answer to a token it won't take doesn't say which part is wrong; the log does
const tokenHint = (status: number, why: string) => status === 403 && /InvalidProviderToken|ExpiredProviderToken/.test(why)
  ? 'check APNS_KEY_ID (the ten characters of the key, as listed under Keys in the Apple Developer account), APNS_TEAM_ID and that APNS_KEY is that key'
  : '';

async function apnsOnce(host: string, token: string, a: NativeAlert) {
  return fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt()}`,
      'apns-topic': appId(),
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 600),
      'apns-collapse-id': a.tag.slice(0, 64),
    },
    body: JSON.stringify({
      aps: { alert: { title: a.title, body: a.body }, sound: 'default', ...(typeof a.badge === 'number' ? { badge: a.badge } : {}), 'thread-id': a.tag.replace(/\d+$/, '') || 'alerts', ...(a.urgent ? { 'interruption-level': 'time-sensitive' } : {}), ...(a.category ? { category: a.category } : {}) },
      route: a.route, ...(a.category ? { category: a.category, base: a.base ?? '' } : {}),
    }),
  });
}

export async function sendApns(token: string, a: NativeAlert): Promise<NativeResult> {
  if (!apnsReady()) return 'off';
  try {
    // a store or TestFlight build talks to Apple's production service; a build run from Xcode to its sandbox
    let r = await apnsOnce('api.push.apple.com', token, a);
    if (r.status === 400 && /BadDeviceToken/.test(await r.clone().text())) r = await apnsOnce('api.sandbox.push.apple.com', token, a);
    if (r.ok) return 'sent';
    const why = await r.text();
    if (r.status === 410 || (r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(why))) return 'gone';
    console.error('apns failed', r.status, why.slice(0, 200), tokenHint(r.status, why));
    return 'failed';
  } catch (e) {
    console.error('apns failed', (e as Error).message);
    return 'failed';
  }
}

// A Lock Screen card (a Live Activity, liveActivity.ts): Apple changes it on a push addressed to that one card's token.
// `state` is the card's whole new content; an ended card stays on the Lock Screen until `dismiss`.
export async function sendApnsActivity(token: string, state: Record<string, unknown>, o: { end?: boolean; loud?: boolean; staleIn?: number; dismissIn?: number } = {}): Promise<NativeResult> {
  if (!apnsReady()) return 'off';
  const now = Math.floor(Date.now() / 1000);
  const once = async (host: string) => fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt()}`,
      'apns-topic': `${appId()}.push-type.liveactivity`,
      'apns-push-type': 'liveactivity',
      // Apple budgets the urgent ones: a number that moved is urgent, a count that changed can wait its turn
      'apns-priority': o.loud ? '10' : '5',
      'apns-expiration': String(now + 600),
    },
    body: JSON.stringify({
      aps: {
        timestamp: now, event: o.end ? 'end' : 'update', 'content-state': state,
        'stale-date': now + (o.staleIn ?? 15 * 60),
        ...(o.end ? { 'dismissal-date': now + (o.dismissIn ?? 30 * 60) } : {}),
      },
    }),
  });
  try {
    let r = await once('api.push.apple.com');
    if (r.status === 400 && /BadDeviceToken/.test(await r.clone().text())) r = await once('api.sandbox.push.apple.com');
    if (r.ok) return 'sent';
    const why = await r.text();
    if (r.status === 410 || (r.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(why))) return 'gone';
    console.error('apns activity failed', r.status, why.slice(0, 200), tokenHint(r.status, why));
    return 'failed';
  } catch (e) {
    console.error('apns activity failed', (e as Error).message);
    return 'failed';
  }
}

// A card that starts by itself, with the app closed (§9.174). Apple starts it on a push to the phone's own start token,
// and from then on the card listens to a channel, so it goes on moving whatever state the app is in. A channel needs one
// switch in the Apple Developer account (the app's id, Push Notifications, Broadcast Capability); until it is on Apple
// answers FeatureNotEnabled and nothing starts by itself. Production only: a channel belongs to one of Apple's two
// services, and a build run from Xcode is on the other, so its token is simply let go of.
const MANAGE = 'https://api-manage-broadcast.push.apple.com:2196';
const reasonOf = (why: string) => { try { return String(JSON.parse(why).reason ?? ''); } catch { return ''; } };
let noBroadcastUntil = 0; // Apple said the switch is off: not asked again on every run
export async function apnsChannel(): Promise<{ id: string } | 'off' | 'failed'> {
  if (!apnsReady() || Date.now() < noBroadcastUntil) return 'off';
  try {
    const r = await fetch(`${MANAGE}/1/apps/${appId()}/channels`, {
      method: 'POST',
      headers: { authorization: `bearer ${await apnsJwt()}`, 'content-type': 'application/json' },
      // the last message waits for a phone that was out of reach
      body: JSON.stringify({ 'message-storage-policy': 1, 'push-type': 'LiveActivity' }),
    });
    const why = await r.text(), id = r.headers.get('apns-channel-id');
    if (r.ok && id) return { id };
    if (reasonOf(why) === 'FeatureNotEnabled') { noBroadcastUntil = Date.now() + 10 * 60_000; return 'off'; }
    console.error('apns channel failed', r.status, why.slice(0, 200), tokenHint(r.status, why));
    return 'failed';
  } catch (e) {
    console.error('apns channel failed', (e as Error).message);
    return 'failed';
  }
}

// `attributes` are the card's fixed words (the Swift NightAttributes' fields); the alert is Apple's own condition for
// starting a card, and with no sound named it lights the screen and stays quiet
export async function sendApnsStart(token: string, channel: string, attributes: Record<string, unknown>, state: Record<string, unknown>, alert: { title: string; body: string }): Promise<NativeResult> {
  if (!apnsReady()) return 'off';
  const now = Math.floor(Date.now() / 1000);
  try {
    const r = await fetch(`https://api.push.apple.com/3/device/${token}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${await apnsJwt()}`, 'apns-topic': `${appId()}.push-type.liveactivity`,
        'apns-push-type': 'liveactivity', 'apns-priority': '10', 'apns-expiration': String(now + 1800),
      },
      body: JSON.stringify({ aps: {
        timestamp: now, event: 'start', 'content-state': state, 'attributes-type': 'NightAttributes', attributes,
        'input-push-channel': channel, 'stale-date': now + 15 * 60, alert,
      } }),
    });
    if (r.ok) return 'sent';
    const why = await r.text();
    if (r.status === 410 || /BadDeviceToken|DeviceTokenNotForTopic/.test(why)) return 'gone';
    console.error('apns start failed', r.status, why.slice(0, 200), tokenHint(r.status, why));
    return 'failed';
  } catch (e) {
    console.error('apns start failed', (e as Error).message);
    return 'failed';
  }
}

// New numbers for every card on a channel. 'gone' is the channel, not a phone.
export async function sendApnsBroadcast(channel: string, state: Record<string, unknown>, o: { end?: boolean; loud?: boolean; staleIn?: number } = {}): Promise<NativeResult> {
  if (!apnsReady()) return 'off';
  const now = Math.floor(Date.now() / 1000);
  try {
    const r = await fetch(`https://api.push.apple.com/4/broadcasts/apps/${appId()}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${await apnsJwt()}`, 'apns-channel-id': channel, 'apns-push-type': 'liveactivity',
        'apns-priority': o.loud ? '10' : '5',
        // kept for a phone that is out of reach, and gone well before the next day's card
        'apns-expiration': String(now + (o.end ? 4 : 2) * 3600),
      },
      body: JSON.stringify({ aps: {
        timestamp: now, event: o.end ? 'end' : 'update', 'content-state': state, 'stale-date': now + (o.staleIn ?? 15 * 60),
        ...(o.end ? { 'dismissal-date': now + 30 * 60 } : {}),
      } }),
    });
    if (r.ok) return 'sent';
    const why = await r.text();
    if (/ChannelNotRegistered|BadChannelId/.test(why)) return 'gone';
    console.error('apns broadcast failed', r.status, why.slice(0, 200), tokenHint(r.status, why));
    return 'failed';
  } catch (e) {
    console.error('apns broadcast failed', (e as Error).message);
    return 'failed';
  }
}

// Is that switch on? Asked by listing the channels, which makes none.
export async function broadcastCheck(): Promise<KeyCheck> {
  if (!apnsReady()) return { state: 'off' };
  try {
    const r = await fetch(`${MANAGE}/1/apps/${appId()}/all-channels`, { headers: { authorization: `bearer ${await apnsJwt()}` } });
    const reason = reasonOf(await r.text());
    if (r.ok) return { state: 'ok' };
    return reason === 'FeatureNotEnabled' ? { state: 'off', reason } : { state: r.status === 403 ? 'refused' : 'unsure', reason: reason || `Apple answered ${r.status}` };
  } catch { return { state: 'unsure', reason: 'Apple couldn’t be reached' }; }
}

// Does Apple take the key? Asked without a phone: a push to a phone that can't exist. Apple checks the signed token
// first, so "no such phone" (400 BadDeviceToken) means the key, its id and the team are right, and a 403 names what
// isn't. The Platform page shows the answer, so a mistyped secret is seen the day it is entered, not the first night a
// Lock Screen card stands still.
export type KeyCheck = { state: 'off' | 'ok' | 'refused' | 'unsure'; reason?: string };
export async function apnsCheck(): Promise<KeyCheck> {
  if (!apnsReady()) return { state: 'off' };
  try {
    const r = await apnsOnce('api.push.apple.com', '0'.repeat(64), { title: 'check', body: 'check', route: '/', tag: 'check' });
    const why = await r.text();
    const reason = reasonOf(why);
    if (r.status === 400 && reason === 'BadDeviceToken') return { state: 'ok' };
    if (r.status === 403) return { state: 'refused', reason: reason || 'refused' };
    return { state: 'unsure', reason: reason || `Apple answered ${r.status}` };
  } catch (e) {
    // the key itself wouldn't load (not the .p8 file's text), or Apple couldn't be reached
    const m = (e as Error).message ?? '';
    return /fetch|network|connect|dns|timed? ?out/i.test(m) ? { state: 'unsure', reason: 'Apple couldn’t be reached' } : { state: 'refused', reason: 'APNS_KEY isn’t the key file’s text' };
  }
}

// ───────────── Google ─────────────
interface ServiceAccount { client_email: string; private_key: string; project_id: string }
const account = (): ServiceAccount | null => {
  try { const a = JSON.parse(env('FCM_SERVICE_ACCOUNT')); return a?.client_email && a?.private_key && a?.project_id ? a : null; } catch { return null; }
};
export const fcmReady = () => !!account();
let fcmToken: { token: string; until: number } | null = null;
async function fcmAccess(a: ServiceAccount) {
  if (fcmToken && Date.now() < fcmToken.until) return fcmToken.token;
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(a.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const assertion = await signedJwt({ alg: 'RS256', typ: 'JWT' }, {
    iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }, key, { name: 'RSASSA-PKCS1-v1_5' });
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error(`fcm sign-in: ${r.status}`);
  fcmToken = { token: j.access_token, until: Date.now() + (Number(j.expires_in ?? 3600) - 300) * 1000 };
  return fcmToken.token;
}

export async function sendFcm(token: string, a: NativeAlert): Promise<NativeResult> {
  const acct = account();
  if (!acct) return 'off';
  try {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${acct.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await fcmAccess(acct)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: {
        token,
        notification: { title: a.title, body: a.body },
        data: { route: a.route, tag: a.tag, ...(a.category ? { category: a.category, base: a.base ?? '' } : {}) },
        android: { priority: 'HIGH', ttl: '600s', collapse_key: a.tag.slice(0, 64), notification: { tag: a.tag, sound: 'default' } },
      } }),
    });
    if (r.ok) return 'sent';
    const why = await r.text();
    if (r.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(why)) return 'gone';
    console.error('fcm failed', r.status, why.slice(0, 200));
    return 'failed';
  } catch (e) {
    console.error('fcm failed', (e as Error).message);
    return 'failed';
  }
}

// Google's side of the same question: the service account signs in, or it doesn't
export async function fcmCheck(): Promise<KeyCheck> {
  const acct = account();
  if (!acct) return { state: 'off' };
  try { await fcmAccess(acct); return { state: 'ok' }; } catch (e) {
    const m = (e as Error).message ?? '';
    return /fcm sign-in/.test(m) ? { state: 'refused', reason: m } : { state: 'unsure', reason: 'Google couldn’t be reached' };
  }
}

export const sendNative = (platform: string, token: string, a: NativeAlert) =>
  platform === 'ios' ? sendApns(token, a) : platform === 'android' ? sendFcm(token, a) : Promise.resolve<NativeResult>('off');
