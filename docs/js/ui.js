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
 * @param {number} [limit=100]
 */
export function renderHistoryList(container, meals, limit = 100) {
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

  const footnote = meals.length >= limit
    ? `<p class="history-footnote">※直近${limit}件のみ表示しています。最古の日付は一部食事が省略されている場合があります。</p>`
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

/* ============================================================================
 * 月間・日別 縦棒グラフ（純粋計算 + SVG描画）
 * ============================================================================ */

/**
 * 指定日時の年月を yyyy-MM 形式で返す
 * @param {Date} [now]
 * @returns {string}
 */
export function getCurrentYearMonth(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * yyyy-MM を deltaMonths ヶ月前後にずらす
 * @param {string} yearMonth
 * @param {number} deltaMonths
 * @returns {string}
 */
export function shiftYearMonth(yearMonth, deltaMonths) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || ''));
  if (!match) {
    return getCurrentYearMonth();
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1);
  return getCurrentYearMonth(date);
}

/**
 * yyyy-MM を「2026年12月」表記へ整形する
 * @param {string} yearMonth
 * @returns {string}
 */
export function formatYearMonthLabel(yearMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || ''));
  if (!match) {
    return String(yearMonth || '');
  }
  return `${Number(match[1])}年${Number(match[2])}月`;
}

/**
 * 指定年月（yyyy-MM）の日数（28〜31）を返す
 * @param {string} yearMonth
 * @returns {number}
 */
export function getDaysInMonth(yearMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || ''));
  if (!match) {
    return 31;
  }
  return new Date(Number(match[1]), Number(match[2]), 0).getDate();
}

/**
 * 縦棒グラフのY軸上限値を見やすい 500 kcal 刻みで算出する
 * 目標ライン（デフォルト2000kcal）の上に少し余白が取れるよう、最小 2500 kcal とする
 * @param {number} maxKcal
 * @param {number} [targetKcal=2000]
 * @returns {number}
 */
export function computeNiceMaxKcal(maxKcal, targetKcal = 2000) {
  const val = Math.max(0, Number(maxKcal) || 0);
  const target = Math.max(500, Number(targetKcal) || 2000);
  const ceiling = Math.max(val, target + 1);
  return Math.max(2500, Math.ceil(ceiling / 500) * 500);
}

/**
 * 月間の日別データ（1日〜末日すべて）とサマリーを構築する
 * @param {string} yearMonth
 * @param {Array<Object>} rawDays
 * @returns {{
 *   month: string,
 *   daysInMonth: number,
 *   days: Array<Object>,
 *   summary: { total_kcal: number, logged_days: number, avg_kcal: number, max_kcal: number }
 * }}
 */
