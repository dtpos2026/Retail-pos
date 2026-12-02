import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed, ShoppingBag, Bike, Armchair, UserRound, PauseCircle, Percent, Plus, Minus, Trash2, FilePlus2,
  CreditCard, Printer, Save, X, ScanBarcode, PlusSquare, StickyNote, ShoppingCart, PanelLeft, PanelTop, Users, Ticket,
} from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import { usePos, cartFromOrder } from '../context/PosContext';
import { calcOrder, formatMoney, formatQty, initials, round2 } from '../lib/format';
import { Button, Seg, Empty, NumberInput, Loading } from '../components/ui';
import { PromoBanner } from '../components/Banner';
import { CategoryBar, CategoryRail } from '../components/pos/CategoryNav';
import PaymentModal from '../components/pos/PaymentModal';
import { ItemModal, DiscountModal, CustomerModal, TableModal, HeldOrdersModal, CustomItemModal, VariantModal, WeightPad, PricePad, QuickTokenPad, PerHeadModal, ServiceModal } from '../components/pos/PosModals';

const TYPE_OPTIONS = [
  { value: 'dine_in', label: 'Dine-In', icon: UtensilsCrossed, key: 'enableDineIn' },
  { value: 'takeaway', label: 'Takeaway', icon: ShoppingBag, key: 'enableTakeaway' },
  { value: 'delivery', label: 'Delivery', icon: Bike, key: 'enableDelivery' },
];

