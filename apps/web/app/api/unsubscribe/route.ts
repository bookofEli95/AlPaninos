import type { NextRequest } from "next/server";
import { unsubscribe } from "@/lib/unsubscribe";

// Unsubscribing from the "we miss you" emails. Two ways in:
//   - the email's one-click unsubscribe (List-Unsubscribe-Post): a POST
//     straight from the email app, answered with a plain OK;
//   - the button on /unsubscribe: a form POST, sent back to that page to
//     say how it went.
// Only POST does it: a link scanner opening the email's link (a GET) never
// unsubscribes anyone.
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t") ?? "";
  // Both send a form body: the page's button "from=page", an email app's
  // one-click "List-Unsubscribe=One-Click".
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const ok = await unsubscribe(token);
  if (form.get("from") === "page") {
    const back = new URL("/unsubscribe", request.nextUrl.origin);
    back.searchParams.set(ok ? "done" : "failed", "1");
    return Response.redirect(back, 303);
  }
  return new Response(ok ? "Unsubscribed" : "That link didn't work", { status: ok ? 200 : 400 });
}
