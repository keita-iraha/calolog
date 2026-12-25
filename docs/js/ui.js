export const MEAL_TYPE_LABELS = {
  breakfast: '朝食',
  lunch: '昼食',
  dinner: '夕食',
  snack: '間食'
};

const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * 現在時刻からデフォルトの食事区分を推定する
 * @param {Date} [now]
 * @returns {'breakfast' | 'lunch' | 'dinner' | 'snack'}
 */
export function getDefaultMealType(now = new Date()) {
  const hour = now.getHours();
  if (hour >= 5 && hour <= 10) {
    return 'breakfast';
  }
  if (hour >= 11 && hour <= 14) {
    return 'lunch';
  }
  if (hour >= 15 && hour <= 17) {
    return 'snack';
  }
  return 'dinner';
}

/**
 * HTMLエスケープ
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 安全な http(s) URL か確認する
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeHttpUrl(url) {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 小数第1位表記に整形する
 * @param {number} num
 * @returns {string}
 */
export function formatDecimal(num) {
  const val = Number(num);
  return (Number.isFinite(val) ? val : 0).toFixed(1);
}

/**
 * PFC（g）からエネルギー比率（P:4kcal/g, F:9kcal/g, C:4kcal/g）のパーセントを算出する
 * @param {number} proteinG
 * @param {number} fatG
 * @param {number} carbsG
 * @returns {{ p: number, f: number, c: number }}
 */
export function calculatePfcRatios(proteinG, fatG, carbsG) {
  const pKcal = Math.max(0, Number(proteinG) || 0) * 4;
  const fKcal = Math.max(0, Number(fatG) || 0) * 9;
  const cKcal = Math.max(0, Number(carbsG) || 0) * 4;
  const total = pKcal + fKcal + cKcal;

  if (total <= 0) {
    return { p: 33, f: 33, c: 34 };
  }

  const p = Math.round((pKcal / total) * 100);
  const f = Math.round((fKcal / total) * 100);
  const c = Math.max(0, 100 - p - f);
  return { p, f, c };
}

/**
 * yyyy-MM-dd を「2026/12/22 (火)」形式へ整形する
 * @param {string} dateStr
 * @returns {string}
 */
export function formatDateHeader(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!match) {
    return String(dateStr || '日付不明');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dateObj = new Date(year, month - 1, day);
  const dow = WEEKDAY_JA[dateObj.getDay()] || '';
  return `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')} (${dow})`;
}

/**
 * ISO日時文字列から HH:mm を抽出する
 * @param {string} isoStr
 * @returns {string}
 */
export function formatTime(isoStr) {
  const match = /T(\d{2}:\d{2})/.exec(String(isoStr || ''));
  if (match) {
    return match[1];
  }
  const d = new Date(isoStr);
  if (!Number.isNaN(d.getTime())) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return '';
}

/**
 * 食事一覧を date 降順でグルーピングし、日別合計 kcal / PFC を算出する
 * @param {Array<Object>} meals
 * @returns {Array<{
 *   date: string,
 *   total_kcal: number,
 *   protein_g: number,
 *   fat_g: number,
 *   carbs_g: number,
 *   meals: Array<Object>
 * }>}
 */
