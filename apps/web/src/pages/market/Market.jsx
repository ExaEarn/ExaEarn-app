import { useEffect, useMemo, useState } from "react";
import { RefreshCw, WifiOff, X } from "lucide-react";
import MarketHeader from "../../components/market/MarketHeader";
import FilterBar from "../../components/market/FilterBar";
import PairList from "../../components/market/PairList";
import SkeletonRow from "../../components/market/SkeletonRow";
import BottomNav from "../../components/market/BottomNav";
import useMarketData from "../../components/market/useMarketData";

function parseVolumeToNumber(value) {
  const cleaned = String(value || "").toUpperCase();
  const amount = parseFloat(cleaned.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(amount)) return 0;
  if (cleaned.endsWith("B")) return amount * 1_000_000_000;
  if (cleaned.endsWith("M")) return amount * 1_000_000;
  if (cleaned.endsWith("K")) return amount * 1_000;
  return amount;
}

function Market({ user, onBack, onOpenTrade, onOpenFutures, onOpenP2P, onOpenAssets }) {
  const { loading, offline, error: marketError, pairs, refresh } = useMarketData({ includeReference: true });
  const [searchTerm, setSearchTerm] = useState("");
  const [activeChip, setActiveChip] = useState("");
  const [sortBy, setSortBy] = useState("last");
  const [sortDirection, setSortDirection] = useState("desc");
  const [quoteFilter, setQuoteFilter] = useState("ALL");
  const [favoritePairs, setFavoritePairs] = useState([]);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [favoriteError, setFavoriteError] = useState("");
  const [selectedPair, setSelectedPair] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState("Crypto");
  const [activeTopTab, setActiveTopTab] = useState("Market");

  const accountId = user?.id ?? user?.user_id ?? user?.uid ?? user?.unique_user_id;
  const watchlistKey = accountId == null
    ? null
    : `exaearn.dashboard.marketPairs.v1.${encodeURIComponent(String(accountId))}`;

  useEffect(() => {
    let active = true;
    setFavoritesReady(false);
    setFavoritePairs([]);
    setFavoriteError("");

    if (!watchlistKey) {
      setFavoritesReady(true);
      return () => { active = false; };
    }

    try {
      const saved = window.localStorage.getItem(watchlistKey);
      const parsed = saved === null ? [] : JSON.parse(saved);
      if (!Array.isArray(parsed) || parsed.some((pair) => typeof pair !== "string" || !/^[A-Z0-9]{2,24}\/[A-Z0-9]{2,24}$/.test(pair))) {
        throw new Error("The saved market watchlist has an unsupported format.");
      }
      if (active) setFavoritePairs([...new Set(parsed)]);
    } catch (error) {
      if (active) {
        setFavoriteError(error instanceof Error ? error.message : "The market watchlist could not be loaded.");
      }
    } finally {
      if (active) setFavoritesReady(true);
    }

    return () => { active = false; };
  }, [watchlistKey]);

  useEffect(() => {
    if (!favoritesReady || !watchlistKey || favoriteError) return;
    try {
      window.localStorage.setItem(watchlistKey, JSON.stringify([...new Set(favoritePairs)]));
    } catch (error) {
      setFavoriteError(error instanceof Error ? error.message : "The market watchlist could not be saved.");
    }
  }, [favoriteError, favoritePairs, favoritesReady, watchlistKey]);

  const marketPairs = useMemo(
    () => pairs.map((item) => ({ ...item, favorite: favoritePairs.includes(item.pair) })),
    [favoritePairs, pairs]
  );
  const quoteAssets = useMemo(
    () => [...new Set(marketPairs.map((item) => item.quote))].sort(),
    [marketPairs]
  );
  const favoritesMap = useMemo(
    () => Object.fromEntries(marketPairs.map((item) => [item.pair, item.favorite])),
    [marketPairs]
  );
  const favoritesOnly = activeTopTab === "Favorites";

  const handleSubTabChange = (tab) => {
    setActiveSubTab(tab);
    if (tab === "Futures") {
      onOpenFutures?.();
      return;
    }
    if (tab === "P2P") onOpenP2P?.();
  };

  const handleTopTabChange = (tab) => {
    setActiveTopTab(tab);
    if (tab === "Discover") {
      setSortBy("change24h");
      setSortDirection("desc");
    }
  };

  const filteredPairs = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    return [...marketPairs]
      .filter((item) => {
        if (favoritesOnly && !item.favorite) return false;
        if (activeSubTab === "Spot" && item.can_trade !== true) return false;
        if (quoteFilter !== "ALL" && item.quote !== quoteFilter) return false;
        if (activeChip && !item.pair.includes(activeChip)) return false;
        if (!normalizedSearch) return true;
        return (
          item.pair.toLowerCase().includes(normalizedSearch) ||
          item.base.toLowerCase().includes(normalizedSearch) ||
          item.quote.toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((left, right) => {
        const getSortValue = (item) => {
          if (sortBy === "volume") return item.volume == null || item.volume === "" ? null : parseVolumeToNumber(item.volume);
          if (item[sortBy] == null || item[sortBy] === "") return null;
          const value = Number(item[sortBy]);
          return Number.isFinite(value) ? value : null;
        };
        const leftValue = getSortValue(left);
        const rightValue = getSortValue(right);
        if (leftValue === null) return rightValue === null ? 0 : 1;
        if (rightValue === null) return -1;
        return (leftValue - rightValue) * (sortDirection === "asc" ? 1 : -1);
      });
  }, [activeChip, activeSubTab, favoritesOnly, marketPairs, quoteFilter, searchTerm, sortBy, sortDirection]);

  const toggleFavorite = (pairKey) => {
    if (!favoritesReady) return;
    setFavoriteError("");
    setFavoritePairs((previous) => previous.includes(pairKey)
      ? previous.filter((pair) => pair !== pairKey)
      : [...previous, pairKey]);
  };

  const emptyMessage = favoritesOnly
    ? "No favorites yet. Tap the star on any market to save it."
    : activeSubTab === "Spot"
      ? "No active Spot markets are currently available."
      : offline
        ? "Markets will appear here when live data is available."
        : "No markets found. Try clearing filters.";

  const openTrade = (side) => {
    const pair = selectedPair?.pair;
    setSelectedPair(null);
    if (pair) onOpenTrade?.(pair, side);
  };

  return (
    <main className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#0b0f18] text-white">
      <MarketHeader
        onBack={onBack}
        quoteFilter={quoteFilter}
        quoteOptions={quoteAssets}
        onQuoteFilterChange={setQuoteFilter}
        activeSubTab={activeSubTab}
        activeTopTab={activeTopTab}
        onSelectTopTab={handleTopTabChange}
        onSelectSubTab={handleSubTabChange}
        onRefresh={refresh}
        loading={loading}
      />

      {offline ? (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-[#ffb900]/30 bg-[#ffb900]/10 px-3 py-2 text-xs text-[#ffde7a]" role="status">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          {pairs.length ? "Live updates unavailable; showing cached prices." : marketError}
        </div>
      ) : null}
      {favoriteError ? (
        <div className="mx-4 mt-3 rounded-xl border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-xs text-rose-200" role="status">
          {favoriteError}
        </div>
      ) : null}

      <FilterBar
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        activeChip={activeChip}
        onChipSelect={setActiveChip}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortByChange={setSortBy}
        onSortDirectionToggle={() => setSortDirection((previous) => (previous === "desc" ? "asc" : "desc"))}
        favoritesOnly={favoritesOnly}
        onFavoritesToggle={() => handleTopTabChange(favoritesOnly ? "Market" : "Favorites")}
      />

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden pb-2 pt-2">
        {loading ? (
          <div className="space-y-1">
            <div className="mx-4 flex items-center gap-2 text-xs text-[#9aa4b2]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#ffb900]" />
              Loading markets...
            </div>
            {Array.from({ length: 6 }).map((_, index) => <SkeletonRow key={index} />)}
          </div>
        ) : filteredPairs.length ? (
          <PairList
            items={filteredPairs}
            favoritesMap={favoritesMap}
            favoritesReady={favoritesReady}
            onOpenDetails={setSelectedPair}
            onToggleFavorite={toggleFavorite}
            viewportHeight={460}
          />
        ) : (
          <div className="mx-4 mt-4 rounded-2xl border border-white/10 bg-[#0f1720] p-6 text-center text-sm text-[#9aa4b2]">
            {emptyMessage}
          </div>
        )}
      </section>

      <BottomNav
        onHome={onBack}
        onMarkets={() => {
          setActiveTopTab("Market");
          setActiveSubTab("Crypto");
          setQuoteFilter("ALL");
        }}
        onTrade={() => onOpenTrade?.()}
        onFutures={onOpenFutures}
        onAssets={onOpenAssets}
      />

      {selectedPair ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0f1720] p-4 shadow-[0_20px_40px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">{selectedPair.pair}</h3>
              <button
                type="button"
                onClick={() => setSelectedPair(null)}
                className="rounded-md border border-white/15 p-1.5 text-[#9aa4b2] hover:text-white"
                aria-label="Close pair details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-[#9aa4b2]">
              {selectedPair.can_trade === true
                ? "Choose an action for this market."
                : "Reference price only. This market is not enabled for ExaEarn trading."}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button type="button" disabled={selectedPair.can_trade !== true} onClick={() => openTrade("buy")} className="rounded-lg bg-gradient-to-r from-[#6b2cff] to-[#ffb900] py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
                Trade
              </button>
              <button type="button" disabled={selectedPair.can_trade !== true} onClick={() => openTrade("buy")} className="rounded-lg border border-[#18c06c]/35 bg-[#18c06c]/10 py-2 text-sm font-semibold text-[#79f2b4] disabled:cursor-not-allowed disabled:opacity-40">
                Buy
              </button>
              <button type="button" disabled={selectedPair.can_trade !== true} onClick={() => openTrade("sell")} className="rounded-lg border border-[#ff5b6b]/35 bg-[#ff5b6b]/10 py-2 text-sm font-semibold text-[#ff9aa8] disabled:cursor-not-allowed disabled:opacity-40">
                Sell
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

export default Market;
