import {
  clearSettings,
  isConfigured,
  isValidGasUrl,
  loadSettings,
  normalizeTargetKcal,
  saveSettings
} from './storage.js?v=1.2.2';
import { compressImageFile, formatByteSize } from './image.js?v=1.2.2';
import {
  DEFAULT_HISTORY_LIMIT,
  getMealHistory,
  getMonthlySummary,
  pingGas,
  postAnalyzeAndSave
} from './api.js?v=1.2.2';
import {
  escapeHtml,
  formatYearMonthLabel,
  getCurrentYearMonth,
  getDefaultMealType,
  renderHistoryList,
  renderMonthlyChart,
  renderResultCard,
  setLoading,
  shiftYearMonth,
  showToast
} from './ui.js?v=1.2.2';

const TAB_LABELS = {
  record: '記録',
  history: '履歴',
  chart: 'グラフ',
  settings: '設定'
};

const state = {
  activeTab: 'record',
  settings: loadSettings(),
  mealType: getDefaultMealType(),
  compressedImage: null,
  isSubmitting: false,
  historyLoaded: false,
  chartMonth: getCurrentYearMonth(),
  chartCache: {}
};

/* ============================================================================
 * 初期化
 * ============================================================================ */

function init() {
  bindNavigation();
  bindRecordEvents();
  bindHistoryEvents();
  bindChartEvents();
  bindSettingsEvents();
  syncSettingsToForm();
  selectMealType(state.mealType);
  updateConfigUI();
  updateChartMonthHeader();

  // 未設定時は初回に「設定」タブへ誘導
  if (!isConfigured(state.settings)) {
    switchTab('settings');
  } else {
    switchTab('record');
  }

  registerServiceWorker();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker の登録をスキップしました:', err);
      });
    });
  }
}

/* ============================================================================
 * 画面切替・設定状態の反映
 * ============================================================================ */

function bindNavigation() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isSubmitting) {
        return;
      }
      const tab = btn.dataset.tab;
      if (tab) {
        switchTab(tab);
      }
    });
  });

  document.getElementById('btn-banner-settings').addEventListener('click', () => {
    switchTab('settings');
  });
}

function switchTab(tabName) {
  state.activeTab = tabName;

  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === `view-${tabName}`);
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  document.getElementById('header-badge').textContent = TAB_LABELS[tabName] || '';

  if (tabName === 'history' && !state.historyLoaded) {
    loadHistory();
  }
  if (tabName === 'chart') {
    loadMonthlyChart();
  }
}

function updateConfigUI() {
  const configured = isConfigured(state.settings);
  document.getElementById('config-banner').classList.toggle('hidden', configured);
  updateAnalyzeButtonState();
}

function updateAnalyzeButtonState() {
  const btn = document.getElementById('btn-analyze-save');
  const ready = Boolean(
    !state.isSubmitting &&
    state.compressedImage &&
    isConfigured(state.settings)
  );
  btn.disabled = !ready;
}

/* ============================================================================
 * 記録画面
 * ============================================================================ */

