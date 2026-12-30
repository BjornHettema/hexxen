declare const __APP_VERSION__: string;
declare const __APP_BUILD_ID__: string;

interface Window {
  __hexxenBootOk?: boolean;
  __hexxenHardReset?: () => Promise<void> | void;
}

