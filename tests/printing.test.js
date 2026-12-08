'use strict';

// Printing engine tests (pure Node): ESC/POS encoding, templates, thermal reports, KOT, tokens, QR, words.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rpos-print-'));
const ctx = require('../electron/core/context');
ctx.paths = { userData: tmp, dbFile: path.join(tmp, 'data', 'p.db'), backups: tmp, logs: tmp, temp: tmp };
const { Database } = require('../electron/db/database');
ctx.db = new Database(ctx.paths.dbFile);
const seed = require('../electron/db/seed');
seed.ensureDefaults();
seed.loadDemo();
const auth = require('../electron/services/auth');
auth.login({ username: 'admin', password: 'admin123' });
const settings = require('../electron/services/settings');
const orders = require('../electron/services/orders');
const products = require('../electron/services/products');
const reports = require('../electron/services/reports');
const printService = require('../electron/printing/printService');
const escpos = require('../electron/printing/escpos');
const { amountInWords, localDate } = require('../electron/core/util');
const { qrSvg } = require('../electron/printing/qr');

const P = products.list({});
for (let i = 0; i < 4; i++) orders.save({ orderType: 'takeaway', action: 'pay', items: [{ productId: P[i].id, qty: 2 }], payment: { method: 'cash' }, tokenMode: 'combined' });
const today = localDate();

test('ESC/POS: bitmap -> job -> decode round trip, band split, cut', () => {
  const w = 576;
  const h = 700;
  const gray = new Uint8Array(w * h).fill(255);
  for (let y = 100; y < 130; y++) for (let x = 40; x < 200; x++) gray[y * w + x] = 0; // black block
  const bmp = escpos.packBitmap(gray, w, h, { threshold: 150 });
  assert.equal(bmp.rowBytes, 72);
  const trimmed = escpos.trimBlankTail(bmp, 4);
  assert.equal(trimmed.height, 134, 'trailing blank rows removed');
  const job = escpos.buildJob(trimmed, { cut: 'partial', feedMm: 3, copies: 2 });
  const dec = escpos.decodeJob(job);
  assert.equal(dec.width, 576);
  assert.equal(dec.height, 134 * 2);
  assert.equal(dec.cuts, 2);
  // pixel (50,110) is black, (300,110) is white
  assert.ok(dec.rows[110][50 >> 3] & (0x80 >> (50 & 7)));
  assert.ok(!(dec.rows[110][300 >> 3] & (0x80 >> (300 & 7))));
  // bands never exceed 240 rows
  const big = escpos.packBitmap(new Uint8Array(w * 1000), w, 1000);
  assert.ok(escpos.decodeJob(escpos.buildJob(big, {})).height === 1000);
  // no-cut and compat-cut variants
  assert.equal(escpos.decodeJob(escpos.buildJob(trimmed, { cut: 'none' })).cuts, 0);
  assert.equal(escpos.decodeJob(escpos.buildJob(trimmed, { cut: 'full', compatCut: true })).cuts, 1);
  assert.equal(escpos.dotsForPaper(58), 384);
  assert.equal(escpos.dotsForPaper(80), 576);
  assert.equal(escpos.dotsForPaper(80, 640), 640);
});

test('side balance: content width shrinks and is padded so both margins can be equalised', () => {
  const e = escpos.effectiveDots(80, { shift: 8 });
  assert.deepEqual(e, { total: 576, shift: 8, left: 8, right: 0, content: 568, calibrated: false });
  assert.equal(escpos.effectiveDots(80, { shift: -16 }).content, 560);
  assert.equal(escpos.effectiveDots(58, {}).content, 384);
  assert.equal(escpos.effectiveDots(80, { shift: 999 }).shift, 96);
  const gray = new Uint8Array([0, 0, 0, 0]); // 2x2 black
  const out = escpos.padGray(gray, 2, 2, 6, 3);
  assert.equal(out.length, 12);
  assert.deepEqual([...out.slice(0, 6)], [255, 255, 255, 0, 0, 255]);
  assert.equal(escpos.padGray(gray, 2, 2, 2, 0), gray);
});

