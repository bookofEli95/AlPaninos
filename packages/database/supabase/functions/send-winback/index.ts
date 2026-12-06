// Deno Edge Function: the "we miss you" emails (the winback_emails
// migration).
//
//   POST {}                    x-winback-key: <app_secrets.winback_key>
//     The daily run (a pg_cron job): emails today's customers -- those who
//     haven't ordered in 3 weeks (winback_candidates) -- once each.
//   POST { unsubscribe: "<user id>.<signature>" }
//     From the website's unsubscribe page and the one-click unsubscribe
//     link in the email: no more of these emails for that customer. The
//     signature (from app_secrets.unsubscribe_key) means a link only works
//     for the customer it was sent to.
//
// Each email: their PaninoPoints and the reward they can get or are closest
// to, what they had last time, a button back to the menu, and -- as
// Canada's anti-spam law asks -- who it's from, the store's address and an
// unsubscribe link. Sent through the same email account as the order emails
// (SMTP_* secrets).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const SITE = (Deno.env.get('SITE_URL') ?? 'https://alpaninos.com').replace(/\/$/, '');

// The PaninoPoints rewards (as redeem_points_reward()).
const TIERS = [
  { cost: 300, one: 'a free drink', waiting: 'your free drink is waiting' },
  { cost: 800, one: 'a free dessert', waiting: 'your free dessert is waiting' },
  { cost: 1000, one: 'free specialty fries', waiting: 'your free specialty fries are waiting' },
  { cost: 2000, one: 'a free Mob item', waiting: 'a free Mob sandwich is waiting for you' },
];

type Candidate = {
  user_id: string;
  email: string;
  first_name: string | null;
  points: number;
  last_order_at: string;
  location_id: string;
  last_items: string[] | null;
};

const escape = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const num = (n: number) => n.toLocaleString('en-CA');
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// The email account the emails go out through (SMTP_* secrets), or null
// when it isn't set up.
function mailer() {
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  if (!user || !pass) return null;
  const port = Number(Deno.env.get('SMTP_PORT') ?? 465);
  return {
    transporter: nodemailer.createTransport({ host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass } }),
    from: `"${Deno.env.get('SMTP_FROM_NAME') ?? "Al Panino's"}" <${Deno.env.get('SMTP_FROM') ?? user}>`,
  };
}

