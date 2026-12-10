/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /** Тестовый мост; устанавливается только в dev/test (HR-013). */
  __HEXREALMS__?: {
    getLocation(): string;
    getWorld?(): unknown;
    moveTo?(q: number, r: number): void;
    enterDungeon?(eventId: string): void;
    openEvent?(eventId: string): void;
  };
}