export function buildMonthChartData(yearMonth, rawDays = []) {
  const daysInMonth = getDaysInMonth(yearMonth);
  const byDay = new Map();

  for (const d of rawDays || []) {
    const dayNum = Number(d.day) || parseInt(String(d.date || '').slice(8, 10), 10);
    if (dayNum >= 1 && dayNum <= daysInMonth) {
      byDay.set(dayNum, d);
    }
  }

  const days = [];
  let totalKcal = 0;
  let loggedDays = 0;
  let maxKcal = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${yearMonth}-${String(day).padStart(2, '0')}`;
    const src = byDay.get(day);
    const kcal = src ? Math.round(Number(src.total_kcal) || 0) : 0;
    const mealCount = src ? Math.max(0, Math.round(Number(src.meal_count) || 0)) : 0;

    if (mealCount > 0 || kcal > 0) {
      loggedDays += 1;
      totalKcal += kcal;
      if (kcal > maxKcal) {
        maxKcal = kcal;
      }
    }

    days.push({
      day,
      date,
      total_kcal: kcal,
      protein_g: src ? Number(src.protein_g) || 0 : 0,
      fat_g: src ? Number(src.fat_g) || 0 : 0,
      carbs_g: src ? Number(src.carbs_g) || 0 : 0,
      meal_count: mealCount
    });
  }

  return {
    month: yearMonth,
    daysInMonth,
    days,
    summary: {
      total_kcal: totalKcal,
      logged_days: loggedDays,
      avg_kcal: loggedDays > 0 ? Math.round(totalKcal / loggedDays) : 0,
      max_kcal: maxKcal
    }
  };
}

/**
 * 選択日の詳細カードHTMLを生成する
 * @param {Object} dayItem
 * @param {number} targetKcal
 * @returns {string}
 */
function buildSelectedDayDetailHtml(dayItem, targetKcal) {
  const dateLabel = formatDateHeader(dayItem.date);
  const hasRecord = dayItem.meal_count > 0 || dayItem.total_kcal > 0;

  if (!hasRecord) {
    return `
      <div class="selected-day-top">
        <span class="selected-day-date">${escapeHtml(dateLabel)}</span>
        <span class="selected-day-count">記録なし</span>
      </div>
      <div class="selected-day-kcal">0<span>kcal</span></div>
      <p class="toolbar-sub">この日の食事記録はありません。</p>
    `;
  }

  const diff = dayItem.total_kcal - targetKcal;
  const isOver = diff > 0;
  const diffBadge = isOver
    ? `<span class="target-diff-badge over">目標 +${diff.toLocaleString()} kcal</span>`
    : `<span class="target-diff-badge under">目標内（残り ${Math.abs(diff).toLocaleString()} kcal）</span>`;

  const ratios = calculatePfcRatios(dayItem.protein_g, dayItem.fat_g, dayItem.carbs_g);
  return `
    <div class="selected-day-top">
      <span class="selected-day-date">${escapeHtml(dateLabel)}</span>
      <span class="selected-day-count">${dayItem.meal_count}食</span>
    </div>
    <div class="selected-day-kcal">${dayItem.total_kcal.toLocaleString()}<span>kcal</span>${diffBadge}</div>
    <div class="pfc-grid">
      <div class="pfc-pill pfc-p">
        <span class="pfc-label">タンパク質 (P)</span>
        <strong class="pfc-num">${formatDecimal(dayItem.protein_g)} g</strong>
      </div>
      <div class="pfc-pill pfc-f">
        <span class="pfc-label">脂質 (F)</span>
        <strong class="pfc-num">${formatDecimal(dayItem.fat_g)} g</strong>
      </div>
      <div class="pfc-pill pfc-c">
        <span class="pfc-label">炭水化物 (C)</span>
        <strong class="pfc-num">${formatDecimal(dayItem.carbs_g)} g</strong>
      </div>
    </div>
    <div class="pfc-bar" aria-label="PFCエネルギー比率">
      <div class="pfc-bar-seg pfc-bar-p" style="width: ${ratios.p}%"></div>
      <div class="pfc-bar-seg pfc-bar-f" style="width: ${ratios.f}%"></div>
      <div class="pfc-bar-seg pfc-bar-c" style="width: ${ratios.c}%"></div>
    </div>
    <div class="pfc-ratio-caption">PFC比率 P:${ratios.p}% / F:${ratios.f}% / C:${ratios.c}%</div>
  `;
}

/**
 * 月間・日別 縦棒グラフ（SVG）＋サマリー＋選択日詳細＋日別リストを描画する
 * @param {HTMLElement} container
 * @param {{ month: string, days: Array<Object> }} rawMonthlyData
 * @param {{ targetKcal?: number }} [options]
 */
export function renderMonthlyChart(container, rawMonthlyData, options = {}) {
  const targetKcal = Math.max(500, Math.round(Number(options.targetKcal) || 2000));
  const chartData = buildMonthChartData(rawMonthlyData.month, rawMonthlyData.days);
  const { days, daysInMonth, summary } = chartData;
  const yMax = computeNiceMaxKcal(summary.max_kcal, targetKcal);

  // 初期選択日: 記録がある直近の日（記録が1件もなければ1日）
  const loggedDaysList = days.filter((d) => d.meal_count > 0 || d.total_kcal > 0);
  let selectedDay = loggedDaysList.length > 0
    ? loggedDaysList[loggedDaysList.length - 1].day
    : 1;

  // SVG レイアウト定数
  const svgW = 360;
  const svgH = 228;
  const padL = 40;
  const padR = 8;
  const padT = 18;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const colW = plotW / daysInMonth;
  const barW = Math.max(4, Math.min(8, colW * 0.66));

  // Y軸グリッド線（500 または 1000 kcal 刻みの見やすい目盛り）
  const yStep = yMax <= 3000 ? 500 : 1000;
  const yValues = [];
  for (let v = 0; v <= yMax; v += yStep) {
    yValues.push(v);
  }
  if (yValues[yValues.length - 1] !== yMax) {
    yValues.push(yMax);
  }

  const gridHtml = yValues
    .map((val) => {
      const ratio = val / yMax;
      const y = (padT + plotH * (1 - ratio)).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${svgW - padR}" y2="${y}" stroke="${val === 0 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="1" ${val > 0 ? 'stroke-dasharray="3 3"' : ''}/>
        <text x="${padL - 5}" y="${Number(y) + 3}" text-anchor="end" font-size="9" fill="#64748b">${val.toLocaleString()}</text>
      `;
    })
    .join('');

  // 目標カロリー基準線（赤破線＋ラベル）
  const targetY = (padT + plotH * (1 - Math.min(1, targetKcal / yMax))).toFixed(1);
  const targetLineHtml = `
    <line x1="${padL}" y1="${targetY}" x2="${svgW - padR}" y2="${targetY}" stroke="#ef4444" stroke-width="1.6" stroke-dasharray="5 3"/>
    <text x="${svgW - padR - 2}" y="${Math.max(10, Number(targetY) - 4)}" text-anchor="end" font-size="8.5" font-weight="700" fill="#dc2626">目標 ${targetKcal.toLocaleString()}</text>
  `;

  // 平均カロリーの破線ガイド
  const avgLineHtml = summary.avg_kcal > 0
    ? (() => {
        const avgY = (padT + plotH * (1 - Math.min(1, summary.avg_kcal / yMax))).toFixed(1);
        return `
          <line x1="${padL}" y1="${avgY}" x2="${svgW - padR}" y2="${avgY}" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="3 3"/>
        `;
      })()
    : '';

  // 日別の縦棒（目標超過日はオレンジ色でハイライト）
  const barsHtml = days
    .map((item, idx) => {
      const colX = padL + idx * colW;
      const barX = (colX + (colW - barW) / 2).toFixed(2);
      const hasData = item.total_kcal > 0;
      const isOver = item.total_kcal > targetKcal;
      const barH = hasData ? Math.max(3, (item.total_kcal / yMax) * plotH) : 2;
      const barY = (padT + plotH - barH).toFixed(2);
      const isSelected = item.day === selectedDay;
      const showLabel =
        item.day === 1 ||
        (item.day % 5 === 0 && daysInMonth - item.day >= 3) ||
        item.day === daysInMonth;

      const classes = [
        'bar-group',
        hasData ? '' : 'empty',
        isOver ? 'over' : '',
        isSelected ? 'selected' : ''
      ].filter(Boolean).join(' ');

      return `
        <g class="${classes}"
           data-day="${item.day}"
           role="button"
           tabindex="0"
           aria-label="${item.day}日 ${item.total_kcal} kcal${isOver ? '（目標超過）' : ''}">
          <rect class="bar-highlight-bg" x="${colX.toFixed(2)}" y="${padT}" width="${colW.toFixed(2)}" height="${plotH}" rx="2"/>
          <rect class="bar-rect" x="${barX}" y="${barY}" width="${barW.toFixed(2)}" height="${barH.toFixed(2)}" rx="2"/>
          ${showLabel ? `<text x="${(colX + colW / 2).toFixed(2)}" y="${svgH - 9}" text-anchor="middle" font-size="9" fill="#64748b">${item.day}</text>` : ''}
        </g>
      `;
    })
    .join('');

  // 記録がある日のリスト（新しい日付が上）
  const listHtml = loggedDaysList.length > 0
    ? loggedDaysList
        .slice()
        .reverse()
        .map((item) => {
          const isOver = item.total_kcal > targetKcal;
          return `
            <li>
              <button type="button" class="monthly-day-btn ${item.day === selectedDay ? 'selected' : ''}" data-day="${item.day}">
                <div class="monthly-day-left">
                  <span class="monthly-day-date">${escapeHtml(formatDateHeader(item.date))}</span>
                  <span class="monthly-day-pfc">P ${formatDecimal(item.protein_g)}g / F ${formatDecimal(item.fat_g)}g / C ${formatDecimal(item.carbs_g)}g</span>
                </div>
                <div class="monthly-day-right">
                  <span class="monthly-day-kcal ${isOver ? 'over' : ''}">${item.total_kcal.toLocaleString()} kcal</span>
                  <span class="monthly-day-meals">${item.meal_count}食${isOver ? ' ・ 超過' : ''}</span>
                </div>
              </button>
            </li>
          `;
        })
        .join('')
    : '<li class="empty-state"><p>この月の記録はまだありません。</p></li>';

  container.innerHTML = `
    <div class="chart-summary-grid">
      <div class="chart-stat-card">
        <span class="chart-stat-label">記録日平均</span>
        <strong class="chart-stat-value accent">${summary.avg_kcal.toLocaleString()} kcal</strong>
      </div>
      <div class="chart-stat-card">
        <span class="chart-stat-label">最大日</span>
        <strong class="chart-stat-value">${summary.max_kcal.toLocaleString()} kcal</strong>
      </div>
      <div class="chart-stat-card">
        <span class="chart-stat-label">記録日数</span>
        <strong class="chart-stat-value">${summary.logged_days} / ${daysInMonth}日</strong>
      </div>
    </div>

    <div class="card">
      <div class="chart-card-head">
        <h3 class="section-title no-margin">日別カロリー推移</h3>
        <div class="chart-legend">
          <span><i class="legend-dot bar"></i>目標内</span>
          <span><i class="legend-dot over"></i>超過</span>
          <span><i class="legend-dot target"></i>目標</span>
          ${summary.avg_kcal > 0 ? '<span><i class="legend-dot avg"></i>平均</span>' : ''}
        </div>
      </div>
      <div class="chart-svg-wrap">
        <svg class="calorie-bar-svg" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="${escapeHtml(formatYearMonthLabel(chartData.month))}の日別カロリー縦棒グラフ">
          ${gridHtml}
          ${barsHtml}
          ${avgLineHtml}
          ${targetLineHtml}
        </svg>
      </div>
      <p class="chart-tap-hint">棒をタップすると、その日のカロリー・PFC内訳を表示します</p>
    </div>

    <div id="chart-selected-day-card" class="card selected-day-card">
      ${buildSelectedDayDetailHtml(days[selectedDay - 1], targetKcal)}
    </div>

    <div class="card">
      <h3 class="section-title">この月の日別記録</h3>
      <ul class="monthly-day-list">${listHtml}</ul>
    </div>
  `;

  const selectDay = (dayNum) => {
    const target = days[dayNum - 1];
    if (!target) {
      return;
    }
    selectedDay = dayNum;

    container.querySelectorAll('.bar-group').forEach((g) => {
      g.classList.toggle('selected', Number(g.dataset.day) === dayNum);
    });
    container.querySelectorAll('.monthly-day-btn').forEach((btn) => {
      btn.classList.toggle('selected', Number(btn.dataset.day) === dayNum);
    });

    const detailCard = container.querySelector('#chart-selected-day-card');
    if (detailCard) {
      detailCard.innerHTML = buildSelectedDayDetailHtml(target, targetKcal);
    }
  };

  container.querySelectorAll('.bar-group').forEach((g) => {
    g.addEventListener('click', () => selectDay(Number(g.dataset.day)));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectDay(Number(g.dataset.day));
      }
    });
  });

  container.querySelectorAll('.monthly-day-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectDay(Number(btn.dataset.day));
      container.querySelector('#chart-selected-day-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
