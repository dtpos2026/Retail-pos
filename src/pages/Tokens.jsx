import { useEffect, useState } from 'react';
import { Ticket, Printer, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import { formatTime, formatQty, today } from '../lib/format';
import { PageHead, Button, Loading, Empty, Input, Money, Badge } from '../components/ui';

/**
 * Tokens = the token ledger for token items (roti, naan… chosen items / categories): every token printed is recorded
 * with its number, quantity, amount and print count. (Kitchen orders — Preparing / Ready / Collected — are on the KOT page.)
 */
export default function Tokens() {
  const { settings, toast, toastError, confirm } = useApp();
  const [date, setDate] = useState(today());
  const [led, setLed] = useState(null);
  const loadLedger = () => api('tokens.ledger', { date }).then(setLed).catch(toastError);
  useEffect(() => {
    loadLedger();
    const t = setInterval(loadLedger, 10000);
    return () => clearInterval(t);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (!settings.token.quickEnabled) {
    return (
      <div className="card">
        <Empty icon={Ticket} title="Token items are off" text="Turn on Settings → Tokens & KOT → Token items, then choose the categories or items (roti, naan…) that get a token. Every token printed is recorded here with its quantity." />
      </div>
    );
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHead title="Tokens" sub="Tokens printed for token items — how many tokens, and how much of each item went out.">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 170 }} />
        <Button icon={RefreshCw} onClick={loadLedger}>Refresh</Button>
      </PageHead>
      {ledgerView}
    </div>
  );
}
