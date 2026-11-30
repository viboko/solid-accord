/**
 * What the client keeps in the browser between page loads, in one IndexedDB database for the app: the current work,
 * and a login the page has left for. IndexedDB, unlike localStorage or sessionStorage, holds a Blob of any size.
 */

import {AccordError} from './errors';

const STORE_NAME = 'records';

const openDatabase = (databaseName: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

const runInStore = async <T>(
    databaseName: string,
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> => {
    const database = await openDatabase(databaseName);
    try {
        return await new Promise<T>((resolve, reject) => {
            const request = operation(database.transaction(STORE_NAME, mode).objectStore(STORE_NAME));
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    } finally {
        database.close();
    }
};

/** @returns the record kept under `key`, or null if there isn't one. */
export const getRecord = async <T>(databaseName: string, key: string): Promise<T | null> =>
    (await runInStore<T | undefined>(databaseName, 'readonly', store => store.get(key))) ?? null;

/** Keeps `value` under `key`, replacing what was there. */
export const putRecord = async (databaseName: string, key: string, value: unknown): Promise<void> => {
    await runInStore(databaseName, 'readwrite', store => store.put(value, key));
};

/** Removes the record kept under `key`, if there is one. */
export const deleteRecord = async (databaseName: string, key: string): Promise<void> => {
    await runInStore(databaseName, 'readwrite', store => store.delete(key));
};

/**
 * Reads the record kept under `key` and removes it, so that what it stands for, such as finishing a login, only
 * happens once.
 * @returns the record, or null if there wasn't one.
 */
export const takeRecord = async <T>(databaseName: string, key: string): Promise<T | null> => {
    const record = await getRecord<T>(databaseName, key);
    if (record !== null) await deleteRecord(databaseName, key);
    return record;
};

/**
 * Runs `step`, which reads or writes the browser's storage, and turns any failure into `browser-storage-failed`.
 * @param what - what the step does, to finish the message "This browser's storage could not …", such as "keep the work"
 */
export const usingBrowserStorage = async <T>(what: string, step: () => Promise<T> | T): Promise<T> => {
    try {
        return await step();
    } catch (error) {
        throw new AccordError('browser-storage-failed', `This browser's storage could not ${what}.`, {}, {cause: error});
    }
};
