'use strict';

const ctx = require('../core/context');
const settings = require('./settings');
const counters = require('./counters');
const { assert } = require('../core/errors');
const { round2, nowLocal, localDate, isDateStr, pad } = require('../core/util');

const STATUSES = ['preparing', 'ready', 'served', 'cancelled'];

function list({ date, status } = {}) {
  const d = isDateStr(date) ? date : localDate();
  const params = { d };
  let where = 't.business_date = $d';
  if (status) {
    where += ' AND t.status = $s';
    params.s = status;
  }
  return ctx.db
    .all(
      `SELECT t.*, o.order_no, o.order_type, o.total, o.customer_name, o.status AS order_status
       FROM tokens t JOIN orders o ON o.id = t.order_id WHERE ${where} ORDER BY t.id DESC`,
      params
    )
    .map((t) => ({ ...t, items: JSON.parse(t.items) }));
}

function setStatus({ id, status }) {
  assert(STATUSES.includes(status), 'Invalid token status.');
  ctx.db.run('UPDATE tokens SET status = ?, updated_at = ? WHERE id = ?', [status, nowLocal(), Number(id)]);
  return true;
}

function info() {
  const cfg = settings.get('token');
  const c = counters.peek('token');
  const today = localDate();
  const last = cfg.reset === 'daily' && c.reset_date !== today ? 0 : c.value;
  return {
    lastNumber: last,
    nextToken: `${cfg.prefix || ''}${pad(last + 1, cfg.digits)}`,
    todayCount: ctx.db.get('SELECT COUNT(*) c FROM tokens WHERE business_date = ?', [today]).c,
  };
}

function resetCounter() {
  counters.reset('token', 0);
  return info();
}

// ---- token ledger ----------------------------------------------------------------------
// Every token printed for a token item (roti, naan…) is recorded with its quantity and how many times it was printed,
// so the tandoor / counter can be reconciled: tokens issued, quantity per item, and duplicate prints.

function ledgerRow(r) {
  return { ...r, items: JSON.parse(r.items), duplicate: r.print_count > 1 };
}

/** New ledger token for the given items ({ productId, qty }). Not printed yet (print_count 0). */
function ledgerCreate({ items, orderType }) {
  const orders = require('./orders');
  const cfg = settings.get('token');
  assert(cfg.quickEnabled, 'Token items are switched off. Turn them on in Settings → Tokens → Token items.');
  assert(Array.isArray(items) && items.length > 0, 'No token items selected.');
  const type = orderType || 'takeaway';
  const lines = [];
  for (const it of items) {
    const p = ctx.db.get('SELECT * FROM products WHERE id = ? AND active = 1', [Number(it.productId)]);
    assert(p, 'A token item no longer exists.');
    assert(orders.isQuickToken(p, type), `"${p.name}" is not a token item here. Check Settings → Tokens → Token items.`);
    const q = Math.round((Number(it.qty) + Number.EPSILON) * 1000) / 1000;
    assert(q > 0, 'Enter how many.');
    lines.push({ productId: p.id, name: p.name, qty: q, unitPrice: p.sale_price, total: round2(q * (p.sale_price - (p.discount || 0))) });
  }
  const now = nowLocal();
  const tokenNo = counters.nextToken();
  const qty = lines.reduce((s, l) => s + l.qty, 0);
  const amount = round2(lines.reduce((s, l) => s + l.total, 0));
  const r = ctx.db.run(
    'INSERT INTO token_log (token_no, order_id, source, order_type, items, qty, amount, print_count, business_date, created_by, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
    [tokenNo, 'cart', type, JSON.stringify(lines), qty, amount, localDate(), ctx.user ? ctx.user.id : null, now]
  );
  return ledgerGet(r.lastInsertRowid);
}

function ledgerGet(id) {
  const r = ctx.db.get('SELECT * FROM token_log WHERE id = ?', [Number(id)]);
  assert(r, 'Token not found.');
  return ledgerRow(r);
}

/** Record a token that came with an instant (counter) sale. */
function ledgerFromOrder(order) {
  const tk = (order.tokens || [])[0];
  if (!tk) return null;
  const lines = (tk.items || []).map((i) => ({ name: i.name, qty: i.qty, total: i.total }));
  const r = ctx.db.run(
    'INSERT INTO token_log (token_no, order_id, source, order_type, items, qty, amount, print_count, business_date, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
    [tk.token_no, order.id, 'quick', order.order_type, JSON.stringify(lines), lines.reduce((s, l) => s + l.qty, 0), order.total, localDate(), ctx.user ? ctx.user.id : null, nowLocal()]
  );
  return ledgerGet(r.lastInsertRowid);
}

/** A ledger token was printed (first print or a duplicate). */
function ledgerPrinted({ id, orderId }) {
  if (id) ctx.db.run('UPDATE token_log SET print_count = print_count + 1, last_printed_at = ? WHERE id = ?', [nowLocal(), Number(id)]);
  else if (orderId) ctx.db.run('UPDATE token_log SET print_count = print_count + 1, last_printed_at = ? WHERE order_id = ?', [nowLocal(), Number(orderId)]);
}

function ledger({ date } = {}) {
  const d = isDateStr(date) ? date : localDate();
  const rows = ctx.db.all('SELECT * FROM token_log WHERE business_date = ? ORDER BY id DESC', [d]).map(ledgerRow);
  const byItem = new Map();
  let qty = 0;
  let amount = 0;
  let duplicates = 0;
  let unprinted = 0;
  for (const r of rows) {
    qty += r.qty;
    amount += r.amount;
    if (r.print_count > 1) duplicates += r.print_count - 1;
    if (r.print_count === 0) unprinted++;
    for (const i of r.items) {
      const k = i.name;
      const e = byItem.get(k) || { name: k, qty: 0, tokens: 0, amount: 0 };
      e.qty += i.qty;
      e.tokens += 1;
      e.amount += Number(i.total) || 0;
      byItem.set(k, e);
    }
  }
  return {
    date: d,
    rows,
    summary: { tokens: rows.length, qty, amount: round2(amount), duplicates, unprinted, byItem: [...byItem.values()].sort((a, b) => b.qty - a.qty) },
  };
}

module.exports = { list, setStatus, info, resetCounter, ledgerCreate, ledgerGet, ledgerFromOrder, ledgerPrinted, ledger };
