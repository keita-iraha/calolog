export const POST_TIMEOUT_MS = 45000;
export const GET_TIMEOUT_MS = 20000;
export const DEFAULT_HISTORY_LIMIT = 100;

export class ApiError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * GASエラーコードをユーザー向けの分かりやすいメッセージに変換する
 * @param {string} code
 * @param {string} [fallbackMessage]
 * @returns {string}
 */
export function mapErrorMessage(code, fallbackMessage) {
  switch (code) {
    case 'UNAUTHORIZED':
      return 'アクセスパスコードが正しくありません。設定画面を確認してください。';
    case 'CONFIG_ERROR':
      return fallbackMessage || 'GAS側のスクリプトプロパティ設定が不足しています。';
    case 'INVALID_REQUEST':
      return fallbackMessage || '送信データに不備があります。入力内容を確認してください。';
    case 'AI_API_ERROR':
      return fallbackMessage || 'AI解析サービスでエラーが発生しました。少し待って再試行してください。';
    case 'AI_PARSE_ERROR':
      return 'AI解析結果の読み取りに失敗しました。もう一度お試しください。';
    case 'STORAGE_ERROR':
      return fallbackMessage || 'Google Drive への写真保存に失敗しました。フォルダIDや権限を確認してください。';
    case 'DB_ERROR':
      return fallbackMessage || 'スプレッドシートへの記録・読込に失敗しました。';
    case 'TIMEOUT':
      return '通信がタイムアウトしました。電波状況を確認して再試行してください。';
    case 'OFFLINE':
      return 'オフラインです。ネットワークに接続してからお試しください。';
    case 'NETWORK_ERROR':
      return '通信エラーが発生しました。GAS URLと公開設定（「アクセスできるユーザー: 全員」）を確認してください。';
    default:
      return fallbackMessage || 'エラーが発生しました。時間をおいて再試行してください。';
  }
}

/**
 * fetch をタイムアウト制御付きで実行し、GASのJSONレスポンスを検証する
 * @param {string} url
 * @param {RequestInit} init
 * @param {number} timeoutMs
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<any>}
 */
async function requestJson(url, init, timeoutMs, fetchImpl = globalThis.fetch) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError('OFFLINE', mapErrorMessage('OFFLINE'));
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(url, {
      ...init,
      redirect: 'follow',
      signal: controller.signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ApiError('TIMEOUT', mapErrorMessage('TIMEOUT'));
    }
    throw new ApiError('NETWORK_ERROR', mapErrorMessage('NETWORK_ERROR'));
  } finally {
    clearTimeout(timerId);
  }

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new ApiError(
      'NETWORK_ERROR',
      'GASからJSON以外の応答が返されました。GASのデプロイURLと「アクセスできるユーザー: 全員」の設定を確認してください。'
    );
  }

  if (!json || typeof json !== 'object') {
    throw new ApiError('INTERNAL_ERROR', mapErrorMessage('INTERNAL_ERROR'));
  }

  if (json.ok !== true) {
    const code = (json.error && json.error.code) || 'INTERNAL_ERROR';
    const serverMsg = (json.error && json.error.message) || '';
    throw new ApiError(code, mapErrorMessage(code, serverMsg));
  }

  return json.data;
}

/**
 * 料理画像を GAS へ POST 送信し、AI解析・Drive保存・スプレッドシート記録を行う
 * CORSプリフライト回避のため Content-Type: text/plain;charset=utf-8 でJSON文字列を送信する
 *
 * @param {{
 *   gasUrl: string,
 *   token: string,
 *   imageBase64: string,
 *   mimeType: string,
 *   mealType: string,
 *   note?: string
 * }} params
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<Object>}
 */
export async function postAnalyzeAndSave(params, options = {}) {
  const payload = {
    action: 'analyze_and_save',
    token: params.token,
    imageBase64: params.imageBase64,
    mimeType: params.mimeType || 'image/jpeg',
    mealType: params.mealType,
    note: params.note || ''
  };

  return requestJson(
    params.gasUrl,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    },
    options.timeoutMs || POST_TIMEOUT_MS,
    options.fetchImpl
  );
}

/**
 * 直近の記録履歴を GET で取得する
 * @param {{ gasUrl: string, token: string, limit?: number }} params
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{ meals: Array<Object> }>}
 */
export async function getMealHistory(params, options = {}) {
  const url = new URL(params.gasUrl);
  url.searchParams.set('action', 'history');
  url.searchParams.set('token', params.token);
  url.searchParams.set('limit', String(params.limit || DEFAULT_HISTORY_LIMIT));

  return requestJson(
    url.toString(),
    { method: 'GET' },
    options.timeoutMs || GET_TIMEOUT_MS,
    options.fetchImpl
  );
}

/**
 * 指定年月の日別カロリー集計を GET で取得する
 * @param {{ gasUrl: string, token: string, month: string }} params
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{ month: string, days: Array<Object>, summary: Object }>}
 */
export async function getMonthlySummary(params, options = {}) {
  const url = new URL(params.gasUrl);
  url.searchParams.set('action', 'monthly');
  url.searchParams.set('token', params.token);
  if (params.month) {
    url.searchParams.set('month', params.month);
  }

  return requestJson(
    url.toString(),
    { method: 'GET' },
    options.timeoutMs || GET_TIMEOUT_MS,
    options.fetchImpl
  );
}

/**
 * GAS 接続テスト（GET ?action=ping）を実行する
 * @param {{ gasUrl: string, token: string }} params
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{ status: string, serverTime: string }>}
 */
export async function pingGas(params, options = {}) {
  const url = new URL(params.gasUrl);
  url.searchParams.set('action', 'ping');
  url.searchParams.set('token', params.token);

  return requestJson(
    url.toString(),
    { method: 'GET' },
    options.timeoutMs || GET_TIMEOUT_MS,
    options.fetchImpl
  );
}
