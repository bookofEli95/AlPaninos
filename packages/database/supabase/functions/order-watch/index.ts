// Deno Edge Function: the safety net under every order (the order_watch
// migration). A pg_cron job calls it every minute, only when there's
// something to do:
//
//   POST {}    x-watch-key: <app_secrets.order_watch_key>
//
//   1. Orders that didn't reach the store's Clover or its email are sent
//      again, through send-order-notification -- which sends only what's
//      missing, so nothing ever goes twice.
//   2. Orders still not in Clover after that, and orders nobody has tapped
//      on the store screen, are reported: one email to the store's alert
//      addresses (store_alerts, set on the store screen; without any, the
//      store's own order email), and a notification to staff members'
//      phones with the app.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

type Alert = { order_id: string; location_id: string; unsent: boolean; unseen: boolean };

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://alpaninos.com';
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sameText = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const escape = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const money = (value: unknown) => `$${Number(value ?? 0).toFixed(2)}`;
const orderNumber = (order: any) => `#${String(order.id).slice(0, 8).toUpperCase()}`;
const ontarioTime = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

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

// What to say about an order.
const problemOf = (a: Alert) =>
  a.unsent && a.unseen
    ? "Not in Clover, and nobody has tapped it on the store screen."
    : a.unsent
      ? "It couldn't be sent to Clover, so no ticket printed there."
      : 'Nobody has tapped it on the store screen yet.';