test('printer auto-detect prefers the thermal printer and ignores virtual ones', () => {
  const detect = require('../electron/printing/detect');
  const list = [
    { name: 'Microsoft Print to PDF', isDefault: true, status: 0 },
    { name: 'OneNote (Desktop)', status: 0 },
    { name: 'HP LaserJet 1020', status: 0 },
    { name: 'XP-80C', status: 0 },
  ];
  assert.equal(detect.pickThermal(list).name, 'XP-80C');
  assert.equal(detect.pickThermal([{ name: 'Microsoft XPS Document Writer' }, { name: 'HP LaserJet 1020', isDefault: true }]).name, 'HP LaserJet 1020');
  assert.equal(detect.pickThermal([{ name: 'Microsoft Print to PDF' }]), null);
  assert.equal(detect.pickThermal([{ name: 'POS-80', status: 0x80 }, { name: 'RP326 Receipt Printer', status: 0 }]).name, 'RP326 Receipt Printer');
  assert.ok(detect.isOffline({ status: 0x80 }));
  assert.equal(detect.pickThermal([]), null);
});

test('dithering only touches picture regions and keeps text pixels', () => {
  const w = 64;
  const h = 32;
  const gray = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < 32; x++) gray[y * w + x] = 128; // mid-tone "logo"
  gray[5 * w + 50] = 0; // "text" pixel outside the region
  const bmp = escpos.packBitmap(gray, w, h, { threshold: 150, ditherRects: [{ x: 0, y: 0, w: 32, h }] });
  const black = (x, y) => !!(bmp.data[y * bmp.rowBytes + (x >> 3)] & (0x80 >> (x & 7)));
  assert.ok(black(50, 5), 'text pixel stays black');
  let blacks = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < 32; x++) if (black(x, y)) blacks++;
  assert.ok(blacks > 200 && blacks < 850, `mid-tone dithered to a mix (${blacks} of 1024)`);
});

test('11 receipt templates, thermal mode prints 68mm/44mm wide (standard print area), 72/48 at full area, driver mode full paper', () => {
  assert.ok(printService.TEMPLATES.length >= 11);
  settings.set('printer', { method: 'thermal', printArea: 'standard' });
  assert.match(printService.receiptHtml({ sample: true }), /width:68mm/);
  settings.set('receipt', { paperWidth: 58 });
  assert.match(printService.receiptHtml({ sample: true }), /width:44mm/);
  settings.set('receipt', { paperWidth: 80 });
  settings.set('printer', { method: 'thermal', printArea: 'full' });
  const html80 = printService.receiptHtml({ sample: true });
  assert.match(html80, /width:72mm/);
  settings.set('receipt', { paperWidth: 58 });
  assert.match(printService.receiptHtml({ sample: true }), /width:48mm/);
  settings.set('printer', { method: 'driver' });
  assert.match(printService.receiptHtml({ sample: true }), /width:58mm/);
  settings.set('printer', { method: 'thermal', printArea: 'standard' });
  settings.set('receipt', { paperWidth: 80 });
});

test('QR code, amount in words and powered-by appear in receipts', () => {
  assert.match(qrSvg('https://digitaltarget.digital'), /<svg[^>]+viewBox/);
  assert.equal(amountInWords(1050), 'Rupees One Thousand Fifty Only');
  assert.equal(amountInWords(1234567.5), 'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paisa Only');
  settings.set('receipt', { qrMode: 'custom', qrText: 'https://example.com/pay', qrLabel: 'Scan to pay', amountInWords: true, showPoweredBy: true, template: 'tax' });
  const html = printService.receiptHtml({ sample: true });
  assert.match(html, /Scan to pay/);
  assert.match(html, /<svg[^>]+shape-rendering="crispEdges"/);
  assert.match(html, /Rupees One Thousand Nine Hundred Only/);
  assert.match(html, /Powered by Digital Target/);
  settings.set('receipt', { showPoweredBy: false, qrMode: 'off' });
  const plain = printService.receiptHtml({ sample: true });
  assert.doesNotMatch(plain, /Powered by/);
  assert.doesNotMatch(plain, /crispEdges/);
  settings.set('receipt', { template: 'classic', amountInWords: false, showPoweredBy: true });
});

