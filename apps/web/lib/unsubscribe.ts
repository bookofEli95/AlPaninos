// Stops the "we miss you" emails for the customer an unsubscribe link was
// made for (the send-winback Edge Function checks the link's signature).
// true when it worked.
export async function unsubscribe(token: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !token || token.length > 120) return false;
  try {
    const res = await fetch(`${url}/functions/v1/send-winback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ unsubscribe: token }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.json().catch(() => null);
    return res.ok && body?.ok === true;
  } catch {
    return false;
  }
}
