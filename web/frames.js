// frames.js — 「ギター」「体調」タブ（独立した画面を埋め込んで表示する）
//
// ギター練習（web/guitar/、旧 Guitar Days）と体調ノート（web/health/、旧 projecthealth）は、
// それぞれ独立した画面のまま、マイログの中に埋め込んで表示する。
// - 埋め込み画面は最初に開いたときに1回だけ作り、タブを切り替えても消さない
//   （ギターのタイマー・メトロノームや入力中の内容が、ほかのタブに移っても消えないように）
// - 埋め込み画面の中のメニューは隠し、マイログの上の帯の切り替えボタン（subnav）で代わりをする
//   （下のメニューが2段にならないように）
// - 記録はそれぞれが localStorage に保存する。マイログは、ホームの要約・カレンダー・
//   バックアップ（書き出し・読み込み）のときだけ読む
// app.js の state / showView / esc / localDate と、expenses.js の toast を使う。

const GUITAR_KEY = 'guitar-days-v1';
const HEALTH_KEYS = ['hc_settings', 'hc_metrics', 'hc_entries', 'hc_auto_factors', 'hc_insights', 'hc_experiments', 'hc_insight_history'];

const FRAMES = {
  guitar: {
    src: './guitar/index.html',
    title: 'ギター練習',
    tabs: [['today', '今日'], ['menus', 'メニュー'], ['history', '記録'], ['insights', '振り返り'], ['settings', '設定']],
    current: 'today',
    go(win, id) {
      if (id === 'settings') { win.document.getElementById('settings-open')?.click(); return false; }
      win.location.hash = id;
      return true;
    },
    // 埋め込み画面から届く「今の画面」をタブの名前に
    tabOf: page => page,
  },
  health: {
    src: './health/index.html',
    title: '体調',
    tabs: [['record', '記録'], ['insights', '気づき'], ['experiments', '実験'], ['settings', '設定']],
    current: 'record',
    go(win, id) { win.navigateTo?.(id); return true; },
    tabOf: screen => (screen === 'insight-history' ? 'insights' : screen.startsWith('onboarding') ? null : screen),
  },
};

const isFrameView = v => Object.prototype.hasOwnProperty.call(FRAMES, v);

function frameEl(app) {
  return document.querySelector(`#frame-host iframe[data-app="${app}"]`);
}

// render() のたびに呼ぶ: ギター・体調のタブのときだけ、その埋め込み画面を見せる
function syncFrames() {
  const host = document.getElementById('frame-host');
  const main = document.getElementById('main');
  const active = isFrameView(state.view) ? state.view : null;
  if (active && !frameEl(active)) {
    const frame = document.createElement('iframe');
    frame.src = FRAMES[active].src;
    frame.title = FRAMES[active].title;
    frame.dataset.app = active;
    host.appendChild(frame);
  }
  host.querySelectorAll('iframe').forEach(f => { f.hidden = f.dataset.app !== active; });
  host.hidden = !active;
  main.hidden = !!active;
  document.body.classList.toggle('frame-mode', !!active);
  renderSubnav();
  updateFrameHeight();
  if (active) {
    // ほかのタブのお知らせ（取り消すボタン）が、埋め込み画面に重ならないように消す
    document.querySelectorAll('.toast').forEach(t => t.remove());
  }
}

// 上の帯の切り替えボタン（ギター・体調の中の画面）
function renderSubnav() {
  const nav = document.getElementById('subnav');
  const conf = isFrameView(state.view) ? FRAMES[state.view] : null;
  nav.hidden = !conf;
  if (!conf) { nav.innerHTML = ''; return; }
  nav.innerHTML = conf.tabs.map(([id, label]) => `
    <button type="button" role="tab" class="${conf.current === id ? 'active' : ''}"
      aria-selected="${conf.current === id}" onclick="goFrameTab('${state.view}', '${id}')">${esc(label)}</button>`).join('');
}

function goFrameTab(app, id) {
  const frame = frameEl(app);
  const win = frame?.contentWindow;
  if (!win) return;
  try {
    if (FRAMES[app].go(win, id) !== false) {
      FRAMES[app].current = id;
      renderSubnav();
      scrollFrameToTop(app);
    }
  } catch { /* 読み込み中など。少し待てば押し直せる */ }
}

