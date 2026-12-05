// Deno Edge Function: charges a card order (see the online_payments
// migration). Called by the website and app right after place_order put
// the order in, with the one-time card token from the card boxes:
//
//   POST { order_id, token }   Authorization: Bearer <the customer's sign-in>
//
// The amount always comes from the order in the database (total + tip),
// never from the request. begin_order_payment claims the order first, so
// a double tap can't charge it twice; finish_order_payment records how it
// went -- paid, or (declined) the order is removed and its rewards given
// back so they can try another card or pay at the store.
//
// The card company is chosen by the PAYMENTS_PROVIDER secret:
//   (unset)  -- card payments aren't set up: nothing is charged
//   'test'   -- pretend payments for testing, with test tokens only:
//               test_ok, test_decline, test_cvv, test_expired, test_unknown
//   'clover' -- Clover's ecommerce charges, with the token from Clover's
//               card boxes. Needs CLOVER_PRIVATE_TOKEN (the private token
//               from the Clover dashboard's Ecommerce API tokens);
//               CLOVER_ENV=sandbox uses Clover's test system.
//               When the store sends its orders to the Clover POS
//               (store_clover, CLOVER_API_TOKEN), the order is made in
//               Clover first and the card is charged on it, so it shows
//               paid on the POS. If Clover won't take the payment on that
//               order (before charging anything), the card is charged on
//               its own as before, and send-order-notification records
//               the order in Clover as paid online.
//
// Answers 200 with { status } for every result a customer should read:
//   'paid' | 'declined' (+ message) | 'unknown' (+ message) |
//   'busy' (+ message) | 'unavailable' (+ message) | 'error' (+ message)

type ChargeInput = {
  amountCents: number;
  currency: 'CAD';
  token: string;
  orderId: string;
  locationId: string;
  email: string | null;
  // The customer's IP address, which Clover uses for fraud checks.
  clientIp: string | null;
};
type ChargeResult =
  | { outcome: 'approved'; ref: string; card: string | null }
  | { outcome: 'declined'; reason: string }
  | { outcome: 'unknown' };
type Provider = { charge: (input: ChargeInput) => Promise<ChargeResult> };

import { claimForClover, cloverOrderPayment, cloverStore, createCloverOrder, deleteCloverOrder, loadOrder, printCloverOrder, saveCloverOrder } from '../_shared/clover-orders.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// What the customer is told when a card doesn't go through.
const DECLINE_MESSAGES: Record<string, string> = {
  incorrect_cvc: "The security code (CVV) doesn't match this card. Please check it and try again.",
  expired_card: 'That card has expired. Please use another card.',
  incorrect_zip: "The postal code doesn't match this card. Please check it and try again.",
  incorrect_number: "That card number isn't right. Please check it and try again.",
  retry_card: "We couldn't charge that card. Please enter your card details again and retry.",
  not_working: "Card payments aren't working right now. Please choose to pay at the store, or call us.",
};
const DECLINED = 'Your card was declined. Please try another card, or choose to pay at the store.';
const UNKNOWN = "We couldn't confirm your payment. Please don't pay again. Call the store and we'll check it for you.";

// Pretend card company for testing. Never charges anything.
function testCharge(token: string): ChargeResult {
  if (token === 'test_ok') {
    return { outcome: 'approved', ref: `test_${crypto.randomUUID().slice(0, 12)}`, card: 'Test card •••• 4242' };
  }
  if (token === 'test_cvv') return { outcome: 'declined', reason: 'incorrect_cvc' };
  if (token === 'test_expired') return { outcome: 'declined', reason: 'expired_card' };
  if (token === 'test_unknown') return { outcome: 'unknown' };
  return { outcome: 'declined', reason: 'card_declined' };
}
const testProvider: Provider = { charge: ({ token }) => Promise.resolve(testCharge(token)) };

// ---- Clover --------------------------------------------------------------
const CLOVER_API =
  Deno.env.get('CLOVER_API_URL') ??
  (Deno.env.get('CLOVER_ENV') === 'sandbox' ? 'https://scl-sandbox.dev.clover.com' : 'https://scl.clover.com');

// Clover's decline and error codes, as the reasons above.
function cloverReason(code: string): string {
  const c = code.toLowerCase();
  if (/cvc|cvv/.test(c)) return 'incorrect_cvc';
  if (/expired/.test(c)) return 'expired_card';
  if (/zip|postal|avs/.test(c)) return 'incorrect_zip';
  if (/number|invalid_card|card_number/.test(c)) return 'incorrect_number';
  return 'card_declined';
}

// "Visa •••• 4242" from what Clover says about the card.
function cloverCard(source: any): string | null {
  const brand = String(source?.brand ?? '').trim();
  const last4 = String(source?.last4 ?? '').trim();
  if (!last4) return brand || null;
  const name = brand ? brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase() : 'Card';
  return `${name} •••• ${last4}`;
}

