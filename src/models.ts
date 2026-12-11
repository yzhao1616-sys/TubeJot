export type Language = 'original' | 'zh' | 'bilingual';
export interface Video { id: string; title: string; author: string; description: string; duration: number; nativeChapters?: Chapter[] }
export interface Chapter { title: string; summary: string; timestamp: string; timestampSeconds: number }
export interface Overview { chapters: Chapter[]; keyQuotes: {quote: string; timestamp: string; timestampSeconds: number}[]; keyMoments: number[] }
export interface Segment { id: string; text: string; start: number; end?: number; texts?: string[] }
export interface RawSegment { text: string; start: number; duration: number; language?: string }
export interface TranscriptCache { raw: RawSegment[]; segments: Segment[]; language: string; version: string; fetchedAt: number }
export interface OverviewCache { data: Overview; fingerprint: string; generatedAt: number; source: 'native' | 'ai' | 'demo' }
export interface TranslationCache { values: Record<string, string>; fingerprint: string }
export type Tool = 'timestamp' | 'screenshot' | 'range' | 'highlight' | 'play' | 'storage';
export interface Settings {
  supadataApiKey: string; aiApiKey: string; aiBaseUrl: string; aiModel: string;
  translationApiKey: string; translationBaseUrl: string; translationModel: string;
  visible: Record<Tool, boolean>; screenshotTimestamp: boolean;
  rangeMode: 'before' | 'after' | 'between'; rangeBefore: number; rangeAfter: number;
}
export const defaultSettings: Settings = {
  supadataApiKey: '', aiApiKey: '', aiBaseUrl: 'https://api.deepseek.com', aiModel: 'deepseek-v4-flash',
  translationApiKey: '', translationBaseUrl: '', translationModel: '',
  visible: { timestamp: true, screenshot: true, range: true, highlight: true, play: true, storage: true },
  screenshotTimestamp: true, rangeMode: 'between', rangeBefore: 15, rangeAfter: 30,
};
export type StorageMode = 'local' | 'vault';
export interface Binding { mode: StorageMode; root?: FileSystemDirectoryHandle; file?: FileSystemFileHandle; path?: string }
export interface NoteRecord { markdown: string; revision: number; updatedAt: number; pendingVault?: boolean; vaultBase?: string; vaultUnavailable?: boolean; vaultConflict?: string }
export interface Draft { markdown: string; savedAt: number; reason: string; owner: string; base?: string; baseKnown?: boolean; savedBase?: string }
export interface Lease { owner: string; epoch: string; expires: number }
export interface Asset { name: string; blob: Blob; time: number }

declare global {
  interface Window {
    showDirectoryPicker(options?: {mode?: string}): Promise<FileSystemDirectoryHandle>;
    showOpenFilePicker(options?: unknown): Promise<FileSystemFileHandle[]>;
  }
  interface FileSystemHandle {
    queryPermission(options?: {mode: string}): Promise<PermissionState>;
    requestPermission(options?: {mode: string}): Promise<PermissionState>;
  }
  interface FileSystemDirectoryHandle { entries(): AsyncIterableIterator<[string, FileSystemHandle]> }
}
