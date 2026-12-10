import { supabase } from './supabase';

// Deleting the signed-in account, for good (functions/delete-account -- the
// same as the website's /account/delete). The function says no, in words
// to show, to a staff account or while an order is on the go.
export async function deleteMyAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    let message: string | undefined;
    try {
      message = (await (error as any).context?.json())?.message;
    } catch {
      // No readable answer.
    }
    return { ok: false, message: message ?? "We couldn't reach Al Panino's just now. Please check your connection and try again." };
  }
  return data?.deleted ? { ok: true } : { ok: false, message: data?.message ?? "We couldn't delete your account just now. Please try again." };
}
