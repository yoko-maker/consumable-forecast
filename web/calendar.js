// calendar.js — カレンダー（日・週・月）
// その日の「支出・ギター練習・体調・一言日記」をまとめて見る。
//   月: 日ごとの支出額と、ギター・体調・日記の印。日を押すと「日」へ
//   週: 1日1行で、それぞれの中身を短く
//   日: すべての中身。日記と支出はここから書ける
// 支出・日記は IndexedDB、ギター練習・体調は localStorage（frames.js）から読む。週は月曜始まり。

Object.assign(state, {
  cal: { mode: 'month', date: localDate() },   // date: 表示の基準日
  calData: null,      // 読み込んだ範囲のデータ { key, days: Map(date → 中身) }
  calLoading: null,
});

const CAL_MODES = [['day', '日'], ['week', '週'], ['month', '月']];
const MARK_LABELS = { money: '支出', guitar: 'ギター', health: '体調', diary: '日記' };

const chevron = dir => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? 'm14 6-6 6 6 6' : 'm10 6 6 6-6 6'}"/></svg>`;

function ymdParts(ymd) { return ymd.split('-').map(Number); }
function mondayOf(ymd) {
  const [y, m, d] = ymdParts(ymd);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return shiftYmd(ymd, -dow);
}

// 表示する日付の範囲
function calRange(mode = state.cal.mode, date = state.cal.date) {
  if (mode === 'day') return { from: date, to: date };
  if (mode === 'week') { const from = mondayOf(date); return { from, to: shiftYmd(from, 6) }; }
  const [y, m] = ymdParts(date);
  const first = localDate(new Date(y, m - 1, 1));
  const last = localDate(new Date(y, m, 0));
  return { from: mondayOf(first), to: shiftYmd(mondayOf(last), 6) };
}

function datesBetween(from, to) {
  const out = [];
  for (let d = from; d <= to; d = shiftYmd(d, 1)) out.push(d);
  return out;
}

async function loadCalendar({ from, to }) {
  const [expenses, diary] = await Promise.all([DB.getExpensesBetween(from, to), DB.getDiaryBetween(from, to)]);
  // 以前の明細つき支出は、品名を出すため行も読む
  const legacy = expenses.filter(e => e.mode === 'lines');
  const lines = legacy.length ? await DB.getLinesByExpenseIds(legacy.map(e => e.id)) : [];
  const guitarLogs = guitarData()?.logs;
  const healthE = healthEntries();
  const healthM = healthMetrics();

  const days = new Map();
  for (const date of datesBetween(from, to)) {
    const exps = expenses.filter(e => e.spent_on === date)
      .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
      .map(e => ({ ...e, lines: lines.filter(l => l.expense_id === e.id) }));
    days.set(date, {
      expenses: exps,
      expenseTotal: exps.reduce((s, e) => s + (e.total || 0), 0),
      guitar: Array.isArray(guitarLogs) ? guitarLogs.filter(l => l?.date === date) : [],
      health: healthOn(date, healthE, healthM),
      diary: diary.find(x => x.date === date)?.text || '',
    });
  }
  return days;
}

function invalidateCalendar() { state.calData = null; }

// ほかの画面から「その日」を開く
function openCalendarDay(date) {
  state.cal = { mode: 'day', date };
  invalidateCalendar();
  showView('calendar');
  window.scrollTo(0, 0);
}

function setCalMode(mode) {
  state.cal.mode = mode;
  render();
  window.scrollTo(0, 0);
}

function shiftCal(delta) {
  const { mode, date } = state.cal;
  if (mode === 'day') state.cal.date = shiftYmd(date, delta);
  else if (mode === 'week') state.cal.date = shiftYmd(date, 7 * delta);
  else {
    const [y, m] = ymdParts(date);
    state.cal.date = localDate(new Date(y, m - 1 + delta, 1));
  }
  render();
}

function calToday() {
  state.cal.date = localDate();
  render();
}

