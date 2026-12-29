// Deno Edge Function -- invoked by the on_order_status_change trigger
// (the order_update_notifications migration) whenever an order's status
// changes, and by on_order_placed_notify / on_order_paid_notify (the
// store_order_emails migration) when an order comes in.
//
// A new order: a copy goes to the store's email (store_order_emails), as a
// backup to the store screen -- sent once (orders.store_emailed_at) -- and
// the order goes into the store's Clover POS (store_clover; see
// _shared/clover-orders.ts), unless the card payment already put it there.
// An order cancelled on the store screen comes back off Clover, or is marked
// CANCELLED there when it was paid. The store screen also asks for that
// itself ({ type: 'CLOVER_CANCEL' }), so staff see how it went and can try
// again; that never messages the customer.
// functions/order-watch calls it again (retry) for an order whose email or
// Clover order didn't go through.
//
// A status change tells the customer:
//   * by push notification (Expo's push service -- free, no API key), when
//     they've allowed it on their phone and haven't turned it off in
//     Notifications (profiles.push_enabled);
//   * by email, when the order asked for email updates (orders.notify_email,
//     from Notifications / checkout) -- as it becomes ready for pickup,
//     goes out for delivery, or is cancelled. Sent through the same Gmail
//     account as invoices (SMTP_USER / SMTP_PASS secrets; see email-invoice).
//
// The webhook has no sign-in, so the payload is only used for the order id:
// everything else (status, customer, email address) is read fresh from the
// database, and each email is claimed in orders.emailed_statuses before it's
// sent -- a repeated or forged call can never send one twice, or to anyone
// but the order's own customer (or the store's own address).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';
import { removeFromClover, sendToClover } from '../_shared/clover-orders.ts';

const PUSH_MESSAGES: Record<string, (orderType: string) => string> = {
  preparing: () => 'Your order is being prepared!',
  ready: (orderType) =>
    orderType === 'delivery' ? 'Your order is ready and waiting for the driver.' : 'Your order is ready for pickup!',
  out_for_delivery: () => 'Your order is out for delivery!',
  completed: (orderType) =>
    orderType === 'delivery' ? 'Your order has been delivered. Enjoy!' : 'Order picked up. Enjoy!',
  cancelled: () => 'Your order was cancelled.',
};

const escape = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const money = (value: unknown) => `$${Number(value ?? 0).toFixed(2)}`;
const orderNumber = (order: any) => `AP-${String(order.id).slice(0, 8).toUpperCase()}`;
// The number on the store screen.
const storeNumber = (order: any) => `#${String(order.id).slice(0, 8).toUpperCase()}`;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://alpaninos.com';

// The SMTP account the emails go out through (SMTP_* secrets), or null
// when it isn't set up.
function mailer() {
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  if (!user || !pass) return null;
  const port = Number(Deno.env.get('SMTP_PORT') ?? 465);
  return {
    transporter: nodemailer.createTransport({
      host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com',
      port,
      secure: port === 465,
      auth: { user, pass },
    }),
    from: `"${Deno.env.get('SMTP_FROM_NAME') ?? "Al Panino's"}" <${Deno.env.get('SMTP_FROM') ?? user}>`,
  };
}

// "(519) 555-0111" for a North American number; anything else as typed.
const prettyPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : phone;
};

// Times on Ontario time: "Tue, Dec 1, 12:30 p.m."
const ontarioTime = (iso: string, withDay = true) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    ...(withDay ? { weekday: 'short', month: 'short', day: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  } as Intl.DateTimeFormatOptions).format(new Date(iso));