// A POST to Clover's ecommerce API. Throws when there's no answer (a
// timeout or lost connection): then it may or may not have gone through.
async function cloverPost(privateToken: string, path: string, body: Record<string, unknown>, orderId: string, clientIp: string | null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${CLOVER_API}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${privateToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        // Clover's own retry key is the order: however often this is
        // asked, Clover charges the order once.
        'idempotency-key': orderId,
        ...(clientIp ? { 'x-forwarded-for': clientIp } : {}),
      },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
  } finally {
    clearTimeout(timer);
  }
}

const cloverCode = (body: any) => String(body?.error?.declineCode ?? body?.error?.code ?? body?.code ?? '');

// The card charged on its own (no Clover order): what every card order did
// before the POS link, and still the way when that can't be used.
async function chargeAlone(privateToken: string, { amountCents, token, orderId, clientIp }: ChargeInput): Promise<ChargeResult> {
  const res = await cloverPost(
    privateToken,
    '/v1/charges',
    {
      amount: amountCents,
      currency: 'cad',
      source: token,
      capture: true,
      ecomind: 'ecom',
      // The order number the store screen shows (#ABCD1234).
      external_reference_id: `AP${orderId.slice(0, 8).toUpperCase()}`,
    },
    orderId,
    clientIp
  );
  const body = res.body;
  if (res.ok) {
    if (body?.paid === true || body?.status === 'succeeded') {
      return { outcome: 'approved', ref: String(body.id ?? ''), card: cloverCard(body.source) };
    }
    console.error('Clover answered without a payment:', res.status, JSON.stringify(body?.status ?? null));
    return { outcome: 'unknown' };
  }
  const code = cloverCode(body);
  console.error('Clover charge not approved:', res.status, code, String(body?.error?.message ?? body?.message ?? ''));
  // The card was declined.
  if (res.status === 402) return { outcome: 'declined', reason: cloverReason(code) };
  // Clover's own trouble, or busy with this same order: it may have gone
  // through, so the store checks.
  if (res.status >= 500 || res.status === 408 || res.status === 409) return { outcome: 'unknown' };
  // The website's Clover keys aren't right: nothing was charged.
  if (res.status === 401 || res.status === 403) return { outcome: 'declined', reason: 'not_working' };
  // Anything else was turned down before charging (an old or used card
  // token, too many tries): nothing was charged.
  return { outcome: 'declined', reason: 'retry_card' };
}

// The card charged on the order in the store's Clover, so the POS shows it
// paid. null means nothing was charged and the order isn't in Clover: then
// it's charged on its own instead.
async function chargeOnCloverOrder(privateToken: string, input: ChargeInput): Promise<ChargeResult | null> {
  const store = await cloverStore(input.locationId);
  if (!store) return null;
  const order = await loadOrder(input.orderId);
  if (!order || !(await claimForClover(order.id))) return null;
  let cloverId: string;
  try {
    cloverId = (await createCloverOrder(store, order, { paidOnline: true })).id;
  } catch (e) {
    console.error('Clover order not made, charging the card on its own:', e);
    await saveCloverOrder(order.id, null).catch(() => {});
    return null;
  }
  // The order is in Clover now: from here it's kept (paid, or not sure) or
  // taken back out before anything else happens.
  const takeOut = async () => {
    try {
      await deleteCloverOrder(store, cloverId);
      await saveCloverOrder(order.id, null);
    } catch (e) {
      // Left in Clover: keep its id so it isn't made a second time.
      console.error("Clover order couldn't be taken back out:", e);
      await saveCloverOrder(order.id, cloverId).catch(() => {});
    }
  };
  let res;
  try {
    res = await cloverPost(
      privateToken,
      `/v1/orders/${cloverId}/pay`,
      {
        source: input.token,
        tip_amount: Math.round(Number(order.tip_amount ?? 0) * 100),
        ecomind: 'ecom',
        ...(input.email ? { email: input.email } : {}),
      },
      input.orderId,
      input.clientIp
    );
  } catch (e) {
    console.error('No answer paying the Clover order:', e);
    await saveCloverOrder(order.id, cloverId).catch(() => {});
    return { outcome: 'unknown' };
  }
  const code = cloverCode(res.body);
  if (res.ok) {
    await saveCloverOrder(order.id, cloverId).catch(() => {});
    // Clover's own answer to the payment is what counts: "paid" is paid.
    // The order on the register is read for the card it was paid with --
    // and, only when that answer isn't "paid", for whether it's paid. (It
    // can lag behind the payment, or the register key may not be allowed
    // to read it: a paid order was once left "not sure" that way.)
    const saidPaid = res.body?.status === 'paid' || res.body?.paid === true;
    const onRegister = await cloverOrderPayment(store, cloverId).catch((e) => (console.error('Clover payment check:', e), null));
    if (!saidPaid && !onRegister?.paid) {
      console.error('Clover took the payment request but the order is not paid:', res.status, JSON.stringify(res.body?.status ?? null));
      return { outcome: 'unknown' };
    }
    if (store.print && !order.is_catering) await printCloverOrder(store, cloverId).catch((e) => console.error('Clover print:', e));
    return {
      outcome: 'approved',
      ref: String(onRegister?.ref ?? res.body?.charge ?? res.body?.id ?? cloverId),
      card: onRegister?.card ?? cloverCard(res.body?.source),
    };
  }
  console.error('Clover order payment not approved:', res.status, code, String(res.body?.error?.message ?? res.body?.message ?? ''));
  if (res.status === 402) {
    await takeOut();
    return { outcome: 'declined', reason: cloverReason(code) };
  }
  if (res.status >= 500 || res.status === 408 || res.status === 409) {
    await saveCloverOrder(order.id, cloverId).catch(() => {});
    return { outcome: 'unknown' };
  }
  // Turned down before charging (this order can't be paid this way, e.g.
  // the ecommerce keys are for another Clover account): out of Clover, and
  // the card is charged on its own.
  await takeOut();
  return null;
}

