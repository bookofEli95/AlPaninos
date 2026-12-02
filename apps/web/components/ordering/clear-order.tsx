"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { cart } from "@/lib/cart";

// "Clear order", under the order's last item: away from Checkout and the
// close button, and it asks first, so a stray tap never empties the order.
export default function ClearOrder({ itemCount }: { itemCount: number }) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <div className="flex justify-end pb-3 pt-1">
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-semibold text-stone-500 transition-colors hover:text-brand"
        >
          <Trash2 className="size-3.5" aria-hidden />
          Clear order
        </button>
      </div>
    );
  }

  return (
    <div className="mb-3 mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-cream px-3 py-2.5" role="group" aria-label="Clear order">
      <span className="text-[14px] font-semibold text-ink">
        Remove {itemCount === 1 ? "the item" : `all ${itemCount} items`}?
      </span>
      <span className="flex items-center gap-2">
        <button type="button" onClick={() => setAsking(false)} className="rounded-md px-3 py-1.5 text-[13px] font-bold text-stone-600 hover:bg-white" autoFocus>
          Keep
        </button>
        <button
          type="button"
          onClick={() => {
            cart.clear();
            setAsking(false);
          }}
          className="rounded-md bg-brand px-3 py-1.5 text-[13px] font-bold text-white hover:bg-brand-dark"
        >
          Clear
        </button>
      </span>
    </div>
  );
}