export default function Pos() {
  const { settings, reloadSettings, toast, toastError, confirm, can } = useApp();
  const { cart, dispatch } = usePos();
  const nav = useNavigate();
  const loc = useLocation();
  const cur = settings.general.currency;
  const sales = settings.sales;
  const inv = settings.inventory;

  const [cats, setCats] = useState([]);
  const [products, setProducts] = useState(null);
  const [cat, setCat] = useState(null);
  const [q, setQ] = useState('');
  const [staffList, setStaffList] = useState([]);
  useEffect(() => {
    api('staff.list').then(setStaffList).catch(() => {});
  }, []);
  const waiters = staffList.filter((s) => s.role === 'waiter');
  const riders = staffList.filter((s) => s.role === 'rider');
  const [riderTyping, setRiderTyping] = useState(false);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lastSale, setLastSale] = useState(null);
  const [heldCount, setHeldCount] = useState(0);
  const searchRef = useRef(null);

  const types = TYPE_OPTIONS.filter((t) => sales[t.key]);

  const loadHeld = useCallback(() => api('orders.pending').then((r) => setHeldCount(r.length)).catch(() => {}), []);
  useEffect(() => {
    loadHeld();
  }, [loadHeld, cart.orderId]);

  const productsRef = useRef([]);
  productsRef.current = products || [];
  const cartWithMeta = (o) => {
    const c = cartFromOrder(o);
    c.items = c.items.map((i) => {
      const p = productsRef.current.find((x) => x.id === i.productId);
      return p ? { ...i, weighed: !!p.weighed, openPrice: !!p.open_price, unit: p.unit, color: p.category_color || i.color } : i;
    });
    return c;
  };
  const loadProducts = useCallback(() => api('products.list', { activeOnly: true }).then(setProducts).catch(toastError), [toastError]);

  useEffect(() => {
    api('categories.list', { activeOnly: true }).then(setCats).catch(toastError);
    loadProducts();
  }, [loadProducts, toastError]);

  // Make sure the cart's order type is still enabled.
  useEffect(() => {
    if (!cart.items.length && !cart.orderId && !types.some((t) => t.value === cart.orderType)) {
      const def = types.find((t) => t.value === sales.defaultOrderType) || types[0];
      if (def) dispatch({ type: 'set', patch: { orderType: def.value } });
    }
  }, [cart.items.length, cart.orderId, cart.orderType, types, sales.defaultOrderType, dispatch]);

  const newOrder = useCallback(
    (orderType) => {
      const t = orderType || (types.some((x) => x.value === sales.defaultOrderType) ? sales.defaultOrderType : types[0]?.value);
      dispatch({ type: 'reset', orderType: t, deliveryCharges: t === 'delivery' ? sales.defaultDeliveryCharges : 0 });
      setRiderTyping(false);
      setTimeout(() => searchRef.current?.focus(), 0);
    },
    [dispatch, sales, types]
  );

  const openOrder = useCallback(
    async (orderId) => {
      try {
        const o = await api('orders.get', { id: orderId });
        if (o.status !== 'pending') {
          toast(`${o.order_no} is already ${o.status}.`, 'warn');
          return;
        }
        dispatch({ type: 'load', cart: cartWithMeta(o) });
        setModal(null);
      } catch (e) {
        toastError(e);
      }
    },
    [dispatch, toast, toastError]
  );

  // Navigation from Tables / Orders screens.
  useEffect(() => {
    const st = loc.state;
    if (!st) return;
    nav('.', { replace: true, state: null });
    (async () => {
      if (cart.items.length && !cart.orderId && !(await confirm({ title: 'Replace current cart?', message: 'The current cart has items that are not saved.', confirmText: 'Discard cart', danger: true }))) return;
      if (st.orderId) openOrder(st.orderId);
      else if (st.table) {
        dispatch({ type: 'reset', orderType: 'dine_in' });
        dispatch({ type: 'set', patch: { table: st.table } });
      }
    })();
  }, [loc.state]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- totals -------------------------------------------------------------
  const dineExtras = cart.orderType === 'dine_in';
  const itemsNet = useMemo(() => round2(cart.items.reduce((s, i) => s + i.qty * (i.unitPrice - Math.min(i.unitPrice, i.unitDiscount || 0)), 0)), [cart.items]);
  const orderDiscount = cart.discountMode === 'percent' ? round2((itemsNet * (Number(cart.discountValue) || 0)) / 100) : cart.orderDiscount;
  const totals = useMemo(
    () =>
      calcOrder({
        items: cart.items,
        orderDiscount,
        deliveryCharges: cart.orderType === 'delivery' ? cart.deliveryCharges : 0,
        covers: dineExtras && sales.perHeadEnabled ? cart.covers : 0,
        coverRate: cart.coverRate,
        serviceMode: cart.serviceMode,
        serviceValue: dineExtras && sales.serviceEnabled ? cart.serviceValue : 0,
        taxEnabled: sales.taxEnabled,
        taxRate: sales.taxRate,
        roundTotal: sales.roundTotal,
      }),
    [cart.items, orderDiscount, cart.orderType, cart.deliveryCharges, cart.covers, cart.coverRate, cart.serviceMode, cart.serviceValue, dineExtras, sales]
  );

  // ---- products ---------------------------------------------------------------
  const filtered = useMemo(() => {
    if (!products) return [];
    const s = q.trim().toLowerCase();
    return products.filter((p) => (!cat || p.category_id === cat) && (!s || p.name.toLowerCase().includes(s) || (p.sku || '').toLowerCase().includes(s) || p.barcode === q.trim()));
  }, [products, cat, q]);

  const qtyInCart = useMemo(() => {
    const m = {};
    for (const i of cart.items) if (i.productId) m[i.productId] = (m[i.productId] || 0) + i.qty;
    return m;
  }, [cart.items]);

  const addProduct = useCallback(
    (p, opts = {}) => {
      const qty = opts.qty || 1;
      if (inv.enabled && !inv.allowNegative && p.track_stock && (qtyInCart[p.id] || 0) + qty > p.stock_qty) {
        toast(`Only ${formatQty(p.stock_qty)} ${p.unit} of "${p.name}" in stock.`, 'warn');
        return;
      }
      setLastSale(null);
      dispatch({ type: 'add', product: p, variant: opts.variant || null, qty, price: opts.price });
    },
    [dispatch, inv, qtyInCart, toast]
  );

  /** Tap on a product: sizes first (Small / Medium / Large), the weight pad for kg items, the rate pad for "khula sauda" items, else add. */
  const tok = settings.token;
  const isTokenItem = useCallback(
    (p) => !!tok.quickEnabled && !p.is_deal && !p.weighed && !p.open_price && !(p.variants && p.variants.length) && (tok.quickOrderTypes || []).includes(cart.orderType) && ((tok.quickProductIds || []).includes(p.id) || (!!p.category_id && (tok.quickCategoryIds || []).includes(p.category_id))),
    [tok, cart.orderType]
  );
  const [tokenBusy, setTokenBusy] = useState(false);
  // Token items in the cart (roti, naan…): "Print Token" prints + records them; quantities already sent are remembered
  const [tokenSent, setTokenSent] = useState({});
  const [lastTokenId, setLastTokenId] = useState(null);
  const cartTokenLines = useMemo(() => {
    const byId = new Map((products || []).map((p) => [p.id, p]));
    const m = new Map();
    for (const i of cart.items) {
      const p = byId.get(i.productId);
      if (!p || i.variantId || !isTokenItem(p)) continue;
      const e = m.get(i.productId) || { productId: i.productId, name: i.name, qty: 0 };
      e.qty += Number(i.qty) || 0;
      m.set(i.productId, e);
    }
    return [...m.values()];
  }, [cart.items, products, isTokenItem]);
  useEffect(() => {
    if (!cart.items.length) { setTokenSent({}); setLastTokenId(null); }
  }, [cart.items.length]);
  const printTokenFromCart = async () => {
    const fresh = cartTokenLines.map((l) => ({ ...l, qty: l.qty - (tokenSent[l.productId] || 0) })).filter((l) => l.qty > 0.0005);
    setTokenBusy(true);
    try {
      if (!fresh.length) {
        if (!lastTokenId) return toast('No token items in the cart.', 'warn');
        if (!(await confirm({ title: 'Token already printed', message: 'These items already have a token. Print a DUPLICATE (it is marked on the slip and counted in the token ledger)?', confirmText: 'Print duplicate' }))) return;
        await api('tokens.ledgerReprint', { id: lastTokenId });
        return toast('Duplicate token printed');
      }
      const r = await api('tokens.ledgerPrint', { items: fresh.map((l) => ({ productId: l.productId, qty: l.qty })), orderType: cart.orderType });
      setLastTokenId(r.row.id);
      setTokenSent((m) => { const n = { ...m }; fresh.forEach((l) => { n[l.productId] = (n[l.productId] || 0) + l.qty; }); return n; });
      toast(`Token #${r.row.token_no} — ${fresh.map((l) => `${formatQty(l.qty)}× ${l.name}`).join(', ')}`);
      if (r.error) toast(`${r.error}`, 'error', 7000);
    } catch (e) {
      toastError(e);
    } finally {
      setTokenBusy(false);
    }
  };
  const sellTokenItem = async (p, qty) => {
    setTokenBusy(true);
    try {
      const r = await api('orders.quickToken', { productId: p.id, qty, orderType: cart.orderType });
      setModal(null);
      toast(`Token #${r.order.token_no} — ${qty} × ${p.name} = ${formatMoney(r.order.total, cur)}`);
      if (r.error) toast(r.error, 'error', 7000);
      if (inv.enabled) loadProducts();
    } catch (e) {
      toastError(e);
    } finally {
      setTokenBusy(false);
    }
  };

  const pick = useCallback(
    (p) => {
      if (isTokenItem(p) && tok.quickMode === 'instant') setModal({ token: p });
      else if (p.variants && p.variants.length) setModal({ variant: p });
      else if (p.weighed) setModal({ weigh: { product: p, variant: null } });
      else if (p.open_price) setModal({ price: p });
      else addProduct(p);
    },
    [addProduct, isTokenItem, tok.quickMode]
  );

  const onSearchKey = async (e) => {
    if (e.key === 'Escape') setQ('');
    if (e.key !== 'Enter') return;
    const code = q.trim();
    if (!code) return;
    // Barcode scanners type the code and press Enter.
    try {
      const p = await api('products.findByCode', { code });
      if (p) {
        pick(p); // same rules as a tap: token item, sizes, weight pad, open rate
        setQ('');
        return;
      }
    } catch {
      /* fall through */
    }
    if (filtered.length === 1) {
      pick(filtered[0]);
      setQ('');
    } else if (!filtered.length) toast(`No product found for "${code}"`, 'warn');
  };

  // ---- actions ---------------------------------------------------------------------
  const payload = (action, extra = {}) => ({
    id: cart.orderId,
    orderType: cart.orderType,
    tableId: cart.table?.id,
    waiterId: cart.orderType === 'dine_in' ? cart.waiterId || undefined : undefined,
    riderId: cart.orderType === 'delivery' ? cart.riderId || undefined : undefined,
    riderName: cart.orderType === 'delivery' && !cart.riderId ? cart.riderName || undefined : undefined,
    customer: cart.customer,
    items: cart.items.map((i) => ({ productId: i.productId, variantId: i.variantId || undefined, name: i.name, qty: i.qty, unitPrice: i.unitPrice, unitDiscount: i.unitDiscount, notes: i.notes })),
    orderDiscount,
    deliveryCharges: cart.deliveryCharges,
    covers: cart.orderType === 'dine_in' ? cart.covers : undefined,
    coverRate: cart.orderType === 'dine_in' ? cart.coverRate : undefined,
    serviceMode: cart.serviceMode,
    serviceValue: cart.orderType === 'dine_in' ? cart.serviceValue : undefined,
    notes: cart.notes,
    action,
    ...extra,
  });

  const validate = () => {
    if (!cart.items.length) return toast('Cart is empty. Add items first.', 'warn'), false;
    if (cart.orderType === 'dine_in' && !cart.table) return setModal('table'), false;
    if (cart.orderType === 'delivery' && (!cart.customer.name || !cart.customer.mobile || !cart.customer.address)) return setModal('customer'), false;
    if (cart.orderType === 'delivery' && sales.requireRider && !cart.riderId && !String(cart.riderName || '').trim()) return toast('Select the rider for this delivery (or type the rider\'s name).', 'warn'), false;
    return true;
  };

  const hold = async (printBill = false) => {
    if (!validate() || busy) return;
    setBusy(true);
    try {
      const isNew = !cart.orderId;
      const o = await api('orders.save', payload('hold'));
      // Auto KOT: a new order goes to the kitchen at once (a running order that is only being edited is not re-sent)
      if (isNew && settings.token.autoKot) api('print.kot', { orderId: o.id }).then(() => toast('Kitchen ticket printed')).catch(toastError);
      if (printBill) {
        api('print.receipt', { orderId: o.id }).then(() => toast('Bill sent to printer')).catch(toastError);
        dispatch({ type: 'load', cart: cartWithMeta(o) });
      } else {
        toast(cart.orderType === 'dine_in' ? `Order saved to ${o.table_name}` : `Order ${o.order_no} held`);
        newOrder(cart.orderType);
        loadHeld();
      }
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const openPayment = () => {
    if (validate()) setModal('pay');
  };

  const complete = async ({ method, tendered, tokenMode, printReceipt, bankAccountId }) => {
    setBusy(true);
    try {
      const wasSaved = !!cart.orderId; // already sent to the kitchen when it was first saved (Auto KOT)
      const o = await api('orders.save', payload('pay', { payment: { method, tendered, bankAccountId }, tokenMode }));
      setModal(null);
      setLastSale(o);
      newOrder(cart.orderType);
      if (inv.enabled) loadProducts();
      toast(`${o.order_no} completed${o.change_amount > 0 ? ` — Change ${formatMoney(o.change_amount, cur)}` : ''}${o.token_no ? ` — Token #${o.token_no}` : ''}`);
      api('print.afterSale', { orderId: o.id, receipt: printReceipt, kot: wasSaved ? false : undefined })
        .then((r) => r.errors.length && toast(`${r.errors.join('\n')}\nYou can reprint from Orders.`, 'error', 7000))
        .catch(toastError);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const cancelHeld = async () => {
    const reason = await confirm({ title: `Cancel ${cart.orderNo}?`, message: 'The order will be marked as cancelled and the table will be freed.', confirmText: 'Cancel order', danger: true, input: 'Reason (optional)' });
    if (reason === false) return;
    try {
      await api('orders.cancel', { id: cart.orderId, reason });
      toast(`${cart.orderNo} cancelled`);
      newOrder();
    } catch (e) {
      toastError(e);
    }
  };

  const clearCart = async () => {
    if (!cart.items.length && !cart.orderId) return;
    if (cart.orderId) return newOrder();
    if (await confirm({ title: 'Clear cart?', message: 'All items will be removed.', confirmText: 'Clear', danger: true })) newOrder(cart.orderType);
  };

  const setType = (t) => {
    const patch = { orderType: t };
    if (t !== 'dine_in') patch.table = null;
    if (t === 'delivery' && !cart.deliveryCharges) patch.deliveryCharges = sales.defaultDeliveryCharges;
    dispatch({ type: 'set', patch });
    if (t === 'dine_in' && !cart.table) setModal('table');
    if (t === 'delivery' && !cart.customer.mobile) setModal('customer');
  };

  // ---- keyboard shortcuts ------------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      if (modal) return;
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && document.activeElement !== searchRef.current;
      const k = e.key;
      const map = {
        F2: () => searchRef.current?.focus(),
        F3: () => newOrder(),
        F4: () => setModal('customer'),
        F6: () => can('discount') && setModal('discount'),
        F7: () => setModal('held'),
        F8: () => hold(false),
        F9: () => openPayment(),
        F10: () => cart.orderType === 'dine_in' && hold(true),
      };
      if (map[k]) {
        e.preventDefault();
        map[k]();
        return;
      }
      if (e.ctrlKey && k === 'Enter') {
        e.preventDefault();
        openPayment();
        return;
      }
      if (inInput || !cart.selected) return;
      if (k === 'Delete') dispatch({ type: 'remove', key: cart.selected });
      else if ((k === '+' || k === '=') && document.activeElement !== searchRef.current) dispatch({ type: 'inc', key: cart.selected, by: 1 });
      else if (k === '-' && document.activeElement !== searchRef.current) dispatch({ type: 'inc', key: cart.selected, by: -1 });
      else if (k === 'ArrowUp' || k === 'ArrowDown') {
        const idx = cart.items.findIndex((i) => i.key === cart.selected);
        const next = cart.items[idx + (k === 'ArrowUp' ? -1 : 1)];
        if (next) {
          e.preventDefault();
          dispatch({ type: 'select', key: next.key });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const selectedItem = cart.items.find((i) => i.key === modal?.item);
  const gridSize = settings.general.posGridSize || 'medium';
  const catLeft = settings.general.categoryLayout === 'left';
  const toggleCatLayout = async () => {
    try {
      await api('settings.set', { section: 'general', values: { ...settings.general, categoryLayout: catLeft ? 'top' : 'left' } });
      await reloadSettings();
    } catch (e) {
      toastError(e);
    }
  };

  return (
    <div className={`pos ${settings.general.showImagesOnPos ? '' : 'no-images'}`}>
      {/* ------------------------------------------------------------ products */}
      <div className="pos-left">
        <div className="pos-toolbar">
          <div className="input-icon pos-search">
            <ScanBarcode size={19} />
            <input ref={searchRef} className="input" placeholder="Search product or scan barcode…  (F2)" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onSearchKey} />
          </div>
          <Button icon={PlusSquare} onClick={() => setModal('custom')} title="Sell an item that is not in the list">Open Item</Button>
          {can('settings') && <Button icon={catLeft ? PanelTop : PanelLeft} onClick={toggleCatLayout} title={catLeft ? 'Show categories on top' : 'Show categories on the left'} aria-label="Switch category layout" />}
        </div>
        <PromoBanner />
        <div className={`pos-body ${catLeft ? 'with-rail' : ''}`}>
          {catLeft && <CategoryRail cats={cats} cat={cat} setCat={setCat} />}
          <div className="pos-main">
            {!catLeft && <CategoryBar cats={cats} cat={cat} setCat={setCat} />}
        {!products ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty
            icon={ShoppingCart}
            title={products.length ? 'No matching products' : 'No products yet'}
            text={products.length ? 'Try another search or category.' : 'Add your products to start billing.'}
            action={!products.length && can('products') && <Button variant="primary" onClick={() => nav('/products')}>Add Products</Button>}
          />
        ) : (
          <div className={`products ${gridSize}`}>
            {filtered.map((p) => {
              const tracked = inv.enabled && p.track_stock;
              const out = tracked && p.stock_qty <= 0;
              const low = tracked && !out && p.stock_qty <= p.low_stock;
              const blocked = out && !inv.allowNegative;
              return (
                <button key={p.id} className={`pcard ${blocked ? 'disabled' : ''}`} style={{ '--cat': p.category_color || '#6366f1' }} onClick={() => !blocked && pick(p)}>
                  <div className="img">
                    {p.image_url ? (
                      <img src={p.image_url} alt="" loading="lazy" draggable={false} />
                    ) : (
                      <div className="initials" style={{ background: `linear-gradient(135deg, ${p.category_color || '#6366f1'}, ${p.category_color || '#6366f1'}bb)` }}>{initials(p.name)}</div>
                    )}
                  </div>
                  {p.is_deal && <span className="deal-badge">DEAL</span>}
                  {!p.is_deal && p.variants && p.variants.length > 0 && <span className="var-badge">{p.variants.length} sizes</span>}
                  {!p.is_deal && !(p.variants && p.variants.length) && p.open_price && <span className="var-badge">Open rate</span>}
                  {isTokenItem(p) && <span className="var-badge token-badge">Token</span>}
                  {qtyInCart[p.id] > 0 && <span className="qty-badge">{formatQty(qtyInCart[p.id])}</span>}
                  {tracked && <span className={`stock ${out ? 'out' : low ? 'low' : ''}`}>{out ? 'Out' : formatQty(p.stock_qty)}</span>}
                  <div className="body">
                    <div className="name"><bdi>{p.name}</bdi></div>
                    {p.is_deal && p.deal_text && <div className="small faint" style={{ fontSize: 11, lineHeight: 1.2 }}>{p.deal_text}</div>}
                    <div className="price">
                      {p.discount > 0 && <s className="faint small" style={{ fontWeight: 500, marginRight: 5 }}>{formatMoney(p.sale_price, '')}</s>}
                      {p.variants && p.variants.length ? <span>from {formatMoney(Math.min(...p.variants.map((v) => v.price)), cur)}</span> : formatMoney(p.sale_price - (p.discount || 0), cur)}{p.weighed && !p.variants?.length ? <small className="muted"> /{p.unit}</small> : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ cart */}
      <div className="cart">
        <div className="cart-head">
          <div className="row">
            <Seg value={cart.orderType} onChange={setType} options={types.map((t) => ({ value: t.value, label: t.label, icon: t.icon }))} />
            <div className="grow" />
            <Button variant="ghost" size="sm" icon={FilePlus2} onClick={() => newOrder()} title="New order (F3)" />
          </div>
          {cart.orderType === 'dine_in' && waiters.length > 0 && (
            <div className="row" style={{ gap: 8 }}>
              <span className="small muted" style={{ minWidth: 52 }}>Waiter</span>
              <select className="select" style={{ height: 34, flex: 1 }} value={cart.waiterId} onChange={(e) => dispatch({ type: 'set', patch: { waiterId: e.target.value ? Number(e.target.value) : '' } })}>
                <option value="">— select waiter —</option>
                {waiters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
          {cart.orderType === 'delivery' && (riders.length > 0 || sales.requireRider || cart.riderName) && (
            <div className="row rider-row" style={{ gap: 8 }}>
              <span className="small muted" style={{ minWidth: 52 }}>Rider{sales.requireRider ? ' *' : ''}</span>
              {riderTyping || (cart.riderName && !cart.riderId) ? (
                <>
                  <input className="input" style={{ height: 34, flex: 1 }} autoFocus={riderTyping} placeholder="Type the rider's name" value={cart.riderName} onChange={(e) => dispatch({ type: 'set', patch: { riderName: e.target.value, riderId: '' } })} />
                  {riders.length > 0 && <Button size="sm" variant="ghost" onClick={() => { setRiderTyping(false); dispatch({ type: 'set', patch: { riderName: '' } }); }}>List</Button>}
                </>
              ) : (
                <select className="select" style={{ height: 34, flex: 1 }} value={cart.riderId} onChange={(e) => {
                  if (e.target.value === '__type') { setRiderTyping(true); dispatch({ type: 'set', patch: { riderId: '' } }); return; }
                  dispatch({ type: 'set', patch: { riderId: e.target.value ? Number(e.target.value) : '', riderName: '' } });
                }}>
                  <option value="">— select rider —</option>
                  {riders.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  <option value="__type">✎ Type a name…</option>
                </select>
              )}
            </div>
          )}
          <div className="row">
            {cart.orderType === 'dine_in' && (
              <Button size="sm" variant={cart.table ? 'soft' : undefined} icon={Armchair} onClick={() => setModal('table')}>
                <bdi>{cart.table ? cart.table.name : 'Select table'}</bdi>
              </Button>
            )}
            <Button size="sm" variant={cart.customer.name ? 'soft' : undefined} icon={UserRound} onClick={() => setModal('customer')} title="Customer (F4)" className="grow" style={{ justifyContent: 'flex-start', overflow: 'hidden' }}>
              <span className="ellipsis"><bdi>{cart.customer.name || cart.customer.mobile || (cart.orderType === 'delivery' ? 'Add delivery customer' : 'Walk-in customer')}</bdi></span>
            </Button>
            <Button size="sm" icon={PauseCircle} onClick={() => setModal('held')} title="Held & running orders (F7) — full list in the sidebar: Hold / Running">
              Held{heldCount > 0 && <span className="badge amber" style={{ padding: '0 7px' }}>{heldCount}</span>}
            </Button>
          </div>
          {cart.orderNo && (
            <div className="row small">
              <span className="badge amber">Editing {cart.orderNo}</span>
              <div className="grow" />
              <Button size="sm" variant="danger-ghost" icon={X} onClick={cancelHeld}>Cancel order</Button>
            </div>
          )}
          {cart.orderType === 'delivery' && cart.customer.address && <div className="small muted ellipsis">📍 <bdi>{cart.customer.address}</bdi></div>}
        </div>

        <div className="cart-items">
          {cart.items.length === 0 ? (
            lastSale ? (
              <div className="sale-success">
                <div className="confetti">
                  {Array.from({ length: 16 }, (_, i) => (
                    <i key={i} style={{ background: ['#16a34a', 'var(--primary)', '#f59e0b', '#ef4444', '#0ea5e9'][i % 5], '--x': `${Math.cos((i / 16) * 6.283) * (90 + (i % 3) * 30)}px`, '--y': `${Math.sin((i / 16) * 6.283) * (70 + (i % 4) * 22)}px`, '--rot': `${i * 47}deg`, animationDelay: `${(i % 4) * 30}ms` }} />
                  ))}
                </div>
                <div className="badge-ok">
                  <svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="40" /><path d="M24 43l13 13 24-27" /></svg>
                </div>
                <h4>{lastSale.order_no} completed</h4>
                <div className="muted">Total {formatMoney(lastSale.total, cur)} · Received {formatMoney(lastSale.paid + lastSale.change_amount, cur)}</div>
                {lastSale.change_amount > 0 && <div className="change">Change {formatMoney(lastSale.change_amount, cur)}</div>}
                {lastSale.token_no && <div className="badge indigo" style={{ fontSize: 16, padding: '5px 14px' }}>Token #{lastSale.token_no}</div>}
                <div className="row wrap" style={{ marginTop: 10, justifyContent: 'center' }}>
                  <Button size="sm" icon={Printer} onClick={() => api('print.receipt', { orderId: lastSale.id, reprint: true }).then(() => toast('Receipt sent to printer')).catch(toastError)}>Print receipt</Button>
                  {lastSale.token_no && <Button size="sm" onClick={() => api('print.tokens', { orderId: lastSale.id }).then(() => toast('Token sent to printer')).catch(toastError)}>Print token</Button>}
                  <Button size="sm" onClick={() => api('print.savePng', { kind: 'receipt', orderId: lastSale.id }).then((r) => !r.canceled && toast('Saved as PNG')).catch(toastError)}>Save PNG</Button>
                </div>
                <div className="faint small" style={{ marginTop: 8 }}>Ready for the next customer</div>
              </div>
            ) : (
              <Empty icon={ShoppingCart} title="Cart is empty" text="Click a product or scan a barcode to add it." />
            )
          ) : (
            cart.items.map((i) => {
              const line = round2(i.qty * (i.unitPrice - Math.min(i.unitPrice, i.unitDiscount || 0)));
              return (
                <div key={i.key} className={`citem ${cart.selected === i.key ? 'sel' : ''}`} onClick={() => dispatch({ type: 'select', key: i.key })} onDoubleClick={() => setModal({ item: i.key })}>
                  <div className="grow">
                    <div className="nm"><bdi>{i.name}</bdi></div>
                    <div className="sub">
                      {formatMoney(i.unitPrice, cur)}{i.weighed ? ` / ${i.unit}` : ''}
                      {i.unitDiscount > 0 && <span style={{ color: 'var(--success)' }}> · −{formatMoney(i.unitDiscount, '')} each</span>}
                      {i.notes && <span> · <StickyNote size={11} /> <bdi>{i.notes}</bdi></span>}
                    </div>
                  </div>
                  <div className="stepper" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => dispatch({ type: 'inc', key: i.key, by: i.weighed ? -0.5 : -1 })}><Minus size={14} /></button>
                    <span onClick={() => setModal(i.weighed ? { weighEdit: i.key } : { item: i.key })} style={{ cursor: 'pointer' }}>{formatQty(i.qty)}{i.weighed ? <small> {i.unit}</small> : null}</span>
                    <button onClick={() => dispatch({ type: 'inc', key: i.key, by: i.weighed ? 0.5 : 1 })}><Plus size={14} /></button>
                  </div>
                  <div className="tot">{formatMoney(line, '')}</div>
                  <Button variant="ghost" size="sm" icon={Trash2} onClick={(e) => { e.stopPropagation(); dispatch({ type: 'remove', key: i.key }); }} title="Remove (Del)" />
                </div>
              );
            })
          )}
        </div>

        <div className="cart-foot">
          <div className="tline"><span>Subtotal ({cart.items.length} items)</span><span>{formatMoney(totals.subtotal, cur)}</span></div>
          {totals.totalDiscount > 0 && (
            <div className="tline" style={{ color: 'var(--success)' }}>
              <span>Discount{cart.discountMode === 'percent' && cart.discountValue ? ` (${cart.discountValue}%)` : ''}</span>
              <span>− {formatMoney(totals.totalDiscount, cur)}</span>
            </div>
          )}
          {totals.tax > 0 && <div className="tline"><span>{sales.taxLabel} ({sales.taxRate}%)</span><span>{formatMoney(totals.tax, cur)}</span></div>}
          {totals.coverCharge > 0 && (
            <div className="tline"><span>{sales.perHeadLabel || 'Per head'} ({cart.covers} × {cart.coverRate})</span><span>{formatMoney(totals.coverCharge, cur)}</span></div>
          )}
          {totals.serviceCharge > 0 && (
            <div className="tline"><span>{sales.serviceLabel || 'Service charge'}{cart.serviceMode === 'percent' ? ` (${cart.serviceValue}%)` : ''}</span><span>{formatMoney(totals.serviceCharge, cur)}</span></div>
          )}
          {cart.orderType === 'delivery' && (
            <div className="tline" style={{ alignItems: 'center' }}>
              <span>Delivery charges</span>
              <NumberInput style={{ width: 100, height: 30, textAlign: 'right' }} value={cart.deliveryCharges} onChange={(v) => dispatch({ type: 'set', patch: { deliveryCharges: Number(v) || 0 } })} />
            </div>
          )}
          {totals.roundOff !== 0 && <div className="tline small"><span>Round off</span><span>{totals.roundOff > 0 ? '+' : ''}{totals.roundOff}</span></div>}
          <div className="tline total"><span>Total</span><span>{formatMoney(totals.total, cur)}</span></div>
          <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
            {can('discount') && <Button size="sm" icon={Percent} onClick={() => setModal('discount')} disabled={!cart.items.length}>Discount <kbd>F6</kbd></Button>}
            {dineExtras && sales.perHeadEnabled && (
              <Button size="sm" variant={cart.covers > 0 ? 'soft' : undefined} icon={Users} onClick={() => setModal('perhead')} title="Charge per person (cover)">{cart.covers > 0 ? `${sales.perHeadLabel || 'Per head'} ✓` : sales.perHeadLabel || 'Per head'}</Button>
            )}
            {dineExtras && sales.serviceEnabled && (
              <Button size="sm" variant={cart.serviceValue > 0 ? 'soft' : undefined} icon={Percent} onClick={() => setModal('service')} disabled={!cart.items.length} title="Add a service charge">{cart.serviceValue > 0 ? 'Service ✓' : 'Service'}</Button>
            )}
            <Button size="sm" icon={StickyNote} onClick={async () => {
              const n = await confirm({ title: 'Order note', input: 'e.g. Pack separately', confirmText: 'Save' });
              if (n !== false) dispatch({ type: 'set', patch: { notes: n } });
            }}>{cart.notes ? 'Note ✓' : 'Note'}</Button>
            <div className="grow" />
            <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={clearCart} disabled={!cart.items.length && !cart.orderId}>Clear</Button>
          </div>
          {cartTokenLines.length > 0 && (
            <Button size="lg" icon={Ticket} className="grow" style={{ width: '100%', marginBottom: 8 }} loading={tokenBusy} onClick={printTokenFromCart} title="Print the token for the token items in the cart and record it on the Tokens page">
              Print Token ({cartTokenLines.map((l) => `${formatQty(l.qty)}× ${l.name}`).join(', ')})
            </Button>
          )}
          <div className="pay-actions">
            {cart.orderType === 'dine_in' ? (
              <Button size="lg" icon={Printer} onClick={() => hold(true)} disabled={busy || !cart.items.length} title="Save and print bill (F10)">Bill</Button>
            ) : (
              <span />
            )}
            <Button size="lg" icon={Save} onClick={() => hold(false)} disabled={busy || !cart.items.length} title="Save / hold order (F8)">{cart.orderType === 'dine_in' ? 'Save' : 'Hold'}</Button>
            <Button size="lg" variant="primary" icon={CreditCard} onClick={openPayment} disabled={busy || !cart.items.length} title="Payment (F9)">
              Pay <kbd>F9</kbd>
            </Button>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ modals */}
      {modal === 'pay' && (
        <PaymentModal total={totals.total} orderType={cart.orderType} customerName={cart.customer.name} busy={busy} onClose={() => setModal(null)} onComplete={complete} />
      )}
      {selectedItem && (
        <ItemModal
          item={selectedItem}
          canDiscount={can('discount')}
          onClose={() => setModal(null)}
          onRemove={() => { dispatch({ type: 'remove', key: selectedItem.key }); setModal(null); }}
          onSave={(patch) => { dispatch({ type: 'update', key: selectedItem.key, patch }); setModal(null); }}
        />
      )}
      {modal === 'perhead' && (
        <PerHeadModal covers={cart.covers} rate={cart.coverRate || sales.perHeadRate} defaultRate={sales.perHeadRate} label={sales.perHeadLabel || 'Per head'} onClose={() => setModal(null)} onSave={(patch) => { dispatch({ type: 'set', patch }); setModal(null); }} />
      )}
      {modal === 'service' && (
        <ServiceModal mode={cart.serviceValue > 0 ? cart.serviceMode : sales.serviceMode} value={cart.serviceValue || sales.serviceValue} base={itemsNet - orderDiscount} label={sales.serviceLabel || 'Service charge'} onClose={() => setModal(null)} onSave={(patch) => { dispatch({ type: 'set', patch }); setModal(null); }} />
      )}
      {modal === 'discount' && (
        <DiscountModal cart={cart} subtotal={itemsNet} onClose={() => setModal(null)} onSave={(patch) => { dispatch({ type: 'set', patch }); setModal(null); }} />
      )}
      {modal === 'customer' && (
        <CustomerModal customer={cart.customer} required={cart.orderType === 'delivery'} onClose={() => setModal(null)} onSave={(c) => { dispatch({ type: 'set', patch: { customer: c } }); setModal(null); }} />
      )}
      {modal === 'table' && (
        <TableModal current={cart.table} onClose={() => setModal(null)} onPick={(t) => {
          if (t.status === 'occupied' && t.current_order_id && t.current_order_id !== cart.orderId) return openOrder(t.current_order_id);
          dispatch({ type: 'set', patch: { table: { id: t.id, name: t.name }, orderType: 'dine_in' } });
          setModal(null);
        }} />
      )}
      {modal === 'held' && <HeldOrdersModal onClose={() => setModal(null)} onOpen={openOrder} />}
      {modal?.variant && (
        <VariantModal
          product={modal.variant}
          onClose={() => setModal(null)}
          onPick={(v) => {
            const p = modal.variant;
            if (p.weighed) setModal({ weigh: { product: p, variant: v } });
            else {
              addProduct(p, { variant: v });
              setModal(null);
            }
          }}
        />
      )}
      {modal?.weigh && (
        <WeightPad
          product={modal.weigh.product}
          variant={modal.weigh.variant}
          unitPrice={modal.weigh.variant ? modal.weigh.variant.price : modal.weigh.product.sale_price - (modal.weigh.product.discount || 0)}
          onClose={() => setModal(null)}
          onSave={(qty) => {
            addProduct(modal.weigh.product, { variant: modal.weigh.variant, qty });
            setModal(null);
          }}
        />
      )}
      {modal?.weighEdit && (() => {
        const it = cart.items.find((x) => x.key === modal.weighEdit);
        if (!it) return null;
        return (
          <WeightPad
            product={{ name: it.name, unit: it.unit }}
            unitPrice={it.unitPrice - Math.min(it.unitPrice, it.unitDiscount || 0)}
            title={it.name}
            initial={it.qty}
            onClose={() => setModal(null)}
            onSave={(qty) => {
              dispatch({ type: 'qty', key: it.key, qty });
              setModal(null);
            }}
          />
        );
      })()}
      {modal?.token && (
        <QuickTokenPad
          product={modal.token}
          busy={tokenBusy}
          onClose={() => setModal(null)}
          onSell={(qty) => sellTokenItem(modal.token, qty)}
          onAddToBill={(qty) => {
            addProduct(modal.token, { qty });
            setModal(null);
          }}
        />
      )}
      {modal?.price && (
        <PricePad
          product={modal.price}
          onClose={() => setModal(null)}
          onSave={(amount) => {
            addProduct(modal.price, { price: amount });
            setModal(null);
          }}
        />
      )}
      {modal === 'custom' && (
        <CustomItemModal onClose={() => setModal(null)} onAdd={(it) => { dispatch({ type: 'addCustom', ...it }); setModal(null); }} />
      )}
    </div>
  );
}