function calLabel() {
  const { mode, date } = state.cal;
  const [y, m, d] = ymdParts(date);
  if (mode === 'month') return `${y}年${m}月`;
  if (mode === 'day') return `${m}月${d}日（${WEEKDAYS[new Date(y, m - 1, d).getDay()]}）`;
  const { from, to } = calRange();
  const [, fm, fd] = ymdParts(from);
  const [, tm, td] = ymdParts(to);
  return `${fm}/${fd}〜${tm}/${td}`;
}

// 今日を含む期間なら「次」へは進めない（未来は空なので）
function calAtPresent() {
  const { to, from } = calRange();
  const today = localDate();
  if (state.cal.mode === 'month') return state.cal.date.slice(0, 7) >= today.slice(0, 7);
  return to >= today && from <= today;
}

function renderCalendar() {
  const range = calRange();
  const key = `${state.cal.mode}:${range.from}:${range.to}`;
  const toolbar = `
    <div class="cal-toolbar">
      <div class="cal-modes" role="tablist" aria-label="表示の単位">
        ${CAL_MODES.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.cal.mode === id}"
          class="${state.cal.mode === id ? 'active' : ''}" onclick="setCalMode('${id}')">${label}</button>`).join('')}
      </div>
      <div class="cal-nav">
        <button type="button" class="icon-btn" onclick="shiftCal(-1)" aria-label="前へ">${chevron(-1)}</button>
        <span class="cal-label">${calLabel()}</span>
        <button type="button" class="icon-btn" onclick="shiftCal(1)" aria-label="次へ" ${calAtPresent() ? 'disabled' : ''}>${chevron(1)}</button>
      </div>
      <button type="button" class="btn-ghost btn-small" onclick="calToday()">今日</button>
    </div>`;

  if (state.calData?.key !== key) {
    if (state.calLoading !== key) {
      state.calLoading = key;
      loadCalendar(range).then(days => {
        state.calData = { key, days };
        state.calLoading = null;
        if (state.view === 'calendar') render();
      }).catch(err => {
        state.calLoading = null;
        alert('カレンダーを読み込めませんでした: ' + err.message);
      });
    }
    return toolbar + '<p class="hint">読み込み中…</p>';
  }
  const days = state.calData.days;
  if (state.cal.mode === 'month') return toolbar + renderMonthView(days);
  if (state.cal.mode === 'week') return toolbar + renderWeekView(days, range);
  return toolbar + renderDayView(days.get(state.cal.date), state.cal.date);
}

function marksOf(day) {
  const out = [];
  if (day.expenseTotal) out.push('money');
  if (day.guitar.some(l => l.seconds > 0 || l.completed?.length)) out.push('guitar');
  if (day.health.length) out.push('health');
  if (day.diary) out.push('diary');
  return out;
}

const mark = kind => `<span class="mark mark-${kind}" aria-hidden="true"></span>`;

function legendHtml() {
  return `<div class="cal-legend">${Object.entries(MARK_LABELS)
    .map(([k, l]) => `<span>${mark(k)}${l}</span>`).join('')}</div>`;
}

function compactYen(n) {
  return n >= 10000 ? `¥${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}万` : yen(n);
}

function guitarSeconds(logs) { return logs.reduce((s, l) => s + (l.seconds || 0), 0); }
function fmtMinSec(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}分${s ? `${s}秒` : ''}` : `${s}秒`;
}

// ── 月 ───────────────────────────────────────────────────────────────────────