test('token designs render distinct layouts; KOT lists items without prices', () => {
  const seen = new Set();
  for (const d of printService.TOKEN_DESIGNS) {
    settings.set('token', { design: d.key });
    const [html] = printService.tokenHtmls({ sample: true });
    assert.match(html, /027/);
    seen.add(html.replace(/\d+/g, ''));
  }
  assert.equal(seen.size, printService.TOKEN_DESIGNS.length);
  settings.set('token', { design: 'classic' });
  const kot = printService.kotHtml({ sample: true });
  assert.match(kot, /KITCHEN ORDER/);
  assert.match(kot, /Zinger Burger/);
  assert.doesNotMatch(kot, /1,990|Rs\./);
});

test('every report renders as compact 80mm and 58mm thermal HTML; day summary has sections', () => {
  for (const r of reports.REPORTS) {
    for (const width of [80, 58]) {
      const html = printService.reportHtml({ key: r.key, from: today, to: today, width });
      assert.match(html, new RegExp(r.label.toUpperCase().replace(/[()]/g, '\\$&')), r.key);
      assert.match(html, new RegExp(`width:${width === 80 ? 68 : 44}mm`));
    }
  }
  const daily = reports.run({ key: 'daily', from: today, to: today });
  assert.ok(daily.rows.some((x) => x.kind === 'head' && x.label === 'SALES'));
  assert.ok(daily.rows.some((x) => x.label === 'NET SALES'));
  const sum = orders.list({ status: 'completed', from: today, to: today }).reduce((s, o) => s + o.total, 0);
  const net = daily.rows.find((x) => x.label === 'NET SALES').value.replace(/Rs\./, '').replace(/[^\d.]/g, '');
  assert.equal(Number(net), Math.round(sum * 100) / 100, 'day summary net sales equals real sales');
});

test('settings validation for new printer / appearance options', () => {
  assert.throws(() => settings.set('printer', { method: 'laser' }), /print method/);
  assert.throws(() => settings.set('printer', { dots: 333 }), /multiple of 8/);
  assert.throws(() => settings.set('appearance', { theme: 'pink' }), /theme/);
  assert.equal(settings.set('appearance', { theme: 'crimson' }).theme, 'crimson');
  settings.set('appearance', { theme: 'royal' });
});

