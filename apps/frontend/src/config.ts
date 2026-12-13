interface AppConfig {
  apiBaseUrl: string;
  environment: string;
}

declare global {
  interface Window {
    __APP_CONFIG__?: Partial<AppConfig>;
  }
}

export const config: AppConfig = {
  apiBaseUrl: window.__APP_CONFIG__?.apiBaseUrl ?? 'http://localhost:3000',
  environment: window.__APP_CONFIG__?.environment ?? 'local',
};
