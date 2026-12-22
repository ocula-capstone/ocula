/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  // Backend address without /api, e.g. https://ocula-mu.vercel.app. Unset = same origin.
  readonly VITE_API_URL?: string;
  // 'true' turns the MSW mocks on in dev.
  readonly VITE_USE_MOCKS?: string;
  // Sentry project DSN. Unset = error monitoring off (Sentry is never loaded).
  readonly VITE_SENTRY_DSN?: string;
  // Sentry environment name (e.g. testing, production). Unset = the Vite mode.
  readonly VITE_SENTRY_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
