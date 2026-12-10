// The invoice / receipt PDF, built here for the store screen's Email
// Invoice / Email Receipt button (the app builds its own on the phone and
// sends it along). Plain and printable: the store and its HST number, who
// it's for, every line with its choices, the totals, and paid or due.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';

const RED = rgb(0.651, 0.11, 0.078); // #A61C14
const INK = rgb(0.11, 0.098, 0.09); // #1C1917
const MUTED = rgb(0.471, 0.443, 0.424); // #78716C
const RULE = rgb(0.906, 0.898, 0.894); // #E7E5E4
const GREEN = rgb(0.016, 0.471, 0.341); // #047857

const PAGE: [number, number] = [612, 792]; // US Letter
const MARGIN = 54;
const RIGHT = PAGE[0] - MARGIN;
const WIDTH = PAGE[0] - MARGIN * 2;

export type InvoiceKind = 'Invoice' | 'Receipt';

const money = (value: unknown) => `$${Number(value ?? 0).toFixed(2)}`;

// "+15195550100" -> "(519) 555-0100"; anything else as typed.
const phone = (value: unknown) => {
  const raw = String(value ?? '');
  const d = raw.replace(/[^0-9]/g, '');
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d.length === 10 ? d : null;
  return ten ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : raw;
};

const when = (iso: string | null | undefined, withTime = true) =>
  iso
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Toronto',
        weekday: withTime ? 'short' : undefined,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
      }).format(new Date(iso))
    : '';

