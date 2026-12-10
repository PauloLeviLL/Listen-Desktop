declare module '@tauri-apps/plugin-opener' {
  export function openUrl(url: string, openWith?: string): Promise<void>;
  export function openPath(path: string, openWith?: string): Promise<void>;
}

declare module '@tauri-apps/plugin-deep-link' {
  export function onOpenUrl(handler: (urls: string[]) => void): Promise<() => void>;
  export function getCurrent(): Promise<string[] | null>;
  export function register(protocol: string): Promise<void>;
  export function unregister(protocol: string): Promise<void>;
  export function isRegistered(protocol: string): Promise<boolean>;
}