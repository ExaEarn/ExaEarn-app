import type { SecureKeyValueStore } from "./exaPayOfflineJournal";

export type SqlCipherAtomicKeyValueStore = SecureKeyValueStore & {
  updateItemAtomically: <T>(
    storageKey: string,
    update: (current: string | null) => { value: string; result: T },
  ) => Promise<T>;
};

const unavailable = () => Promise.reject(new Error("Encrypted offline journal storage is unavailable on web."));

export const exaPaySqlCipherStore: SqlCipherAtomicKeyValueStore = {
  async isAvailableAsync() {
    return false;
  },
  getItemAsync: unavailable,
  setItemAsync: unavailable,
  updateItemAtomically: unavailable,
};
