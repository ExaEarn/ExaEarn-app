import { useMemo, useState } from "react";
import PairRow from "./PairRow";

const ROW_HEIGHT = 100;
const OVERSCAN = 4;

function PairList({
  items,
  favoritesMap,
  onOpenDetails,
  onToggleFavorite,
  favoritesReady,
  viewportHeight = 460,
}) {
  const [scrollTop, setScrollTop] = useState(0);

  const totalHeight = items.length * ROW_HEIGHT;
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT);

  const [startIndex, endIndex] = useMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const end = Math.min(items.length - 1, start + visibleCount + OVERSCAN * 2);
    return [start, end];
  }, [items.length, scrollTop, visibleCount]);

  const visibleItems = useMemo(() => {
    return items.slice(startIndex, endIndex + 1);
  }, [items, startIndex, endIndex]);

  return (
    <section className="relative h-full min-h-0">
      <div
        className="h-full overflow-auto"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div style={{ height: totalHeight, position: "relative" }}>
          {visibleItems.map((item, offset) => {
            const index = startIndex + offset;
            return (
              <PairRow
                key={item.pair}
                item={item}
                isFavorite={Boolean(favoritesMap[item.pair])}
                favoriteDisabled={!favoritesReady}
                onOpenDetails={onOpenDetails}
                onToggleFavorite={onToggleFavorite}
                style={{
                  position: "absolute",
                  top: index * ROW_HEIGHT,
                  left: 0,
                  right: 0,
                  height: ROW_HEIGHT,
                }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default PairList;
