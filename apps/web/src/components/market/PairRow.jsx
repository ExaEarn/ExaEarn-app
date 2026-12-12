import { Star } from "lucide-react";

function isValidNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function formatPrice(value) {
  if (!isValidNumber(value) || value <= 0) return "--";
  if (value >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (value >= 1) return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return value.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

function formatVolume(value) {
  if (!isValidNumber(value) || value <= 0) return "--";
  if (value >= 1000000000) return `${(value / 1000000000).toFixed(2)}B`;
  if (value >= 1000000) return `${(value / 1000000).toFixed(2)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(2)}K`;
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatChange(value) {
  if (!isValidNumber(value)) return "--";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function PairRow({ item, isFavorite, favoriteDisabled, onOpenDetails, onToggleFavorite, style }) {
  const changePositive = isValidNumber(item.change24h) ? item.change24h >= 0 : null;

  return (
    <div style={style} className="px-4 py-1">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenDetails(item)}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            onOpenDetails(item);
          }
        }}
        className="w-full cursor-pointer rounded-2xl border border-white/10 bg-[#0f1720] p-3 text-left transition-all duration-100 hover:border-[#6b2cff]/55 hover:shadow-[0_0_18px_rgba(107,44,255,0.24)]"
        aria-label={`Open ${item.pair} market details`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1b2740] text-xs font-bold text-[#ffb900]">
              {item.base.slice(0, 2)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{item.pair}</p>
              <p className="text-xs text-[#9aa4b2]">Vol {formatVolume(item.volume)}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-base font-semibold text-white">{formatPrice(item.last)}</p>
            <p className="text-xs text-[#9aa4b2]">{item.quote}</p>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {item.can_trade !== true ? (
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#9aa4b2]">
                Reference only
              </span>
            ) : null}
            {item.stale ? (
              <span className="rounded-md border border-[#ffb900]/30 bg-[#ffb900]/10 px-2 py-0.5 text-[10px] font-semibold text-[#ffde7a]">
                Delayed
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                changePositive === null
                  ? "bg-white/10 text-[#9aa4b2]"
                  : changePositive
                    ? "bg-[#18c06c]/20 text-[#6ef3a9]"
                    : "bg-[#ff5b6b]/20 text-[#ff93a0]"
              }`}
            >
              {formatChange(item.change24h)}
            </span>
            <button
              type="button"
              disabled={favoriteDisabled}
              onClick={(event) => {
                event.stopPropagation();
                onToggleFavorite(item.pair);
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                isFavorite ? "text-[#ffb900]" : "text-[#9aa4b2] hover:text-[#ffb900]"
              }`}
              aria-label={`Toggle favorite for ${item.pair}`}
              aria-pressed={isFavorite}
            >
              <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PairRow;
