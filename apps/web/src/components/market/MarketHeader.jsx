import { ChevronLeft, RefreshCw } from "lucide-react";

const topTabs = ["Favorites", "Market", "Discover"];
const marketTabs = ["Crypto", "Spot", "Futures", "P2P"];

function MarketHeader({
  quoteFilter = "ALL",
  quoteOptions = [],
  onQuoteFilterChange = () => {},
  activeSubTab = "Crypto",
  onSelectSubTab = () => {},
  activeTopTab = "Market",
  onSelectTopTab = () => {},
  onRefresh,
  loading,
  onBack,
}) {
  return (
    <header className="shrink-0 border-b border-white/10 bg-[#0b0f18]/95 px-4 pt-4 backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Back" className="rounded-lg border border-white/15 bg-[#0f1720] p-2 text-[#9aa4b2] hover:text-white">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h1 className="font-['Sora'] text-xl font-semibold text-white">Market</h1>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0f1720] px-2.5 py-1 text-xs text-[#9aa4b2]">
            <span>Quote</span>
            <select
              value={quoteFilter}
              onChange={(event) => onQuoteFilterChange(event.target.value)}
              className="max-w-20 bg-transparent font-semibold text-white outline-none"
              aria-label="Filter by quote asset"
            >
              <option value="ALL">ALL</option>
              {quoteOptions.map((quote) => <option key={quote} value={quote}>{quote}</option>)}
            </select>
          </label>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="rounded-lg border border-white/15 bg-[#0f1720] p-2 text-[#9aa4b2] hover:text-[#ffb900] disabled:opacity-50"
            aria-label="Refresh markets"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="mt-3 flex gap-5 overflow-x-auto pb-2 text-sm">
        {topTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => onSelectTopTab(tab)}
            className={`relative whitespace-nowrap pb-1.5 font-medium ${
              tab === activeTopTab ? "text-white" : "text-[#9aa4b2]"
            }`}
            aria-label={`Open ${tab} tab`}
            aria-pressed={tab === activeTopTab}
          >
            {tab}
            {tab === activeTopTab ? (
              <span className="absolute bottom-0 left-0 h-0.5 w-full rounded-full bg-gradient-to-r from-[#6b2cff] to-[#ffb900] transition-all duration-300" />
            ) : null}
          </button>
        ))}
      </div>

      <div className="mt-1 flex gap-2 overflow-x-auto pb-3">
        {marketTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => onSelectSubTab(tab)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              tab === activeSubTab
                ? "border-transparent bg-gradient-to-r from-[#6b2cff] to-[#ffb900] text-white"
                : "border-white/15 bg-[#0f1720] text-[#9aa4b2]"
            }`}
            aria-label={`Open ${tab} market`}
            aria-pressed={tab === activeSubTab}
          >
            {tab}
          </button>
        ))}
      </div>
    </header>
  );
}

export default MarketHeader;
