import { STORAGE_KEY, dateKey, shiftDate, defaultState, freshDraft, elapsedSeconds, pauseDraft, formatTime, stats, dailyLog, safeUrl, validateState, isComplete } from './core.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icons = {
  today: '<rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 11h18m-14 5h3"/>',
  menus: '<path d="M8 4h12v16H8M4 4v16m8-11h4m-4 6h4"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v6l4 2"/>',
  insights: '<path d="M4 20V12m8 8V4m8 16v-12"/>',
  play: '<path d="m9 5 11 7-11 7Z"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  guitar: '<path d="m14 10 6-6m-3-1 4 4M12 8c-3-3-6 0-5 3-5 0-5 5-2 8s8 3 8-2c3 1 6-2 3-5Z"/><circle cx="9" cy="15" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  previous: '<path d="m14 6-6 6 6 6"/>',
  next: '<path d="m10 6 6 6-6 6"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.guitar}</svg>`;
let state, storageFailed = false, startupMessage = '';
try { const raw = localStorage.getItem(STORAGE_KEY); state = raw ? validateState(JSON.parse(raw)) : defaultState(); }
catch { state = defaultState(); storageFailed = true; startupMessage = '保存データを読み込めませんでした。設定からバックアップを復元できます。元データは上書きしていません。'; }
let page = 'today', calendarMonth = dateKey().slice(0, 7), selectedDate = '', toastTimeout, installPrompt, metronome = null;
function save() {
  if (storageFailed) { toast('保存が止まっています。設定からデータを書き出すか、バックアップを読み込んでください。'); return false; }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
  catch { storageFailed = true; render(); toast('端末に保存できません。設定からバックアップを書き出してください。'); return false; }
}
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimeout); toastTimeout = setTimeout(() => $('#toast').classList.remove('visible'), 4500); }
function currentDraft() { const today = dateKey(); return state.drafts[today] ||= freshDraft(state.routine); }
function dateLabel(key, year = false) { return new Date(`${key}T12:00:00`).toLocaleDateString('ja-JP', { ...(year ? { year: 'numeric' } : {}), month: 'long', day: 'numeric', weekday: 'short' }); }
function minutes(s) { return `${Math.floor(s / 60)}<small>分</small>${s % 60 ? ` ${s % 60}<small>秒</small>` : ''}`; }
const feelings = { good: 'いい感じ', normal: 'いつも通り', hard: 'むずかしかった' };
const navItems = [['today', '今日の練習'], ['menus', '練習メニュー'], ['history', '練習の記録'], ['insights', '振り返り']];
function header(action = '') { return action ? `<div class="page-toolbar">${action}</div>` : ''; }
function render() {
  page = location.hash.slice(1); if (!navItems.some(([id]) => id === page)) page = 'today';
  $('#navigation').innerHTML = navItems.map(([id, label]) => `<a href="#${id}" class="nav-item ${page === id ? 'active' : ''}" ${page === id ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span></a>`).join('');
  $('#main').innerHTML = (storageFailed ? '<div class="storage-warning" role="alert">端末への保存が停止しています。設定からバックアップをご確認ください。</div>' : '') + ({ today: todayPage, menus: menusPage, history: historyPage, insights: insightsPage })[page]();
  updateTimer();
  // マイログに埋め込まれているとき: 今の画面を知らせる（上部の切り替えボタンの表示を合わせる）
  try { window.parent?.onEmbeddedScreen?.('guitar', page); } catch {}
}
function todayPage() {
  const d = currentDraft(), total = d.ids.length, count = d.completed.length;
  const st = stats(state.logs), logged = state.logs.find(l => l.id === `daily-${dateKey()}`);
  const priorRunning = Object.entries(state.drafts).filter(([key, value]) => key !== dateKey() && value.startedAt !== null);
  return `<div class="today-meta"><span>${dateLabel(dateKey(), true)}</span><span class="muted">目安 ${state.target}分</span></div>` +
    priorRunning.map(([key]) => `<div class="notice">${esc(dateLabel(key))}のタイマーが動いています。<button class="text-button" data-action="recover-timer" data-id="${key}">時間を確認して記録</button></div>`).join('') +
    `<div class="today-grid"><section class="routine-section"><div class="section-heading"><h2>1本ずつ、1回</h2><span class="count-badge">${count} / ${total} 完了</span></div><div class="progress-track"><span style="width:${total ? count / total * 100 : 0}%"></span></div>
    <div class="practice-list">${d.ids.length ? d.ids.map(id => {
      const m = state.menus.find(m => m.id === id); if (!m) return '';
      const done = d.completed.includes(id);
      return `<article class="practice-card ${done ? 'done' : ''}"><button class="check-button" aria-label="${esc(m.name)}を${done ? '未完了に戻す' : '1回できたにする'}" aria-pressed="${done}" data-action="complete" data-id="${esc(id)}">${icon('check')}</button><div class="practice-content"><h3>${esc(m.name)}</h3><p>${esc(m.note || '無理のない範囲で1回。')}</p><div class="practice-meta"><span>目安 ${m.minutes}分</span></div></div><span class="done-label">${done ? '完了' : ''}</span></article>`;
    }).join('') : '<div class="empty">メニュー画面で「今日の練習に入れる」を選んでください。</div>'}</div><p class="hint">丸いボタンを押して「1回できた」を記録。5分は時間の目安です。</p></section>
    <section class="timer-card"><div class="section-heading"><h2>${icon('clock')} タイマー</h2><span class="live-label" id="timer-status"></span></div><div class="timer" id="timer" role="timer">00:00</div><button class="button primary full" data-action="timer" id="timer-button"></button><div class="timer-tools"><button class="text-button" data-action="metronome">メトロノーム</button><button class="text-button" data-action="manual">${icon('plus')} 手入力</button></div><hr><label for="daily-note" class="field-label">メモ <span>任意</span></label><textarea id="daily-note" maxlength="2000" placeholder="気づいたことを残す">${esc(d.note)}</textarea><fieldset class="feeling"><legend>今日の感覚 <span>任意</span></legend>${Object.entries(feelings).map(([id, text]) => `<button type="button" class="feeling-button ${d.feeling === id ? 'selected' : ''}" aria-pressed="${d.feeling === id}" data-action="feeling" data-id="${id}">${text}</button>`).join('')}</fieldset><button class="button save-button full" data-action="save-daily">${icon('check')} ${logged ? '記録を更新' : '練習を記録'}</button><p class="hint centered">${logged ? '同じ日の記録を更新します。' : '途中まででも記録できます。'}</p></section></div>
    <section class="week-strip"><span class="muted">今週</span><div class="strip-stat"><strong>${st.weekDays}<small>日</small></strong><span>練習日数</span></div><div class="strip-stat"><strong>${minutes(st.weekSeconds)}</strong><span>練習時間</span></div><a href="#insights" class="text-button">振り返り</a></section>`;
}
function updateTimer() {
  if (page !== 'today' || !$('#timer')) return;
  const d = currentDraft(); $('#timer').textContent = formatTime(elapsedSeconds(d));
  $('#timer-status').textContent = d.startedAt !== null ? '計測中' : '自分のペースで';
  $('#timer-button').innerHTML = `${icon(d.startedAt !== null ? 'pause' : 'play')} ${d.startedAt !== null ? '一時停止する' : d.elapsed ? '練習を再開する' : '練習をはじめる'}`;
}
function menusPage() {
  return header(`<button class="button secondary compact" data-action="add-menu">${icon('plus')} メニューを追加</button>`) +
    `<div class="notice">チェックしたメニューが、毎日の「いつもの練習」になります。今日の完了・計測がある場合、変更は明日から反映されます。</div><section class="library-grid">${state.menus.map(m => `<article class="library-card"><div class="library-top"><span class="menu-symbol">${icon('guitar')}</span><button class="text-button" data-action="edit-menu" data-id="${esc(m.id)}">編集</button></div><span class="category">${esc(m.category)}</span><h2>${esc(m.name)}</h2><p>${esc(m.note)}</p><div class="tags"><span>目安 ${m.minutes}分</span>${m.bpm ? `<span>現在 ${esc(m.bpm)} BPM</span>` : ''}${m.targetBpm ? `<span>目標 ${esc(m.targetBpm)} BPM</span>` : ''}</div><label class="routine-toggle"><input type="checkbox" data-routine="${esc(m.id)}" ${state.routine.includes(m.id) ? 'checked' : ''}> 毎日の練習に入れる</label></article>`).join('')}</section><section class="panel sets-panel"><div class="section-heading"><div><h2>練習セット</h2><p class="muted small">今選んでいる組み合わせを保存できます。</p></div><button class="button secondary compact" data-action="save-set">組み合わせを保存</button></div><div class="set-list">${state.sets.length ? state.sets.map(s => `<div class="set-row"><span><strong>${esc(s.name)}</strong><small>${s.ids.length}メニュー</small></span><button class="button secondary compact" data-action="apply-set" data-id="${esc(s.id)}">使う</button><button class="text-button danger" data-action="delete-set" data-id="${esc(s.id)}">削除</button></div>`).join('') : '<p class="muted">「毎日15分」や「休日のゆっくり練習」など、お好みのセットを。</p>'}</div></section>`;
}
function historyPage() {
  const [y, m] = calendarMonth.split('-').map(Number), first = new Date(y, m - 1, 1), last = new Date(y, m, 0).getDate(), offset = (first.getDay() + 6) % 7;
  const days = new Set(state.logs.filter(l => l.completed.length || l.seconds).map(l => l.date));
  const logs = state.logs.filter(l => selectedDate ? l.date === selectedDate : l.date.startsWith(calendarMonth)).sort((a, b) => b.date.localeCompare(a.date));
  return header(`<button class="button primary compact" data-action="manual">${icon('plus')} 手入力で記録</button>`) + `<div class="history-grid"><section class="panel calendar-panel"><div class="section-heading"><button class="icon-button" aria-label="前の月" data-action="prev-month">${icon('previous')}</button><h2>${y}年 ${m}月</h2><button class="icon-button" aria-label="次の月" data-action="next-month">${icon('next')}</button></div><div class="calendar">${['月', '火', '水', '木', '金', '土', '日'].map(w => `<span class="weekday">${w}</span>`).join('')}${'<span></span>'.repeat(offset)}${Array.from({ length: last }, (_, i) => { const key = `${calendarMonth}-${String(i + 1).padStart(2, '0')}`; return `<button class="calendar-day ${days.has(key) ? 'practiced' : ''} ${key === dateKey() ? 'is-today' : ''} ${selectedDate === key ? 'selected' : ''}" data-action="select-date" data-id="${key}" aria-label="${dateLabel(key)}${days.has(key) ? '、練習あり' : ''}" aria-pressed="${selectedDate === key}">${i + 1}${days.has(key) ? '<i></i>' : ''}</button>`; }).join('')}</div><p class="hint">緑の丸はギターに触れた日。</p>${selectedDate ? '<button class="text-button" data-action="clear-date">この月のすべての記録を見る</button>' : ''}</section><section><div class="section-heading"><h2>${selectedDate ? esc(dateLabel(selectedDate)) : 'この月の記録'}</h2><span class="muted small">${logs.length}件</span></div>${logs.length ? logs.map(logCard).join('') : '<div class="empty panel">まだ記録がありません。<br>短い練習も、今日の一歩になります。</div>'}</section></div>`;
}
function logCard(l) {
  return `<article class="log-card panel"><div class="section-heading"><h3>${dateLabel(l.date)}</h3><strong class="log-time">${minutes(l.seconds)}</strong></div><div class="tags">${isComplete(l) ? '<span class="success-tag">いつもの練習、全部できた</span>' : `<span>${l.kind === 'manual' ? '手入力の記録' : `${l.completed.length} / ${l.menuIds.length} 完了`}</span>`}${l.feeling ? `<span>${feelings[l.feeling]}</span>` : ''}</div><p class="log-menus">${l.menuNames.map(esc).join(' / ') || '自由練習'}</p>${l.note ? `<p class="log-note">${esc(l.note)}</p>` : ''}<div class="log-actions"><button class="text-button" data-action="edit-log" data-id="${esc(l.id)}">記録を編集</button><button class="text-button danger" data-action="delete-log" data-id="${esc(l.id)}">削除</button></div></article>`;
}
function insightsPage() {
  const today = dateKey(), st = stats(state.logs), weekStart = shiftDate(today, -6);
  const days = Array.from({ length: 7 }, (_, i) => { const key = shiftDate(weekStart, i); return { key, seconds: state.logs.filter(l => l.date === key).reduce((sum, l) => sum + l.seconds, 0) }; });
  const max = Math.max(state.target * 60, ...days.map(d => d.seconds));
  const bpmEntries = state.logs.flatMap(l => l.bpm.map(b => ({ ...b, date: l.date }))).sort((a, b) => a.date.localeCompare(b.date));
  return `<section class="stats-grid">${[[st.days, '日', 'ギターに触れた日'], [Math.floor(st.totalSeconds / 60), '分', 'これまでの練習時間'], [st.streak, '日', '続けて触れた日'], [st.completeDays, '日', 'いつもの練習が全部できた日']].map(([n, unit, label]) => `<article class="stat-card"><span>${label}</span><strong>${n}<small>${unit}</small></strong></article>`).join('')}</section><section class="panel chart-panel"><div class="section-heading"><div><h2>この7日間の練習</h2><p class="muted small">時間が短くても、できた日はちゃんと一歩。</p></div><span class="pill light">目安 ${state.target}分 / 日</span></div><div class="bar-chart">${days.map(d => `<div class="bar-column"><span class="bar-value">${Math.floor(d.seconds / 60)}分${d.seconds % 60 ? `${d.seconds % 60}秒` : ''}</span><div class="bar-track"><div class="bar ${d.key === today ? 'current' : ''}" style="height:${d.seconds / max * 100}%"></div></div><span>${new Date(`${d.key}T12:00:00`).getMonth() + 1}/${Number(d.key.slice(-2))}</span></div>`).join('')}</div></section><section class="panel"><h2>テンポの記録</h2><p class="muted">速さを意識したくなったら、メニューに現在・目標BPMを入力できます。練習を記録した日の値が残ります。</p>${bpmEntries.length ? `<div class="bpm-list">${bpmEntries.slice(-20).reverse().map(b => `<div><span>${esc(b.name)}<small>${esc(b.date)}</small></span><strong>${b.value} BPM</strong></div>`).join('')}</div>` : '<p class="hint">今は速さを気にしなくて大丈夫。必要になったときに使いましょう。</p>'}</section>`;
}
const modal = $('#modal');
function openModal(title, body) { $('#modal-content').innerHTML = `<div class="modal-header"><h2>${title}</h2><button class="icon-button" data-action="close-modal" aria-label="閉じる">${icon('close')}</button></div>${body}`; if (!modal.open) modal.showModal(); }
function formField(label, name, value = '', extra = '') { return `<label class="form-field">${label}<input name="${name}" value="${esc(value)}" ${extra}></label>`; }
function menuModal(id) {
  const m = state.menus.find(m => m.id === id) || { id: '', name: '', category: 'ギターに慣れる', minutes: 5, note: '', url: '', bpm: '', targetBpm: '' };
  openModal(m.id ? 'メニューを編集' : '練習メニューを追加', `<form id="menu-form" data-id="${esc(m.id)}">${formField('メニュー名', 'name', m.name, 'required maxlength="100" placeholder="例：指を動かす練習"')}${formField('カテゴリ', 'category', m.category, 'required maxlength="50" list="categories"')}<datalist id="categories"><option>ギターに慣れる</option><option>基礎練習</option><option>曲の練習</option></datalist>${formField('目安の時間（分）', 'minutes', m.minutes, 'type="number" min="1" max="1440" required')}<label class="form-field">練習のポイント<textarea name="note" maxlength="2000">${esc(m.note)}</textarea></label><div class="form-row">${formField('現在BPM（任意）', 'bpm', m.bpm, 'type="number" min="30" max="300"')}${formField('目標BPM（任意）', 'targetBpm', m.targetBpm, 'type="number" min="30" max="300"')}</div><button class="button primary full" type="submit">保存する</button>${m.id ? `<button type="button" class="text-button danger full" data-action="delete-menu" data-id="${esc(m.id)}">このメニューを削除</button>` : ''}</form>`);
}
function recordModal(id, draftDate) {
  const old = state.logs.find(l => l.id === id), draft = draftDate && state.drafts[draftDate];
  const l = old || (draft ? { ...dailyLogAllowEmpty(draftDate), seconds: elapsedSeconds(draft) } : { date: dateKey(), seconds: 0, note: '', feeling: '' });
  openModal(old ? '記録を編集' : draft ? '前日のタイマーを整理' : '練習を手入力で記録', `<form id="log-form" data-id="${esc(old?.id || '')}" data-draft="${esc(draftDate || '')}">${formField('練習した日', 'date', l.date, `type="date" required max="${dateKey()}" ${old?.kind === 'daily' || draft ? 'readonly' : ''}`)}<div class="form-row">${formField('練習時間（分）', 'minutes', Math.floor(l.seconds / 60), 'type="number" min="0" max="1440" required')}${formField('秒', 'seconds', l.seconds % 60, 'type="number" min="0" max="59" required')}</div>${!old && !draft ? `<label class="form-field">練習内容<select name="menu"><option value="">自由練習</option>${state.menus.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></label>` : ''}<label class="form-field">ひとことメモ<textarea name="note" maxlength="2000">${esc(l.note)}</textarea></label><p class="hint">動画を開いていた時間と練習時間が違う場合は、ここで調整できます。</p><button class="button primary full" type="submit">記録を保存</button></form>`);
}
function dailyLogAllowEmpty(date) { const d = state.drafts[date]; return { id: `daily-${date}`, kind: 'daily', date, seconds: elapsedSeconds(d), menuIds: [...d.ids], completed: [...d.completed], menuNames: d.ids.map(id => state.menus.find(m => m.id === id)?.name || '以前のメニュー'), note: d.note, feeling: d.feeling, bpm: [] }; }
function settingsModal() {
  openModal('設定・バックアップ', `<form id="settings-form">${formField('1日の目安（分）', 'target', state.target, 'type="number" min="1" max="1440" required')}<button type="submit" class="button secondary full">目標を保存</button></form><hr><h3>記録を大切に保管する</h3><p class="muted small">データはこのブラウザだけに保存されます。別の端末への自動同期はありません。定期的にバックアップを保存してください。</p><button class="button primary full" data-action="export">バックアップを書き出す（JSON）</button><label class="button secondary full import-label">バックアップを読み込む<input id="import-file" type="file" accept="application/json,.json"></label><p class="hint">読み込み前に確認します。既存の記録はバックアップの内容に置き換わります。</p><p class="hint">マイログの設定にある「データを書き出す」にも、ギター練習の記録が含まれます。</p>`);
}
function syncRoutine() { const d = currentDraft(); if (!d.completed.length && !d.elapsed && d.startedAt === null) d.ids = [...state.routine]; }
function upsertLog(log) { const idx = state.logs.findIndex(l => l.id === log.id); if (idx < 0) state.logs.push(log); else state.logs[idx] = log; }
document.addEventListener('click', async e => {
  const button = e.target.closest('[data-action]'); if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'close-modal') { modal.close(); stopMetronome(); }
  else if (action === 'complete') { const d = currentDraft(); d.completed = d.completed.includes(id) ? d.completed.filter(x => x !== id) : [...d.completed, id]; save(); render(); }
  else if (action === 'timer') { const d = currentDraft(); if (d.startedAt !== null) pauseDraft(d); else d.startedAt = Date.now(); save(); updateTimer(); }
  else if (action === 'feeling') { const d = currentDraft(); d.feeling = d.feeling === id ? '' : id; save(); render(); }
  else if (action === 'save-daily') {
    const d = currentDraft(); pauseDraft(d);
    try { const log = dailyLog(state, dateKey()); upsertLog(log); const ok = save(); render(); if (ok) toast(isComplete(log) ? '今日の3本、できました。おつかれさま！' : '今日の一歩を記録しました。おつかれさま！'); }
    catch (err) { save(); updateTimer(); toast(err.message); }
  }
  else if (action === 'add-menu' || action === 'edit-menu') menuModal(id);
  else if (action === 'delete-menu') {
    if (!confirm('このメニューを削除しますか？ 過去の練習記録は残ります。')) return;
    const inUse = Object.values(state.drafts).some(d => d.ids.includes(id) && (d.completed.length || d.elapsed || d.startedAt !== null));
    if (inUse) { toast('このメニューは進行中の練習で使われています。まず練習を記録し、明日以降に削除してください。'); return; }
    state.menus = state.menus.filter(m => m.id !== id); state.routine = state.routine.filter(x => x !== id);
    state.sets = state.sets.map(s => ({ ...s, ids: s.ids.filter(x => x !== id) })).filter(s => s.ids.length);
    for (const d of Object.values(state.drafts)) { d.ids = d.ids.filter(x => x !== id); d.completed = d.completed.filter(x => x !== id); }
    save(); modal.close(); render();
  }
  else if (action === 'manual') recordModal();
  else if (action === 'edit-log') recordModal(id);
  else if (action === 'recover-timer') { pauseDraft(state.drafts[id]); save(); recordModal('', id); }
  else if (action === 'delete-log') {
    if (!confirm('この練習記録を削除しますか？')) return;
    const l = state.logs.find(l => l.id === id); state.logs = state.logs.filter(l => l.id !== id);
    if (l?.kind === 'daily') delete state.drafts[l.date]; save(); render(); toast('記録を削除しました。');
  }
  else if (action === 'prev-month' || action === 'next-month') { const [y, m] = calendarMonth.split('-').map(Number); calendarMonth = dateKey(new Date(y, m - 1 + (action === 'prev-month' ? -1 : 1), 1)).slice(0, 7); selectedDate = ''; render(); }
  else if (action === 'select-date') { selectedDate = selectedDate === id ? '' : id; render(); }
  else if (action === 'clear-date') { selectedDate = ''; render(); }
  else if (action === 'save-set') {
    if (!state.routine.length) { toast('先に毎日の練習に入れるメニューを選んでください。'); return; }
    openModal('練習セットを保存', `<form id="set-form">${formField('セット名', 'name', '', 'required maxlength="100" placeholder="例：毎日15分"')}<p class="muted">今選んでいる${state.routine.length}メニューを保存します。</p><button type="submit" class="button primary full">保存する</button></form>`);
  }
  else if (action === 'apply-set') { state.routine = [...state.sets.find(s => s.id === id).ids]; syncRoutine(); save(); render(); toast('毎日の練習セットを変更しました。進行中の練習には明日から反映します。'); }
  else if (action === 'delete-set') { if (confirm('この練習セットを削除しますか？')) { state.sets = state.sets.filter(s => s.id !== id); save(); render(); } }
  else if (action === 'export') {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `guitar-days-${dateKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); toast('バックアップを書き出しました。');
  }
  else if (action === 'metronome') {
    openModal('メトロノーム', `<p class="muted">今は使わなくても大丈夫。一定のリズムで練習したいときに。</p><label class="form-field">テンポ（BPM）<input id="metro-bpm" type="number" min="30" max="300" value="60"></label><div class="metro-beat" id="metro-beat" aria-hidden="true"></div><button class="button primary full" data-action="metro-toggle" id="metro-toggle">音を出す</button><p class="hint">画面を閉じると停止します。ほかのアプリやタブに切り替えると、音が止まる場合があります。</p>`);
  }
  else if (action === 'metro-toggle') {
    if (metronome) { stopMetronome(); return; }
    const input = $('#metro-bpm'); if (!input.reportValidity()) return;
    try { await startMetronome(Number(input.value)); } catch { stopMetronome(); toast('このブラウザでは音を開始できませんでした。'); }
  }
  else if (action === 'install' && installPrompt) { await installPrompt.prompt(); installPrompt = null; }
});
document.addEventListener('input', e => { if (e.target.id === 'daily-note') { currentDraft().note = e.target.value; save(); } });
document.addEventListener('change', async e => {
  if (e.target.dataset.routine) { const id = e.target.dataset.routine; state.routine = e.target.checked ? [...new Set([...state.routine, id])] : state.routine.filter(x => x !== id); syncRoutine(); save(); }
  if (e.target.id === 'metro-bpm' && metronome) { if (e.target.reportValidity()) { stopMetronome(); await startMetronome(Number(e.target.value)); } }
  if (e.target.id === 'import-file') {
    const file = e.target.files[0]; if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('10MB以下のバックアップを選んでください。');
      const imported = validateState(JSON.parse(await file.text()));
      if (!confirm(`${imported.logs.length}件の練習記録を読み込みます。今のデータを置き換えますか？ 未保存なら、先にキャンセルしてバックアップを書き出してください。`)) { e.target.value = ''; return; }
      // Imported running clocks must not add time spent moving backups between devices.
      for (const d of Object.values(imported.drafts)) d.startedAt = null;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(imported)); state = imported; storageFailed = false; modal.close(); render(); toast('バックアップを読み込みました。');
    } catch (err) { toast(err instanceof SyntaxError ? 'JSONファイルを読み取れませんでした。' : err.message); e.target.value = ''; }
  }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const form = e.target, f = new FormData(form);
  if (form.id === 'menu-form') {
    const name = f.get('name').trim(), category = f.get('category').trim();
    const url = state.menus.find(m => m.id === form.dataset.id)?.url || ''; // Retain old backup metadata without exposing a link.
    if (!name || !category) { toast('名前とカテゴリを入力してください。'); return; }
    if (url && !safeUrl(url)) { toast('httpまたはhttpsのリンクを入力してください。'); return; }
    if (state.menus.length >= 100 && !form.dataset.id) { toast('メニューは100件まで保存できます。'); return; }
    const m = { id: form.dataset.id || crypto.randomUUID(), name, category, minutes: Number(f.get('minutes')), url, note: f.get('note').trim(), bpm: f.get('bpm') || '', targetBpm: f.get('targetBpm') || '' };
    const idx = state.menus.findIndex(x => x.id === m.id); if (idx >= 0) state.menus[idx] = m; else state.menus.push(m);
  } else if (form.id === 'log-form') {
    const old = state.logs.find(l => l.id === form.dataset.id), draftDate = form.dataset.draft, date = f.get('date'), seconds = Number(f.get('minutes')) * 60 + Number(f.get('seconds'));
    if (!date || date > dateKey() || date < '1900-01-01') { toast('今日以前の有効な日付を入力してください。'); return; }
    const base = old || (draftDate ? dailyLogAllowEmpty(draftDate) : null);
    if (!seconds && !base?.completed.length) { toast('練習時間を入力してください。'); return; }
    if (base) {
      const log = { ...base, date, seconds, note: f.get('note').trim() }; upsertLog(log);
      if (log.kind === 'daily' && state.drafts[log.date]) { const d = state.drafts[log.date]; d.elapsed = seconds; d.startedAt = null; d.note = log.note; }
    } else {
      const m = state.menus.find(m => m.id === f.get('menu'));
      state.logs.push({ id: crypto.randomUUID(), kind: 'manual', date, seconds, menuIds: m ? [m.id] : [], completed: m ? [m.id] : [], menuNames: m ? [m.name] : [], note: f.get('note').trim(), feeling: '', bpm: m?.bpm ? [{ id: m.id, name: m.name, value: Number(m.bpm) }] : [] });
    }
  } else if (form.id === 'settings-form') { state.target = Number(f.get('target')); }
  else if (form.id === 'set-form') {
    const name = f.get('name').trim(); if (!name) { toast('セット名を入力してください。'); return; }
    if (state.sets.length >= 100) { toast('セットは100件まで保存できます。'); return; }
    state.sets.push({ id: crypto.randomUUID(), name, ids: [...state.routine] });
  } else return;
  const ok = save(); modal.close(); render(); if (ok) toast('保存しました。');
});
$('#settings-open').addEventListener('click', settingsModal);
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
window.addEventListener('storage', e => {
  if (e.key === STORAGE_KEY) { toast('別のタブで記録が変更されました。このタブを再読み込みしてください。'); storageFailed = true; render(); }
});
modal.addEventListener('close', stopMetronome);
let displayedDate = dateKey();
setInterval(() => { if (displayedDate !== dateKey()) { displayedDate = dateKey(); render(); } else updateTimer(); }, 1000);
async function startMetronome(bpm) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume();
  let next = ctx.currentTime + .05;
  const tick = () => {
    while (next < ctx.currentTime + .12) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(); osc.frequency.value = 880;
      gain.gain.setValueAtTime(.15, next); gain.gain.exponentialRampToValueAtTime(.001, next + .045); osc.connect(gain); gain.connect(ctx.destination); osc.start(next); osc.stop(next + .05); next += 60 / bpm;
    }
  };
  tick(); metronome = { ctx, interval: setInterval(tick, 25) };
  $('#metro-toggle').textContent = '音を止める'; $('#metro-beat').classList.add('beating'); $('#metro-beat').style.animationDuration = `${60 / bpm}s`;
}
function stopMetronome() { if (metronome) { clearInterval(metronome.interval); metronome.ctx.close(); metronome = null; } if ($('#metro-toggle')) $('#metro-toggle').textContent = '音を出す'; $('#metro-beat')?.classList.remove('beating'); }
document.addEventListener('visibilitychange', () => { if (document.hidden) stopMetronome(); });
render(); if (startupMessage) toast(startupMessage);
// マイログの「ギター」タブの中で動く。オフライン対応はマイログの Service Worker が受け持つ。
