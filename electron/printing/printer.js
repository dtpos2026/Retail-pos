'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const ctx = require('../core/context');
const logger = require('../core/logger');
const settings = require('../services/settings');
const { AppError } = require('../core/errors');
const escpos = require('./escpos');
const rasterize = require('./rasterize');
const rawPrint = require('./rawPrint');
const detect = require('./detect');
const serial = require('./serial');

const MICRONS_PER_PX = 25400 / 96;
let queue = Promise.resolve();
const inFlight = new Set();

/** Developer / test hook: write the ESC/POS job to a folder instead of a printer. */
const dumpDir = () => (!app.isPackaged && process.env.RPOS_PRINT_DUMP) || null;
/** Developer / test hook: simulated COM / Bluetooth / USB printers (see serial.js, pairing.js). */
if (!app.isPackaged && process.env.RPOS_FAKE_PRINTERS) {
  serial.setFake(process.env.RPOS_FAKE_PRINTERS);
  require('./pairing').setFake(process.env.RPOS_FAKE_PRINTERS);
}

// ---------------------------------------------------------------------------------------
// Printer discovery: cached list, background refresh, automatic choice of the thermal printer
// ---------------------------------------------------------------------------------------

const LIST_TTL = 15000;
let cache = { list: [], at: 0 };
let refreshing = null;

function mapPrinter(p) {
  return { name: p.name, displayName: p.displayName || p.name, description: p.description || '', isDefault: !!p.isDefault, status: p.status };
}

