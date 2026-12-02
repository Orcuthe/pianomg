/**
 * Everything the app keeps, on the device only: pieces, practice settings per piece, results and
 * preferences. `IdbStore` uses IndexedDB in the app; `MemoryStore` is for tests and private windows.
 */

export type StoreName = 'pieces' | 'settings' | 'sessions' | 'prefs';

export interface Store {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  put<T>(store: StoreName, key: string, value: T): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  all<T>(store: StoreName): Promise<T[]>;
}

export class MemoryStore implements Store {
  private readonly data = new Map<StoreName, Map<string, unknown>>();

  private table(store: StoreName) {
    let t = this.data.get(store);
    if (!t) this.data.set(store, (t = new Map()));
    return t;
  }

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return structuredClone(this.table(store).get(key)) as T | undefined;
  }

  async put<T>(store: StoreName, key: string, value: T): Promise<void> {
    this.table(store).set(key, structuredClone(value));
  }

  async delete(store: StoreName, key: string): Promise<void> {
    this.table(store).delete(key);
  }

  async all<T>(store: StoreName): Promise<T[]> {
    return [...this.table(store).values()].map((v) => structuredClone(v) as T);
  }
}

const STORES: StoreName[] = ['pieces', 'settings', 'sessions', 'prefs'];

export class IdbStore implements Store {
  private constructor(private readonly db: IDBDatabase) {}

  /** Open the app's database, or fall back to memory when IndexedDB isn't allowed (some private windows). */
  static async open(name = 'pianomg'): Promise<Store> {
    try {
      if (typeof indexedDB === 'undefined') return new MemoryStore();
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => {
          for (const s of STORES) if (!request.result.objectStoreNames.contains(s)) request.result.createObjectStore(s);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('blocked'));
      });
      return new IdbStore(db);
    } catch {
      return new MemoryStore();
    }
  }

  private run<T>(store: StoreName, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      const request = act(this.db.transaction(store, mode).objectStore(store));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  }

  get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.run(store, 'readonly', (s) => s.get(key));
  }

  async put<T>(store: StoreName, key: string, value: T): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.put(value, key));
  }

  async delete(store: StoreName, key: string): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.delete(key));
  }

  all<T>(store: StoreName): Promise<T[]> {
    return this.run(store, 'readonly', (s) => s.getAll());
  }
}