// 埋め込み画面の中を一番上へ（体調ノートは .screen の中でスクロールすることがある）
function scrollFrameToTop(app) {
  try {
    const win = frameEl(app)?.contentWindow;
    if (!win) return;
    const top = () => {
      win.scrollTo(0, 0);
      win.document.querySelectorAll('.screen, main').forEach(el => { el.scrollTop = 0; });
    };
    top();
    win.requestAnimationFrame?.(top);   // 画面を描き直したあとにもう一度
  } catch { /* 読み込み中 */ }
}

// 埋め込み画面から呼ばれる（画面が変わったとき）
window.onEmbeddedScreen = (app, screen) => {
  const conf = FRAMES[app];
  if (!conf) return;
  const tab = conf.tabOf(screen);
  if (tab && conf.tabs.some(([id]) => id === tab)) conf.current = tab;
  if (state.view === app) renderSubnav();
};

// 埋め込み画面の高さ = 画面の高さ − 上の帯 − 下のメニュー（スマホのとき）
function updateFrameHeight() {
  const top = document.querySelector('.topbar')?.getBoundingClientRect().height || 0;
  const bottomNav = window.matchMedia('(max-width: 760px)').matches
    ? document.querySelector('.sidebar')?.getBoundingClientRect().height || 0 : 0;
  document.documentElement.style.setProperty('--topbar-h', `${Math.round(top)}px`);
  document.documentElement.style.setProperty('--bottomnav-h', `${Math.round(bottomNav)}px`);
}
window.addEventListener('resize', updateFrameHeight);

function reloadFrame(app) {
  try { frameEl(app)?.contentWindow?.location.reload(); } catch { /* なにもしない */ }
}

// ── ギター練習のデータ ───────────────────────────────────────────────────────

function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const guitarData = () => readJSON(GUITAR_KEY);
const GUITAR_FEELINGS = { good: 'いい感じ', normal: 'いつも通り', hard: 'むずかしかった' };

// その日の練習記録（なければ空配列）
function guitarLogsOn(date) {
  const logs = guitarData()?.logs;
  return Array.isArray(logs) ? logs.filter(l => l?.date === date) : [];
}

// 練習した日（時間かチェックがある日）
function guitarPracticedDates() {
  const logs = guitarData()?.logs;
  if (!Array.isArray(logs)) return new Set();
  return new Set(logs.filter(l => l && (l.seconds > 0 || l.completed?.length)).map(l => l.date));
}

