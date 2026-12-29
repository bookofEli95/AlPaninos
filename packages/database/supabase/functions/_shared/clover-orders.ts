// Website orders on the Clover POS (the clover_orders migration): builds
// the order in the store's Clover, prints it, records how it was paid.
// Used by pay-order (card orders: the card is charged on the Clover order)
// and send-order-notification (every other new order, and card orders
// paid the fallback way).
//
// Clover's v3 REST API, with the CLOVER_API_TOKEN secret (a merchant API
// token: Inventory read, Orders read/write, Merchant read, Payments read);
// a store's merchant comes from store_clover. CLOVER_API_TOKEN_<merchant>
// can hold a different token for a store on another Clover account.
//
// Website prices aren't Clover's in-store prices, so each line goes in as a
// named line at the website price (with the store's HST), not as the
// Clover inventory item -- Clover would put its own price on those. Clover's
// total then matches the website's to the cent; it's checked every time.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const CLOVER_URL = Deno.env.get('CLOVER_PLATFORM_URL') ?? 'https://api.clover.com';
const ORDER_TYPES = { pickup: 'Website Pickup', delivery: 'Website Delivery' } as const;

export type CloverStore = { merchantId: string; token: string; print: boolean };

// ---- the website's database ---------------------------------------------
async function db(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`database ${path.split('?')[0]}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// The store's Clover, or null when it doesn't send orders to Clover.
export async function cloverStore(locationId: string): Promise<CloverStore | null> {
  const rows = await db(`store_clover?location_id=eq.${locationId}&select=merchant_id,print_orders`);
  const row = rows?.[0];
  if (!row) return null;
  const token = Deno.env.get(`CLOVER_API_TOKEN_${row.merchant_id}`) ?? Deno.env.get('CLOVER_API_TOKEN');
  return token ? { merchantId: row.merchant_id, token: token.trim(), print: row.print_orders !== false } : null;
}

// Everything about an order the Clover order needs.
export async function loadOrder(orderId: string) {
  const rows = await db(
    `orders?id=eq.${orderId}&select=*,locations(name,tax_rate),order_items(quantity,unit_price,total_price,special_instructions,menu_items(name,per_person),order_item_modifiers(modifier_options(name)))`
  );
  return rows?.[0] ?? null;
}

// Claim the order for sending to Clover (one sender at a time; a claim
// older than two minutes is taken over). False when it's already there.
export async function claimForClover(orderId: string): Promise<boolean> {
  const claim = (filter: string) =>
    db(`orders?id=eq.${orderId}&clover_order_id=is.null&${filter}&select=id`, {
      method: 'PATCH',
      body: JSON.stringify({ clover_claimed_at: new Date().toISOString() }),
    }).then((rows) => Array.isArray(rows) && rows.length > 0);
  const stale = new Date(Date.now() - 2 * 60_000).toISOString();
  return (await claim('clover_claimed_at=is.null')) || (await claim(`clover_claimed_at=lt.${encodeURIComponent(stale)}`));
}
export const saveCloverOrder = (orderId: string, cloverOrderId: string | null) =>
  db(`orders?id=eq.${orderId}`, { method: 'PATCH', body: JSON.stringify({ clover_order_id: cloverOrderId, clover_claimed_at: null }) });

// ---- Clover --------------------------------------------------------------
async function clover(store: CloverStore, method: string, path: string, body?: unknown) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(`${CLOVER_URL}/v3/merchants/${store.merchantId}${path}`, {
      method,
      signal: controller.signal,
      headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) throw Object.assign(new Error(`Clover ${method} ${path.split('?')[0]}: ${res.status} ${text.slice(0, 300)}`), { status: res.status });
    return json;
  } finally {
    clearTimeout(timer);
  }
}

const cents = (amount: unknown) => Math.round(Number(amount ?? 0) * 100);
const orderNumber = (order: any) => `#${String(order.id).slice(0, 8).toUpperCase()}`;
const toronto = (iso: string, withDay = true) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    ...(withDay ? { weekday: 'short', month: 'short', day: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  } as Intl.DateTimeFormatOptions).format(new Date(iso));

// The store's tax rate in Clover that matches the website's (13% HST).
async function taxRateId(store: CloverStore, rate: number): Promise<string | null> {
  const list = await clover(store, 'GET', '/tax_rates?limit=100');
  const want = Math.round(rate * 1e7); // Clover: 100% = 10,000,000
  const rates = (list?.elements ?? []).filter((t: any) => Number(t.rate) === want);
  return (rates.find((t: any) => t.isDefault) ?? rates[0])?.id ?? null;
}

// "Website Pickup" / "Website Delivery", made the first time it's needed
// (hidden from the register's own order-type list).
async function orderTypeId(store: CloverStore, kind: 'pickup' | 'delivery'): Promise<string | null> {
  const label = ORDER_TYPES[kind];
  const list = await clover(store, 'GET', '/order_types?limit=100');
  const found = (list?.elements ?? []).find((t: any) => String(t.label ?? '').toLowerCase() === label.toLowerCase());
  if (found) return found.id;
  const made = await clover(store, 'POST', '/order_types', { label, taxable: true, isHidden: true });
  return made?.id ?? null;
}

// How the order is paid, for the note on the order and ticket.
function payLine(order: any, paidOnline: boolean): string {
  const total = (cents(order.total_amount) + cents(order.tip_amount)) / 100;
  if (paidOnline || order.payment_status === 'paid') return `PAID ONLINE BY CARD ($${total.toFixed(2)}${cents(order.tip_amount) ? ` incl. $${Number(order.tip_amount).toFixed(2)} tip` : ''}). Don't charge.`;
  if (order.payment_method === 'invoice') return `INVOICE: $${Number(order.total_amount).toFixed(2)}. Email the invoice after you confirm by phone.`;
  return `PAY ${order.order_type === 'delivery' ? 'ON DELIVERY' : 'AT PICKUP'}: $${Number(order.total_amount).toFixed(2)}`;
}

// The Clover order for a website order.
export function cloverCart(order: any, taxId: string, typeId: string | null, paidOnline: boolean) {
  const lineItems: any[] = [];
  for (const item of order.order_items ?? []) {
    const name = String(item.menu_items?.name ?? 'Item');
    const qty = Math.max(1, Number(item.quantity) || 1);
    const options = (item.order_item_modifiers ?? []).map((m: any) => m.modifier_options?.name).filter(Boolean);
    const counted = new Map<string, number>();
    options.forEach((o: string) => counted.set(o, (counted.get(o) ?? 0) + 1));
    const note = [
      Array.from(counted, ([o, n]) => (n > 1 ? `${n}x ${o}` : o)).join(', '),
      item.special_instructions ? `NOTE: ${item.special_instructions}` : '',
      cents(item.total_price) === 0 && cents(item.unit_price) > 0 ? 'Free: PaninoPoints reward' : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const line = (lineName: string, price: number) => ({ name: lineName, price, taxRates: [{ id: taxId }], ...(note ? { note } : {}) });
    const total = cents(item.total_price);
    if (item.menu_items?.per_person) {
      // Catering, priced per person: one line for the whole package.
      lineItems.push(line(`${name} (${qty} people)`, total));
    } else {
      // Clover counts one line per item: 3 Cokes are 3 lines.
      const each = Math.floor(total / qty);
      for (let i = 0; i < qty; i++) lineItems.push(line(name, i === qty - 1 ? total - each * (qty - 1) : each));
    }
  }
  if (cents(order.delivery_fee) > 0) lineItems.push({ name: 'Delivery fee', price: cents(order.delivery_fee) });

  const when = order.requested_ready_at
    ? `WANTED ${toronto(order.requested_ready_at)}`
    : order.estimated_ready_at
      ? `ASAP, about ${toronto(order.estimated_ready_at, false)}`
      : 'ASAP';
  const customer = String(order.customer_name ?? '').trim() || 'Guest';
  const note = [
    `WEBSITE ${order.is_catering ? 'CATERING ' : ''}ORDER ${orderNumber(order)}`,
    `${order.order_type === 'delivery' ? 'DELIVERY' : 'PICKUP'} - ${when}`,
    `${customer}${order.customer_phone ? ` - ${order.customer_phone}` : ''}`,
    payLine(order, paidOnline),
    order.order_type === 'delivery' && order.delivery_address ? `Deliver to: ${order.delivery_address}` : '',
    order.catering_company ? `Company: ${order.catering_company}${order.po_number ? ` - PO ${order.po_number}` : ''}` : '',
    order.catering_notes ? String(order.catering_notes) : '',
    order.invoice_email ? `Invoice to: ${order.invoice_email}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    orderCart: {
      currency: 'CAD',
      title: `${customer} - Web ${orderNumber(order)}`.slice(0, 127),
      note: note.slice(0, 2000),
      groupLineItems: true,
      clientCreatedTime: new Date(order.created_at).getTime(),
      ...(typeId ? { orderType: { id: typeId } } : {}),
      lineItems,
      ...(cents(order.discount_amount) > 0
        ? { discounts: [{ name: order.promo_code ? `Website deal ${order.promo_code}` : 'Website discount', amount: -cents(order.discount_amount) }] }
        : {}),
    },
  };
}

// Make the order in Clover. Its total must be the website's, to the cent,
// or it's taken back out (the caller decides what happens then).
export async function createCloverOrder(store: CloverStore, order: any, { paidOnline = false } = {}): Promise<{ id: string; total: number }> {
  const taxId = await taxRateId(store, Number(order.locations?.tax_rate ?? 0.13));
  if (!taxId) throw new Error(`No Clover tax rate matches ${order.locations?.tax_rate}`);
  let typeId: string | null = null;
  try {
    typeId = await orderTypeId(store, order.order_type === 'delivery' ? 'delivery' : 'pickup');
  } catch (e) {
    console.error('Clover order type:', e); // not worth stopping for
  }
  const made = await clover(store, 'POST', '/atomic_order/orders', cloverCart(order, taxId, typeId, paidOnline));
  const id = String(made?.id ?? '');
  if (!id) throw new Error('Clover made no order');
  const total = Number(made?.total ?? (await clover(store, 'GET', `/orders/${id}`))?.total);
  if (total !== cents(order.total_amount)) {
    await deleteCloverOrder(store, id).catch(() => {});
    throw new Error(`Clover total ${total} isn't the website's ${cents(order.total_amount)}`);
  }
  // Open, so it shows in the Orders app on the store's Clover devices (an
  // order made through Clover's API without a state shows only on Clover's
  // web dashboard) -- where staff find it, print it again, and take
  // payment on it. Not worth stopping the order for.
  await clover(store, 'POST', `/orders/${id}`, { state: 'open' }).catch((e) => console.error('Clover order state:', e));
  return { id, total };
}

export const deleteCloverOrder = (store: CloverStore, id: string) => clover(store, 'DELETE', `/orders/${id}`);

// A ticket on the store's order printer.
export const printCloverOrder = (store: CloverStore, id: string) => clover(store, 'POST', '/print_event', { orderRef: { id } });

// The order's payment as Clover has it: paid (fully, `settled`), how much
// was taken (tips included, in dollars), and on which card.
export async function cloverOrderPayment(
  store: CloverStore,
  id: string
): Promise<{ paid: boolean; settled: boolean; amount: number; ref: string | null; card: string | null }> {
  const o = await clover(store, 'GET', `/orders/${id}?expand=payments`);
  const pays = (o?.payments?.elements ?? []).filter((p: any) => p.result === 'SUCCESS');
  const taken = pays.reduce((sum: number, p: any) => sum + Number(p.amount ?? 0) + Number(p.tipAmount ?? 0), 0);
  const settled = o?.paymentState === 'PAID' || (Number(o?.total) > 0 && pays.reduce((s: number, p: any) => s + Number(p.amount ?? 0), 0) >= Number(o.total));
  const ref: string | null = pays[pays.length - 1]?.id ?? null;
  let card: string | null = null;
  if (ref) {
    const p = await clover(store, 'GET', `/payments/${ref}?expand=cardTransaction`).catch(() => null);
    const ct = p?.cardTransaction ?? {};
    const brand = String(ct.cardType ?? '').trim();
    if (ct.last4) card = `${brand ? brand.charAt(0) + brand.slice(1).toLowerCase() : 'Card'} •••• ${ct.last4}`;
  }
  return { paid: o?.paymentState === 'PAID' || pays.length > 0, settled, amount: taken / 100, ref, card };
}

// A card payment taken outside this Clover account (the fallback way):
// recorded on the order with Clover's External Payment tender, so the
// order shows paid and the sale counts in this store's books. Skipped when
// the charge is already in this Clover account (it'd count twice).
export async function recordOnlinePayment(store: CloverStore, cloverOrderId: string, order: any): Promise<string> {
  const ref = String(order.payment_ref ?? '');
  if (ref) {
    try {
      await clover(store, 'GET', `/payments/${ref}`);
      return 'charge already in this Clover';
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
  const tenders = await clover(store, 'GET', '/tenders?limit=100');
  const tender = (tenders?.elements ?? []).find((t: any) => t.labelKey === 'com.clover.tender.external_payment');
  if (!tender) return 'no External Payment tender';
  await clover(store, 'POST', `/orders/${cloverOrderId}/payments`, {
    tender: { id: tender.id },
    amount: cents(order.total_amount),
    tipAmount: cents(order.tip_amount),
    taxAmount: cents(order.tax_amount),
    note: `Paid online by card${ref ? ` (${ref})` : ''}`,
    externalPaymentId: ref || undefined,
  });
  return 'recorded';
}

// This order in Clover already, if an earlier try made it but the answer
// never got back (Clover was slow, the connection dropped) -- found by its
// number in the title, so trying again never makes a second one.
async function findCloverOrder(store: CloverStore, order: any): Promise<string | null> {
  const since = new Date(order.created_at).getTime() - 5 * 60_000;
  const number = `Web ${orderNumber(order)}`;
  for (let offset = 0; offset < 1000; offset += 200) {
    const page = await clover(store, 'GET', `/orders?filter=${encodeURIComponent(`createdTime>=${since}`)}&limit=200&offset=${offset}`);
    const rows = page?.elements ?? [];
    const found = rows.find((o: any) => String(o.title ?? '').includes(number) || String(o.note ?? '').includes(`ORDER ${orderNumber(order)}`));
    if (found) return String(found.id);
    if (rows.length < 200) return null;
  }
  return null;
}

// Send a new order to Clover (pay at the store, invoice, or a card order
// paid the fallback way): make it, record an online payment, print it.
// Also tried again when the order moves on the store screen, in case
// Clover couldn't be reached when it came in (no ticket then: the kitchen
// already has it).
export async function sendToClover(orderId: string, { print = true, retry = false }: { print?: boolean; retry?: boolean } = {}): Promise<string> {
  const order = await loadOrder(orderId);
  if (!order) return 'no such order';
  if (order.clover_order_id) return 'already in Clover';
  if (['awaiting', 'charging'].includes(order.payment_status) || order.status === 'cancelled') return 'not now';
  const store = await cloverStore(order.location_id);
  if (!store) return 'store not on Clover';
  if (!(await claimForClover(order.id))) return 'already being sent';
  let id: string;
  try {
    const already = retry ? await findCloverOrder(store, order) : null;
    if (already) await clover(store, 'POST', `/orders/${already}`, { state: 'open' }).catch((e) => console.error('Clover order state:', e));
    id = already ?? (await createCloverOrder(store, order, { paidOnline: order.payment_status === 'paid' })).id;
  } catch (e) {
    await saveCloverOrder(order.id, null).catch(() => {});
    console.error('Clover order failed:', e);
    return 'failed';
  }
  await saveCloverOrder(order.id, id);
  // Cancelled on the store screen while it was on its way here.
  const now = await db(`orders?id=eq.${order.id}&select=status`).catch(() => null);
  if (now?.[0]?.status === 'cancelled') return `cancelled meanwhile: ${(await removeFromClover(order.id)).state}`;
  const result: string[] = ['sent'];
  if (order.payment_status === 'paid') {
    result.push(`payment ${await recordOnlinePayment(store, id, order).catch((e) => (console.error('Clover payment record:', e), 'not recorded'))}`);
  }
  // Catering prints as soon as it's booked too; the ticket says the day
  // and time it's wanted.
  if (print && store.print) {
    result.push(await printCloverOrder(store, id).then(() => 'printed', (e) => (console.error('Clover print:', e), 'not printed')));
  }
  return result.join(', ');
}

// What became of a cancelled order in Clover:
//   removed -- it's gone from Clover (or was never there)
//   paid    -- it has a payment (or may have: a card payment that was never
//              confirmed), so it stays, marked CANCELLED, to refund
//   marked  -- Clover won't let it be deleted: it's marked CANCELLED, and
//              someone deletes it there
//   failed  -- Clover couldn't be reached: try again
//   none    -- nothing to do (the store isn't on Clover, or it's not cancelled)
export type CloverCancel = { state: 'removed' | 'paid' | 'marked' | 'failed' | 'none'; reason?: string };

const statusOf = (e: unknown) => (e as { status?: number })?.status;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Take a cancelled order off Clover. Safe to ask any number of times, and
// twice at once (the database's webhook and the store screen both do).
export async function removeFromClover(orderId: string): Promise<CloverCancel> {
  const order = await loadOrder(orderId);
  if (order?.status !== 'cancelled') return { state: 'none' };
  const store = await cloverStore(order.location_id);
  if (!store) return { state: 'none' };
  const unsure = order.payment_status === 'charging';
  const paidOnline = order.payment_status === 'paid' || unsure;

  let id: string;
  let title: string;
  let note: string;
  let paid: boolean;
  try {
    // Without an id it may still be there: made, but the answer was lost.
    const found = order.clover_order_id ?? (await findCloverOrder(store, order));
    if (!found) return { state: 'removed' };
    id = String(found);
    const o = await clover(store, 'GET', `/orders/${id}?expand=payments`);
    title = String(o?.title ?? '');
    note = String(o?.note ?? '');
    paid = paidOnline || o?.paymentState === 'PAID' || (o?.payments?.elements ?? []).some((p: any) => p.result === 'SUCCESS');
  } catch (e) {
    if (statusOf(e) === 404) {
      if (order.clover_order_id && !paidOnline) await saveCloverOrder(order.id, null);
      return { state: paidOnline ? 'paid' : 'removed' };
    }
    console.error('Clover cancel, reading the order:', e);
    return { state: 'failed', reason: `read ${statusOf(e) ?? 'no answer'}` };
  }

  // Marked first, so wherever the order still shows -- it was paid, Clover
  // won't delete it, or a register hasn't caught up yet -- it says so.
  let marked = title.startsWith('CANCELLED');
  if (!marked) {
    const label = !paid ? 'CANCELLED' : unsure ? 'CANCELLED, CHECK PAYMENT' : 'CANCELLED, REFUND';
    marked = await clover(store, 'POST', `/orders/${id}`, {
      title: `${label} - ${title || `Web ${orderNumber(order)}`}`.slice(0, 127),
      note: `*** ${label}. DON'T MAKE IT. ***\n${note}`.slice(0, 2000),
    }).then(() => true, (e) => (console.error('Clover cancel, marking the order:', e), false));
  }
  if (paid) return { state: 'paid', ...(marked ? {} : { reason: 'not marked' }) };

  for (let attempt = 1; ; attempt++) {
    try {
      await deleteCloverOrder(store, id);
      break;
    } catch (e) {
      const status = statusOf(e);
      if (status === 404) break; // already gone
      console.error(`Clover cancel, deleting the order (try ${attempt}):`, e);
      // Turned down (the key isn't allowed to, or this order can't be):
      // asking again won't help. Anything else is worth another try.
      const refused = status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
      if (refused || attempt === 3) return { state: refused && marked ? 'marked' : 'failed', reason: `delete ${status ?? 'no answer'}` };
      await pause(attempt * 700);
    }
  }
  if (order.clover_order_id) await saveCloverOrder(order.id, null);
  return { state: 'removed' };
}