export function groupMealsByDate(meals) {
  const map = new Map();

  for (const meal of meals || []) {
    const dateKey = String(meal.date || '').trim() || '不明';
    if (!map.has(dateKey)) {
      map.set(dateKey, {
        date: dateKey,
        total_kcal: 0,
        protein_g: 0,
        fat_g: 0,
        carbs_g: 0,
        meals: []
      });
    }
    const group = map.get(dateKey);
    group.meals.push(meal);
    group.total_kcal += Math.round(Number(meal.total_kcal) || 0);
    group.protein_g = Math.round((group.protein_g + (Number(meal.protein_g) || 0)) * 10) / 10;
    group.fat_g = Math.round((group.fat_g + (Number(meal.fat_g) || 0)) * 10) / 10;
    group.carbs_g = Math.round((group.carbs_g + (Number(meal.carbs_g) || 0)) * 10) / 10;
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * 食材明細のHTML文字列を生成する
 * @param {Array<Object>} items
 * @returns {string}
 */
function buildItemsListHtml(items) {
  if (!items || items.length === 0) {
    return '<li class="item-row"><span class="item-name">明細データなし</span></li>';
  }
  return items
    .map((item) => `
      <li class="item-row">
        <div class="item-row-top">
          <span class="item-name">${escapeHtml(item.item_name)}</span>
          <span class="item-kcal">${Math.round(Number(item.kcal) || 0)} kcal</span>
        </div>
        <div class="item-row-sub">
          <span>${escapeHtml(item.amount || '')}</span>
          <span>P ${formatDecimal(item.protein_g)}g / F ${formatDecimal(item.fat_g)}g / C ${formatDecimal(item.carbs_g)}g</span>
        </div>
      </li>
    `)
    .join('');
}

/**
 * 記録画面の解析結果カードを描画する
 * @param {Object} meal
 */
export function renderResultCard(meal) {
  const card = document.getElementById('result-card');
  const mealLabel = MEAL_TYPE_LABELS[meal.meal_type] || meal.meal_type || '';
  const timeText = formatTime(meal.timestamp);

  document.getElementById('result-meta').textContent = [mealLabel, timeText].filter(Boolean).join(' ・ ');
  document.getElementById('result-title').textContent = meal.title || '記録された食事';
  document.getElementById('result-kcal').textContent = String(Math.round(Number(meal.total_kcal) || 0));
  document.getElementById('result-protein').textContent = `${formatDecimal(meal.protein_g)} g`;
  document.getElementById('result-fat').textContent = `${formatDecimal(meal.fat_g)} g`;
  document.getElementById('result-carbs').textContent = `${formatDecimal(meal.carbs_g)} g`;

  const ratios = calculatePfcRatios(meal.protein_g, meal.fat_g, meal.carbs_g);
  document.getElementById('result-bar-p').style.width = `${ratios.p}%`;
  document.getElementById('result-bar-f').style.width = `${ratios.f}%`;
  document.getElementById('result-bar-c').style.width = `${ratios.c}%`;
  document.getElementById('result-pfc-ratio').textContent =
    `PFC比率 P:${ratios.p}% / F:${ratios.f}% / C:${ratios.c}%`;

  const noteBox = document.getElementById('result-note-box');
  if (meal.note) {
    noteBox.textContent = `メモ: ${meal.note}`;
    noteBox.classList.remove('hidden');
  } else {
    noteBox.classList.add('hidden');
  }

  document.getElementById('result-items-list').innerHTML = buildItemsListHtml(meal.items);

  const driveLink = document.getElementById('result-drive-link');
  if (isSafeHttpUrl(meal.image_url)) {
    driveLink.href = meal.image_url;
    driveLink.classList.remove('hidden');
  } else {
    driveLink.classList.add('hidden');
  }

  card.classList.remove('hidden');
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * 履歴画面の日別グループ＆食事カード一覧を描画する
 * @param {HTMLElement} container
 * @param {Array<Object>} meals
 */
export function renderHistoryList(container, meals) {
  if (!meals || meals.length === 0) {
    container.innerHTML = `
      <div class="card empty-state">
        <p>まだ記録がありません。</p>
        <p>「記録」タブから料理の写真を撮影して記録してみましょう。</p>
      </div>
    `;
    return;
  }

  const groups = groupMealsByDate(meals);
  const groupsHtml = groups
    .map((group) => {
      const mealCardsHtml = group.meals
        .map((meal) => {
          const typeLabel = MEAL_TYPE_LABELS[meal.meal_type] || meal.meal_type || '食事';
          const timeStr = formatTime(meal.timestamp);
          const noteHtml = meal.note
            ? `<div class="meal-detail-note">メモ: ${escapeHtml(meal.note)}</div>`
            : '';
          const driveLinkHtml = isSafeHttpUrl(meal.image_url)
            ? `<a class="btn btn-secondary drive-link-btn" href="${escapeHtml(meal.image_url)}" target="_blank" rel="noopener noreferrer">Driveで写真を見る</a>`
            : '';

          return `
            <article class="meal-card">
              <button type="button" class="meal-card-summary" aria-expanded="false">
                <div class="meal-card-top">
                  <div class="meal-badges">
                    <span class="meal-type-badge">${escapeHtml(typeLabel)}</span>
                    <span class="meal-time">${escapeHtml(timeStr)}</span>
                  </div>
                  <span class="meal-kcal-badge">${Math.round(Number(meal.total_kcal) || 0)} kcal</span>
                </div>
                <div class="meal-title-row">${escapeHtml(meal.title || '食事記録')}</div>
                <div class="meal-pfc-mini">P ${formatDecimal(meal.protein_g)}g / F ${formatDecimal(meal.fat_g)}g / C ${formatDecimal(meal.carbs_g)}g</div>
              </button>
              <div class="meal-card-detail hidden">
                ${noteHtml}
                <ul class="items-list">${buildItemsListHtml(meal.items)}</ul>
                ${driveLinkHtml}
              </div>
            </article>
          `;
        })
        .join('');

      return `
        <section class="day-group">
          <div class="day-header">
            <span class="day-date">${escapeHtml(formatDateHeader(group.date))}</span>
            <div class="day-totals">
              <span class="day-kcal">${group.total_kcal} kcal</span>
              <span class="day-pfc">P ${formatDecimal(group.protein_g)} / F ${formatDecimal(group.fat_g)} / C ${formatDecimal(group.carbs_g)}g</span>
            </div>
          </div>
          ${mealCardsHtml}
        </section>
      `;
    })
    .join('');

  const footnote = meals.length >= 30
    ? '<p class="history-footnote">※直近30件のみ表示しています。最古の日付は一部食事が省略されている場合があります。</p>'
    : '';

  container.innerHTML = groupsHtml + footnote;

  // カードタップで明細アコーディオン開閉
  container.querySelectorAll('.meal-card-summary').forEach((btn) => {
    btn.addEventListener('click', () => {
      const detail = btn.nextElementSibling;
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!expanded));
      detail.classList.toggle('hidden', expanded);
    });
  });
}

/**
 * ローディングオーバーレイの表示切替
 * @param {boolean} visible
 * @param {string} [message]
 */
export function setLoading(visible, message = '処理しています...') {
  const overlay = document.getElementById('loading-overlay');
  const msgEl = document.getElementById('loading-message');
  if (message) {
    msgEl.textContent = message;
  }
  overlay.classList.toggle('hidden', !visible);
}

/**
 * トースト通知を表示する
 * @param {string} message
 * @param {'info' | 'success' | 'error'} [type='info']
 * @param {number} [durationMs=3600]
 */
export function showToast(message, type = 'info', durationMs = 3600) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, durationMs);
}