test.after(() => {
  ctx.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('cash drawer pulse is added once before the receipt when requested', () => {
  const bmp = escpos.packBitmap(new Uint8Array(64 * 8).fill(0), 64, 8);
  const job = escpos.buildJob(bmp, { drawer: true, copies: 2 });
  const pulses = job.toString('hex').split('1b700019fa').length - 1;
  assert.equal(pulses, 1);
  assert.equal(escpos.decodeJob(job).cuts, 2);
  assert.equal(escpos.buildJob(bmp, {}).toString('hex').includes('1b700019fa'), false);
});

test('ESC/POS: long blank gaps are sent as a feed (less data) and decode back to the same picture', () => {
  const w = 384, h = 900;
  const gray = new Uint8Array(w * h).fill(255);
  for (let y = 10; y < 40; y++) for (let x = 20; x < 300; x++) gray[y * w + x] = 0;
  for (let y = 700; y < 730; y++) for (let x = 20; x < 300; x++) gray[y * w + x] = 0; // 660 blank rows in between
  const bmp = escpos.trimBlankTail(escpos.packBitmap(gray, w, h, { threshold: 150 }), 0);
  const plain = escpos.buildJob(bmp, { blankRun: 0 });
  const small = escpos.buildJob(bmp, {});
  assert.ok(small.length < plain.length / 3, `job ${small.length} vs ${plain.length}`);
  const a = escpos.decodeJob(plain), b = escpos.decodeJob(small);
  assert.equal(b.height, a.height); assert.equal(b.cuts, 1);
  for (const y of [20, 35, 400, 710, 725]) assert.deepEqual(Buffer.from(b.rows[y]), Buffer.from(a.rows[y]), `row ${y}`);
});

test('print area presets: equal blank strip on both edges, never with an explicit print width', () => {
  const f = escpos.effectiveDots(80, { printArea: 'full' });
  assert.deepEqual([f.left, f.right, f.content], [0, 0, 576]);
  const s = escpos.effectiveDots(80, { printArea: 'standard' });
  assert.deepEqual([s.left, s.right, s.content], [16, 16, 544], 'standard = 2 mm each side');
  const n = escpos.effectiveDots(58, { printArea: 'narrow' });
  assert.deepEqual([n.left, n.right, n.content], [32, 32, 320]);
  // side balance still moves it
  const sh = escpos.effectiveDots(80, { printArea: 'standard', shift: 8 });
  assert.deepEqual([sh.left, sh.right], [24, 16]);
  // an explicit width is the total; the print area strip still applies inside it
  const x = escpos.effectiveDots(80, { printArea: 'narrow', dots: 512 });
  assert.deepEqual([x.total, x.left, x.right, x.content], [512, 32, 32, 448]);
});

test('fit to printer: receipt is centred inside the measured visible window', () => {
  // ruler: first visible box 2, last visible box 19 -> 32 dots hidden at the left, 18 boxes (576 dots) visible
  const c = escpos.effectiveDots(80, { printArea: 'standard', calLeft: 32, calWidth: 576 });
  assert.deepEqual([c.total, c.left, c.right, c.content, c.calibrated], [608, 48, 16, 544, true]);
  // equal gaps inside the visible window: (left - hidden) === right
  assert.equal(c.left - 32, c.right);
  // an explicit width ignores the calibration
  assert.equal(escpos.effectiveDots(80, { dots: 512, calLeft: 32, calWidth: 576 }).calibrated, false);
  // not calibrated -> unchanged
  assert.equal(escpos.effectiveDots(80, { printArea: 'full' }).total, 576);
});

test('fit to printer ruler page: 20 numbered boxes for 80 mm, 14 for 58 mm', () => {
  const ps = require('../electron/printing/printService');
  assert.equal((ps.rulerHtml(80).match(/<b>\d+<\/b>/g) || []).length, 40);
  assert.equal((ps.rulerHtml(58).match(/<b>\d+<\/b>/g) || []).length, 28);
});

test('v1.8.1 print layout is the default; an older saved layout is reset once', () => {
  const settingsSvc = require('../electron/services/settings');
  const d = settingsSvc.DEFAULTS.printer;
  assert.deepEqual([d.printArea, d.quality, d.shift, d.dots, d.calWidth], ['full', 'standard', 0, 0, 0]);
  const e = escpos.effectiveDots(80, d);
  assert.deepEqual([e.total, e.left, e.right, e.content], [576, 0, 0, 576], '80 mm = 576 dots edge to edge, as in v1.8.1');
  assert.equal(escpos.effectiveDots(58, d).content, 384);
});

test('job resets the printer print area (left margin 0 + width) and feeds exactly what was asked', () => {
  const bmp = { rowBytes: 72, height: 4, width: 576, data: Buffer.alloc(72 * 4, 1) };
  const hex = escpos.buildJob(bmp, { area: 576 }).toString('hex');
  assert.ok(hex.includes('1d4c00001d574002'), 'GS L 0, GS W 576');
  assert.equal(escpos.buildJob(bmp, {}).toString('hex').includes('1d4c'), false, 'off when not asked');
  const d = escpos.decodeJob(escpos.buildJob(bmp, { area: 576, feedMm: 0 }));
  assert.equal(d.height, 4); assert.equal(d.cuts, 1); assert.equal(d.feedDots, 0, 'no hidden feed with Extra feed 0');
  assert.equal(require('../electron/services/settings').DEFAULTS.printer.feedMm, 0);
});

test('receipt fonts and text weight: new fonts, darker / bold / extra bold, invalid value falls back', () => {
  const common = require('../electron/printing/common');
  const settingsSvc = require('../electron/services/settings');
  for (const k of ['tahoma', 'verdana', 'segoe', 'calibri', 'trebuchet', 'courier']) assert.ok(common.FONT_FAMILIES[k], k);
  const css = (fontWeight, fontFamily = 'sans') => common.baseCss({ paperWidth: 80, bodyWidth: 72, marginTop: 2, marginBottom: 2, marginSide: 1, fontSize: 12, fontFamily, fontWeight });
  assert.doesNotMatch(css('normal'), /text-stroke/);
  assert.match(css('medium'), /text-stroke:\.22px/);
  assert.match(css('bold'), /body\{[^}]*font-weight:700/);
  assert.match(css('heavy'), /font-weight:700;-webkit-text-stroke:\.3px/);
  assert.match(css('normal', 'verdana'), /Verdana/);
  settingsSvc.set('receipt', { fontWeight: 'heavy' });
  assert.equal(settingsSvc.get('receipt').fontWeight, 'heavy');
  settingsSvc.set('receipt', { fontWeight: 'weird' });
  assert.equal(settingsSvc.get('receipt').fontWeight, 'normal');
  assert.equal(settingsSvc.DEFAULTS.receipt.fontWeight, 'normal');
});

test('left / right gap: separate or equal, in mm; manual cut feed is exact', () => {
  const eq = escpos.effectiveDots(80, { printArea: 'full', padLeftMm: 2, padEqual: true, padRightMm: 9 });
  assert.deepEqual([eq.left, eq.right, eq.content], [16, 16, 544], 'equal: the left value is used on both sides');
  const sep = escpos.effectiveDots(80, { printArea: 'full', padLeftMm: 1, padRightMm: 3, padEqual: false });
  assert.deepEqual([sep.left, sep.right, sep.content], [8, 24, 544]);
  assert.deepEqual(escpos.effectiveDots(80, { printArea: 'full' }).left, 0, 'default = v1.8.1, no gap');
  assert.equal(escpos.effectiveDots(80, { padLeftMm: 99, padEqual: true }).left, 160, 'capped at 20 mm');
  const bmp = { rowBytes: 72, height: 4, width: 576, data: Buffer.alloc(72 * 4, 1) };
  const feedOf = (o) => escpos.decodeJob(escpos.buildJob(bmp, o)).feedDots;
  assert.equal(feedOf({ cut: 'partial', compatCut: true, compatFeedMm: 5, feedMm: 0 }), 40, 'feed before cut 5 mm = 40 dots, nothing hidden');
  assert.equal(feedOf({ cut: 'partial', compatCut: true, compatFeedMm: 5, feedMm: 2 }), 56);
  assert.equal(feedOf({ cut: 'partial', compatCut: true, compatFeedMm: 40, feedMm: 0 }), 320, 'long feeds are split into several commands');
  assert.equal(feedOf({ cut: 'partial', compatCut: true }), 100, 'old behaviour without the setting');
  assert.equal(feedOf({ cut: 'partial', feedMm: 0 }), 0, 'normal cut adds no feed of its own');
});

test('token logo size follows the setting (and the receipt logo size is unchanged)', () => {
  const settingsSvc = require('../electron/services/settings');
  settingsSvc.set('business', { logo: 'data:image/png;base64,iVBORw0KGgo=' });
  settingsSvc.set('token', { showLogo: true, logoWidth: 60 });
  assert.match(printService.tokenHtmls({ sample: true })[0], /<img[^>]+style="width:60%"/);
  settingsSvc.set('token', { logoWidth: 25 });
  assert.match(printService.tokenHtmls({ sample: true })[0], /style="width:25%"/);
  assert.throws(() => settingsSvc.set('token', { logoWidth: 5 }), /Token logo size/);
  settingsSvc.set('token', { showLogo: false, logoWidth: 38 });
  settingsSvc.set('business', { logo: '' });
});
