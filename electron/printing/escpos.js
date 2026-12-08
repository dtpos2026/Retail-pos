'use strict';

/*
 * ESC/POS encoder for thermal receipt printers.
 *
 * The whole receipt (any template, any language, logo, boxes) is rendered as an
 * image and sent as raster bands. The printer therefore prints exactly what the
 * template looks like, feeds only what we ask for, and cuts right after — with no
 * dependency on the Windows driver's page size (which is what caused blank paper
 * at the top of receipts).
 */

const ESC = 0x1b;
const GS = 0x1d;

/** Printable dots per line for a paper width (203 dpi = 8 dots/mm). */
function dotsForPaper(paperMm, override) {
  if (override && override % 8 === 0) return override;
  return Number(paperMm) === 58 ? 384 : 576;
}

/**
 * Dots the receipt content is laid out in. A horizontal `shift` (dots, + = right) reserves that many dots
 * on one side, so both side margins can be balanced for printers whose head is not centred on the paper.
 */
function effectiveDots(paperMm, pr = {}) {
  // Calibrated ("Fit to printer"): the visible window measured with the numbered ruler — calLeft dots are hidden on the
  // left, calWidth dots are visible. The receipt is centred inside that window, so margins are equal on any printer.
  const calOn = !(Number(pr.dots) > 0) && Number(pr.calWidth) >= 160;
  const calLeft = calOn ? Math.max(0, Math.round(Number(pr.calLeft) || 0)) : 0;
  const total = calOn ? calLeft + Math.round(Number(pr.calWidth)) : dotsForPaper(paperMm, pr.dots);
  const shift = Math.max(-96, Math.min(96, Math.round(Number(pr.shift) || 0)));
  // "Print area": the same blank strip at BOTH edges (of the visible window), so the print is centred and the last dots
  // (where many printers clip) stay empty. Applies to an explicit Print width too.
  const strip = AREA_STRIP[pr.printArea] ?? 0;
  // Left / right gap (mm): extra blank paper on each side, set separately — or one value for both ("equal").
  const mmDots = (v) => Math.round(Math.max(0, Math.min(20, Number(v) || 0)) * 8);
  const gapL = mmDots(pr.padLeftMm);
  const gapR = pr.padEqual === false ? mmDots(pr.padRightMm) : gapL;
  const left = calLeft + strip + gapL + Math.max(0, shift);
  const right = strip + gapR + Math.max(0, -shift);
  return { total, shift, left, right, calibrated: calOn, content: Math.max(160, total - left - right) };
}

const AREA_STRIP = { full: 0, standard: 16, narrow: 32 };

/** Place a grayscale image of `w` dots inside a `total`-dot wide row, `left` dots from the left edge (white fill). */
function padGray(gray, w, h, total, left) {
  if (total === w && !left) return gray;
  const out = new Uint8Array(total * h).fill(255);
  for (let y = 0; y < h; y++) out.set(gray.subarray(y * w, (y + 1) * w), y * total + left);
  return out;
}

/** Printable width in millimetres for a dot count. */
function mmForDots(dots) {
  return dots / 8;
}

const DARKNESS = { light: 185, normal: 150, dark: 120 };

/**
 * Crisp text after supersampling: thin strokes come out mid-gray, so stretch the contrast (grays darker than `lo`
 * become black, lighter than `hi` white). Picture regions are left alone — they get their own dithering curve.
 */
function sharpenText(gray, width, height, rects = [], lo = 70, hi = 215) {
  const keep = rects.length ? gray.slice() : null;
  const k = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) {
    const v = (gray[i] - lo) * k;
    gray[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x)), x1 = Math.min(width, Math.ceil(r.x + r.w));
    const y0 = Math.max(0, Math.floor(r.y)), y1 = Math.min(height, Math.ceil(r.y + r.h));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gray[y * width + x] = keep[y * width + x];
  }
  return gray;
}

/**
 * Pack a grayscale image into 1-bit rows (1 = black), MSB first.
 * @param {Uint8Array} gray width*height gray values (0 black .. 255 white)
 * @param {{x:number,y:number,w:number,h:number}[]} ditherRects regions (dots) that get error-diffusion dithering (logos)
 */
