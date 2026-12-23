/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin backend, mis. https://warungku-api.example.com (tanpa garis miring akhir). */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
