export const DEFAULT_MAX_LONG_EDGE = 1024;
export const DEFAULT_JPEG_QUALITY = 0.7;
export const FALLBACK_JPEG_QUALITY = 0.5;
export const SOFT_MAX_BASE64_LENGTH = 2.5 * 1024 * 1024;
export const HARD_MAX_BASE64_LENGTH = 3.6 * 1024 * 1024;

/**
 * アスペクト比を維持しつつ長辺が maxLongEdge 以下になるリサイズ寸法を計算する
 * 元画像が maxLongEdge 以下の場合は拡大せず原寸を返す
 *
 * @param {number} width
 * @param {number} height
 * @param {number} [maxLongEdge=1024]
 * @returns {{ width: number, height: number }}
 */
export function calculateResizedDimensions(width, height, maxLongEdge = DEFAULT_MAX_LONG_EDGE) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error('画像の寸法を読み取れませんでした。');
  }

  const longEdge = Math.max(w, h);
  if (longEdge <= maxLongEdge) {
    return {
      width: Math.round(w),
      height: Math.round(h)
    };
  }

  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  };
}

/**
 * Base64文字列からデコード後のバイトサイズを概算する
 * @param {string} base64
 * @returns {number}
 */
export function estimateBytesFromBase64(base64) {
  if (!base64) {
    return 0;
  }
  const clean = base64.replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/**
 * バイト数を読みやすいKB/MB表記に整形する
 * @param {number} bytes
 * @returns {string}
 */
export function formatByteSize(bytes) {
  if (bytes < 1024) {
    return `${bytes}B`;
  }
  if (bytes < 1024 * 1024) {
    return `約${Math.round(bytes / 1024)}KB`;
  }
  return `約${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/**
 * Fileオブジェクトを HTMLImageElement として読み込む
 * @param {File} file
 * @returns {Promise<HTMLImageElement>}
 */
function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
        resolve(img);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('画像を読み込めませんでした。JPEG/PNG形式の写真を選択してください。'));
    };

    img.src = objectUrl;
  });
}

/**
 * 画像ファイルを <canvas> で長辺1024px・JPEG品質0.7にリサイズ圧縮してBase64化する
 *
 * @param {File} file
 * @param {{ maxLongEdge?: number, quality?: number }} [options]
 * @returns {Promise<{
 *   base64: string,
 *   dataUrl: string,
 *   mimeType: string,
 *   width: number,
 *   height: number,
 *   estimatedBytes: number
 * }>}
 */
export async function compressImageFile(file, options = {}) {
  if (!file) {
    throw new Error('画像ファイルが選択されていません。');
  }

  const maxLongEdge = options.maxLongEdge || DEFAULT_MAX_LONG_EDGE;
  const quality = options.quality || DEFAULT_JPEG_QUALITY;

  const img = await loadImageFromFile(file);
  const { width, height } = calculateResizedDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    maxLongEdge
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvasの初期化に失敗しました。');
  }

  // 透過PNGなどをJPEG化した際に黒背景にならないよう白で塗りつぶす
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let base64 = dataUrl.split(',')[1] || '';

  // 容量が大きい場合は品質を下げて再圧縮
  if (base64.length > SOFT_MAX_BASE64_LENGTH) {
    dataUrl = canvas.toDataURL('image/jpeg', FALLBACK_JPEG_QUALITY);
    base64 = dataUrl.split(',')[1] || '';
  }

  if (!base64) {
    throw new Error('画像の圧縮処理に失敗しました。');
  }
  if (base64.length > HARD_MAX_BASE64_LENGTH) {
    throw new Error('圧縮後も画像サイズが大きすぎます。別の写真でお試しください。');
  }

  return {
    base64,
    dataUrl,
    mimeType: 'image/jpeg',
    width,
    height,
    estimatedBytes: estimateBytesFromBase64(base64)
  };
}
