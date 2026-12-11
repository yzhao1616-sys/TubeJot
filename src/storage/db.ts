import { openDB } from 'idb';
const database = openDB('tubejot', 1, { upgrade(db) { db.createObjectStore('data'); db.createObjectStore('leases'); db.createObjectStore('notes'); db.createObjectStore('drafts'); db.createObjectStore('assets'); } });
export const db = () => database;
export async function get<T>(key: string): Promise<T | undefined> { return (await database).get('data', key); }
export async function put<T>(key: string, value: T): Promise<void> { await (await database).put('data', value, key); }
