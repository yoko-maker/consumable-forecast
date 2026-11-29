// diary.js — 一言日記（1日1行）
// ホームでは今日の分を、カレンダーの「日」ではその日の分を書ける。
// 保存先は IndexedDB の diary（{ date, text, updated_at }）。空にして保存すると消える。

const DIARY_MAX = 200;

Object.assign(state, {
  diaryToday: null,   // 今日の日記（{ date, text } または null）
});

async function loadDiaryToday() {
  state.diaryToday = (await DB.getDiary(localDate())) || null;
}

// formId: 同じ画面に2つ出さないので、ホームは 'diary-home'、カレンダーは 'diary-day'
function diaryFormHtml(formId, date, text) {
  const isToday = date === localDate();
  return `
    <form class="diary-input" id="${formId}" onsubmit="submitDiary(event, '${date}')" autocomplete="off">
      <input type="text" name="text" maxlength="${DIARY_MAX}" value="${esc(text || '')}"
        aria-label="${isToday ? '今日' : fmtDay(date)}のひとこと"
        placeholder="${isToday ? '今日はどんな日？ひとことで' : 'この日のひとこと'}"
        oninput="this.form.querySelector('.diary-save').hidden = false">
      <button type="submit" class="btn-ghost diary-save" ${text ? 'hidden' : ''}>保存</button>
    </form>`;
}

// ホームの「一言日記」
function renderDiaryCard() {
  const d = state.diaryToday;
  return `
    <section class="quick" aria-labelledby="diary-title">
      <h2 class="quick-title" id="diary-title">一言日記
        ${d ? `<small>${new Date(d.updated_at || Date.now()).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} に保存</small>` : ''}</h2>
      ${diaryFormHtml('diary-home', localDate(), d?.text)}
    </section>`;
}

async function submitDiary(e, date) {
  e.preventDefault();
  const form = e.target;
  const text = form.elements.text.value.trim();
  const btn = form.querySelector('.diary-save');
  btn.disabled = true;
  try {
    await DB.putDiary(date, text);
    requestPersist({ silent: true });
    if (date === localDate()) await loadDiaryToday();
    if (state.view === 'calendar') invalidateCalendar();
    render();
    toast(text ? '日記を保存しました' : '日記を消しました');
  } catch (err) {
    alert('保存できませんでした: ' + err.message);
    btn.disabled = false;
  }
}