function renderMonthView(days) {
  const month = state.cal.date.slice(0, 7);
  const today = localDate();
  const cells = [...days.entries()].map(([date, day]) => {
    const [, , d] = ymdParts(date);
    const out = !date.startsWith(month);
    const future = date > today;
    const marks = marksOf(day).filter(k => k !== 'money');
    const label = `${Number(date.slice(5, 7))}月${d}日${day.expenseTotal ? `、支出${day.expenseTotal}円` : ''}${marks.map(k => `、${MARK_LABELS[k]}あり`).join('')}`;
    return `<button type="button" class="day-cell ${out ? 'out' : ''} ${date === today ? 'today' : ''} ${future ? 'future' : ''}"
      ${future ? 'disabled' : `onclick="openCalendarDay('${date}')"`} aria-label="${label}">
      <span class="day-num">${d}</span>
      ${day.expenseTotal ? `<span class="day-amount">${compactYen(day.expenseTotal)}</span>` : ''}
      <span class="day-marks">${marks.map(mark).join('')}</span>
    </button>`;
  }).join('');

  // この月の合計
  const inMonth = [...days.entries()].filter(([date]) => date.startsWith(month));
  const total = inMonth.reduce((s, [, d]) => s + d.expenseTotal, 0);
  const practiced = inMonth.filter(([, d]) => marksOf(d).includes('guitar'));
  const practiceSec = inMonth.reduce((s, [, d]) => s + guitarSeconds(d.guitar), 0);
  const healthDays = inMonth.filter(([, d]) => d.health.length).length;
  const diaryDays = inMonth.filter(([, d]) => d.diary).length;

  return `
    ${legendHtml()}
    <div class="month-grid">
      ${['月', '火', '水', '木', '金', '土', '日'].map(w => `<span class="wd">${w}</span>`).join('')}
      ${cells}
    </div>
    <div class="day-sections">
      <section class="day-section">
        <h3>この月のまとめ</h3>
        <ul>
          <li><span>${mark('money')} 支出</span><span>${yen(total)}</span></li>
          <li><span>${mark('guitar')} ギターを練習した日</span><span>${practiced.length}日${practiceSec ? `（${fmtMinSec(practiceSec)}）` : ''}</span></li>
          <li><span>${mark('health')} 体調を記録した日</span><span>${healthDays}日</span></li>
          <li><span>${mark('diary')} 日記を書いた日</span><span>${diaryDays}日</span></li>
        </ul>
      </section>
    </div>`;
}

// ── 週 ───────────────────────────────────────────────────────────────────────

function expenseSummary(day) {
  const cats = [];
  for (const e of day.expenses) {
    const c = e.mode === 'lines' && e.lines.length ? (e.store || '明細') : (e.category || 'その他');
    if (!cats.includes(c)) cats.push(c);
  }
  return `${yen(day.expenseTotal)}　${cats.slice(0, 3).join('・')}${cats.length > 3 ? ' ほか' : ''}`;
}

function guitarSummaryText(logs) {
  const sec = guitarSeconds(logs);
  const daily = logs.find(l => l.kind === 'daily');
  const parts = [];
  if (sec) parts.push(fmtMinSec(sec));
  if (daily) parts.push(`${daily.completed.length}/${daily.menuIds.length} できた`);
  if (!daily && logs.length) parts.push(logs.map(l => l.menuNames?.join('・') || '自由練習').join('、'));
  return parts.join('・') || '練習';
}

function renderWeekView(days, range) {
  const today = localDate();
  const rows = datesBetween(range.from, range.to).map(date => {
    const day = days.get(date);
    const [y, m, d] = ymdParts(date);
    const lines = [];
    if (day.expenseTotal) lines.push(`<div>${mark('money')}<span>${esc(expenseSummary(day))}</span></div>`);
    if (marksOf(day).includes('guitar')) lines.push(`<div>${mark('guitar')}<span>${esc(guitarSummaryText(day.guitar))}</span></div>`);
    if (day.health.length) lines.push(`<div>${mark('health')}<span>${esc(day.health.slice(0, 3).map(h => `${h.name} ${h.text}`).join('、'))}${day.health.length > 3 ? ' ほか' : ''}</span></div>`);
    if (day.diary) lines.push(`<div>${mark('diary')}<span>${esc(day.diary)}</span></div>`);
    const future = date > today;
    return `<button type="button" class="week-row ${date === today ? 'today' : ''}" ${future ? 'disabled' : `onclick="openCalendarDay('${date}')"`}>
      <span class="week-date">${WEEKDAYS[new Date(y, m - 1, d).getDay()]}<strong>${d}</strong></span>
      <span class="week-lines">${lines.join('') || `<div class="muted">${future ? '' : '記録なし'}</div>`}</span>
    </button>`;
  }).join('');
  const total = datesBetween(range.from, range.to).reduce((s, d) => s + days.get(d).expenseTotal, 0);
  const practiced = datesBetween(range.from, range.to).filter(d => marksOf(days.get(d)).includes('guitar')).length;
  return `
    <div class="summary"><span class="chip">支出 ${yen(total)}</span><span class="chip">ギター ${practiced}日</span></div>
    <div class="cal-week">${rows}</div>`;
}

