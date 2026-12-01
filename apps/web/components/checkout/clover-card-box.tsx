"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Lock } from "lucide-react";
import type { CardBoxHandle } from "./payment-block";

// Clover's own card boxes (its "hosted iframe"): each box is a small page
// from Clover inside ours, so the card number goes straight to Clover and
// never touches the website. Clover hands back a one-time token for the
// card, which the pay-order function charges.
//
// Set up with NEXT_PUBLIC_CLOVER_PUBLIC_KEY (the public token from the
// Clover dashboard's Ecommerce API tokens) and NEXT_PUBLIC_CLOVER_MERCHANT_ID;
// NEXT_PUBLIC_CLOVER_ENV=sandbox uses Clover's test system instead.

type CloverFieldState = { error?: string; touched?: boolean };
type CloverEvent = Record<string, CloverFieldState | undefined>;
type CloverElement = { mount: (selector: string) => void; addEventListener: (event: "change" | "blur", handler: (e: CloverEvent) => void) => void };
type CloverInstance = {
  elements: () => { create: (type: string, styles?: Record<string, Record<string, string>>) => CloverElement };
  createToken: () => Promise<{ token?: string; errors?: Record<string, string> }>;
};
type CloverConstructor = new (key: string, options?: { merchantId?: string }) => CloverInstance;

const SANDBOX = process.env.NEXT_PUBLIC_CLOVER_ENV === "sandbox";
const SDK_URL = SANDBOX ? "https://checkout.sandbox.dev.clover.com/sdk.js" : "https://checkout.clover.com/sdk.js";
const PUBLIC_KEY = process.env.NEXT_PUBLIC_CLOVER_PUBLIC_KEY ?? "";
const MERCHANT_ID = process.env.NEXT_PUBLIC_CLOVER_MERCHANT_ID ?? "";

const FIELDS = [
  { type: "CARD_NUMBER", key: "number", label: "Card number" },
  { type: "CARD_DATE", key: "date", label: "Expiry (MM/YY)" },
  { type: "CARD_CVV", key: "cvv", label: "CVV" },
  { type: "CARD_POSTAL_CODE", key: "postal", label: "Postal code" },
] as const;

// How the text inside Clover's boxes looks (it can't use the site's styles).
const STYLES = {
  body: { fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif", fontSize: "16px" },
  input: { fontSize: "16px", color: "#1c1917" },
};

// Clover's script, loaded once for the whole visit.
let sdk: Promise<CloverConstructor> | null = null;
function loadClover(): Promise<CloverConstructor> {
  const ready = () => (window as unknown as { Clover?: CloverConstructor }).Clover;
  if (ready()) return Promise.resolve(ready()!);
  sdk ??= new Promise<CloverConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onload = () => (ready() ? resolve(ready()!) : reject(new Error("Clover didn't load")));
    script.onerror = () => reject(new Error("Clover didn't load"));
    document.head.appendChild(script);
  }).catch((e) => {
    sdk = null;
    throw e;
  });
  return sdk;
}

export default function CloverCardBox({ ref }: { ref?: Ref<CardBoxHandle> }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clover = useRef<CloverInstance | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    const slow = setTimeout(() => !cancelled && !clover.current && setState("failed"), 20000);
    loadClover()
      .then((Clover) => {
        if (cancelled) return;
        const instance = new Clover(PUBLIC_KEY, MERCHANT_ID ? { merchantId: MERCHANT_ID } : undefined);
        const elements = instance.elements();
        for (const field of FIELDS) {
          const box = elements.create(field.type, STYLES);
          box.mount(`#${id}-${field.key}`);
          // Each box says what's wrong with it once it's been typed in.
          const show = (e: CloverEvent) => {
            const s = e?.[field.type];
            if (s) setErrors((prev) => ({ ...prev, [field.type]: s.touched && s.error ? s.error : "" }));
          };
          box.addEventListener("change", show);
          box.addEventListener("blur", show);
        }
        clover.current = instance;
        clearTimeout(slow);
        setState("ready");
      })
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
      clearTimeout(slow);
      clover.current = null;
      for (const field of FIELDS) {
        const node = document.getElementById(`${id}-${field.key}`);
        if (node) node.replaceChildren();
      }
    };
  }, [id]);

  useImperativeHandle(
    ref,
    () => ({
      tokenize: async () => {
        if (!clover.current) return { error: "The card form didn't load. Please refresh the page, or choose to pay at the store." };
        try {
          const result = await clover.current.createToken();
          if (result?.token) return { token: result.token };
          const problems = Object.values(result?.errors ?? {}).filter(Boolean);
          if (result?.errors) setErrors(result.errors);
          return { error: problems.length ? String(problems[0]) : "Please check your card details and try again." };
        } catch {
          return { error: "We couldn't check your card. Please try again." };
        }
      },
    }),
    []
  );

  if (state === "failed") {
    return (
      <p className="rounded-xl bg-amber-50 p-4 text-[14px] text-amber-950 ring-1 ring-amber-200">
        Card payments aren&apos;t available right now. Please refresh the page, or choose to pay at the store.
      </p>
    );
  }

  const box = "relative h-12 overflow-hidden rounded-lg border border-stone-300 bg-white px-3.5 [&_iframe]:!h-full [&_iframe]:!w-full";
  return (
    <div aria-busy={state === "loading"}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_0.8fr_1fr]">
        {FIELDS.map((field) => (
          <div key={field.key} className={field.key === "number" ? "col-span-2 sm:col-span-1" : field.key === "postal" ? "col-span-2 sm:col-span-1" : ""}>
            <p className="mb-1.5 text-[13px] font-semibold text-stone-600">{field.label}</p>
            <div className={`${box} ${errors[field.type] ? "border-red-500" : ""} ${state === "loading" ? "animate-pulse bg-stone-100" : ""}`}>
              <div id={`${id}-${field.key}`} className="h-full" />
            </div>
            {errors[field.type] && <p className="mt-1 text-[13px] font-medium text-red-700">{errors[field.type]}</p>}
          </div>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[12px] text-stone-500">
        <Lock className="size-3.5" aria-hidden />
        Secured by Clover. Your card number goes straight to Clover, never to us.
      </p>
    </div>
  );
}
