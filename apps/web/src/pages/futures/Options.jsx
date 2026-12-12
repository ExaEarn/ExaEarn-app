import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChartCandlestick, CircleDollarSign, RefreshCw, ShieldCheck } from "lucide-react";
import TradingChart from "../../components/market/TradingChart";
import { useAuth } from "../../context/AuthContext";

const API = "/api/v1/options";
const asNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const formatNumber = (value, digits = 4) => {
  const parsed = asNumber(value);
  return parsed === null ? "—" : parsed.toLocaleString(undefined, { maximumFractionDigits: digits });
};
const expirationCode = (timestamp) => new Date(Number(timestamp)).toISOString().slice(2, 10).replaceAll("-", "");

function Options({ onBack, onOpenSmartMoney }) {
  const { request } = useAuth();
  const [underlying, setUnderlying] = useState("BTC");
  const [market, setMarket] = useState(null);
  const [expiration, setExpiration] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState("");
  const [openInterest, setOpenInterest] = useState([]);
  const [interestError, setInterestError] = useState("");
  const [orderBook, setOrderBook] = useState(null);
  const [candles, setCandles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [streamStatus, setStreamStatus] = useState("connecting");
  const [lastStreamAt, setLastStreamAt] = useState(0);
  const [refreshSequence, setRefreshSequence] = useState(0);

  const expirations = useMemo(() => [...new Set((market?.contracts || []).map((item) => item.expiration))]
    .sort((a, b) => Number(a) - Number(b)), [market]);
  const chain = useMemo(() => (market?.contracts || []).filter((item) =>
    Number(item.expiration) === Number(expiration)
  ), [expiration, market]);
  const selected = useMemo(() => chain.find((item) => item.symbol === selectedSymbol) || chain[0] || null, [chain, selectedSymbol]);
  const interestBySymbol = useMemo(() => new Map(openInterest.map((item) => [item.symbol, item])), [openInterest]);
  const aggregateInterest = useMemo(() => openInterest.reduce((total, item) => total + (asNumber(item.sumOpenInterestUsd) || 0), 0), [openInterest]);
  const callVolume = useMemo(() => chain.filter((item) => item.type === "CALL").reduce((total, item) => total + (asNumber(item.volume_quote_24h) || 0), 0), [chain]);
  const putVolume = useMemo(() => chain.filter((item) => item.type === "PUT").reduce((total, item) => total + (asNumber(item.volume_quote_24h) || 0), 0), [chain]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const payload = await request(`${API}/market?underlying=${underlying}`, { method: "GET", timeoutMs: 20000 });
        if (!active) return;
        const nextMarket = payload?.data || null;
        setMarket(nextMarket);
        const nextContracts = Array.isArray(nextMarket?.contracts) ? nextMarket.contracts : [];
        const nextExpirations = [...new Set(nextContracts.map((item) => Number(item.expiration)))].sort((a, b) => a - b);
        setExpiration((current) => nextExpirations.includes(Number(current)) ? current : String(nextExpirations[0] || ""));
        setSelectedSymbol((current) => nextContracts.some((item) => item.symbol === current) ? current : nextContracts[0]?.symbol || "");
        setError(nextContracts.length ? "" : "No active Binance options contracts are available for this underlying.");
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load Binance options market data.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const interval = window.setInterval(() => { void load(); }, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [refreshSequence, request, underlying]);

  useEffect(() => {
    let active = true;
    if (!expiration) {
      setOpenInterest([]);
      return () => { active = false; };
    }
    setInterestError("");
    request(`${API}/open-interest?underlying=${underlying}&expiration=${expirationCode(expiration)}`, { method: "GET", timeoutMs: 15000 })
      .then((payload) => {
        if (active) {
          setOpenInterest(Array.isArray(payload?.data?.contracts) ? payload.data.contracts : []);
          setInterestError("");
        }
      }).catch((loadError) => {
        if (active) {
          setOpenInterest([]);
          setInterestError(loadError instanceof Error ? loadError.message : "Unable to load open interest.");
        }
      });
    return () => { active = false; };
  }, [expiration, request, underlying]);

  useEffect(() => {
    let active = true;
    if (!selected?.symbol) {
      setOrderBook(null);
      setCandles([]);
      return () => { active = false; };
    }
    setDetailsLoading(true);
    setDetailError("");
    Promise.all([
      request(`${API}/order-book?symbol=${encodeURIComponent(selected.symbol)}&limit=10`, { method: "GET", timeoutMs: 15000 }),
      request(`${API}/candles?symbol=${encodeURIComponent(selected.symbol)}&interval=1m&limit=100`, { method: "GET", timeoutMs: 15000 }),
    ]).then(([bookPayload, candlePayload]) => {
      if (!active) return;
      setOrderBook(bookPayload?.data || null);
      const rows = Array.isArray(candlePayload?.data?.candles) ? candlePayload.data.candles : [];
      setCandles(rows.map((row) => ({
        time: Number(row[0]) / 1000,
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
      })).filter((row) => [row.time, row.open, row.high, row.low, row.close].every(Number.isFinite)));
    }).catch((loadError) => {
      if (active) {
        setOrderBook(null);
        setCandles([]);
        setDetailError(loadError instanceof Error ? loadError.message : "Unable to load option chart or order book.");
      }
    }).finally(() => {
      if (active) setDetailsLoading(false);
    });
    return () => { active = false; };
  }, [request, selected?.symbol]);

  useEffect(() => {
    if (!selected?.symbol || typeof WebSocket === "undefined") {
      setStreamStatus("unavailable");
      return undefined;
    }

    let socket;
    let reconnectTimer;
    let disposed = false;
    let delay = 1000;
    const stream = `${selected.symbol.toLowerCase()}@ticker`;
    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(`wss://nbstream.binance.com/eoptions/ws/${stream}`);
      socket.onopen = () => {
        delay = 1000;
        setStreamStatus("live");
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          const data = message?.data || message;
          if (data?.s !== selected.symbol) return;
          setMarket((current) => current ? ({
            ...current,
            contracts: current.contracts.map((contract) => contract.symbol === selected.symbol ? {
              ...contract,
              last_price: data.c ?? data.lastPrice ?? contract.last_price,
              bid_price: data.b ?? data.bidPrice ?? contract.bid_price,
              ask_price: data.a ?? data.askPrice ?? contract.ask_price,
              volume_24h: data.v ?? contract.volume_24h,
              volume_quote_24h: data.A ?? data.amount ?? contract.volume_quote_24h,
            } : contract),
          }) : current);
          setLastStreamAt(Date.now());
        } catch {
          setStreamStatus("reconnecting");
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        if (disposed) return;
        setStreamStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30000);
      };
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [selected?.symbol]);

  const executionDisabled = true;
  const freshness = market?.stale ? "Cached data · provider reconnecting" : streamStatus === "live" && Date.now() - lastStreamAt < 30000 ? "Live WebSocket · Binance Options" : "REST snapshot · Binance Options";

  return (
    <main className="min-h-screen bg-[#0B0F1A] px-4 pb-8 text-white">
      <div className="mx-auto w-full max-w-7xl pt-4">
        <header className="sticky top-0 z-20 mb-4 rounded-2xl border border-white/10 bg-[#0B0F1A]/95 p-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={onBack} aria-label="Back" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#111827] text-[#d7dde8]"><ArrowLeft className="h-4 w-4" /></button>
            <div className="text-center"><h1 className="text-lg font-semibold">Options Market</h1><p className="text-xs text-[#9CA3AF]">{freshness}</p></div>
            <button type="button" onClick={onOpenSmartMoney} className="rounded-lg border border-[#ffb900]/35 bg-[#ffb900]/10 px-3 py-2 text-xs font-semibold text-[#ffde7a]">Smart Money</button>
          </div>
        </header>

        <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111827] p-4">
          <div className="flex gap-2">{["BTC", "ETH"].map((item) => <button key={item} type="button" onClick={() => { setUnderlying(item); setMarket(null); }} className={`rounded-lg px-4 py-2 text-sm font-semibold ${underlying === item ? "bg-[#ffb900] text-[#17120a]" : "border border-white/10 bg-[#0D1424] text-white"}`}>{item}</button>)}</div>
          <label className="flex items-center gap-2 text-sm text-[#9CA3AF]">Expiry
            <select value={expiration} onChange={(event) => setExpiration(event.target.value)} className="rounded-lg border border-white/15 bg-[#0D1424] px-3 py-2 text-white">
              {expirations.map((item) => <option key={item} value={item}>{new Date(Number(item)).toLocaleDateString()}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => setRefreshSequence((value) => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-[#d7dde8]"><RefreshCw className="h-4 w-4" />Refresh</button>
        </section>

        {error ? <div role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div> : null}
        <section className="mb-4 grid gap-3 sm:grid-cols-3">
          <MetricCard icon={ChartCandlestick} label="Open Interest · selected expiry" value={openInterest.length ? `$${formatNumber(aggregateInterest, 0)}` : "Unavailable"} />
          <MetricCard icon={CircleDollarSign} label="24h Premium Volume · selected expiry" value={`$${formatNumber(callVolume + putVolume, 0)}`} />
          <MetricCard icon={ShieldCheck} label="Put / Call Volume Ratio" value={callVolume > 0 ? formatNumber(putVolume / callVolume, 3) : "Unavailable"} />
        </section>

        <section className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">{underlying} Option Chain</h2><span className="text-xs text-[#9CA3AF]">Live market data · execution disabled</span></div>
            {loading ? <p className="py-8 text-center text-sm text-[#9CA3AF]">Loading Binance option contracts…</p> : chain.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="text-[#9CA3AF]"><tr>{["Type", "Strike", "Bid", "Ask", "Mark", "IV", "Δ", "Γ", "Θ", "V", "Volume", "Open Interest"].map((label) => <th key={label} className="px-2 py-2 font-medium">{label}</th>)}</tr></thead>
                  <tbody>{chain.map((item) => {
                    const oi = interestBySymbol.get(item.symbol);
                    return <tr key={item.symbol} onClick={() => setSelectedSymbol(item.symbol)} className={`cursor-pointer border-t border-white/5 ${selected?.symbol === item.symbol ? "bg-[#ffb900]/10" : "hover:bg-white/[0.03]"}`}>
                      <td className={`px-2 py-2 font-semibold ${item.type === "CALL" ? "text-emerald-300" : "text-rose-300"}`}>{item.type}</td>
                      <td className="px-2 py-2">{formatNumber(item.strike_price, 2)}</td><td className="px-2 py-2">{formatNumber(item.bid_price, 5)}</td><td className="px-2 py-2">{formatNumber(item.ask_price, 5)}</td><td className="px-2 py-2">{formatNumber(item.mark_price, 5)}</td><td className="px-2 py-2">{item.implied_volatility == null ? "—" : `${(Number(item.implied_volatility) * 100).toFixed(2)}%`}</td>
                      <td className="px-2 py-2">{formatNumber(item.greeks?.delta, 4)}</td><td className="px-2 py-2">{formatNumber(item.greeks?.gamma, 6)}</td><td className="px-2 py-2">{formatNumber(item.greeks?.theta, 4)}</td><td className="px-2 py-2">{formatNumber(item.greeks?.vega, 4)}</td><td className="px-2 py-2">{formatNumber(item.volume_24h, 3)}</td><td className="px-2 py-2">{oi ? formatNumber(oi.sumOpenInterest, 3) : interestError ? "Error" : "—"}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            ) : <p className="py-8 text-center text-sm text-[#9CA3AF]">No active contracts for this expiry.</p>}
          </div>

          <div className="space-y-4">
            <section className="rounded-2xl border border-white/10 bg-[#111827] p-4">
              <h2 className="mb-3 text-sm font-semibold">Selected Contract</h2>
              {selected ? <><div className="mb-3 flex items-start justify-between gap-2"><div><p className="font-semibold">{selected.symbol}</p><p className="text-xs text-[#9CA3AF]">{selected.type} · Strike {formatNumber(selected.strike_price, 2)} · expires {new Date(Number(selected.expiration)).toLocaleString()}</p></div><p className="text-right text-lg font-semibold">{formatNumber(selected.last_price, 6)}<span className="block text-xs font-normal text-[#9CA3AF]">last premium (USDT)</span></p></div>
                <TradingChart candles={candles} chartType="candles" heightClassName="h-[280px]" loading={detailsLoading} error={detailError} onRetry={() => setRefreshSequence((value) => value + 1)} />
                <button disabled={executionDisabled} type="button" className="mt-4 w-full cursor-not-allowed rounded-xl border border-[#ffb900]/30 bg-[#ffb900]/10 px-4 py-3 text-sm font-semibold text-[#ffde7a]">Options trading coming soon</button>
                <p className="mt-2 text-center text-xs text-[#9CA3AF]">Order placement and cancellation remain disabled until a real venue and ExaEarn order contract are integrated.</p>
              </> : <p className="text-sm text-[#9CA3AF]">Select a live contract to view its chart and book.</p>}
            </section>
            <section className="rounded-2xl border border-white/10 bg-[#111827] p-4">
              <h2 className="mb-3 text-sm font-semibold">Option Order Book</h2>
              {detailError ? <p role="alert" className="text-sm text-rose-200">{detailError}</p> : orderBook ? <div className="grid grid-cols-2 gap-3 text-xs">
                {[["Bids", orderBook.bids, "text-emerald-300"], ["Asks", orderBook.asks, "text-rose-300"]].map(([label, rows, color]) => <div key={label}><p className="mb-2 text-[#9CA3AF]">{label}</p>{(rows || []).slice(0, 8).map(([price, quantity], index) => <div key={`${label}-${index}`} className="flex justify-between gap-2 py-1"><span className={color}>{formatNumber(price, 6)}</span><span className="text-[#cbd5e1]">{formatNumber(quantity, 4)}</span></div>)}</div>)}
              </div> : <p className="text-sm text-[#9CA3AF]">{detailsLoading ? "Loading Binance order book…" : "Order book unavailable."}</p>}
              <p className="mt-3 text-xs text-[#64748b]">Source: Binance Options REST · {orderBook?.stale ? "stale snapshot" : "latest snapshot"}</p>
            </section>
          </div>
        </section>
        <p className="mt-4 text-xs text-[#64748b]">Market data is provided by Binance Options. Greeks and implied volatility are shown only when the venue publishes them; unavailable values remain blank.</p>
      </div>
    </main>
  );
}

function MetricCard({ icon: Icon, label, value }) {
  return <div className="rounded-2xl border border-white/10 bg-[#111827] p-4"><div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#0D1424] text-[#ffde7a]"><Icon className="h-4 w-4" /></div><p className="text-xs text-[#9CA3AF]">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>;
}

export default Options;
