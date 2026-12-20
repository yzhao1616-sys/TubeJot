import { openDB } from 'idb';
const database = openDB('tubejot', 1, { upgrade(db) { for(const name of ['data','leases','notes','drafts','assets'])db.createObjectStore(name); } });
export const db = () => database;
export async function get<T>(key: string): Promise<T | undefined> { return (await database).get('data', key); }
export async function put<T>(key: string, value: T): Promise<void> { await (await database).put('data', value, key); }