function shiftYmd(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

// ホームのタイル用: 今日練習したか・続けている日数・今週の日数
function guitarSummary() {
  const data = guitarData();
  if (!data || !Array.isArray(data.logs)) return null;
  const practiced = guitarPracticedDates();
  const today = localDate();
  let streak = 0;
  let cursor = practiced.has(today) ? today : shiftYmd(today, -1);
  while (practiced.has(cursor)) { streak++; cursor = shiftYmd(cursor, -1); }
  const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;   // 月曜始まり
  const weekStart = shiftYmd(today, -dow);
  const weekDays = [...practiced].filter(d => d >= weekStart && d <= today).length;
  const todayMinutes = Math.floor(guitarLogsOn(today).reduce((s, l) => s + (l.seconds || 0), 0) / 60);
  return { today: practiced.has(today), todayMinutes, streak, weekDays };
}

// ── 体調ノートのデータ ───────────────────────────────────────────────────────

function healthMetrics() {
  const m = readJSON('hc_metrics', []);
  return Array.isArray(m) ? m : [];
}

function healthEntries() {
  const e = readJSON('hc_entries', []);
  return Array.isArray(e) ? e : [];
}

// その日の記録を「項目名: 値」の並びで（項目の並び順）
function healthOn(date, entries = healthEntries(), metrics = healthMetrics()) {
  const byId = new Map(metrics.map(m => [String(m.id), m]));
  return entries
    .filter(e => e?.date === date && e.value != null)
    .map(e => {
      const m = byId.get(String(e.metric_id));
      const text = m?.dtype === 'binary' ? (e.value ? 'あり' : 'なし') : `${e.value} / 10`;
      return { name: m?.name || '（削除した項目）', text, order: metrics.indexOf(m) };
    })
    .sort((a, b) => a.order - b.order);
}

function healthSummary() {
  const settings = readJSON('hc_settings', {});
  if (!settings?.onboarded) return { started: false };
  const today = localDate();
  const recordedToday = healthEntries().some(e => e?.date === today && e.value != null);
  return { started: true, recordedToday, paused: !!settings.paused };
}

// ── ホームのタイル ───────────────────────────────────────────────────────────

const TILE_ICONS = {
  guitar: '<path d="m14 10 6-6m-3-1 4 4M12 8c-3-3-6 0-5 3-5 0-5 5-2 8s8 3 8-2c3 1 6-2 3-5Z"/><circle cx="9" cy="15" r="2"/>',
  health: '<path d="M3 12h4l2-4 4 9 2-5h6"/>',
  stock: '<path d="M4 8 12 4l8 4v9l-8 4-8-4Z"/><path d="m4 8 8 4 8-4M12 12v9"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 15h2"/>',
};
const tileIcon = name =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TILE_ICONS[name]}</svg>`;

function renderGuitarTile() {
  const s = guitarSummary();
  let value = 'まだ記録なし';
  let tone = 'muted';
  let sub = 'タップして練習をはじめる';
  if (s) {
    value = s.today ? `練習済み${s.todayMinutes ? `（${s.todayMinutes}分）` : ''}` : '今日はまだ';
    tone = s.today ? 'ok' : 'muted';
    sub = `続けて ${s.streak}日・今週 ${s.weekDays}日`;
  }
  return `
      <button type="button" class="tile" onclick="showView('guitar')">
        <span class="tile-label">${tileIcon('guitar')}ギター</span><span class="tile-arrow" aria-hidden="true">›</span>
        <span class="tile-value tile-${tone}">${esc(value)}</span>
        <span class="tile-sub">${esc(sub)}</span>
      </button>`;
}

function renderHealthTile() {
  const s = healthSummary();
  let value = '記録をはじめる';
  let tone = 'muted';
  let sub = '最初に記録する項目を決めます';
  if (s.started) {
    if (s.paused) { value = '一時停止中'; sub = '設定から再開できます'; }
    else if (s.recordedToday) { value = '記録済み'; tone = 'ok'; sub = '今日の体調'; }
    else { value = '今日はまだ'; sub = '1日10秒の記録'; }
  }
  return `
      <button type="button" class="tile" onclick="showView('health')">
        <span class="tile-label">${tileIcon('health')}体調</span><span class="tile-arrow" aria-hidden="true">›</span>
        <span class="tile-value tile-${tone}">${esc(value)}</span>
        <span class="tile-sub">${esc(sub)}</span>
      </button>`;
}

// ── バックアップ ─────────────────────────────────────────────────────────────

// ギター練習: 書き出し用（記録がなければ null）
const guitarExport = () => guitarData();

// 読み込み: ギター練習側と同じ検査をしてから置き換える
async function guitarValidate(data) {
  const { validateState } = await import('./guitar/core.js');
  validateState(data);   // 形式が違えば例外
}

async function guitarImport(data) {
  await guitarValidate(data);
  localStorage.setItem(GUITAR_KEY, JSON.stringify(data));
  reloadFrame('guitar');
}

function guitarClear() {
  localStorage.removeItem(GUITAR_KEY);
  reloadFrame('guitar');
}

// 体調ノート: localStorage のキーごとにそのまま書き出す（記録がなければ null）
function healthExport() {
  const out = {};
  for (const k of HEALTH_KEYS) {
    const v = readJSON(k, undefined);
    if (v !== undefined) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

function healthValidate(data) {
  const ok = data && typeof data === 'object' && !Array.isArray(data)
    && Object.keys(data).every(k => HEALTH_KEYS.includes(k))
    && ['hc_metrics', 'hc_entries', 'hc_auto_factors', 'hc_insights', 'hc_experiments', 'hc_insight_history']
      .every(k => data[k] == null || Array.isArray(data[k]))   // 体調ノートは空のとき null を保存することがある
    && (data.hc_settings == null || typeof data.hc_settings === 'object');
  if (!ok) throw new Error('体調ノートの記録の形式が違います');
}

function healthImport(data) {
  healthValidate(data);
  for (const k of HEALTH_KEYS) {
    if (data[k] == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(data[k]));
  }
  reloadFrame('health');
}

function healthClear() {
  HEALTH_KEYS.forEach(k => localStorage.removeItem(k));
  reloadFrame('health');
}
