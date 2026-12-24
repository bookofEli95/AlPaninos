"use client";

import { usePathname } from "next/navigation";

// The footer's links stay off checkout: someone paying for their order gets
// nothing to wander off to (the header's still there).
export default function FooterGate({ children }: { children: React.ReactNode }) {
  return usePathname().startsWith("/checkout") ? null : children;
}
