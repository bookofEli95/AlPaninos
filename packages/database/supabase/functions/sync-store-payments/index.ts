// Deno Edge Function: pay-at-pickup orders paid in Clover (the
// pay_at_store_sync migration). Every 2 minutes, while any is open, a
// pg_cron job calls it:
//
//   POST {}    x-sync-key: <app_secrets.store_payments_key>
//
// For each pay-at-pickup order still unpaid that's in the store's Clover
// (orders_awaiting_store_payment), it reads the Clover order. Once the
// cashier has taken the whole payment on it -- card or cash -- the website
// order is marked paid (what was taken, the card, Clover's payment id) and
// completed (mark_paid_at_store), which gives the customer their points.
// A part payment waits until the rest is taken.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { cloverOrderPayment, cloverStore, type CloverStore } from '../_shared/clover-orders.ts';

type Waiting = { id: string; clover_order_id: string; location_id: string; total_amount: number };

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sameText = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed' });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: key } = await supabase.from('app_secrets').select('value').eq('name', 'store_payments_key').maybeSingle();
  if (!key?.value || !sameText(req.headers.get('x-sync-key') ?? '', key.value)) return reply(401, { error: 'Not allowed' });

  const { data, error } = await supabase.rpc('orders_awaiting_store_payment', { p_limit: 50 });
  if (error) return reply(500, { error: error.message });
  const waiting = (data ?? []) as Waiting[];

  const stores = new Map<string, CloverStore | null>();
  let paid = 0;
  let failed = 0;
  for (const o of waiting) {
    try {
      if (!stores.has(o.location_id)) stores.set(o.location_id, await cloverStore(o.location_id));
      const store = stores.get(o.location_id);
      if (!store) continue;
      const pay = await cloverOrderPayment(store, o.clover_order_id);
      if (!pay.settled) continue;
      const { data: changed, error: markError } = await supabase.rpc('mark_paid_at_store', {
        p_order_id: o.id,
        p_amount: pay.amount > 0 ? pay.amount : Number(o.total_amount),
        p_ref: pay.ref,
        p_card: pay.card,
      });
      if (markError) throw markError;
      if (changed) paid++;
    } catch (e) {
      // Taken out of Clover at the register: nothing to ask about (the
      // store settles it on the store screen), and no error every 2 minutes.
      if ((e as { status?: number }).status === 404) continue;
      // A Clover key that can't read payments says so here (401/403).
      console.error('Store payment check:', o.id, o.clover_order_id, e);
      failed++;
    }
  }
  return reply(200, { waiting: waiting.length, paid, failed });
});
