export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory storage, used on the server, in tests, and when localStorage is blocked. */
export function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

/** localStorage when it is usable (private modes and blocked storage throw), memory otherwise. */
export function browserStorage(): StorageLike {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const probe = "__eal_probe__";
      window.localStorage.setItem(probe, "1");
      window.localStorage.removeItem(probe);
      const ls = window.localStorage;
      return {
        getItem: (k) => {
          try {
            return ls.getItem(k);
          } catch {
            return null;
          }
        },
        setItem: (k, v) => {
          try {
            ls.setItem(k, v);
          } catch {
            /* quota exceeded or blocked: analytics must never break the page */
          }
        },
        removeItem: (k) => {
          try {
            ls.removeItem(k);
          } catch {
            /* ignore */
          }
        },
      };
    }
  } catch {
    /* fall through */
  }
  return memoryStorage();
}

export function readJson<T>(storage: StorageLike, key: string): T | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJson(storage: StorageLike, key: string, value: unknown): void {
  storage.setItem(key, JSON.stringify(value));
}
