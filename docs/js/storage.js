const STORAGE_KEY_GAS_URL = 'calolog_gas_url';
const STORAGE_KEY_ACCESS_TOKEN = 'calolog_access_token';
const STORAGE_KEY_TARGET_KCAL = 'calolog_target_kcal';
export const DEFAULT_TARGET_KCAL = 2000;

/**
 * 目標カロリー値を妥当な整数へ正規化する（不正値はデフォルト 2000）
 * @param {*} raw
 * @returns {number}
 */
export function normalizeTargetKcal(raw) {
  const num = Math.round(Number(raw));
  if (!Number.isFinite(num) || num < 500 || num > 10000) {
    return DEFAULT_TARGET_KCAL;
  }
  return num;
}

/**
 * GAS WebアプリURLの前後空白を除去し妥当性をチェックする
 * @param {string} rawUrl
 * @returns {string}
 */
export function normalizeGasUrl(rawUrl) {
  return String(rawUrl || '').trim();
}

/**
 * GAS WebアプリURLとして妥当な形式か確認する
 * @param {string} url
 * @returns {boolean}
 */
export function isValidGasUrl(url) {
  const normalized = normalizeGasUrl(url);
  if (!normalized) {
    return false;
  }
  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 設定を localStorage から読み込む
 * @param {Storage} [storage]
 * @returns {{ gasUrl: string, accessToken: string, targetKcal: number }}
 */
export function loadSettings(storage = globalThis.localStorage) {
  if (!storage) {
    return { gasUrl: '', accessToken: '', targetKcal: DEFAULT_TARGET_KCAL };
  }
  return {
    gasUrl: normalizeGasUrl(storage.getItem(STORAGE_KEY_GAS_URL)),
    accessToken: String(storage.getItem(STORAGE_KEY_ACCESS_TOKEN) || '').trim(),
    targetKcal: normalizeTargetKcal(storage.getItem(STORAGE_KEY_TARGET_KCAL))
  };
}

/**
 * 設定を localStorage へ保存する
 * @param {{ gasUrl: string, accessToken: string, targetKcal?: number }} settings
 * @param {Storage} [storage]
 */
export function saveSettings(settings, storage = globalThis.localStorage) {
  if (!storage) {
    return;
  }
  storage.setItem(STORAGE_KEY_GAS_URL, normalizeGasUrl(settings.gasUrl));
  storage.setItem(STORAGE_KEY_ACCESS_TOKEN, String(settings.accessToken || '').trim());
  storage.setItem(STORAGE_KEY_TARGET_KCAL, String(normalizeTargetKcal(settings.targetKcal)));
}

/**
 * 設定を localStorage から削除する
 * @param {Storage} [storage]
 */
export function clearSettings(storage = globalThis.localStorage) {
  if (!storage) {
    return;
  }
  storage.removeItem(STORAGE_KEY_GAS_URL);
  storage.removeItem(STORAGE_KEY_ACCESS_TOKEN);
  storage.removeItem(STORAGE_KEY_TARGET_KCAL);
}

/**
 * GAS URL とパスコードの両方が設定済みか判定する
 * @param {{ gasUrl: string, accessToken: string }} settings
 * @returns {boolean}
 */
export function isConfigured(settings) {
  return Boolean(
    settings &&
    isValidGasUrl(settings.gasUrl) &&
    String(settings.accessToken || '').trim().length > 0
  );
}
