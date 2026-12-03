// Marked "sold out today" on the staff page (sold_out_until: when it's back,
// the next 4 AM -- the sold_out migration).
export const isSoldOut = (row: { sold_out_until?: string | null } | null | undefined, now = Date.now()) =>
  !!row?.sold_out_until && Date.parse(row.sold_out_until) > now;
