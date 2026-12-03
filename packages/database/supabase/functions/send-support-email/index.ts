// Emails each new Customer Support message (the website's Help page, the
// app's Customer Support screen -- both save to customer_feedback) to the
// team: everyone in support_emails (the support_emails migration), with
// the topic, the order it's about and who sent it. Replying to the email
// writes back to the customer.
//
// Called by the database (the on_feedback_email trigger) when a message is
// saved. That call has no sign-in, so only the message's id is taken from
// it: everything else is read fresh from the database, and the message is
// claimed (customer_feedback.emailed_at) before it's sent, so it goes out
// once. Sent through the same email account as the order emails (SMTP_*
// secrets).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

const escape = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const money = (value: unknown) => `$${Number(value ?? 0).toFixed(2)}`;
const orderNumber = (id: string) => `AP-${id.slice(0, 8).toUpperCase()}`;
const ontarioTime = (iso: string) =>
  new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// "(519) 555-0111" for a North American number; anything else as typed.
const prettyPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : phone;
};
// A real address: not the placeholder a guest's account is made with
// (guest@alpaninos.local).
const isEmail = (value: unknown): value is string =>
  typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && !/@alpaninos\.local$/i.test(value.trim());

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

Deno.serve(async (req) => {
  const payload = await req.json().catch(() => null);
  const id = payload?.record?.id;
  if (typeof id !== 'string') return new Response('Missing message id', { status: 400 });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    const mail = mailer();
    if (!mail) return new Response('Email not set up', { status: 200 });
    const { data: recipients, error: recipientsError } = await supabase.from('support_emails').select('email');
    if (recipientsError) throw recipientsError;
    const to = (recipients ?? []).map((r: { email: string }) => r.email).filter(isEmail);
    if (!to.length) return new Response('No one to email', { status: 200 });

    // Claim it: only the first call sends it.
    const { data: claimed, error: claimError } = await supabase
      .from('customer_feedback')
      .update({ emailed_at: new Date().toISOString() })
      .eq('id', id)
      .is('emailed_at', null)
      .select('id, message, topic, order_id, user_id, created_at');
    if (claimError) throw claimError;
    const note = claimed?.[0];
    if (!note) return new Response('Already sent', { status: 200 });

    try {
      // Who sent it: their account, else what they gave on the order.
      // (Their sign-in's email: a guest who verified their email at checkout
      // keeps the placeholder in public.users.)
      const [account, profile, order] = await Promise.all([
        note.user_id ? supabase.auth.admin.getUserById(note.user_id).catch(() => null) : null,
        note.user_id ? supabase.from('profiles').select('first_name, last_name, phone').eq('id', note.user_id).maybeSingle() : null,
        note.order_id
          ? supabase
              .from('orders')
              .select('id, created_at, status, order_type, total_amount, tip_amount, customer_name, customer_phone, customer_email, locations ( name )')
              .eq('id', note.order_id)
              .maybeSingle()
          : null,
      ]);
      const o = order?.data ?? null;
      const p = profile?.data ?? null;
      // A guest's message ends with "Reply to: their@email" (the website's
      // form): shown as their email instead of in the message.
      const message = String(note.message ?? '');
      const guestEmail = message.match(/\n\nReply to: (\S+@\S+)\s*$/)?.[1];
      const shown = guestEmail ? message.replace(/\n\nReply to: \S+@\S+\s*$/, '') : message;
      const name = [p?.first_name, p?.last_name].filter(Boolean).join(' ').trim() || String(o?.customer_name ?? '').trim() || 'A customer';
      const email = [account?.data?.user?.email, guestEmail, o?.customer_email].find(isEmail) ?? null;
      const phone = String(p?.phone || o?.customer_phone || '').trim();

      const row = (label: string, value: string) =>
        `<tr><td style="padding:4px 14px 4px 0;color:#78716C;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:4px 0;color:#1C1917;">${value}</td></tr>`;
      const rows = [
        row('From', escape(name)),
        email ? row('Email', `<a href="mailto:${escape(email)}" style="color:#A61C14;">${escape(email)}</a>`) : row('Email', 'None given'),
        phone ? row('Phone', `<a href="tel:${escape(phone.replace(/[^\d+]/g, ''))}" style="color:#A61C14;">${escape(prettyPhone(phone))}</a>`) : '',
        note.topic ? row('Topic', escape(note.topic)) : '',
        o
          ? row(
              'Order',
              `${orderNumber(o.id)} · ${escape((o.locations as { name?: string } | null)?.name ?? '')} · ${o.order_type === 'delivery' ? 'Delivery' : 'Pickup'} · ${money(
                Number(o.total_amount) + Number(o.tip_amount ?? 0)
              )} · placed ${escape(ontarioTime(o.created_at))} · ${escape(o.status)}`
            )
          : '',
        row('Sent', escape(ontarioTime(note.created_at))),
      ].join('');

      const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#FAF6F0;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:24px;">
    <div style="background:#1C1917;color:#fff;border-radius:12px 12px 0 0;padding:18px 22px;">
      <p style="margin:0;color:#FFC72C;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">Customer support</p>
      <h1 style="margin:6px 0 0;font-size:22px;">${escape(note.topic ?? 'New message')} from ${escape(name)}</h1>
    </div>
    <div style="background:#fff;border-radius:0 0 12px 12px;padding:22px;">
      <p style="margin:0;white-space:pre-wrap;font-size:16px;line-height:1.5;color:#1C1917;">${escape(shown.trim())}</p>
      <table style="margin-top:20px;border-top:1px solid #E7E5E4;padding-top:12px;font-size:14px;width:100%;">${rows}</table>
      <p style="margin:20px 0 0;color:#A8A29E;font-size:12px;">${
        email ? 'Reply to this email to write back to the customer.' : "They didn't leave an email, so call them back if they gave a phone number."
      } All messages are also in Supabase, table customer_feedback.</p>
    </div>
  </div></body></html>`;

      await mail.transporter.sendMail({
        from: mail.from,
        to: to.join(', '),
        subject: `Support: ${note.topic ?? 'New message'} from ${name}${o ? ` (${orderNumber(o.id)})` : ''}`,
        html,
        ...(email ? { replyTo: `"${name.replace(/"/g, '')}" <${email}>` } : {}),
      });
      return new Response('Sent', { status: 200 });
    } catch (e) {
      // Not sent: free it to be sent again.
      await supabase.from('customer_feedback').update({ emailed_at: null }).eq('id', id);
      throw e;
    }
  } catch (e) {
    console.error('Support email:', e);
    return new Response('Failed', { status: 500 });
  }
});
