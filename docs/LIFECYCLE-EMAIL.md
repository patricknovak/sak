# Reminder emails (lifecycle email)

Since 15 December 2026 (migrations 395 and 396). The studio's shared pattern is planetterrian.com
`docs/lifecycle-email.md`; this is Super Pools' build of it. Before this the product sent email only to sign people in.

## What it does

Every hour the database works out who is one step short and due a short, factual email. All four steps are account
steps (one fact about a pool the person is in, one link, no offer). There is no promotional step.

| Sequence | Step | Who | When | It worked if | Status |
|---|---|---|---|---|---|
| `picks_lock` | `picks_lock` | A member with no pick in for a round, series or day that is about to lock | 4 to 30 hours before the lock, once per lock | They make a call within 2 days | Drafted |
| `host_activation` | `invite_reminder` | A host whose pool has fewer than three people | 20 to 72 hours after starting it | The pool reaches three within 7 days | Drafted |
| `host_activation` | `invite_last_call` | The same host, pool still under three | Day 4 to day 7 | The pool reaches three within 7 days | Drafted |
| `first_call` | `first_call` | A member who joined and hasn't made a call | 20 to 96 hours after joining | A first call within 7 days | Drafted |

Status moves Drafted → Approved (Patrick has read it) → Live (ticked on the Platform page) → Retired. The words are
in `supabase/functions/_shared/lifecycleCopy.ts`; `supabase/tests/lifecycle-copy.test.mjs` holds every email to its
link, tags, footer and vocabulary (never a wagering word).

## Who never gets one

A seat taken with just a name (placeholder address), an address that was never confirmed, a test account, an address
that unsubscribed (kept only as a hash), anyone already sent a reminder in the last 20 hours or three in seven days,
and the fixed tenth of people held out to measure whether the reminders help. A deadline (picks lock) goes first on a
day when two are due. Windows are never caught up: someone who joined before the switch was turned gets nothing stale.

## The switch

On the Platform page, **Reminder emails**: Off (the default; nothing is worked out), Dry run (counts who would get
what, sends nothing), On (sends the ticked steps). In SQL: `select lifecycle_set('dry')`,
`select lifecycle_set('on', 'picks_lock,first_call')`.

Before it can send, the `lifecycle` edge function needs one secret (Supabase → Edge Functions → Secrets):

- `RESEND_API_KEY`: a Resend API key with sending access for superpoolsai.com (the sign-in email's key lives only in
  Supabase's SMTP settings and can't be read from there).
- Optional `MAILING_ADDRESS`: the postal address in every email's footer (Canada's anti-spam law asks for one). Left
  unset, the footer carries the company address the privacy page and the landing pages already publish
  (`PUBLISHED_ADDRESS` in the function; change both together if the company moves).
- Optional `LIFECYCLE_FROM`, default `Super Pools <hello@superpoolsai.com>`.

With the key missing and the switch On, the job plans nothing, so no reminder is claimed and lost.

**Email me one of each** on the Platform page sends all four, with made-up names, to the signed-in admin's own
address, in any mode. Read them there before ticking a step.

## How it is built

- `lifecycle_plan()` (service role) reads who is due (`_lc_candidates`), applies the holdout and the quiet rule, and
  writes a row in `private.lifecycle_sends` for each, unique per person, pool, step and lock, before anything is sent.
- The `lifecycle` edge function renders and sends through Resend's API with the row's id as the idempotency key and
  the `List-Unsubscribe` one-click headers, then `lifecycle_mark()`s the row sent or failed.
- The `lifecycle-email` cron job (minute 20) runs `_lifecycle_tick()`, which calls the function only in Dry run or On.
- Unsubscribe: `app.superpoolsai.com/u?e=…&s=…` (`worker/unsubscribe.ts`). Opening the link shows one button (mail
  scanners open every link, and must never unsubscribe anyone); the button, or the mail app's own Unsubscribe, posts
  and `lifecycle_unsubscribe()` checks the signature and stores the address's hash. Sign-in email is not affected.
- Links carry the studio's tags (attribution convention 1.1): `utm_source=superpools`, `utm_medium=lifecycle`,
  `utm_campaign=sp_lc_<sequence>`, `utm_content=<step>`, so a return shows up in `sp_last_touch` and the campaign list.
- `lifecycle_readout(days)` (platform admins and the service role): per step, how many were sent, dry, held out or
  failed, and how many of each reached the step's goal. Counts only. The Monday campaign review reads it.

## Adding a step

Add its branch to `_lc_candidates()` (a new migration), its goal to `lifecycle_readout()`, its words to
`lifecycleCopy.ts` and `STEPS`, a row to the table above and to `LC_STEPS` on the Platform page, and a case to
`lifecycle.sql`. A step that asks for a return for its own sake (a win-back, a new season) is promotional: it needs
consent on record first and Patrick's check with counsel, and none exists today.