function alertEmail(storeName: string, orders: { alert: Alert; order: any }[]): { subject: string; html: string } {
  const cards = orders
    .map(({ alert, order }) => {
      const phone = String(order.customer_phone ?? '').trim();
      const items = (order.order_items ?? []).map((i: any) => `${i.quantity}&times; ${escape(i.menu_items?.name ?? 'Item')}`).join(', ');
      const paid = order.payment_status === 'paid';
      return `<div style="margin:0 0 14px;padding:14px 16px;background:#FAF6F0;border-radius:10px;">
        <p style="margin:0;font-size:17px;font-weight:800;">${escape(order.customer_name || 'Guest')} <span style="font-weight:400;color:#78716C;">${orderNumber(order)}${order.is_catering ? ' &middot; CATERING' : ''}</span></p>
        <p style="margin:6px 0 0;font-weight:700;color:#A61C14;">${problemOf(alert)}</p>
        <p style="margin:6px 0 0;font-size:14px;">Wanted: <strong>${order.requested_ready_at ? escape(ontarioTime(order.requested_ready_at)) : 'as soon as possible'}</strong> &middot; came in ${escape(ontarioTime(order.created_at))}</p>
        <p style="margin:6px 0 0;font-size:14px;">${items}</p>
        <p style="margin:6px 0 0;font-size:14px;">${money(Number(order.total_amount) + Number(order.tip_amount ?? 0))}, ${paid ? 'paid by card' : 'not paid yet'}${phone ? ` &middot; <a href="tel:${escape(phone.replace(/[^\d+]/g, ''))}" style="color:#A61C14;font-weight:700;">${escape(phone)}</a>` : ''}</p>
      </div>`;
    })
    .join('');
  const n = orders.length;
  return {
    subject: n === 1 ? `Check this order: ${orders[0].order.customer_name || 'Guest'} ${orderNumber(orders[0].order)}` : `Check these ${n} orders`,
    html: `<html><body style="font-family:sans-serif;background:#FAF6F0;padding:20px;color:#1C1917;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;">
    <div style="background:#A61C14;color:#fff;padding:18px 24px;">
      <p style="margin:0;font-size:13px;font-weight:700;">Al Panino's ${escape(storeName)}</p>
      <h1 style="margin:4px 0 0;font-size:22px;">${n === 1 ? 'An order needs a look' : `${n} orders need a look`}</h1>
    </div>
    <div style="padding:20px 24px;">
      ${cards}
      <p style="margin:18px 0 0;"><a href="${SITE_URL}/staff" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#1C1917;color:#fff;font-weight:700;text-decoration:none;">Open the store screen</a></p>
      <p style="margin:18px 0 0;color:#78716C;font-size:12px;">You can change who gets these, and how soon, on the store screen under Hours &amp; pause.</p>
    </div>
  </div></body></html>`,
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const supabase = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: key } = await supabase.from('app_secrets').select('value').eq('name', 'order_watch_key').maybeSingle();
  if (!key?.value || !sameText(req.headers.get('x-watch-key') ?? '', key.value)) return reply(401, { error: 'Not allowed' });

  // ---- 1. Send again --------------------------------------------------------
  const { data: again, error: againError } = await supabase.rpc('take_orders_to_resend', { p_limit: 20 });
  if (againError) console.error('Orders to send again:', againError);
  const resent: Record<string, unknown> = {};
  await Promise.all(
    ((again ?? []) as { order_id: string }[]).map(async ({ order_id }) => {
      try {
        const res = await fetch(`${Deno.env.get('FUNCTIONS_URL') ?? `${url}/functions/v1`}/send-order-notification`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'INSERT', retry: true, record: { id: order_id } }),
          signal: AbortSignal.timeout(45_000),
        });
        resent[order_id] = await res.json().catch(() => res.status);
      } catch (e) {
        console.error('Sending again:', order_id, e);
        resent[order_id] = 'failed';
      }
    })
  );

  // ---- 2. Tell someone ------------------------------------------------------
  const { data: due, error: dueError } = await supabase.rpc('take_order_alerts', { p_limit: 20 });
  if (dueError) {
    console.error('Orders to report:', dueError);
    return reply(500, { resent, error: dueError.message });
  }
  const alerts = (due ?? []) as Alert[];
  const told: Record<string, unknown> = {};
  for (const locationId of new Set(alerts.map((a) => a.location_id))) {
    const mine = alerts.filter((a) => a.location_id === locationId);
    const ids = mine.map((a) => a.order_id);
    let emailed = false;
    let notified = 0;
    try {
      const [{ data: orders, error }, { data: settings }, { data: storeEmail }, { data: staff }] = await Promise.all([
        supabase
          .from('orders')
          .select('*, locations ( name ), order_items ( quantity, menu_items ( name ) )')
          .in('id', ids),
        supabase.from('store_alerts').select('emails').eq('location_id', locationId).maybeSingle(),
        supabase.from('store_order_emails').select('email').eq('location_id', locationId).maybeSingle(),
        supabase.from('users').select('id').in('role', ['staff', 'admin']),
      ]);
      if (error) throw error;
      const rows = mine.map((alert) => ({ alert, order: (orders ?? []).find((o: any) => o.id === alert.order_id) })).filter((r) => r.order);
      if (!rows.length) continue;
      const storeName = rows[0].order.locations?.name ?? '';
      const { subject, html } = alertEmail(storeName, rows);

      const to = settings?.emails?.length ? settings.emails : storeEmail?.email ? [storeEmail.email] : [];
      const mail = mailer();
      if (mail && to.length) {
        await mail.transporter
          .sendMail({ from: mail.from, to, subject, html, priority: 'high' })
          .then(() => (emailed = true))
          .catch((e: unknown) => console.error('Alert email:', e));
      }

      const staffIds = (staff ?? []).map((s: { id: string }) => s.id);
      if (staffIds.length) {
        const [{ data: tokens }, { data: off }] = await Promise.all([
          supabase.from('push_tokens').select('token, user_id').in('user_id', staffIds),
          supabase.from('profiles').select('id').in('id', staffIds).eq('push_enabled', false),
        ]);
        const quiet = new Set((off ?? []).map((p: { id: string }) => p.id));
        const devices = (tokens ?? []).filter((t: { user_id: string }) => !quiet.has(t.user_id));
        if (devices.length) {
          const body = rows.length === 1 ? problemOf(rows[0].alert) : 'Open the store screen to see them.';
          const res = await fetch(Deno.env.get('EXPO_PUSH_URL') ?? 'https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(devices.map((t: { token: string }) => ({ to: t.token, sound: 'default', priority: 'high', title: subject, body }))),
          }).catch((e) => (console.error('Alert notification:', e), null));
          const sent = res?.ok ? await res.json().catch(() => null) : null;
          notified = (sent?.data ?? []).filter((r: { status: string }) => r.status === 'ok').length;
        }
      }
    } catch (e) {
      console.error('Alert:', locationId, e);
    }
    told[locationId] = { orders: ids.length, emailed, notified };
    // Nothing got out: not told yet, so it's tried again next minute.
    if (!emailed && !notified) {
      const clear = async (which: 'unsent' | 'unseen') => {
        const these = mine.filter((a) => a[which]).map((a) => a.order_id);
        if (these.length) await supabase.from('order_watch').update({ [`${which}_alert_at`]: null }).in('order_id', these);
      };
      await clear('unsent');
      await clear('unseen');
    }
  }
  return reply(200, { resent, told });
});
