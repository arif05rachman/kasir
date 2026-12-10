import {printSettings} from './domain.mjs';

// ESC/POS encoder untuk printer thermal Bluetooth (dikirim lewat RawBT).
// Lebar karakter Font A: 58 mm = 32 kolom, 80 mm = 48 kolom. Hanya ASCII.
const ESC = 0x1b, GS = 0x1d, LF = 0x0a;
const COLUMNS = {58: 32, 80: 48};

const TRANSLIT = {'×': 'x', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '...', '•': '*', '·': '-', '€': 'EUR', ' ': ' '};
export function ascii(value) {
  let out = '';
  for (const ch of String(value ?? '').normalize('NFC')) {
    if (TRANSLIT[ch] !== undefined) { out += TRANSLIT[ch]; continue; }
    const code = ch.codePointAt(0);
    if (code >= 0x20 && code < 0x7f) { out += ch; continue; }
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += base.length === 1 && base.charCodeAt(0) >= 0x20 && base.charCodeAt(0) < 0x7f ? base : (/\s/.test(ch) ? ' ' : '?');
  }
  return out;
}

export function rupiah(n) {
  const v = Math.round(Number(n) || 0), s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-' : '') + s;
}

// Pecah teks menjadi baris <= width (potong kata jika terlalu panjang).
export function wrap(text, width) {
  const lines = [];
  for (const para of ascii(text).split(/\r?\n/)) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (word.length > width) {
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, width)); word = word.slice(width);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += ' ' + word;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  return lines.length ? lines : [''];
}

class Doc {
  constructor(width) { this.width = width; this.bytes = [ESC, 0x40, ESC, 0x4d, 0x00]; }
  raw(...b) { this.bytes.push(...b); return this; }
  write(s) { for (const ch of ascii(s)) this.bytes.push(ch.charCodeAt(0)); return this; }
  line(s = '') { return this.write(s).raw(LF); }
  align(n) { return this.raw(ESC, 0x61, n); }
  bold(on) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  size(n) { return this.raw(GS, 0x21, n); }
  rule(ch = '-') { return this.line(ch.repeat(this.width)); }
  wrapped(text, indent = 0, first = indent) {
    wrap(text, this.width - Math.max(indent, first)).forEach((l, i) => this.line(' '.repeat(i ? indent : first) + l));
    return this;
  }
  // Teks besar di tengah. size 0x11 = lebar dan tinggi 2x, sehingga hanya width/2 kolom.
  big(text, size = 0x11) {
    this.align(1).bold(true).size(size);
    wrap(text, Math.floor(this.width / 2)).forEach(l => this.line(l));
    return this.size(0).bold(false).align(0);
  }
  pair(left, right) {
    right = ascii(right);
    const room = this.width - right.length - 1;
    const parts = wrap(left, Math.max(room, 1));
    parts.forEach((l, i) => this.line(i === parts.length - 1 ? l.padEnd(Math.max(room, 0)) + ' ' + right : l));
    return this;
  }
  finish(cutter) {
    this.raw(LF, LF, LF, LF);
    if (cutter) this.raw(GS, 0x56, 0x42, 0x00);
    return Buffer.from(this.bytes);
  }
}

function itemOptions(doc, i, indent) {
  if (i.soup) doc.wrapped('Kuah: ' + i.soup, indent);
  if (i.spice !== '' && i.spice !== undefined) doc.wrapped('Pedas: ' + i.spice, indent);
  if (i.note) doc.wrapped('Catatan: ' + i.note, indent);
}

export function encodeJob(s, j) {
  const snap = j.snapshot, tenant = s.tenants.find(t => t.id === snap.tenantId);
  const ps = printSettings(tenant || {}), doc = new Doc(COLUMNS[ps.paperWidth]);
  const cashier = s.users.find(x => x.id === snap.userId)?.name || '';
  const when = new Intl.DateTimeFormat('id-ID', {timeZone: s.settings.timezone, dateStyle: 'medium', timeStyle: 'short'}).format(new Date(j.createdAt));
  const receipt = j.kind === 'receipt';
  if (receipt) {
    doc.align(1).bold(true).size(0x01).wrapped(s.settings.businessName).size(0).bold(false);
    doc.align(1);
    for (const t of [s.settings.address, s.settings.phone]) if (t) wrap(t, doc.width).forEach(l => doc.line(l));
    doc.align(0);
    doc.rule();
    if (j.label) doc.big(j.label, 0x01);
    doc.align(1).line(tenant?.name || '').align(0);
    doc.big(snap.queue);
  } else {
    if (j.label) doc.big(j.label);
    doc.align(1).line(tenant?.name || '').align(0);
    doc.big(snap.queue);
  }
  doc.rule();
  doc.bold(true).wrapped('Tempat duduk: ' + snap.tableName, 0).bold(false);
  doc.wrapped('Pelanggan: ' + snap.customerName);
  if (receipt) doc.wrapped('Kasir: ' + cashier);
  doc.line(when);
  doc.rule();
  for (const i of j.items) {
    if (receipt) {
      doc.bold(true).pair(`${i.quantity} x ${i.name}`, rupiah(i.total)).bold(false);
      doc.wrapped(`@ ${rupiah(i.price)}`, 3);
    } else {
      doc.bold(true).wrapped(`${i.quantity} x ${i.name}`, 3, 0).bold(false);
    }
    itemOptions(doc, i, 3);
    if (!receipt) doc.line();
  }
  if (receipt) {
    doc.rule();
    doc.pair('Subtotal', rupiah(snap.subtotal));
    if (snap.discount) doc.pair('Diskon', '-' + rupiah(snap.discount));
    if (snap.tax) doc.pair('Pajak', rupiah(snap.tax));
    if (snap.service) doc.pair('Layanan', rupiah(snap.service));
    if (snap.roundingAdjustment) doc.pair('Pembulatan', rupiah(snap.roundingAdjustment));
    doc.bold(true).size(0x01).pair('TOTAL', rupiah(snap.total)).size(0).bold(false);
    doc.pair('Dibayar', rupiah(snap.paid));
    if (snap.balance) doc.pair('Sisa', rupiah(snap.balance));
    if (snap.credit) doc.pair('Kelebihan', rupiah(snap.credit));
    doc.rule();
    doc.big(snap.balance ? 'BELUM LUNAS' : 'LUNAS', 0x01);
    for (const p of s.payments.filter(p => p.orderId === snap.id && p.createdAt <= j.createdAt)) {
      doc.pair(`Bayar ${p.method}`, rupiah(p.amount));
      if (p.method === 'cash') { doc.pair('Diterima', rupiah(p.tendered)); doc.pair('Kembalian', rupiah(p.change)); }
      if (p.reference) doc.wrapped('Ref: ' + p.reference, 3);
    }
    for (const r of s.refunds.filter(r => r.orderId === snap.id && r.createdAt <= j.createdAt)) doc.pair(`Refund ${r.method}`, rupiah(r.amount));
    if (s.settings.receiptFooter) { doc.rule(); doc.align(1); wrap(s.settings.receiptFooter, doc.width).forEach(l => doc.line(l)); doc.align(0); }
  }
  return doc.finish(ps.cutter);
}
