export function resolveAssetForType(assets, type, currentCode, otherCode) {
  const current = assets.find((asset) => asset.code === currentCode);
  if (current && (current.type === "fiat" ? "fiat" : "crypto") === type) return current;

  return assets.find((asset) => (
    (asset.type === "fiat" ? "fiat" : "crypto") === type
    && asset.code !== otherCode
  )) || null;
}

export function resolveAssetPairForType(assets, type, currentCode, otherCode) {
  const nextAsset = resolveAssetForType(assets, type, currentCode, otherCode);
  if (nextAsset) return { currentCode: nextAsset.code, otherCode };

  if (!currentCode || !otherCode) return null;
  const otherAsset = assets.find((asset) => asset.code === otherCode);
  if (!otherAsset || (otherAsset.type === "fiat" ? "fiat" : "crypto") !== type) return null;

  return { currentCode: otherCode, otherCode: currentCode };
}