function packBitmap(gray, width, height, { threshold = 150, ditherRects = [] } = {}) {
  const work = gray;
  // Floyd–Steinberg only inside picture regions so text stays crisp.
  for (const r of ditherRects) {
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(width, Math.ceil(r.x + r.w));
    const y1 = Math.min(height, Math.ceil(r.y + r.h));
    if (x1 <= x0 || y1 <= y0) continue;
    const w = x1 - x0;
    const h = y1 - y0;
    const buf = new Float32Array(w * h);
    // Contrast curve first: dark brand colours become solid black, light tints become white,
    // and only true mid-tones get dithered.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = work[(y0 + y) * width + x0 + x];
        buf[y * w + x] = Math.max(0, Math.min(255, ((v - 85) * 255) / (215 - 85)));
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const old = buf[i];
        const nv = old < 128 ? 0 : 255;
        buf[i] = nv;
        const err = old - nv;
        if (x + 1 < w) buf[i + 1] += (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) buf[i + w - 1] += (err * 3) / 16;
          buf[i + w] += (err * 5) / 16;
          if (x + 1 < w) buf[i + w + 1] += err / 16;
        }
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) work[(y0 + y) * width + x0 + x] = buf[y * w + x] < 128 ? 0 : 255;
  }

  const rowBytes = Math.ceil(width / 8);
  const out = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * width;
    const outStart = y * rowBytes;
    for (let bx = 0; bx < rowBytes; bx++) {
      let byte = 0;
      const base = bx * 8;
      for (let b = 0; b < 8; b++) {
        const x = base + b;
        if (x < width && work[rowStart + x] < threshold) byte |= 0x80 >> b;
      }
      out[outStart + bx] = byte;
    }
  }
  return { width: rowBytes * 8, height, rowBytes, data: out };
}

/** Remove fully blank rows at the end (the HTML's own bottom margin is re-added by feed). */
function trimBlankTail(bitmap, keepRows = 0) {
  const { rowBytes, data } = bitmap;
  let last = bitmap.height - 1;
  while (last >= 0) {
    let blank = true;
    const s = last * rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      if (data[s + i] !== 0) {
        blank = false;
        break;
      }
    }
    if (!blank) break;
    last--;
  }
  const height = Math.min(bitmap.height, last + 1 + keepRows);
  return { ...bitmap, height, data: data.subarray(0, height * rowBytes) };
}

/** Split a bitmap into printed segments and blank runs (>= minBlank rows). blankRun 0 = never split. */
function segments(bitmap, minBlank) {
  const { rowBytes, data, height } = bitmap;
  if (!minBlank) return [{ y: 0, rows: height, blank: false }];
  const isBlank = (y) => {
    const s = y * rowBytes;
    for (let i = 0; i < rowBytes; i++) if (data[s + i] !== 0) return false;
    return true;
  };
  const out = [];
  let y = 0;
  while (y < height) {
    const blank = isBlank(y);
    let e = y + 1;
    while (e < height && isBlank(e) === blank) e++;
    const len = e - y;
    // a blank run only becomes a feed when it is long (and not at the very start: keep the top margin as it was drawn)
    const asFeed = blank && len >= minBlank && y > 0;
    const last = out[out.length - 1];
    if (last && last.blank === asFeed) last.rows += len;
    else out.push({ y, rows: len, blank: asFeed });
    y = e;
  }
  return out;
}

/**
 * Build the complete print job.
 * @param {{width:number,height:number,rowBytes:number,data:Buffer}} bitmap
 * @param {{cut?:'partial'|'full'|'none', feedMm?:number, compatCut?:boolean, copies?:number, band?:number}} opts
 */