// A short signature of the customer's id, so an unsubscribe link can't be
// made up for someone else.
async function sign(key: string, userId: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(userId)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const sameText = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

// What their points get them: the best reward they can have now, and the
// next one.
function pointsNews(points: number): { subject: string | null; line: string } {
  const can = [...TIERS].reverse().find((t) => points >= t.cost);
  const next = TIERS.find((t) => points < t.cost);
  if (can && next) return { subject: can.waiting, line: `That's enough for ${can.one} right now, and ${num(next.cost - points)} more for ${next.one}.` };
  if (can) return { subject: can.waiting, line: "That's enough for any reward on the menu. Treat yourself." };
  if (points > 0 && next) return { subject: null, line: `${num(next.cost - points)} more and ${next.one} is yours.` };
  return { subject: null, line: 'Every $1 earns 10 PaninoPoints, and 300 gets you a free drink.' };
}

function email(c: Candidate, store: { name: string; address: string | null } | undefined, unsubscribeUrl: string) {
  const name = c.first_name?.trim() || null;
  const news = pointsNews(c.points);
  const subject = news.subject ? `${name ? `${name}, ` : ''}${news.subject}` : `We miss you${name ? `, ${name}` : ''}`;
  const subjectCased = subject.charAt(0).toUpperCase() + subject.slice(1);
  const usual = c.last_items?.[0] ?? null;
  const orderUrl = `${SITE}/menu?${new URLSearchParams({ store: c.location_id, mode: 'pickup', utm_source: 'email', utm_medium: 'winback', utm_campaign: 'we-miss-you' })}`;
  const address = store?.address ?? '';
  const html = `<html><body style="margin:0;font-family:Helvetica,Arial,sans-serif;background:#FAF6F0;padding:20px;color:#1C1917;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;">
    <div style="background:#1C1917;color:#FFC72C;padding:16px 24px;font-weight:800;letter-spacing:2px;font-size:13px;">AL PANINO'S</div>
    <div style="padding:28px 24px 8px;">
      <h1 style="margin:0;font-size:26px;line-height:1.2;">We miss you${name ? `, ${escape(name)}` : ''}!</h1>
      <p style="margin:12px 0 0;font-size:16px;line-height:1.5;color:#44403C;">${usual ? `Your ${escape(usual)} is one tap away, pressed hot and stacked high.` : 'Your next panino is one tap away, pressed hot and stacked high.'}</p>
      <div style="margin:20px 0 0;padding:18px 20px;border-radius:12px;background:#1C1917;color:#fff;">
        <div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#FFC72C;">YOUR PANINOPOINTS</div>
        <div style="margin-top:4px;font-size:34px;font-weight:800;">${num(c.points)}</div>
        <div style="margin-top:6px;font-size:15px;line-height:1.5;color:#E7E5E4;">${escape(news.line)}</div>
      </div>
      <p style="margin:24px 0 8px;text-align:center;">
        <a href="${orderUrl}" style="display:inline-block;background:#A61C14;color:#fff;text-decoration:none;font-weight:800;letter-spacing:1px;padding:14px 32px;border-radius:10px;font-size:15px;">ORDER NOW</a>
      </p>
      <p style="margin:0 0 20px;text-align:center;font-size:13px;color:#78716C;">Redeem your points on the Rewards page, then add your free item to the order.</p>
    </div>
    <div style="padding:16px 24px 22px;background:#FAF6F0;font-size:12px;line-height:1.6;color:#78716C;">
      You're getting this because you've ordered from Al Panino's. <a href="${unsubscribeUrl}" style="color:#78716C;">Unsubscribe</a> from these emails (you'll still get receipts for your orders).<br>
      Al Panino's${store ? ` · ${escape(store.name)}` : ''}${address ? ` · ${escape(address)}` : ''}
    </div>
  </div>
</body></html>`;
  const text = [
    `We miss you${name ? `, ${name}` : ''}!`,
    usual ? `Your ${usual} is one tap away.` : 'Your next panino is one tap away.',
    '',
    `You have ${num(c.points)} PaninoPoints. ${news.line}`,
    '',
    `Order now: ${orderUrl}`,
    '',
    `Unsubscribe from these emails: ${unsubscribeUrl}`,
    `Al Panino's${store ? ` · ${store.name}` : ''}${address ? ` · ${address}` : ''}`,
  ].join('\n');
  return { subject: subjectCased, html, text };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed' });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const body = await req.json().catch(() => ({}));

  const { data: secrets, error: secretsError } = await supabase.from('app_secrets').select('name, value');
  if (secretsError) return reply(500, { error: 'Not set up' });
  const secret = (name: string) => (secrets ?? []).find((s: { name: string }) => s.name === name)?.value as string | undefined;
  const unsubscribeKey = secret('unsubscribe_key');
  const runKey = secret('winback_key');
  if (!unsubscribeKey || !runKey) return reply(500, { error: 'Not set up' });

  // ---- Unsubscribe ----------------------------------------------------------
  if (typeof body?.unsubscribe === 'string') {
    const [userId, signature] = body.unsubscribe.split('.');
    if (!userId || !signature || !/^[0-9a-f-]{36}$/i.test(userId) || !sameText(signature, await sign(unsubscribeKey, userId))) {
      return reply(200, { ok: false });
    }
    const { error } = await supabase.rpc('email_unsubscribe', { p_user: userId });
    if (error) return reply(500, { ok: false });
    return reply(200, { ok: true });
  }

  // ---- The daily run --------------------------------------------------------
  if (!sameText(req.headers.get('x-winback-key') ?? '', runKey)) return reply(401, { error: 'Not allowed' });
  const mail = mailer();
  if (!mail) return reply(200, { sent: 0, note: 'Email not set up' });

  const { data: due, error: dueError } = await supabase.rpc('winback_candidates', { p_limit: 200 });
  if (dueError) return reply(500, { error: dueError.message });
  const candidates = (due ?? []) as Candidate[];
  const { data: stores } = await supabase.from('locations').select('id, name, address');
  const storeById = new Map((stores ?? []).map((s: { id: string; name: string; address: string | null }) => [s.id, s]));

  let sent = 0;
  let failed = 0;
  for (const c of candidates) {
    // Claimed first, so a second run can't send it twice.
    const { error: markError } = await supabase.rpc('mark_winback_sent', { p_user: c.user_id });
    if (markError) {
      failed++;
      continue;
    }
    const unsubscribeUrl = `${SITE}/unsubscribe?t=${c.user_id}.${await sign(unsubscribeKey, c.user_id)}`;
    const oneClick = `${SITE}/api/unsubscribe?t=${c.user_id}.${await sign(unsubscribeKey, c.user_id)}`;
    const { subject, html, text } = email(c, storeById.get(c.location_id), unsubscribeUrl);
    try {
      await mail.transporter.sendMail({
        from: mail.from,
        to: c.email,
        subject,
        html,
        text,
        headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      sent++;
    } catch (e) {
      console.error('We miss you email:', c.user_id, e);
      failed++;
    }
  }
  return reply(200, { due: candidates.length, sent, failed });
});
