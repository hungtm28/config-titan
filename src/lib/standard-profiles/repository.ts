import { parseStandardProfileSet, type StandardProfileSet } from './types';

const DATABASE_NAME = 'headend-studio-standard-profiles';
const DATABASE_VERSION = 1;
const STORE_NAME = 'profile-sets';

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'standardId' });
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(new Error(`Unable to open local profile storage: ${request.error?.message ?? 'unknown error'}`));
    request.onblocked = () => reject(new Error('Local profile storage is blocked by another open tab.'));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    let result: T;
    let hasResult = false;
    let failed = false;
    let transaction: IDBTransaction;
    try {
      transaction = database.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      request.onsuccess = () => {
        result = request.result;
        hasResult = true;
      };
      request.onerror = () => {
        failed = true;
        reject(new Error(`Local profile storage request failed: ${request.error?.message ?? 'unknown error'}`));
      };
      transaction.oncomplete = () => {
        database.close();
        if (!failed && hasResult) resolve(result);
      };
      transaction.onerror = () => {
        failed = true;
        database.close();
        reject(new Error(`Local profile storage transaction failed: ${transaction.error?.message ?? 'unknown error'}`));
      };
      transaction.onabort = () => {
        failed = true;
        database.close();
        reject(new Error(`Local profile storage transaction was aborted: ${transaction.error?.message ?? 'unknown error'}`));
      };
    } catch (error) {
      database.close();
      reject(error instanceof Error ? error : new Error('Unable to access local profile storage.'));
    }
  }));
}

export function listStandardProfiles(): Promise<StandardProfileSet[]> {
  return runTransaction('readonly', (store) => store.getAll())
    .then((profiles) => profiles.map(parseStandardProfileSet));
}

export function getStandardProfile(standardId: string): Promise<StandardProfileSet | undefined> {
  return runTransaction('readonly', (store) => store.get(standardId))
    .then((profile) => profile === undefined ? undefined : parseStandardProfileSet(profile));
}

export function saveStandardProfile(profile: StandardProfileSet): Promise<void> {
  const validated = parseStandardProfileSet(profile);
  return runTransaction('readwrite', (store) => store.put(validated)).then(() => undefined);
}

export function deleteStandardProfile(standardId: string): Promise<void> {
  return runTransaction('readwrite', (store) => store.delete(standardId)).then(() => undefined);
}