export async function invoicePdf(order: any, kind: InvoiceKind, number: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Al Panino's ${kind} ${number}`);
  doc.setAuthor("Al Panino's");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // The standard PDF fonts only know Western characters: anything else
  // (an emoji in a note, say) becomes "?" instead of failing the whole PDF.
  const known = new Map<string, boolean>();
  const clean = (text: unknown) => {
    let out = '';
    for (const raw of String(text ?? '').replace(/\s+/g, ' ')) {
      const ch = raw === ' ' ? ' ' : raw;
      if (!known.has(ch)) {
        try {
          bold.encodeText(ch);
          regular.encodeText(ch);
          known.set(ch, true);
        } catch {
          known.set(ch, false);
        }
      }
      out += known.get(ch) ? ch : '?';
    }
    return out.trim();
  };
  const wrap = (text: string, font: PDFFont, size: number, max: number) => {
    const lines: string[] = [];
    let line = '';
    for (const word of clean(text).split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= max || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  let page: PDFPage = doc.addPage(PAGE);
  let y = PAGE[1] - MARGIN;
  const room = (needed: number) => {
    if (y - needed < MARGIN + 30) {
      page = doc.addPage(PAGE);
      y = PAGE[1] - MARGIN;
    }
  };
  const text = (value: string, x: number, size: number, font = regular, color = INK) =>
    page.drawText(clean(value), { x, y, size, font, color });
  const textRight = (value: string, right: number, size: number, font = regular, color = INK) => {
    const v = clean(value);
    page.drawText(v, { x: right - font.widthOfTextAtSize(v, size), y, size, font, color });
  };
  const rule = (gap = 10) => {
    page.drawLine({ start: { x: MARGIN, y }, end: { x: RIGHT, y }, thickness: 1, color: RULE });
    y -= gap;
  };

  const store = order.locations ?? {};
  const paid = order.payment_status === 'paid';
  const tip = Number(order.tip_amount ?? 0);
  const grand = Number(order.total_amount) + tip;

  // ---- Header -------------------------------------------------------------
  text("Al Panino's", MARGIN, 24, bold, RED);
  textRight(kind.toUpperCase(), RIGHT, 20, bold);
  y -= 18;
  text([store.name, store.address].filter(Boolean).join('  |  '), MARGIN, 9.5, regular, MUTED);
  textRight(number, RIGHT, 10.5, bold);
  y -= 13;
  text([store.phone, store.hst_number ? `HST # ${store.hst_number}` : ''].filter(Boolean).join('  |  '), MARGIN, 9.5, regular, MUTED);
  textRight(when(order.created_at, false), RIGHT, 9.5, regular, MUTED);
  y -= 22;
  rule(20);

  // ---- Who it's for, and the order ----------------------------------------
  const top = y;
  const left: [string, string][] = [
    ['Name', order.customer_name],
    ['Company', order.catering_company],
    ['PO number', order.po_number],
    ['Email', order.invoice_email || order.customer_email],
    ['Phone', order.customer_phone ? phone(order.customer_phone) : null],
  ].filter(([, v]) => v) as [string, string][];
  const delivery = order.order_type === 'delivery';
  const right: [string, string][] = [
    ['Order', `#${String(order.id).slice(0, 8).toUpperCase()}${order.is_catering ? ' (catering)' : ''}`],
    [delivery ? 'Delivery' : 'Pickup', when(order.requested_ready_at || order.estimated_ready_at || order.created_at)],
    ...(delivery && order.delivery_address ? ([['Deliver to', order.delivery_address]] as [string, string][]) : []),
  ];
  text(kind === 'Receipt' ? 'RECEIPT FOR' : 'BILL TO', MARGIN, 8.5, bold, MUTED);
  y -= 15;
  for (const [label, value] of left) {
    text(`${label}:`, MARGIN, 10, bold);
    for (const line of wrap(value, regular, 10, 190)) {
      text(line, MARGIN + 62, 10);
      y -= 13;
    }
  }
  const leftEnd = y;
  y = top;
  const col = MARGIN + WIDTH / 2 + 10;
  text('ORDER', col, 8.5, bold, MUTED);
  y -= 15;
  for (const [label, value] of right) {
    text(`${label}:`, col, 10, bold);
    for (const line of wrap(value, regular, 10, RIGHT - col - 62)) {
      text(line, col + 62, 10);
      y -= 13;
    }
  }
  y = Math.min(y, leftEnd) - 12;

  // ---- The lines ------------------------------------------------------------
  const QTY = MARGIN;
  const ITEM = MARGIN + 38;
  const itemWidth = RIGHT - ITEM - 80;
  const heading = () => {
    text('QTY', QTY, 8.5, bold, MUTED);
    text('ITEM', ITEM, 8.5, bold, MUTED);
    textRight('AMOUNT', RIGHT, 8.5, bold, MUTED);
    y -= 8;
    rule(14);
  };
  heading();
  for (const item of order.order_items ?? []) {
    const name = `${item.menu_items?.name ?? 'Item'}${item.menu_items?.per_person ? ' (per person)' : ''}`;
    const choices = (item.order_item_modifiers ?? [])
      .map((m: any) => m.modifier_options?.name)
      .filter(Boolean)
      .join(' | ');
    const nameLines = wrap(name, bold, 10.5, itemWidth);
    const choiceLines = choices ? wrap(choices, regular, 9, itemWidth) : [];
    const noteLines = item.special_instructions ? wrap(`Note: ${item.special_instructions}`, regular, 9, itemWidth) : [];
    room(nameLines.length * 14 + (choiceLines.length + noteLines.length) * 12 + 10);
    if (page.getHeight() - MARGIN === y) heading();
    text(String(item.quantity), QTY, 10.5, bold);
    textRight(money(item.total_price), RIGHT, 10.5, bold);
    for (const line of nameLines) {
      text(line, ITEM, 10.5, bold);
      y -= 14;
    }
    for (const line of [...choiceLines, ...noteLines]) {
      text(line, ITEM, 9, regular, MUTED);
      y -= 12;
    }
    y -= 4;
    rule(12);
  }

  // ---- Totals ---------------------------------------------------------------
  const subtotal = Number(order.subtotal_amount ?? order.total_amount);
  const discount = Number(order.discount_amount ?? 0);
  const tax = order.tax_amount == null ? null : Number(order.tax_amount);
  const taxable = subtotal - discount;
  const rate = tax != null && taxable > 0 ? Math.round((tax / taxable) * 100) : null;
  const rows: [string, string, boolean?][] = [
    ['Subtotal', money(subtotal)],
    ...(discount > 0 ? ([[`Discount${order.promo_code ? ` (${order.promo_code})` : ''}`, `-${money(discount)}`]] as [string, string][]) : []),
    ...(tax != null ? ([[`HST${rate ? ` (${rate}%)` : ''}`, money(tax)]] as [string, string][]) : []),
    ...(tip > 0 ? ([['Tip', money(tip)]] as [string, string][]) : []),
    ['Total (CAD)', money(grand), true],
  ];
  room(rows.length * 16 + 50);
  const labelRight = RIGHT - 90;
  for (const [label, value, strong] of rows) {
    textRight(label, labelRight, strong ? 12 : 10, strong ? bold : regular);
    textRight(value, RIGHT, strong ? 12 : 10, strong ? bold : regular);
    y -= strong ? 18 : 15;
  }
  y -= 4;
  if (grand <= 0) {
    textRight('Nothing to pay', RIGHT, 11, bold, GREEN);
  } else if (paid) {
    const how = order.card_summary ? `Paid (${order.card_summary})` : 'Paid';
    textRight(`${how}${order.paid_at ? `, ${when(order.paid_at, false)}` : ''}: ${money(order.amount_paid ?? grand)}`, RIGHT, 11, bold, GREEN);
  } else {
    textRight(`Amount due: ${money(grand)}`, RIGHT, 12, bold, RED);
    y -= 15;
    textRight(
      order.order_type === 'delivery' ? 'Pay by card or tap when it arrives, or call the store.' : 'Pay by card or tap at pickup, or call the store.',
      RIGHT,
      9,
      regular,
      MUTED
    );
  }

  // ---- Footer on every page ---------------------------------------------------
  for (const p of doc.getPages()) {
    const line = clean("Thank you for ordering from Al Panino's!  |  alpaninos.com");
    p.drawText(line, { x: (PAGE[0] - regular.widthOfTextAtSize(line, 9)) / 2, y: MARGIN - 10, size: 9, font: regular, color: MUTED });
  }

  return doc.save();
}