// ---- The store's copy of a new order ---------------------------------------
function storeEmail(order: any): { subject: string; html: string } {
  const delivery = order.order_type === 'delivery';
  const kind = delivery ? 'Delivery' : 'Pickup';
  const when = order.requested_ready_at
    ? `Wanted ${ontarioTime(order.requested_ready_at)}`
    : order.estimated_ready_at
      ? `ASAP, about ${ontarioTime(order.estimated_ready_at, false)}`
      : 'ASAP';
  const name = String(order.customer_name ?? '').trim() || 'Guest';
  const grandTotal = Number(order.total_amount) + Number(order.tip_amount ?? 0);
  const payment =
    order.payment_status === 'paid'
      ? `PAID by card${order.card_summary ? ` (${escape(order.card_summary)})` : ''}: ${money(order.amount_paid ?? grandTotal)}`
      : order.payment_method === 'invoice'
        ? `Invoice: ${money(grandTotal)}. Email the invoice once you've confirmed by phone.`
        : `Not paid: collect ${money(grandTotal)} ${delivery ? 'on delivery' : 'at pickup'}.`;

  const cell = 'padding:8px 6px;border-bottom:1px solid #E7E5E4;vertical-align:top;';
  const items = (order.order_items || [])
    .map((item: any) => {
      const options = (item.order_item_modifiers || []).map((m: any) => m.modifier_options?.name).filter(Boolean);
      const counted = new Map<string, number>();
      options.forEach((o: string) => counted.set(o, (counted.get(o) ?? 0) + 1));
      const optionText = Array.from(counted, ([o, n]) => (n > 1 ? `${n}&times; ${escape(o)}` : escape(o))).join(' &middot; ');
      const perPerson = item.menu_items?.per_person;
      return `<tr>
          <td style="${cell}width:34px;font-weight:700;">${escape(item.quantity)}&times;</td>
          <td style="${cell}">
            <strong>${escape(item.menu_items?.name ?? 'Item')}</strong>${perPerson ? ` <span style="color:#A61C14;">for ${escape(item.quantity)} people</span>` : ''}
            ${optionText ? `<div style="margin-top:2px;color:#57534E;font-size:13px;">${optionText}</div>` : ''}
            ${item.special_instructions ? `<div style="margin-top:4px;padding:3px 6px;background:#FEF3C7;color:#451A03;font-size:13px;font-weight:600;">Note: ${escape(item.special_instructions)}</div>` : ''}
          </td>
        </tr>`;
    })
    .join('');

  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:2px 0;color:#57534E;">${label}</td><td style="padding:2px 0;text-align:right;${bold ? 'font-weight:800;font-size:16px;' : ''}">${value}</td></tr>`;
  const totals = [
    order.subtotal_amount != null ? row('Subtotal', money(order.subtotal_amount)) : '',
    Number(order.discount_amount) > 0 ? row(`Discount${order.promo_code ? ` (${escape(order.promo_code)})` : ''}`, `&minus;${money(order.discount_amount)}`) : '',
    Number(order.delivery_fee) > 0 ? row('Delivery', money(order.delivery_fee)) : '',
    order.tax_amount != null ? row('Tax', money(order.tax_amount)) : '',
    Number(order.tip_amount) > 0 ? row('Tip', money(order.tip_amount)) : '',
    row('Total', money(grandTotal), true),
  ].join('');

  const detail = (label: string, value: unknown) =>
    value ? `<p style="margin:0 0 6px;font-size:14px;"><strong>${label}:</strong> ${escape(value)}</p>` : '';
  const catering = order.is_catering
    ? `<div style="margin-top:16px;padding:12px 14px;background:#FAF6F0;border-radius:10px;">
        <p style="margin:0 0 8px;font-weight:800;color:#A61C14;">Catering: call the customer to confirm before you start.</p>
        ${detail('Company', order.catering_company)}${detail('PO number', order.po_number)}${detail('Invoice to', order.invoice_email)}
        ${order.catering_notes ? `<p style="margin:0;font-size:14px;white-space:pre-line;">${escape(order.catering_notes)}</p>` : ''}
      </div>`
    : '';
  const phone = String(order.customer_phone ?? '').trim();
  const email = String(order.customer_email ?? '').trim();

  const html = `<html><body style="font-family:sans-serif;background:#FAF6F0;padding:20px;color:#1C1917;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;">
    <div style="background:#1C1917;color:#fff;padding:18px 24px;">
      <p style="margin:0;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#FFC72C;font-weight:700;">Al Panino's ${escape(order.locations?.name ?? '')}</p>
      <h1 style="margin:6px 0 0;font-size:24px;">New ${order.is_catering ? 'catering ' : ''}order ${storeNumber(order)}</h1>
    </div>
    <div style="padding:20px 24px;">
      <p style="margin:0 0 4px;font-size:18px;font-weight:800;">
        <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:13px;color:#fff;background:${delivery ? '#0284C7' : '#1C1917'};vertical-align:middle;">${kind.toUpperCase()}</span>
        ${escape(when)}
      </p>
      <p style="margin:0 0 14px;color:#78716C;font-size:13px;">Placed ${ontarioTime(order.created_at)}</p>
      <p style="margin:0;font-size:17px;font-weight:800;">${escape(name)}</p>
      <p style="margin:2px 0 0;font-size:14px;">
        ${phone ? `<a href="tel:${escape(phone.replace(/[^\d+]/g, ''))}" style="color:#A61C14;font-weight:700;">${escape(prettyPhone(phone))}</a>` : ''}
        ${phone && email ? ' &middot; ' : ''}
        ${email ? `<a href="mailto:${escape(email)}" style="color:#57534E;">${escape(email)}</a>` : ''}
      </p>
      ${delivery && order.delivery_address ? `<p style="margin:10px 0 0;font-size:14px;"><strong>Deliver to:</strong> ${escape(order.delivery_address)}</p>` : ''}
      ${items ? `<table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:15px;">${items}</table>` : ''}
      <table style="width:100%;border-collapse:collapse;margin-top:12px;font-size:14px;">${totals}</table>
      <p style="margin:12px 0 0;padding:10px 12px;border-radius:8px;font-size:14px;font-weight:700;background:${order.payment_status === 'paid' ? '#DCFCE7;color:#14532D' : '#FEF3C7;color:#451A03'};">${payment}</p>
      ${catering}
      <p style="margin:20px 0 0;color:#A8A29E;font-size:12px;">A backup copy for the store. The order is also on the store screen: <a href="${SITE_URL}/staff" style="color:#78716C;">${SITE_URL.replace(/^https?:\/\//, '')}/staff</a>. Reply to this email to write to the customer.</p>
    </div>
  </div></body></html>`;

  return {
    subject: `New ${order.is_catering ? 'CATERING ' : ''}order ${storeNumber(order)} · ${kind} · ${when} · ${name}`,
    html,
  };
}

async function emailStore(supabase: any, order: any): Promise<string> {
  if (order.store_emailed_at) return 'already sent';
  // A card order the customer hasn't paid for yet (its copy comes once
  // it's paid), or one that's already cancelled.
  if (['awaiting', 'charging'].includes(order.payment_status) || order.status === 'cancelled') return 'not now';
  const { data: dest, error: destError } = await supabase
    .from('store_order_emails')
    .select('email')
    .eq('location_id', order.location_id)
    .maybeSingle();
  if (destError) throw destError;
  const to = String(dest?.email ?? '').trim();
  if (!to) return 'no store email';
  const mail = mailer();
  if (!mail) return 'email not set up';

  // Claim it first, so a second call sends nothing.
  const { data: claimed, error: claimError } = await supabase
    .from('orders')
    .update({ store_emailed_at: new Date().toISOString() })
    .eq('id', order.id)
    .is('store_emailed_at', null)
    .select('id');
  if (claimError) throw claimError;
  if (!claimed || claimed.length === 0) return 'already sent';

  try {
    const { subject, html } = storeEmail(order);
    const replyTo = String(order.customer_email ?? '').trim();
    await mail.transporter.sendMail({ from: mail.from, to, subject, html, ...(replyTo ? { replyTo } : {}) });
    return 'sent';
  } catch (sendError) {
    // Un-claim it, so a later retry can still send it.
    await supabase.from('orders').update({ store_emailed_at: null }).eq('id', order.id);
    console.error('Store order email failed:', sendError);
    return 'failed';
  }
}

// The emails, by status. null = no email for that status (and order type).
function emailFor(order: any): { subject: string; heading: string; lines: string[] } | null {
  const store = order.locations || {};
  const storeName = `Al Panino's ${store.name ?? ''}`.trim();
  const firstName = String(order.customer_name ?? '').trim().split(/\s+/)[0];
  const hi = firstName ? `Hi ${escape(firstName)},` : 'Hi there,';

  if (order.status === 'ready' && order.order_type !== 'delivery') {
    return {
      subject: `Your order is ready for pickup (${orderNumber(order)})`,
      heading: "It's ready! 🎉",
      lines: [
        hi,
        `Your order is hot and waiting at <strong>${escape(storeName)}</strong>${
          store.address ? `, ${escape(store.address)}` : ''
        }.`,
        `Just give your name at the counter${order.customer_name ? ` (<strong>${escape(order.customer_name)}</strong>)` : ''}.`,
      ],
    };
  }
  if (order.status === 'out_for_delivery') {
    return {
      subject: `Your order is on its way (${orderNumber(order)})`,
      heading: 'On its way! 🚗',
      lines: [
        hi,
        `Your order just left <strong>${escape(storeName)}</strong>${
          order.delivery_address ? ` and is heading to <strong>${escape(order.delivery_address)}</strong>` : ''
        }.`,
      ],
    };
  }
  if (order.status === 'cancelled') {
    return {
      subject: `Your order was cancelled (${orderNumber(order)})`,
      heading: 'Your order was cancelled',
      lines: [
        hi,
        `Your order from <strong>${escape(storeName)}</strong> was cancelled.`,
        store.phone
          ? `If you weren't expecting this, please call the store at <strong>${escape(store.phone)}</strong>.`
          : "If you weren't expecting this, please contact the store.",
      ],
    };
  }
  return null;
}

function emailHtml(order: any, heading: string, lines: string[]): string {
  const rows = (order.order_items || [])
    .map(
      (item: any) => `
        <tr>
          <td style="width:36px;padding:5px 4px;border-bottom:1px solid #E7E5E4;vertical-align:top;color:#78716C;">${escape(item.quantity)}&times;</td>
          <td style="padding:5px 4px;border-bottom:1px solid #E7E5E4;">${escape(item.menu_items?.name ?? 'Item')}</td>
        </tr>`
    )
    .join('');
  return `<html><body style="font-family:sans-serif;background:#FAF6F0;padding:24px;color:#1C1917;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;">
    <h2 style="margin:0 0 2px;color:#A61C14;">Al Panino's</h2>
    <p style="margin:0 0 18px;color:#78716C;font-size:13px;">Order ${orderNumber(order)}</p>
    <h1 style="margin:0 0 14px;font-size:24px;">${escape(heading)}</h1>
    ${lines.map((line) => `<p style="margin:0 0 10px;font-size:15px;line-height:22px;">${line}</p>`).join('')}
    ${rows ? `<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;">${rows}</table>` : ''}
    <p style="margin:12px 0 0;text-align:right;font-weight:700;">Total ${money(Number(order.total_amount) + Number(order.tip_amount ?? 0))}${order.payment_status === 'paid' ? ' (paid by card)' : ''}</p>
    <p style="margin-top:20px;color:#A8A29E;font-size:12px;">You're getting this because you asked for order updates by email. You can turn them off in the app under More &rsaquo; Notifications.</p>
  </div></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const payload = await req.json().catch(() => null);
    const orderId = payload?.record?.id;
    if (typeof orderId !== 'string') {
      return new Response('Missing order id', { status: 400 });
    }

    // ---- The store screen: is this cancelled order off Clover? --------------
    // (Does nothing to an order that isn't cancelled.)
    if (payload.type === 'CLOVER_CANCEL') {
      const clover = await removeFromClover(orderId).catch((e) => (console.error('Clover:', e), { state: 'failed', reason: 'error' }));
      return new Response(JSON.stringify(clover), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(
        // The whole order row (payment details included once the database
        // has them), with its store and items.
        '*, locations ( name, address, phone ), order_items ( quantity, special_instructions, menu_items ( name, per_person ), order_item_modifiers ( modifier_options ( name ) ) )'
      )
      .eq('id', orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return new Response('No such order', { status: 200 });

    // ---- A new order: the store's copy --------------------------------------
    // Placed (the INSERT trigger), or a card order just paid.
    const placed = payload?.type === 'INSERT';
    const justPaid = payload?.type === 'UPDATE' && payload?.record?.payment_status === 'paid' && payload?.old_record?.payment_status !== 'paid';
    if (placed || justPaid) {
      const [store, clover] = await Promise.all([
        emailStore(supabase, order).catch((e) => (console.error('Store email:', e), 'failed')),
        sendToClover(order.id, { retry: payload?.retry === true }).catch((e) => (console.error('Clover:', e), 'failed')),
      ]);
      return new Response(JSON.stringify({ store, clover }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // A late call for a status the order has already moved past.
    if (payload?.record?.status && payload.record.status !== order.status) {
      return new Response('Stale status', { status: 200 });
    }

    const results: Record<string, unknown> = {};

    // ---- Cancelled: off the Clover POS (marked there, if it was paid) -------
    if (order.status === 'cancelled') {
      results.clover = await removeFromClover(order.id).catch((e) => (console.error('Clover:', e), 'failed'));
    } else if (order.status !== 'completed' && !order.clover_order_id) {
      // Not in Clover yet (it couldn't be reached when the order came in).
      results.clover = await sendToClover(order.id, { print: false, retry: true }).catch((e) => (console.error('Clover:', e), 'failed'));
    }

    // ---- Push ---------------------------------------------------------------
    const pushMessage = PUSH_MESSAGES[order.status];
    if (pushMessage && order.user_id) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('push_enabled')
        .eq('id', order.user_id)
        .maybeSingle();
      if (profile?.push_enabled !== false) {
        const { data: tokens } = await supabase.from('push_tokens').select('token').eq('user_id', order.user_id);
        if (tokens && tokens.length > 0) {
          const body = pushMessage(order.order_type);
          const pushRes = await fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(
              tokens.map((t: { token: string }) => ({
                to: t.token,
                sound: 'default',
                title: "Al Panino's",
                body,
                data: { orderId: order.id },
              }))
            ),
          });
          results.push = await pushRes.json().catch(() => pushRes.status);
        } else {
          results.push = 'no devices';
        }
      } else {
        results.push = 'turned off';
      }
    }

    // ---- Email --------------------------------------------------------------
    const email = emailFor(order);
    const to = String(order.customer_email ?? '').trim();
    const mail = mailer();
    if (email && order.notify_email && to && mail) {
      // Claim this email first, so a second call for the same status sends
      // nothing.
      const { data: claimed, error: claimError } = await supabase
        .from('orders')
        .update({ emailed_statuses: [...(order.emailed_statuses ?? []), order.status] })
        .eq('id', order.id)
        .eq('status', order.status)
        .not('emailed_statuses', 'cs', `{${order.status}}`)
        .select('id');
      if (claimError) throw claimError;

      if (claimed && claimed.length > 0) {
        try {
          await mail.transporter.sendMail({
            from: mail.from,
            ...(Deno.env.get('SMTP_REPLY_TO') ? { replyTo: Deno.env.get('SMTP_REPLY_TO') } : {}),
            to,
            subject: email.subject,
            html: emailHtml(order, email.heading, email.lines),
          });
          results.email = 'sent';
        } catch (sendError) {
          // Un-claim it, so a later retry can still send it.
          await supabase.from('orders').update({ emailed_statuses: order.emailed_statuses ?? [] }).eq('id', order.id);
          console.error('Order email failed:', sendError);
          results.email = 'failed';
        }
      } else {
        results.email = 'already sent';
      }
    }

    return new Response(JSON.stringify(results), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(e);
    return new Response(String(e), { status: 500 });
  }
});
