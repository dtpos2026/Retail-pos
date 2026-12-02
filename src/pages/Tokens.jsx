import { useEffect, useState } from 'react';
import { Ticket, ChefHat, BellRing, CheckCheck, Printer, RefreshCw, Undo2 } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import { formatTime, formatQty, orderTypeLabel, today } from '../lib/format';
import { PageHead, Button, Loading, Empty, Input, Money, Seg, Badge } from '../components/ui';

const COLS = [
  { key: 'preparing', label: 'Preparing', icon: ChefHat, color: 'var(--warning)', next: 'ready', nextLabel: 'Mark ready' },
  { key: 'ready', label: 'Ready — call customer', icon: BellRing, color: 'var(--success)', next: 'served', nextLabel: 'Collected', prev: 'preparing' },
  { key: 'served', label: 'Collected / Served', icon: CheckCheck, color: 'var(--info)', prev: 'ready' },
];

export default function Tokens() {
  const { settings, toast, toastError, can, confirm } = useApp();
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState(null);
  const [info, setInfo] = useState(null);
  const tokenOn = settings.token.enabled;
  const [view, setView] = useState(tokenOn ? 'board' : 'ledger');
  const [led, setLed] = useState(null);
  const loadLedger = () => api('tokens.ledger', { date }).then(setLed).catch(toastError);

  const load = () => {
    loadLedger();
    if (!tokenOn) return;
    api('tokens.list', { date }).then(setRows).catch(toastError);
    api('tokens.info').then(setInfo).catch(() => {});
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = async (t, status) => {
    try {
      await api('tokens.setStatus', { id: t.id, status });
      load();
    } catch (e) {
      toastError(e);
    }
  };

  const reprint = (t) => api('print.tokens', { orderId: t.order_id }).then(() => toast(`Token #${t.token_no} sent to printer`)).catch(toastError);

  const resetCounter = async () => {
    if (!(await confirm({ title: 'Reset token counter?', message: 'The next token will start again from 1.', confirmText: 'Reset', danger: true }))) return;
    try {
      setInfo(await api('tokens.resetCounter'));
      toast('Token counter reset');
    } catch (e) {
      toastError(e);
    }
  };

  const reprintLedger = async (r) => {
    if (r.print_count >= 1 && !(await confirm({ title: `Print token #${r.token_no} again?`, message: 'It is marked DUPLICATE on the slip and counted in the ledger.', confirmText: 'Print duplicate' }))) return;
    try {
      await api('tokens.ledgerReprint', { id: r.id });
      toast(`Token #${r.token_no} sent to printer`);
      loadLedger();
    } catch (e) {
      toastError(e);
    }
  };

  const ledgerView = !led ? (
    <Loading />
  ) : (
    <div className="col" style={{ gap: 16 }}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
        <div className="card card-pad"><div className="muted small">Tokens issued</div><div className="b" style={{ fontSize: 26 }}>{led.summary.tokens}</div></div>
        <div className="card card-pad"><div className="muted small">Total quantity</div><div className="b" style={{ fontSize: 26 }}>{formatQty(led.summary.qty)}</div></div>
        <div className="card card-pad"><div className="muted small">Amount</div><div className="b" style={{ fontSize: 26 }}><Money value={led.summary.amount} /></div></div>
        <div className="card card-pad"><div className="muted small">Duplicate prints</div><div className="b" style={{ fontSize: 26, color: led.summary.duplicates ? 'var(--danger)' : undefined }}>{led.summary.duplicates}</div>{led.summary.unprinted > 0 && <div className="small" style={{ color: 'var(--danger)' }}>{led.summary.unprinted} not printed</div>}</div>
      </div>
      {led.summary.byItem.length > 0 && (
        <div className="card card-pad">
          <div className="b" style={{ marginBottom: 6 }}>Quantity per item</div>
          <table className="table"><thead><tr><th>Item</th><th className="r">Tokens</th><th className="r">Quantity</th><th className="r">Amount</th></tr></thead>
            <tbody>{led.summary.byItem.map((i) => <tr key={i.name}><td><bdi>{i.name}</bdi></td><td className="r">{i.tokens}</td><td className="r b">{formatQty(i.qty)}</td><td className="r"><Money value={i.amount} /></td></tr>)}</tbody></table>
        </div>
      )}
      {led.rows.length === 0 ? (
        <div className="card"><Empty icon={Ticket} title="No tokens for this day" text="Select token items on the POS and press Print Token — each token is recorded here with its quantity." /></div>
      ) : (
        <div className="card">
          <table className="table">
            <thead><tr><th>Token</th><th>Time</th><th>Items</th><th className="r">Qty</th><th className="r">Amount</th><th>Printed</th><th /></tr></thead>
            <tbody>
              {led.rows.map((r) => (
                <tr key={r.id}>
                  <td className="b">#{r.token_no}</td>
                  <td>{formatTime(r.created_at)}</td>
                  <td>{r.items.map((i, k) => <div key={k}><b>{formatQty(i.qty)}×</b> <bdi>{i.name}</bdi></div>)}</td>
                  <td className="r b">{formatQty(r.qty)}</td>
                  <td className="r"><Money value={r.amount} /></td>
                  <td>{r.print_count === 0 ? <Badge color="red">Not printed</Badge> : r.print_count === 1 ? <Badge color="green">Printed</Badge> : <Badge color="red">DUPLICATE ×{r.print_count}</Badge>}{r.last_printed_at && r.print_count > 1 && <div className="small faint">last {formatTime(r.last_printed_at)}</div>}</td>
                  <td className="r"><Button size="sm" variant="ghost" icon={Printer} onClick={() => reprintLedger(r)} title="Reprint (marked duplicate)" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  if (!tokenOn && !settings.token.quickEnabled) {
    return (
      <div className="card">
        <Empty icon={Ticket} title="Token system is off" text="Turn on tokens in Settings → Tokens to print token numbers for takeaway and delivery orders." />
      </div>
    );
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHead title="Tokens" sub={info ? `Next token: #${info.nextToken} · ${settings.token.reset === 'daily' ? 'Resets daily' : 'Continuous numbering'}` : ''}>
        {tokenOn && settings.token.quickEnabled && <Seg value={view} onChange={setView} options={[{ value: 'board', label: 'Order tokens' }, { value: 'ledger', label: 'Ledger' }]} />}
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 170 }} />
        <Button icon={RefreshCw} onClick={load}>Refresh</Button>
        {can('settings') && <Button onClick={resetCounter}>Reset counter</Button>}
      </PageHead>
      {view === 'ledger' || !tokenOn ? ledgerView : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <div className="card"><Empty icon={Ticket} title="No tokens for this day" text="Tokens are generated when a takeaway or delivery order is paid." /></div>
      ) : (
        <div className="token-board">
          {COLS.map((col) => {
            const list = rows.filter((t) => t.status === col.key);
            return (
              <div key={col.key} className="token-col">
                <h3 style={{ color: col.color }}><col.icon size={18} /> {col.label} <span className="badge">{list.length}</span></h3>
                {list.length === 0 && <div className="faint small center" style={{ padding: 20 }}>No tokens</div>}
                {list.map((t) => (
                  <div key={t.id} className="token">
                    <div className="row">
                      <div className="no">#{t.token_no}</div>
                      <div className="grow" />
                      <div className="right small">
                        <div className="b">{t.order_no}</div>
                        <div className="faint">{orderTypeLabel(t.order_type)} · {formatTime(t.created_at)}</div>
                      </div>
                    </div>
                    <div className="small" style={{ margin: '8px 0' }}>
                      {t.items.map((i, idx) => (
                        <div key={idx}><b>{formatQty(i.qty)}×</b> <bdi>{i.name}</bdi>{i.notes && <span className="faint"> — <bdi>{i.notes}</bdi></span>}</div>
                      ))}
                    </div>
                    {t.customer_name && <div className="small faint"><bdi>{t.customer_name}</bdi></div>}
                    <div className="row" style={{ marginTop: 8 }}>
                      <span className="small b"><Money value={t.order_total ?? t.total} /></span>
                      <div className="grow" />
                      <Button size="sm" variant="ghost" icon={Printer} onClick={() => reprint(t)} title="Reprint" />
                      {col.prev && <Button size="sm" variant="ghost" icon={Undo2} onClick={() => move(t, col.prev)} title="Move back" />}
                      {col.next && <Button size="sm" variant={col.next === 'ready' ? 'success' : 'soft'} onClick={() => move(t, col.next)}>{col.nextLabel}</Button>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
