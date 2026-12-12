export function isValidTransferAmount(value) {
  const amount = String(value);
  return /^\d+(?:\.\d+)?$/.test(amount) && Number.isFinite(Number(amount)) && Number(amount) > 0;
}
