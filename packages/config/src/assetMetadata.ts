export type AssetMetadataInput = {
  currency?: unknown;
  asset?: unknown;
  symbol?: unknown;
  name?: unknown;
  asset_name?: unknown;
  decimals?: unknown;
  logo_url?: unknown;
  icon_url?: unknown;
  image_url?: unknown;
  type?: unknown;
};

export type AssetMetadata = {
  code: string;
  name: string;
  decimals: number;
  logoUrl: string;
  color: string;
};

type AssetMetadataDefinition = Partial<Omit<AssetMetadata, "code" | "logoUrl">> & { logoUrl?: string };

export const ASSET_METADATA: Readonly<Record<string, AssetMetadataDefinition>> = Object.freeze({
  BTC: { name: "Bitcoin", decimals: 8, logoUrl: "https://assets.coincap.io/assets/icons/btc@2x.png", color: "#f7931a" },
  ETH: { name: "Ethereum", decimals: 18, logoUrl: "https://assets.coincap.io/assets/icons/eth@2x.png", color: "#8c9eff" },
  USDT: { name: "Tether", decimals: 6, logoUrl: "https://assets.coincap.io/assets/icons/usdt@2x.png", color: "#26a17b" },
  USDC: { name: "USD Coin", decimals: 6, logoUrl: "https://assets.coincap.io/assets/icons/usdc@2x.png", color: "#2775ca" },
  XRP: { name: "XRP", decimals: 6, logoUrl: "https://assets.coincap.io/assets/icons/xrp@2x.png", color: "#23292f" },
  EXA: { name: "ExaToken", decimals: 18, color: "#4ac6c8" },
  NGN: { name: "Nigerian Naira", decimals: 2, color: "#008751" },
  USD: { name: "US Dollar", decimals: 2, color: "#2775ca" },
  EUR: { name: "Euro", decimals: 2, color: "#3155a4" },
  BNB: { name: "BNB", decimals: 18, logoUrl: "https://assets.coincap.io/assets/icons/bnb@2x.png", color: "#f3ba2f" },
  SOL: { name: "Solana", decimals: 9, logoUrl: "https://assets.coincap.io/assets/icons/sol@2x.png", color: "#9945ff" },
  TRX: { name: "TRON", decimals: 6, logoUrl: "https://assets.coincap.io/assets/icons/trx@2x.png", color: "#ef0027" },
  TON: { name: "Toncoin", decimals: 9, logoUrl: "https://assets.coincap.io/assets/icons/ton@2x.png", color: "#0098ea" },
  MATIC: { name: "Polygon", decimals: 18, logoUrl: "https://assets.coincap.io/assets/icons/matic@2x.png", color: "#8247e5" },
});

export function getAssetMetadata(asset: AssetMetadataInput = {}): AssetMetadata {
  const code = String(asset.currency ?? asset.asset ?? asset.symbol ?? "").trim().toUpperCase();
  const known = ASSET_METADATA[code] ?? {};
  const candidateLogos = [asset.logo_url, asset.icon_url, asset.image_url, known.logoUrl];
  let logoUrl = "";
  for (const candidate of candidateLogos) {
    if (!candidate) continue;
    try {
      const url = new URL(String(candidate));
      if (url.protocol === "https:") {
        logoUrl = url.toString();
        break;
      }
    } catch {
      // Missing or malformed image metadata uses the initials fallback.
    }
  }

  const suppliedDecimals = Number(asset.decimals);
  return {
    code,
    name: String(asset.name ?? asset.asset_name ?? known.name ?? code),
    decimals: asset.decimals !== null && asset.decimals !== undefined && Number.isInteger(suppliedDecimals)
      ? suppliedDecimals
      : (known.decimals ?? 8),
    logoUrl,
    color: known.color ?? (asset.type === "fiat" ? "#28765d" : "#596579"),
  };
}
