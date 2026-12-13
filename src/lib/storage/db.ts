import { openDB, type DBSchema } from 'idb';
import type { Progress } from '../transfer/resume';

export interface HistoryItem {
  id?: number; name: string; size: number; speed: number; at: number;
  status: 'verified' | 'corrupted' | 'cancelled' | 'failed' | 'sent';
}
interface Schema extends DBSchema {
  history: { key: number; value: HistoryItem };
  progress: { key: string; value: Progress };
}
const db = () =>
  openDB<Schema>('droplink', 1, {
    upgrade(d) {
      d.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('progress', { keyPath: 'id' });
    },
  });

export const addHistory = async (h: HistoryItem): Promise<void> => void (await (await db()).add('history', h));
export const listHistory = async (): Promise<HistoryItem[]> => (await (await db()).getAll('history')).reverse();
export const clearHistory = async (): Promise<void> => (await db()).clear('history');
export const saveProgress = async (p: Progress): Promise<void> => void (await (await db()).put('progress', p));
export const getProgress = async (id: string): Promise<Progress | undefined> => (await db()).get('progress', id);
export const deleteProgress = async (id: string): Promise<void> => (await db()).delete('progress', id);
