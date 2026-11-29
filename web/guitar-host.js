// guitar-host.js — 「ギター」タブ（ギター練習 = 旧 Guitar Days を web/guitar/ で動かす）
//
// ギター練習は独立した画面（web/guitar/index.html）のまま、マイログの中に埋め込んで表示する。
// - 埋め込み画面は最初に開いたときに1回だけ作り、タブを切り替えても消さない
//   （タイマー・メトロノーム・入力中のメモが、ほかのタブに移っても消えないように）
// - 記録はギター練習側が localStorage（GUITAR_KEY）に保存する。マイログは
//   ホームの要約表示と、バックアップ（書き出し・読み込み）のときだけ読む
// app.js の state / showView / esc と、expenses.js の toast を使う。

const GUITAR_KEY = 'guitar-days-v1';

function guitarData() {
  try {
    const raw = localStorage.getItem(GUITAR_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ホームのタイル用: 今日練習したか・続けている日数・今週の日数
function guitarSummary() {
  const data = guitarData();
  if (!data || !Array.isArray(data.logs)) return null;
  const practiced = new Set(
    data.logs.filter(l => l && (l.seconds > 0 || l.completed?.length)).map(l => l.date)
  );
  const today = localDate();
  const shift = (ymd, n) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return localDate(new Date(y, m - 1, d + n));
  };
  let streak = 0;
  let cursor = practiced.has(today) ? today : shift(today, -1);
  while (practiced.has(cursor)) { streak++; cursor = shift(cursor, -1); }
  const dow = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;   // 月曜始まり
  const weekStart = shift(today, -dow);
  const weekDays = [...practiced].filter(d => d >= weekStart && d <= today).length;
  const todayMinutes = Math.floor(
    data.logs.filter(l => l?.date === today).reduce((s, l) => s + (l.seconds || 0), 0) / 60
  );
  return { today: practiced.has(today), todayMinutes, streak, weekDays };
}

function renderGuitarTile() {
  const s = guitarSummary();
  let value = 'まだ記録なし';
  let tone = 'muted';
  let sub = 'タップして練習をはじめる';
  if (s) {
    value = s.today ? `今日は練習済み${s.todayMinutes ? `（${s.todayMinutes}分）` : ''}` : '今日はまだ';
    tone = s.today ? 'ok' : 'muted';
    sub = `続けて ${s.streak}日・今週 ${s.weekDays}日`;
  }
  return `
      <button type="button" class="tile tile-wide" onclick="showView('guitar')">
        <span class="tile-label">ギター練習</span><span class="tile-arrow" aria-hidden="true">↗</span>
        <span class="tile-value tile-${tone}">${esc(value)}</span>
        <span class="tile-sub">${esc(sub)}</span>
      </button>`;
}

// render() のたびに呼ぶ: ギタータブのときだけ埋め込み画面を見せる
function syncGuitarView() {
  const host = document.getElementById('guitar-host');
  const main = document.getElementById('main');
  const active = state.view === 'guitar';
  if (active && !host.querySelector('iframe')) {
    const frame = document.createElement('iframe');
    frame.src = './guitar/index.html';
    frame.title = 'ギター練習';
    host.appendChild(frame);
  }
  host.hidden = !active;
  main.hidden = active;
  document.body.classList.toggle('guitar-mode', active);
  if (active) {
    updateGuitarHeight();
    // ほかのタブのお知らせ（取り消すボタン）が、ギター練習の下のメニューに重ならないように消す
    document.querySelectorAll('.toast').forEach(t => t.remove());
  }
}

// 埋め込み画面の高さ = 画面の高さ − 上のタブの帯
function updateGuitarHeight() {
  const header = document.querySelector('.app-header');
  const h = header ? header.getBoundingClientRect().height : 0;
  document.documentElement.style.setProperty('--app-header-h', `${Math.round(h)}px`);
}
window.addEventListener('resize', updateGuitarHeight);

function reloadGuitarFrame() {
  const frame = document.querySelector('#guitar-host iframe');
  if (frame) frame.contentWindow?.location.reload();
}

// ── バックアップ ─────────────────────────────────────────────────────────────

// 書き出し用（記録がなければ null）
function guitarExport() {
  return guitarData();
}

// 読み込み: ギター練習側と同じ検査をしてから置き換える
async function guitarImport(data) {
  const { validateState } = await import('./guitar/core.js');
  validateState(data);   // 形式が違えば例外
  localStorage.setItem(GUITAR_KEY, JSON.stringify(data));
  reloadGuitarFrame();
}

function guitarClear() {
  localStorage.removeItem(GUITAR_KEY);
  reloadGuitarFrame();
}
