// Marked "sold out today" on the website's store screen (sold_out_until:
// when it's back, the next 4 AM -- the sold_out migration).
export const isSoldOut = (row: { sold_out_until?: string | null } | null | undefined, now = Date.now()) =>
  !!row?.sold_out_until && Date.parse(row.sold_out_until) > now;

// For a query: only what isn't sold out right now.
export const notSoldOutFilter = () => `sold_out_until.is.null,sold_out_until.lt.${new Date().toISOString()}`;