// ── 日 ───────────────────────────────────────────────────────────────────────

function renderDayView(day, date) {
  if (!day) return '<p class="hint">読み込み中…</p>';
  const future = date > localDate();
  const isToday = date === localDate();

  const expenseRows = day.expenses.map(e => {
    const isLines = e.mode === 'lines' && e.lines.length;
    const title = isLines ? (e.store || `明細 ${e.lines.length}品`) : (e.category || 'その他');
    const sub = isLines ? e.lines.map(l => l.name).filter(Boolean).slice(0, 3).join('、') : (e.memo || '');
    return `<button type="button" class="exp-row" onclick="editExpense(${e.id}, 'calendar')">
      <span class="exp-row-main"><span>${esc(title)}</span>${sub ? `<span class="exp-row-items">${esc(sub)}</span>` : ''}</span>
      <span class="exp-row-total">${yen(e.total || 0)}</span></button>`;
  }).join('');

  const guitarHtml = day.guitar.length ? day.guitar.map(l => `
      <ul>
        <li><span>練習時間</span><span>${fmtMinSec(l.seconds || 0)}</span></li>
        ${l.kind === 'daily' ? `<li><span>いつもの練習</span><span>${l.completed.length} / ${l.menuIds.length} できた</span></li>` : '<li><span>手入力の記録</span><span></span></li>'}
        ${l.feeling ? `<li><span>感覚</span><span>${esc(GUITAR_FEELINGS[l.feeling] || '')}</span></li>` : ''}
      </ul>
      ${l.menuNames?.length ? `<p class="hint">${esc(l.menuNames.join(' / '))}</p>` : ''}
      ${l.note ? `<p>${esc(l.note)}</p>` : ''}`).join('<hr>') : '<p class="none">記録なし</p>';

  const healthHtml = day.health.length
    ? `<ul>${day.health.map(h => `<li><span>${esc(h.name)}</span><span>${esc(h.text)}</span></li>`).join('')}</ul>`
    : '<p class="none">記録なし</p>';

  return `
    ${legendHtml()}
    <div class="day-sections">
      <section class="day-section">
        <h3>${mark('diary')} 一言日記</h3>
        ${future ? '<p class="none">まだ書けません</p>' : diaryFormHtml('diary-day', date, day.diary)}
      </section>
      <section class="day-section">
        <div class="section-head"><h3>${mark('money')} 支出</h3><span>${yen(day.expenseTotal)}</span></div>
        ${expenseRows ? `<div class="exp-list">${expenseRows}</div>` : '<p class="none">記録なし</p>'}
        ${future ? '' : `<div><button type="button" class="btn-ghost btn-small" onclick="newExpense('${date}', 'calendar')">＋ この日の支出を記録</button></div>`}
      </section>
      <section class="day-section">
        <h3>${mark('guitar')} ギター練習</h3>
        ${guitarHtml}
        ${isToday || day.guitar.length ? `<div><button type="button" class="text-link" onclick="showView('guitar')">ギター練習を開く ›</button></div>` : ''}
      </section>
      <section class="day-section">
        <h3>${mark('health')} 体調</h3>
        ${healthHtml}
        ${isToday ? `<div><button type="button" class="text-link" onclick="showView('health')">体調を記録する ›</button></div>` : ''}
      </section>
    </div>`;
}
