import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { date, money, type Invoice } from './plans';

export async function downloadInvoice(item: Invoice) {
  const document = await PDFDocument.create();
  document.setTitle('Stealth preview invoice ' + item.id);
  const page = document.addPage([595, 842]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const muted = rgb(0.32, 0.34, 0.37);
  function line(y: number) {
    page.drawLine({
      start: { x: 48, y },
      end: { x: 547, y },
      color: rgb(0.84, 0.85, 0.86),
      thickness: 0.7,
    });
  }
  function text(value: string, y: number, large = false, right = false) {
    const face = large ? bold : font;
    const size = large ? 16 : 11;
    const safe = Array.from(value, (c) =>
      face.getCharacterSet().includes(c.codePointAt(0)!) ? c : '?',
    ).join('');
    page.drawText(safe, {
      x: right ? 547 - face.widthOfTextAtSize(safe, size) : 48,
      y,
      font: face,
      size,
      color: large ? rgb(0.08, 0.08, 0.08) : muted,
    });
  }
  text('Stealth', 783, true);
  text('LOCAL PREVIEW', 784, false, true);
  line(756);
  text('Invoice ' + item.id, 700, true);
  text('Simulated payment. No funds were collected.', 674);
  text('Workspace', 614);
  if (
    Array.from(item.workspace).every((c) =>
      font.getCharacterSet().includes(c.codePointAt(0)!),
    )
  ) {
    text(item.workspace, 614, false, true);
  } else {
    const canvas = window.document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 72;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#52575e';
    context.textAlign = 'right';
    context.font = '44px sans-serif';
    context.fillText(item.workspace, 1200, 52, 1200);
    const label = await document.embedPng(canvas.toDataURL());
    page.drawImage(label, { x: 247, y: 609, width: 300, height: 18 });
  }
  text('Issued', 590);
  text(date(item.issued), 590, false, true);
  text('Service period', 566);
  text(date(item.issued) + ' to ' + date(item.end), 566, false, true);
  line(540);
  text(item.plan + ' / ' + item.cycle + ' / ' + item.kind, 496);
  text(money(item.subtotal), 496, false, true);
  if (item.coupon) {
    text('Coupon ' + item.coupon, 464);
    text('-' + money(item.discount), 464, false, true);
  }
  line(438);
  text('Total (IDR)', 396, true);
  text(money(item.total), 396, true, true);
  text(
    'For testing only. This document is not a tax invoice or proof of payment.',
    64,
  );
  const bytes = await document.save();
  const a = window.document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
  );
  a.download = item.id + '.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
