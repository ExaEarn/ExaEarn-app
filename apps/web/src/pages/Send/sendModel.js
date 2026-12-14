export function isCurrentSendPreview(preview, asset, amount) {
  return Boolean(
    preview
      && asset
      && String(preview.currency || "").toUpperCase() === String(asset).toUpperCase()
      && Number.isFinite(Number(preview.amount))
      && Number(preview.amount) === Number(amount),
  );
}
