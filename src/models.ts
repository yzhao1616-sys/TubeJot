export type Language = 'original' | 'zh' | 'bilingual';
export interface Video { id: string; title: string; author: string; description: string; duration: number; nativeChapters?: Chapter[] }
export interface Chapter { title: string; summary: string; timestamp: string; timestampSeconds: number }
export interface Overview { chapters: Chapter[]; keyQuotes: {quote: string; timestamp: string; timestampSeconds: number}[]; keyMoments: number[] }
export interface Segment { id: string; text: string; start: number; end?: number; texts?: string[] }
export type Translations=Record<string,string>;
export type Settings=typeof defaultSettings;
export const defaultSettings = {
  supadataApiKey: '', aiApiKey: '', aiBaseUrl: 'https://api.deepseek.com', aiModel: 'deepseek-v4-flash',
  translationApiKey: '', translationBaseUrl: '', translationModel: '',
  visible: { timestamp: true, screenshot: true, range: true, highlight: true, play: true, storage: true },
  screenshotTimestamp: true, rangeMode: 'between' as 'before'|'after'|'between', rangeBefore: 15, rangeAfter: 30,
};
export interface Binding { mode:'local'|'vault'; root?: FileSystemDirectoryHandle; file?: FileSystemFileHandle; path?: string }
export interface NoteRecord { markdown: string; revision: number; updatedAt: number; pendingVault?: boolean; assetError?: string; vaultBase?: string; vaultUnavailable?: boolean; vaultConflict?: string }
export interface Draft { markdown: string; savedAt: number; reason: string; owner: string; base?: string; baseKnown?: boolean; savedBase?: string }
export interface Lease { owner: string; epoch: string; expires: number }
export interface Asset { name: string; blob: Blob; time: number }