function bindRecordEvents() {
  const inputCamera = document.getElementById('input-camera');
  const inputLibrary = document.getElementById('input-library');

  document.getElementById('btn-take-photo').addEventListener('click', () => {
    inputCamera.value = '';
    inputCamera.click();
  });

  document.getElementById('btn-pick-library').addEventListener('click', () => {
    inputLibrary.value = '';
    inputLibrary.click();
  });

  inputCamera.addEventListener('change', (e) => handleFileSelected(e.target.files?.[0]));
  inputLibrary.addEventListener('change', (e) => handleFileSelected(e.target.files?.[0]));

  document.getElementById('btn-clear-photo').addEventListener('click', () => {
    clearSelectedPhoto();
  });

  document.querySelectorAll('.meal-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectMealType(chip.dataset.mealType);
    });
  });

  document.getElementById('btn-analyze-save').addEventListener('click', () => {
    handleAnalyzeAndSave();
  });

  document.getElementById('btn-record-next').addEventListener('click', () => {
    document.getElementById('result-card').classList.add('hidden');
    document.getElementById('input-note').value = '';
    clearSelectedPhoto();
    selectMealType(getDefaultMealType());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

function selectMealType(mealType) {
  state.mealType = mealType;
  document.querySelectorAll('.meal-chip').forEach((chip) => {
    const selected = chip.dataset.mealType === mealType;
    chip.classList.toggle('selected', selected);
    chip.setAttribute('aria-pressed', String(selected));
  });
}

async function handleFileSelected(file) {
  if (!file) {
    return;
  }

  setLoading(true, '画像を最適化しています...');
  try {
    const compressed = await compressImageFile(file);
    state.compressedImage = compressed;

    document.getElementById('photo-preview-img').src = compressed.dataUrl;
    document.getElementById('photo-meta-text').textContent =
      `${compressed.width}×${compressed.height}px ・ ${formatByteSize(compressed.estimatedBytes)}`;

    document.getElementById('photo-picker').classList.add('hidden');
    document.getElementById('photo-preview-wrap').classList.remove('hidden');
    document.getElementById('result-card').classList.add('hidden');
    updateAnalyzeButtonState();
  } catch (err) {
    clearSelectedPhoto();
    showToast(err.message || '画像の読み込みに失敗しました。', 'error');
  } finally {
    setLoading(false);
  }
}

function clearSelectedPhoto() {
  state.compressedImage = null;
  document.getElementById('photo-preview-img').removeAttribute('src');
  document.getElementById('photo-meta-text').textContent = '';
  document.getElementById('photo-picker').classList.remove('hidden');
  document.getElementById('photo-preview-wrap').classList.add('hidden');
  updateAnalyzeButtonState();
}

async function handleAnalyzeAndSave() {
  if (state.isSubmitting) {
    return;
  }
  if (!isConfigured(state.settings)) {
    showToast('先に設定画面で GAS URL とパスコードを設定してください。', 'error');
    switchTab('settings');
    return;
  }
  if (!state.compressedImage) {
    showToast('料理の写真を選択してください。', 'error');
    return;
  }

  const note = document.getElementById('input-note').value.trim();

  state.isSubmitting = true;
  updateAnalyzeButtonState();
  setLoading(true, 'AIがカロリーと栄養素を解析・保存しています（5〜15秒程度）...');

  try {
    const savedMeal = await postAnalyzeAndSave({
      gasUrl: state.settings.gasUrl,
      token: state.settings.accessToken,
      imageBase64: state.compressedImage.base64,
      mimeType: state.compressedImage.mimeType,
      mealType: state.mealType,
      note
    });

    // 保存成功後は二重送信防止のため選択画像をクリアし、履歴・グラフキャッシュを無効化
    clearSelectedPhoto();
    document.getElementById('input-note').value = '';
    state.historyLoaded = false;
    state.chartCache = {};

    renderResultCard(savedMeal);
    showToast('解析結果を記録しました！', 'success');
  } catch (err) {
    // 失敗時は写真とメモを保持し、再試行しやすくする
    showToast(err.message || '解析・保存に失敗しました。', 'error', 5000);
    if (err && err.code === 'UNAUTHORIZED') {
      switchTab('settings');
    }
  } finally {
    state.isSubmitting = false;
    setLoading(false);
    updateAnalyzeButtonState();
  }
}

/* ============================================================================
 * 履歴画面
 * ============================================================================ */

function bindHistoryEvents() {
  document.getElementById('btn-refresh-history').addEventListener('click', () => {
    loadHistory();
  });
}

async function loadHistory() {
  const container = document.getElementById('history-container');

  if (!isConfigured(state.settings)) {
    container.innerHTML = `
      <div class="card empty-state">
        <p>GAS URL・パスコードが未設定のため履歴を取得できません。</p>
        <button type="button" id="btn-empty-go-settings" class="btn btn-primary">設定画面へ</button>
      </div>
    `;
    document.getElementById('btn-empty-go-settings')?.addEventListener('click', () => {
      switchTab('settings');
    });
    return;
  }

  container.innerHTML = '<div class="card empty-state"><p>履歴を読み込んでいます...</p></div>';

  try {
    const data = await getMealHistory({
      gasUrl: state.settings.gasUrl,
      token: state.settings.accessToken,
      limit: DEFAULT_HISTORY_LIMIT
    });
    state.historyLoaded = true;
    renderHistoryList(container, data.meals || [], DEFAULT_HISTORY_LIMIT);
  } catch (err) {
    container.innerHTML = `
      <div class="card empty-state">
        <p>${escapeHtml(err.message || '履歴の取得に失敗しました。')}</p>
        <button type="button" id="btn-retry-history" class="btn btn-secondary">再読み込み</button>
      </div>
    `;
    document.getElementById('btn-retry-history')?.addEventListener('click', () => {
      loadHistory();
    });
    showToast(err.message || '履歴の取得に失敗しました。', 'error');
  }
}

/* ============================================================================
 * グラフ画面（月間・日別縦棒グラフ）
 * ============================================================================ */

function bindChartEvents() {
  document.getElementById('btn-chart-prev').addEventListener('click', () => {
    state.chartMonth = shiftYearMonth(state.chartMonth, -1);
    updateChartMonthHeader();
    loadMonthlyChart();
  });

  document.getElementById('btn-chart-next').addEventListener('click', () => {
    const current = getCurrentYearMonth();
    const nextMonth = shiftYearMonth(state.chartMonth, 1);
    if (nextMonth > current) {
      return;
    }
    state.chartMonth = nextMonth;
    updateChartMonthHeader();
    loadMonthlyChart();
  });

  document.getElementById('btn-refresh-chart').addEventListener('click', () => {
    delete state.chartCache[state.chartMonth];
    loadMonthlyChart(true);
  });
}

function updateChartMonthHeader() {
  document.getElementById('chart-month-label').textContent = formatYearMonthLabel(state.chartMonth);
  const current = getCurrentYearMonth();
  document.getElementById('btn-chart-next').disabled = state.chartMonth >= current;
}

async function loadMonthlyChart(forceReload = false) {
  const container = document.getElementById('chart-container');
  updateChartMonthHeader();

  if (!isConfigured(state.settings)) {
    container.innerHTML = `
      <div class="card empty-state">
        <p>GAS URL・パスコードが未設定のためグラフを表示できません。</p>
        <button type="button" id="btn-chart-go-settings" class="btn btn-primary">設定画面へ</button>
      </div>
    `;
    document.getElementById('btn-chart-go-settings')?.addEventListener('click', () => {
      switchTab('settings');
    });
    return;
  }

  const targetMonth = state.chartMonth;
  if (!forceReload && state.chartCache[targetMonth]) {
    renderMonthlyChart(container, state.chartCache[targetMonth], {
      targetKcal: state.settings.targetKcal
    });
    return;
  }

  container.innerHTML = '<div class="card empty-state"><p>月間データを読み込んでいます...</p></div>';

  try {
    const data = await getMonthlySummary({
      gasUrl: state.settings.gasUrl,
      token: state.settings.accessToken,
      month: targetMonth
    });
    state.chartCache[targetMonth] = data;
    // 月切替中に古いレスポンスが返った場合は上書きしない
    if (state.chartMonth === targetMonth) {
      renderMonthlyChart(container, data, {
        targetKcal: state.settings.targetKcal
      });
    }
  } catch (err) {
    const hint = (err && err.code === 'INVALID_REQUEST')
      ? '<p class="toolbar-sub">※GAS の Code.gs を最新版へ更新し、「新バージョン」で再デプロイすると表示できます。</p>'
      : '';
    container.innerHTML = `
      <div class="card empty-state">
        <p>${escapeHtml(err.message || '月間データの取得に失敗しました。')}</p>
        ${hint}
        <button type="button" id="btn-retry-chart" class="btn btn-secondary">再読み込み</button>
      </div>
    `;
    document.getElementById('btn-retry-chart')?.addEventListener('click', () => {
      loadMonthlyChart(true);
    });
    showToast(err.message || '月間データの取得に失敗しました。', 'error');
  }
}

/* ============================================================================
 * 設定画面
 * ============================================================================ */

function bindSettingsEvents() {
  const form = document.getElementById('settings-form');
  const tokenInput = document.getElementById('input-access-token');
  const toggleBtn = document.getElementById('btn-toggle-token');

  toggleBtn.addEventListener('click', () => {
    const isPassword = tokenInput.type === 'password';
    tokenInput.type = isPassword ? 'text' : 'password';
    toggleBtn.textContent = isPassword ? '隠す' : '表示';
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const gasUrl = document.getElementById('input-gas-url').value.trim();
    const accessToken = tokenInput.value.trim();
    const targetKcal = normalizeTargetKcal(document.getElementById('input-target-kcal').value);

    if (!isValidGasUrl(gasUrl)) {
      showToast('有効な GAS WebアプリURL（https://...）を入力してください。', 'error');
      return;
    }
    if (!accessToken) {
      showToast('アクセスパスコードを入力してください。', 'error');
      return;
    }

    state.settings = { gasUrl, accessToken, targetKcal };
    saveSettings(state.settings);
    syncSettingsToForm();
    state.historyLoaded = false;
    state.chartCache = {};
    updateConfigUI();
    showToast('設定を保存しました。', 'success');
  });

  document.getElementById('btn-test-connection').addEventListener('click', async () => {
    const gasUrl = document.getElementById('input-gas-url').value.trim();
    const accessToken = tokenInput.value.trim();
    const targetKcal = normalizeTargetKcal(document.getElementById('input-target-kcal').value);
    const box = document.getElementById('connection-test-result');

    if (!isValidGasUrl(gasUrl) || !accessToken) {
      box.className = 'status-box error';
      box.textContent = 'GAS WebアプリURLとアクセスパスコードの両方を入力してください。';
      return;
    }

    setLoading(true, 'GASへの接続を確認しています...');
    try {
      const data = await pingGas({ gasUrl, token: accessToken });
      // テスト成功時に未保存であればそのまま保存も反映
      state.settings = { gasUrl, accessToken, targetKcal };
      saveSettings(state.settings);
      syncSettingsToForm();
      state.historyLoaded = false;
      state.chartCache = {};
      updateConfigUI();

      box.className = 'status-box success';
      box.textContent = `接続成功！設定も保存しました（サーバー時刻: ${data.serverTime || 'OK'}）`;
      showToast('GASとの接続に成功しました。', 'success');
    } catch (err) {
      box.className = 'status-box error';
      box.textContent = `接続失敗: ${err.message}`;
      showToast(err.message || '接続テストに失敗しました。', 'error');
    } finally {
      setLoading(false);
    }
  });

  document.getElementById('btn-clear-settings').addEventListener('click', () => {
    if (!window.confirm('この端末に保存された GAS URL とパスコードを削除しますか？')) {
      return;
    }
    clearSettings();
    state.settings = loadSettings();
    state.historyLoaded = false;
    state.chartCache = {};
    syncSettingsToForm();
    document.getElementById('connection-test-result').className = 'status-box hidden';
    updateConfigUI();
    showToast('設定をクリアしました。', 'info');
  });
}

function syncSettingsToForm() {
  document.getElementById('input-gas-url').value = state.settings.gasUrl;
  document.getElementById('input-access-token').value = state.settings.accessToken;
  document.getElementById('input-target-kcal').value = String(state.settings.targetKcal);
}

init();
