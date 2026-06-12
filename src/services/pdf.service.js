import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const BROWN = rgb(0.31, 0.21, 0.16);   // #503629
const GOLD  = rgb(0.85, 0.64, 0.36);   // #D9A35C
const TEXT  = rgb(0.18, 0.13, 0.09);
const MUTED = rgb(0.42, 0.36, 0.29);

const PAGE = { w: 595.28, h: 841.89 }; // A4
const MARGIN = 64;

// Terms shown as a table on the offer/contract. Order matters.
export const TERM_FIELDS = [
  { key: 'salary',        label: 'Gross Salary' },
  { key: 'start_date',    label: 'Start Date' },
  { key: 'contract_type', label: 'Contract Type' },          // permanent / temporary
  { key: 'wfh_days',      label: 'Work From Home Days' },
  { key: 'location',      label: 'Work Location' },
  { key: 'car_type',      label: 'Company Car' },
  { key: 'insurance',     label: 'Insurance' },
  { key: 'holidays',      label: 'Annual Holidays' },
  { key: 'jurisdiction',  label: 'Jurisdiction' },
];

function wrapText(text, font, size, maxWidth) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = tryLine;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Generate a VCF-branded letter PDF. Returns Buffer.
// { title, recipient: {name, street, postal}, bodyText, terms: {key: value}, signerName }
export async function generateLetterPdf({ title, recipient = {}, bodyText = '', terms = {}, signerName = '' }) {
  const doc = await PDFDocument.create();
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const serif     = await doc.embedFont(StandardFonts.TimesRoman);

  let page = doc.addPage([PAGE.w, PAGE.h]);
  let y = PAGE.h - MARGIN;
  const contentW = PAGE.w - MARGIN * 2;

  const ensureSpace = (needed) => {
    if (y - needed < MARGIN) {
      page = doc.addPage([PAGE.w, PAGE.h]);
      y = PAGE.h - MARGIN;
    }
  };

  // ── Letterhead ──
  page.drawText('VANDERMARLIERE CIGAR FAMILY', { x: MARGIN, y, size: 16, font: serifBold, color: BROWN });
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.w - MARGIN, y }, thickness: 1.5, color: GOLD });
  y -= 30;

  // Date
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  page.drawText(today, { x: MARGIN, y, size: 10, font: serif, color: MUTED });
  y -= 28;

  // Recipient block
  for (const line of [recipient.name, recipient.street, recipient.postal].filter(Boolean)) {
    page.drawText(String(line), { x: MARGIN, y, size: 11, font: serif, color: TEXT });
    y -= 15;
  }
  y -= 18;

  // Title
  page.drawText(title, { x: MARGIN, y, size: 14, font: serifBold, color: BROWN });
  y -= 26;

  // Body paragraphs
  for (const line of wrapText(bodyText, serif, 11, contentW)) {
    ensureSpace(16);
    if (line) page.drawText(line, { x: MARGIN, y, size: 11, font: serif, color: TEXT });
    y -= 16;
  }
  y -= 10;

  // ── Terms table ──
  const rows = TERM_FIELDS.filter(f => terms[f.key]);
  if (rows.length) {
    ensureSpace(30 + rows.length * 22);
    page.drawText('TERMS & CONDITIONS', { x: MARGIN, y, size: 10, font: serifBold, color: MUTED });
    y -= 8;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.w - MARGIN, y }, thickness: 0.75, color: GOLD });
    y -= 18;
    for (const { key, label } of rows) {
      ensureSpace(22);
      page.drawText(label, { x: MARGIN, y, size: 10.5, font: serifBold, color: TEXT });
      const valueLines = wrapText(String(terms[key]), serif, 10.5, contentW - 190);
      for (const vl of valueLines) {
        page.drawText(vl, { x: MARGIN + 190, y, size: 10.5, font: serif, color: TEXT });
        y -= 15;
      }
      y -= 7;
    }
  }
  y -= 24;

  // ── Signatures ──
  ensureSpace(80);
  const sigW = (contentW - 40) / 2;
  for (const [i, label] of [[0, signerName ? `${signerName} — VCF` : 'For VCF'], [1, recipient.name || 'Employee']]) {
    const x = MARGIN + i * (sigW + 40);
    page.drawLine({ start: { x, y }, end: { x: x + sigW, y }, thickness: 0.75, color: MUTED });
    page.drawText(String(label), { x, y: y - 14, size: 9.5, font: serif, color: MUTED });
  }
  y -= 50;

  // Footer
  page.drawLine({ start: { x: MARGIN, y: MARGIN - 14 }, end: { x: PAGE.w - MARGIN, y: MARGIN - 14 }, thickness: 0.75, color: GOLD });
  page.drawText('Vandermarliere Cigar Family', {
    x: MARGIN, y: MARGIN - 28, size: 8, font: serif, color: MUTED,
  });

  return Buffer.from(await doc.save());
}
