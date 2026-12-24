"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// The sections in the header, the one you're in underlined.
export default function HeaderNav({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden h-full items-stretch lg:flex">
      {links.map((item) => {
        const on = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center border-b-[3px] px-3 pt-[3px] text-[14px] font-extrabold uppercase tracking-[0.06em] transition-colors hover:border-brand hover:text-brand ${
              on ? "border-brand text-brand" : "border-transparent text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
