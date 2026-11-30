export function resolveAssetForType(assets, type, currentCode, otherCode) {
  const current = assets.find((asset) => asset.code === currentCode);
  if (current && (current.type === "fiat" ? "fiat" : "crypto") === type) return current;

  return assets.find((asset) => (
    (asset.type === "fiat" ? "fiat" : "crypto") === type
    && asset.code !== otherCode
  )) || null;
}