function cloverProvider(privateToken: string): Provider {
  return {
    charge: async (input) => {
      const onOrder = await chargeOnCloverOrder(privateToken, input).catch((e) => {
        // Only reached before anything was sent to be charged.
        console.error('Clover POS link:', e);
        return null;
      });
      return onOrder ?? chargeAlone(privateToken, input);
    },
  };
}

function pickProvider(): Provider | null {
  const name = Deno.env.get('PAYMENTS_PROVIDER') ?? '';
  if (name === 'test') return testProvider;
  if (name === 'clover') {
    const key = Deno.env.get('CLOVER_PRIVATE_TOKEN');
    return key ? cloverProvider(key) : null;
  }
  return null;
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

async function rpc(name: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// Who's asking -- from their own sign-in (guests included), not the body.
async function callerId(req: Request): Promise<string | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return typeof user?.id === 'string' ? user.id : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { status: 'error', message: 'Not allowed.' });

  const provider = pickProvider();
  if (!provider) {
    return reply(200, {
      status: 'unavailable',
      message: "Card payments aren't set up yet. Please choose to pay at the store.",
    });
  }

  const userId = await callerId(req);
  if (!userId) return reply(401, { status: 'error', message: 'Please sign in again and retry.' });

  const { order_id, token } = await req.json().catch(() => ({}));
  if (typeof order_id !== 'string' || typeof token !== 'string' || !token) {
    return reply(400, { status: 'error', message: 'Something was missing from the payment. Please try again.' });
  }

  let begin: { state: string; amount?: number; location_id?: string; email?: string | null };
  try {
    begin = await rpc('begin_order_payment', { p_order_id: order_id, p_user_id: userId });
  } catch (e) {
    console.error(e);
    return reply(200, { status: 'error', message: 'Something went wrong starting your payment. Please try again.' });
  }
  if (begin.state === 'paid') return reply(200, { status: 'paid', order_id });
  if (begin.state === 'busy') {
    return reply(200, { status: 'busy', message: 'Your payment is already going through. Please wait a moment.' });
  }
  if (begin.state !== 'charge') {
    return reply(200, { status: 'error', message: "That order couldn't be found. Please place it again." });
  }

  const amount = Number(begin.amount);
  const amountCents = Math.round(amount * 100);
  let result: ChargeResult;
  try {
    result = await provider.charge({
      amountCents,
      currency: 'CAD',
      token,
      orderId: order_id,
      locationId: String(begin.location_id),
      email: begin.email ?? null,
      clientIp: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null,
    });
  } catch (e) {
    // No clear answer from the card company: it may or may not have gone
    // through, so the order is kept for the store to check.
    console.error('Charge failed:', e);
    result = { outcome: 'unknown' };
  }

  try {
    if (result.outcome === 'approved') {
      await rpc('finish_order_payment', {
        p_order_id: order_id,
        p_outcome: 'approved',
        p_amount: amount,
        p_ref: result.ref,
        p_card: result.card,
      });
      return reply(200, { status: 'paid', order_id });
    }
    if (result.outcome === 'declined') {
      await rpc('finish_order_payment', { p_order_id: order_id, p_outcome: 'declined' });
      return reply(200, { status: 'declined', message: DECLINE_MESSAGES[result.reason] ?? DECLINED });
    }
  } catch (e) {
    console.error(e);
  }
  return reply(200, { status: 'unknown', message: UNKNOWN });
});
