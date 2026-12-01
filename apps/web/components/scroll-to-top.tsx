"use client";

import { useEffect } from "react";

// Puts the page at its top straight away. On a loading screen, so it shows
// from its top rather than wherever the last page was scrolled to (often
// past its end, showing the footer).
export default function ScrollToTop() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  return null;
}