function buildJob(bitmap, { cut = 'partial', feedMm = 0, compatCut = false, compatFeedMm, copies = 1, band = 240, drawer = false, blankRun = 40, area = 0 } = {}) {
  const parts = [];
  for (let c = 0; c < Math.max(1, copies); c++) {
    parts.push(Buffer.from([ESC, 0x40])); // initialise
    // Standard print area on every printer: left margin 0 and a print width equal to the picture (GS L / GS W), so a
    // printer whose memory switches / earlier jobs left an offset still starts at the real left edge.
    if (area > 0) parts.push(Buffer.from([GS, 0x4c, 0x00, 0x00, GS, 0x57, area & 0xff, (area >> 8) & 0xff]));
    if (drawer && c === 0) parts.push(Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa])); // kick the cash drawer (pin 2)
    // Long blank stretches (gaps between sections) become a quick paper feed instead of rows of zero bytes:
    // much less data to send, so the receipt starts and finishes sooner.
    for (const seg of segments(bitmap, blankRun)) {
      if (seg.blank) {
        for (let left = seg.rows; left > 0; left -= 255) parts.push(Buffer.from([ESC, 0x4a, Math.min(255, left)]));
        continue;
      }
      for (let y = seg.y; y < seg.y + seg.rows; y += band) {
        const rows = Math.min(band, seg.y + seg.rows - y);
        const head = Buffer.from([GS, 0x76, 0x30, 0x00, bitmap.rowBytes & 0xff, (bitmap.rowBytes >> 8) & 0xff, rows & 0xff, (rows >> 8) & 0xff]);
        parts.push(head, bitmap.data.subarray(y * bitmap.rowBytes, (y + rows) * bitmap.rowBytes));
      }
    }
    const feedDots = Math.max(0, Math.min(255, Math.round(feedMm * 8)));
    if (cut === 'none') {
      // Leave a little paper to tear off.
      parts.push(Buffer.from([ESC, 0x4a, Math.max(feedDots, 96)]));
    } else if (compatCut) {
      // feed past the cutter: "Feed before cut" (distance to the cutter, tune it per printer) + the extra feed
      const total = compatFeedMm === undefined ? Math.max(feedDots, 100) : Math.round((Number(compatFeedMm) + Number(feedMm || 0)) * 8);
      for (let left = Math.max(0, total); left > 0; left -= 255) parts.push(Buffer.from([ESC, 0x4a, Math.min(255, left)]));
      parts.push(Buffer.from([GS, 0x56, cut === 'full' ? 0x00 : 0x01]));
    } else {
      if (feedDots) parts.push(Buffer.from([ESC, 0x4a, feedDots]));
      parts.push(Buffer.from([GS, 0x56, cut === 'full' ? 0x41 : 0x42, 0x00])); // feed to cutter + cut
    }
  }
  return Buffer.concat(parts);
}

/**
 * Decode a job produced by buildJob back into a 1-bit image (used by tests and by the
 * developer "dump" mode to preview exactly what the printer would print).
 */
function decodeJob(buf) {
  let i = 0;
  const rows = [];
  let rowBytes = 0;
  let cuts = 0;
  let feeds = 0;
  let pendingFeed = 0;
  while (i < buf.length) {
    if (buf[i] === ESC && buf[i + 1] === 0x40) {
      pendingFeed = 0; // a new copy starts: the feed after the previous one is not part of the picture
      i += 2;
    }
    else if (buf[i] === ESC && buf[i + 1] === 0x4a) {
      feeds += buf[i + 2];
      pendingFeed += buf[i + 2]; // a feed between two picture bands is a blank stretch of the image
      i += 3;
    } else if (buf[i] === GS && (buf[i + 1] === 0x4c || buf[i + 1] === 0x57)) {
      i += 4; // left margin / print area width
    } else if (buf[i] === ESC && buf[i + 1] === 0x70) {
      i += 5;
    } else if (buf[i] === GS && buf[i + 1] === 0x76 && buf[i + 2] === 0x30) {
      for (; pendingFeed > 0 && rows.length; pendingFeed--) rows.push(Buffer.alloc(buf[i + 4] | (buf[i + 5] << 8)));
      pendingFeed = 0;
      rowBytes = buf[i + 4] | (buf[i + 5] << 8);
      const h = buf[i + 6] | (buf[i + 7] << 8);
      i += 8;
      for (let y = 0; y < h; y++) rows.push(buf.subarray(i + y * rowBytes, i + (y + 1) * rowBytes));
      i += rowBytes * h;
    } else if (buf[i] === GS && buf[i + 1] === 0x56) {
      cuts++;
      i += buf[i + 2] >= 65 ? 4 : 3;
    } else throw new Error(`Unknown ESC/POS command at ${i}: ${buf[i].toString(16)}`);
  }
  return { rowBytes, width: rowBytes * 8, height: rows.length, rows, cuts, feedDots: feeds };
}

module.exports = { AREA_STRIP, sharpenText, effectiveDots, padGray, dotsForPaper, mmForDots, DARKNESS, packBitmap, trimBlankTail, buildJob, decodeJob };
