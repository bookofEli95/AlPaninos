// Deno Edge Function: deletes the caller's own account (Apple and Google
// require apps to offer this). Called by the app's Edit Profile screen and
// the website's account page:
//
//   POST   Authorization: Bearer <the customer's sign-in>
//
// Who's deleted always comes from the sign-in, never from the request.
// prepare_account_deletion() (the delete_account migration) says no to a
// staff account or while an order is on the go, and takes the customer's
// details off their past orders; then the sign-in itself is removed with
// Supabase's admin API, and everything else of theirs goes with it.
//
// Answers { deleted: true }, or { message } in words to show the customer.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const TRY_AGAIN = "We couldn't delete your account just now. Please try again, or contact us from Customer Support.";

// Who's asking, from their own sign-in.
async function caller(req: Request): Promise<{ id: string; is_anonymous?: boolean } | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return typeof user?.id === 'string' ? user : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { message: 'Not allowed.' });

  const user = await caller(req);
  if (!user) return reply(401, { message: 'Please sign in again, then try once more.' });
  if (user.is_anonymous) return reply(400, { message: "You're browsing as a guest, so there's no account to delete." });

  // The checks, and the customer's details off their past orders.
  const prep = await fetch(`${SUPABASE_URL}/rest/v1/rpc/prepare_account_deletion`, {
    method: 'POST',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_user: user.id }),
  });
  if (!prep.ok) {
    const err = await prep.json().catch(() => null);
    // A "no" from the database (RAISE EXCEPTION) is already in words for
    // the customer; anything else isn't.
    if (err?.code === 'P0001' && typeof err.message === 'string') return reply(409, { message: err.message });
    console.error('prepare_account_deletion:', prep.status, err);
    return reply(500, { message: TRY_AGAIN });
  }

  const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
    method: 'DELETE',
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  if (!del.ok) {
    console.error('Delete user:', del.status, await del.text().catch(() => ''));
    return reply(500, { message: TRY_AGAIN });
  }

  console.log('Account deleted:', user.id);
  return reply(200, { deleted: true });
});