/** Ask Windows for the installed printers (uses any open window; hidden worker windows are fine). */
function refreshPrinters() {
  if (refreshing) return refreshing;
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
  if (!win) return Promise.resolve(cache.list);
  refreshing = win.webContents
    .getPrintersAsync()
    .then((list) => {
      cache = { list: list.map(mapPrinter), at: Date.now() };
      return cache.list;
    })
    .catch((err) => {
      logger.warn('Printer list failed', err.message);
      return cache.list;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Printer list; instant when the cache is fresh (printing never waits for Windows to enumerate printers). */
async function listPrinters({ fresh = false } = {}) {
  if (fresh || !cache.at || Date.now() - cache.at > LIST_TTL) await refreshPrinters();
  return cache.list;
}

/** Name of the printer to use for a job: the chosen one, else the auto-detected thermal printer, else the Windows default. */
function autoName(list) {
  const pr = settings.get('printer');
  if (pr.autoDetect === false) return (list.find((p) => p.isDefault) || {}).name || '';
  const p = detect.pickThermal(list);
  return p ? p.name : '';
}

async function resolvePrinter(name) {
  if (serial.isSerialName(name)) {
    // COM / Bluetooth printer: no Windows printer behind it, the port just has to exist
    const port = serial.portOf(name);
    if (!port) throw new AppError(`"${name}" is not a valid COM printer. Choose the printer again in Settings → Printers.`);
    let ports = await serial.listPorts();
    if (!ports.some((p) => p.port === port)) ports = await serial.listPorts({ fresh: true });
    if (!ports.some((p) => p.port === port)) throw new AppError(`${port} was not found. Pair the Bluetooth printer again (Settings → Printers → Add a printer) or check its cable.`);
    return name;
  }
  // Right after start-up Windows can take a long time to list every printer (network / virtual ones). A printer that
  // was chosen by name does not have to wait for that: try it directly, and the retry logic re-checks if it fails.
  const started = Date.now();
  let printers = cache.at ? await listPrinters() : await Promise.race([listPrinters(), new Promise((r) => setTimeout(() => r(null), name ? 3000 : 12000))]);
  if (printers === null) {
    logger.warn('Printer list is slow (still loading after', Date.now() - started, 'ms)', name ? `- using "${name}" directly` : '');
    if (name) return name;
    printers = await listPrinters();
  }
  if (!printers.length) printers = await listPrinters({ fresh: true });
  if (!printers.length) throw new AppError('No printer is installed on this computer. Install your printer driver in Windows first.');
  if (!name) {
    const auto = autoName(printers);
    if (!auto) throw new AppError('No printer selected. Choose a printer in Settings → Printers.');
    return auto;
  }
  if (!printers.some((p) => p.name === name)) {
    printers = await listPrinters({ fresh: true }); // it may have just been plugged in / switched on
    if (!printers.some((p) => p.name === name)) throw new AppError(`Printer "${name}" was not found. Check that it is connected and turned on, or choose another printer in Settings.`);
  }
  return name;
}

function describeSerial(name, ports) {
  const port = serial.portOf(name);
  const p = ports.find((x) => x.port === port);
  const label = p ? `${port}${p.deviceName ? ` · ${p.deviceName}` : ''}${p.kind === 'bluetooth' ? ' (Bluetooth)' : p.kind === 'usb' ? ' (USB)' : ''}` : port || name;
  return {
    name: label,
    device: name,
    auto: false,
    serial: true,
    found: !!p,
    offline: false,
    ready: !!p,
    virtual: false,
    message: p ? `${label} is set up — press Verify printers to check it answers.` : `${port || name} was not found. Pair the printer again or check its cable, then press Detect again.`,
  };
}

function describe(list, chosen, helper) {
  const name = chosen || autoName(list);
  const p = list.find((x) => x.name === name);
  const offline = p ? detect.isOffline(p) : false;
  const ready = !!p && !offline && helper !== false;
  let message;
  if (!name) message = 'No printer found. Install the printer driver in Windows and press Detect again.';
  else if (!p) message = `"${name}" was not found. Connect it, switch it on, then press Detect again.`;
  else if (offline) message = `"${name}" is offline. Switch it on and check the USB / network cable.`;
  else if (helper === false) message = `"${name}" is connected, but the print helper is not answering (it restarts automatically).`;
  else message = `"${name}" is connected and ready.`;
  return { name: name || '', auto: !chosen, found: !!p, offline, ready, virtual: p ? detect.isVirtual(p) : false, message };
}

/** What the UI shows: receipt printer + kitchen/token printer and whether they look ready. */
async function printerStatus({ fresh = false } = {}) {
  const list = await listPrinters({ fresh });
  const pr = settings.get('printer');
  const anySerial = serial.isSerialName(pr.receiptPrinter) || serial.isSerialName(pr.tokenPrinter);
  const ports = anySerial ? await serial.listPorts({ fresh }) : [];
  const winNeeded = !serial.isSerialName(pr.receiptPrinter) || (pr.tokenPrinter && !serial.isSerialName(pr.tokenPrinter));
  const helper = winNeeded && pr.method === 'thermal' && process.platform === 'win32' ? await rawPrint.ping() : null;
  const one = (name) => (serial.isSerialName(name) ? describeSerial(name, ports) : describe(list, name, helper));
  const receipt = one(pr.receiptPrinter);
  const kitchen = one(pr.tokenPrinter || pr.receiptPrinter);
  return { ...receipt, helper, count: list.length, kitchen, kitchenSame: !pr.tokenPrinter || pr.tokenPrinter === pr.receiptPrinter };
}

/** "Verify printers": fresh detection + helper check for both the receipt and the kitchen printer. */
async function verifyPrinters() {
  await refreshPrinters();
  const st = await printerStatus({ fresh: true });
  // COM / Bluetooth printers: really open the port (Windows connects to the printer)
  const check = async (x) => {
    if (!x.serial || !x.found) return x;
    const r = await serial.probe(serial.portOf(x.device));
    return { ...x, ready: r.ok, message: r.ok ? `${x.name} answered and is ready.` : r.message };
  };
  const receipt = await check(st);
  const kitchen = st.kitchenSame ? { ...st.kitchen, ready: receipt.ready, message: receipt.message } : await check(st.kitchen);
  return { receipt: { role: 'Receipt printer', ...receipt }, kitchen: { role: 'Kitchen / token printer (KOT)', ...kitchen }, ok: receipt.ready && kitchen.ready };
}

/** Send a finished ESC/POS job to a Windows printer or straight to a COM / Bluetooth port. */
async function sendJob(name, job, doc) {
  if (serial.isSerialName(name)) {
    const pr = settings.get('printer');
    const port = serial.portOf(name);
    const info = (await serial.listPorts()).find((p) => p.port === port);
    return serial.send(port, job, { baud: pr.serialBaud, speed: pr.serialSpeed, kind: info?.kind });
  }
  return rawPrint.sendRaw(name, job, doc);
}

/** Settings → Printers "Text test": a few plain lines, no picture — shows at once whether the printer takes data. */
async function textTest(name) {
  const printerName = name || settings.get('printer').receiptPrinter;
  const device = await resolvePrinter(printerName);
  const started = Date.now();
  await sendJob(device, serial.textTestJob(), 'DT Retail POS text test');
  return { printer: device, ms: Date.now() - started };
}

// Start the printer path as soon as the app is up (not only after the splash): list, print helper, render worker.
setTimeout(() => { try { require('electron').app.whenReady().then(() => setTimeout(() => { try { warmUp(); } catch { /* ignore */ } }, 1500)); } catch { /* ignore */ } }, 0);

let monitor = null;

/** Keeps the printer path alive: fresh printer list, print helper running, render worker warm. */
function startMonitor() {
  if (monitor) return;
  const tick = async () => {
    try {
      await refreshPrinters();
      if (settings.get('printer').method === 'thermal') {
        rasterize.warmUp();
        await rawPrint.ping();
      }
    } catch (err) {
      logger.warn('Printer monitor', err.message);
    }
  };
  monitor = setInterval(tick, 20000);
  monitor.unref?.();
  tick();
}

// ---------------------------------------------------------------------------------------
// Thermal (ESC/POS raster) — default
// ---------------------------------------------------------------------------------------

function thermalGeometry(widthMm, ruler) {
  const pr = settings.get('printer');
  if (ruler) {
    const w = Number(widthMm) === 58 ? 448 : 640; // wider than the usual head so the hidden edges show up
    return { dots: w, content: w, left: 0, cssWidthMm: escpos.mmForDots(w), pr };
  }
  const { total, left, content } = escpos.effectiveDots(widthMm, pr);
  return { dots: total, content, left, cssWidthMm: escpos.mmForDots(content), pr };
}

async function buildThermalJob(html, { widthMm, copies = 1, drawer = false, ruler = false }) {
  const { dots, content, left, cssWidthMm, pr } = thermalGeometry(widthMm, ruler);
  // High quality: draw at 2x the printer's resolution and average down (smoother, truer text); Standard: 1x
  const ss = pr.quality === 'standard' ? 1 : 2;
  const big = await rasterize.renderBgra(html, { cssWidthMm, pixelWidth: content * ss, maxHeightPx: 60000 });
  const small = rasterize.downsampleGray(rasterize.toGray(big), big.width, big.height, ss);
  const img = { width: small.width, height: small.height, imgRects: big.imgRects.map((r) => ({ x: r.x / ss, y: r.y / ss, w: r.w / ss, h: r.h / ss })) };
  if (ss > 1) escpos.sharpenText(small.gray, small.width, small.height, img.imgRects);
  const gray = escpos.padGray(small.gray, img.width, img.height, dots, left);
  img.imgRects = img.imgRects.map((r) => ({ ...r, x: r.x + left }));
  img.width = dots;
  const looksBlank = !gray.some((v) => v < 200);
  if (looksBlank) throw new AppError('The receipt image came out blank. Switch to "Windows driver" print method in Settings → Printers and try again.');
  // The bottom margin you set is kept as it is, then exactly "Extra feed" — no hidden extra paper.
  const keep = Math.max(6, Math.round((Number(settings.get('receipt').marginBottom) || 0) * 8));
  const bitmap = escpos.trimBlankTail(
    escpos.packBitmap(gray, img.width, img.height, { threshold: escpos.DARKNESS[pr.darkness] || 150, ditherRects: img.imgRects }),
    keep
  );
  const job = escpos.buildJob(bitmap, { cut: pr.cut, feedMm: pr.feedMm, compatCut: pr.compatCut, compatFeedMm: pr.compatFeedMm, copies, drawer: drawer && !!pr.openDrawer, area: pr.resetArea === false ? 0 : dots });
  return { job, bitmap };
}

/**
 * A printer that just woke up, was re-plugged or whose helper died can fail the very first attempt.
 * Re-detect (fresh list, helper restart) and retry a couple of times before reporting an error.
 */
async function sendWithRetry(requested, deviceName, job, doc) {
  let name = deviceName;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await sendJob(name, job, doc);
      return;
    } catch (err) {
      lastErr = err;
      logger.warn('Print attempt failed', attempt + 1, name, err.message);
      if (attempt === 2 || err.noRetry) break; // a printer that stalled is not fixed by trying again at once
      await new Promise((r) => setTimeout(r, 500 + attempt * 700));
      rawPrint.shutdown();
      try {
        name = await resolvePrinter(requested);
      } catch (e2) {
        lastErr = e2;
      }
    }
  }
  throw lastErr;
}

/**
 * "Print on whatever is available": when the chosen printer is missing or does not work, use another printer from
 * Windows instead of losing the print. A thermal-looking printer gets the fast ESC/POS job; any other printer (an
 * office printer, say) gets the normal Windows-driver print, because raw ESC/POS would come out as garbage there.
 */
async function printOnAnother(html, opts, failedName, reason) {
  if (settings.get('printer').fallbackAny === false) return null;
  const list = (await listPrinters({ fresh: true })).filter((p) => p.name !== failedName && p.name !== opts.printerName);
  const pick = detect.pickThermal(list);
  if (!pick) return null;
  logger.warn('Printing on another printer:', pick.name, '— the chosen one failed:', reason);
  if (detect.score(pick) >= 10) {
    const { job } = await buildThermalJob(html, { widthMm: opts.widthMm, copies: opts.copies || 1, drawer: false });
    await sendWithRetry(pick.name, pick.name, job, `DT Retail POS ${opts.jobKey || ''}`.trim());
    return { printer: pick.name, method: 'thermal', fallback: true };
  }
  const r = await printDriver(html, { ...opts, printerName: pick.name });
  return { ...r, printer: pick.name, fallback: true };
}

async function printThermal(html, { printerName, widthMm, copies = 1, jobKey, drawer = false, ruler = false }) {
  const dump = dumpDir();
  let deviceName;
  try {
    deviceName = dump ? '(dump)' : await resolvePrinter(printerName);
    const { job } = await buildThermalJob(html, { widthMm, copies, drawer, ruler });
    if (dump) {
      fs.mkdirSync(dump, { recursive: true });
      fs.writeFileSync(path.join(dump, `${String(jobKey || 'job').replace(/[^\w.-]+/g, '_')}-${Date.now()}.escpos`), job);
    } else {
      await sendWithRetry(printerName, deviceName, job, `DT Retail POS ${jobKey || ''}`.trim());
    }
  } catch (err) {
    if (dump || !printerName) throw err; // nothing chosen = auto already picked the best one
    const alt = await printOnAnother(html, { printerName, widthMm, copies, jobKey }, deviceName, err.message).catch((e2) => {
      logger.warn('No other printer worked either', e2.message);
      return null;
    });
    if (!alt) throw err;
    return alt;
  }
  logger.info('Printed (thermal)', jobKey || '', 'on', deviceName);
  return { printer: deviceName, method: 'thermal' };
}

// ---------------------------------------------------------------------------------------
// Windows driver (Chromium print) — fallback for printers that do not speak ESC/POS
// ---------------------------------------------------------------------------------------

function loadHtml(win, html) {
  fs.mkdirSync(ctx.paths.temp, { recursive: true });
  const file = path.join(ctx.paths.temp, `print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`);
  fs.writeFileSync(file, html, 'utf8');
  return win.loadFile(file).then(() => file);
}

async function printDriver(html, { printerName, widthMm, copies = 1, jobKey }) {
  const deviceName = await resolvePrinter(printerName);
  const widthPx = Math.round((widthMm / 25.4) * 96);
  const win = new BrowserWindow({
    show: false,
    width: widthPx + 40,
    height: 800,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  let file;
  try {
    file = await loadHtml(win, html);
    const heightPx = await win.webContents.executeJavaScript(`
      (async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; })));
        return Math.ceil(document.body.getBoundingClientRect().height);
      })()`);
    const heightMicrons = Math.max(30000, Math.ceil(heightPx * MICRONS_PER_PX) + 1000);
    await new Promise((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          deviceName,
          printBackground: true,
          copies: Math.max(1, Math.min(5, copies)),
          landscape: false,
          scaleFactor: 100,
          margins: { marginType: 'none' },
          pageSize: { width: Math.round(widthMm * 1000), height: heightMicrons },
        },
        (success, reason) => {
          if (success) resolve();
          else {
            logger.error('Print failed', deviceName, reason);
            reject(new AppError(reason === 'cancelled' ? 'Printing was cancelled.' : `Printing failed on "${deviceName}". Check the printer is on, has paper and is connected.`));
          }
        }
      );
    });
    logger.info('Printed (driver)', jobKey || '', 'on', deviceName);
    return { printer: deviceName, method: 'driver' };
  } finally {
    if (!win.isDestroyed()) win.destroy();
    if (file) fs.unlink(file, () => {});
  }
}

// ---------------------------------------------------------------------------------------

/**
 * Print an HTML receipt/token/report. Jobs are serialised, and the same jobKey cannot run twice
 * at once (prevents duplicate prints from double clicks).
 */
function printHtml(html, opts) {
  const { jobKey } = opts;
  if (jobKey && inFlight.has(jobKey)) return Promise.reject(new AppError('The previous print of this document is still in progress — please wait for it to finish (or fail), then try again.'));
  if (jobKey) inFlight.add(jobKey);
  const method = settings.get('printer').method;
  // a COM / Bluetooth printer has no Windows driver: always the direct (thermal) path
  const job = queue.then(() => (method === 'driver' && !serial.isSerialName(opts.printerName) ? printDriver(html, opts) : printThermal(html, opts)));
  queue = job.catch(() => {});
  return job.finally(() => jobKey && inFlight.delete(jobKey));
}

/** Colour PNG of an HTML document (2x resolution) — for "Save as PNG" / WhatsApp. */
async function renderPng(html, { widthMm }) {
  const { cssWidthMm } = thermalGeometry(widthMm);
  const pixelWidth = Math.round((cssWidthMm / 25.4) * 96 * 2.4);
  const job = queue.then(async () => rasterize.toPng(await rasterize.renderBgra(html, { cssWidthMm, pixelWidth })));
  queue = job.catch(() => {});
  return job;
}

/** Show the system print dialog (used for A4 reports). */
async function printWithDialog(html) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  let file;
  try {
    file = await loadHtml(win, html);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await new Promise((resolve, reject) => {
      win.webContents.print({ silent: false, printBackground: true }, (ok, reason) => (ok || reason === 'cancelled' ? resolve() : reject(new AppError('Printing failed.'))));
    });
  } finally {
    if (!win.isDestroyed()) win.destroy();
    if (file) fs.unlink(file, () => {});
  }
}

async function htmlToPdf(html, { landscape = false } = {}) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  let file;
  try {
    file = await loadHtml(win, html);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    return await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4', landscape });
  } finally {
    if (!win.isDestroyed()) win.destroy();
    if (file) fs.unlink(file, () => {});
  }
}

/** Called once the main window is visible: prepares the fast path. */
function warmUp() {
  if (settings.get('printer').method === 'thermal') {
    rasterize.warmUp();
    rawPrint.warmUp();
  }
  startMonitor();
}

module.exports = { textTest, listPorts: (a) => serial.listPorts(a), listPrinters, printerStatus, verifyPrinters, refreshPrinters, printHtml, renderPng, printWithDialog, htmlToPdf, warmUp, buildThermalJob, shutdown: () => {
    if (monitor) clearInterval(monitor);
    monitor = null;
    rawPrint.shutdown();
  },
};
