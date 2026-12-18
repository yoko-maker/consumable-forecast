// books.js — 本棚（持っている小説・漫画）
//
// 目的: 買うときに「この巻、もう持ってたっけ？」をすぐ確かめて、同じ本を買わないようにする。
// - 作品（シリーズ）ごとに1件。持っている巻を「積読（まだ読んでいない）」「読んだ」で付ける。
//   単巻の本は巻を持たず、本そのものの状態だけ。
// - 検索欄に「作品名 12」と打つと、12巻を持っているかをすぐ出す。
// - 買い物メモに「作品名 5巻」と書くと、本棚にあればその行に「本棚にあり」と出す（memos.js から使う）。
// 保存先は IndexedDB の books（エクスポートに含まれる）。

const BOOK_KINDS = { novel: '小説', manga: '漫画' };
const BOOK_STATUS = { unread: '積読', read: '読んだ' };

Object.assign(state, {
  books: [],
  bookId: null,          // 開いている作品
  bookQuery: '',
  bookKind: 'all',       // all | novel | manga
  bookUnreadOnly: false,
  bookGridExtra: 0,      // 巻の一覧を「もっと表示」した数
  bookDraft: null,       // 登録・編集中の作品
});

async function loadBooks() {
  state.books = (await DB.getAllOf('books'))
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
}

// ── 文字の比べ方・巻の数え方 ─────────────────────────────────────────────────

// かな・カナ・全角半角・大文字小文字・空白や記号の違いを無視して比べる
function bookKey(s) {
  return String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・･:：!！?？'"“”‘’「」『』()（）\[\]【】〈〉《》\-－―ー〜~.,、。]/g, '');
}

// 「作品名 12」「作品名12巻」「作品名 第3巻」→ { title, vol }。巻が読めなければ vol は null
function splitVolume(text) {
  const t = String(text || '').normalize('NFKC').trim();
  const m = t.match(/^(.*?\S)\s*(?:第\s*)?(\d{1,4})\s*巻?$/);
  if (m && /\D$/.test(m[1])) return { title: m[1].trim(), vol: Number(m[2]) };
  const m2 = t.match(/^(.*?\S)\s+(?:第\s*)?(\d{1,4})\s*巻?$/);
  return m2 ? { title: m2[1].trim(), vol: Number(m2[2]) } : { title: t, vol: null };
}

// 「1-5, 7, 9〜10」→ [1,2,3,4,5,7,9,10]
function parseVolumeList(text) {
  const out = new Set();
  for (const part of String(text || '').normalize('NFKC').split(/[,、\s]+/)) {
    const r = part.match(/^(\d{1,4})\s*[-~〜～]\s*(\d{1,4})$/);
    if (r) {
      const [a, b] = [Number(r[1]), Number(r[2])].sort((x, y) => x - y);
      if (b - a <= 500) for (let i = a; i <= b; i++) out.add(i);
    } else if (/^\d{1,4}$/.test(part)) {
      out.add(Number(part));
    }
  }
  return [...out].sort((a, b) => a - b);
}

// [1,2,3,5,7,8] → 「1〜3・5・7〜8」
function compressVolumes(nums) {
  const s = [...new Set(nums)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    parts.push(j > i ? `${s[i]}〜${s[j]}` : `${s[i]}`);
    i = j;
  }
  return parts.join('・');
}

const ownedNos = b => (b.volumes || []).map(v => v.no);
const volOf = (b, no) => (b.volumes || []).find(v => v.no === no);

function bookStats(b) {
  if (b.single) return { owned: 1, unread: b.status === 'unread' ? 1 : 0, gaps: [], next: null };
  const nos = ownedNos(b).sort((a, b2) => a - b2);
  const unread = (b.volumes || []).filter(v => v.status === 'unread').length;
  const gaps = [];
  if (nos.length) {
    const first = Math.min(1, nos[0]);
    for (let i = first; i < nos[nos.length - 1]; i++) if (!nos.includes(i)) gaps.push(i);
  }
  return { owned: nos.length, unread, gaps, next: nos.length ? nos[nos.length - 1] + 1 : 1 };
}

// 検索・買い物メモで使う: 「作品名（＋巻）」に合う作品
function findBooks(query) {
  const { title, vol } = splitVolume(query);
  const key = bookKey(title);
  const whole = bookKey(query);
  if (!whole) return { matches: [], vol: null };
  let matches = state.books.filter(b => bookKey(b.title).includes(key) || (b.author && bookKey(b.author).includes(key)));
  let v = vol;
  // 「1984」のような数字で終わる題名は、巻と読まずに題名として探し直す
  if (!matches.length && vol != null) {
    matches = state.books.filter(b => bookKey(b.title).includes(whole));
    v = null;
  }
  return { matches, vol: v };
}

// 買い物メモの1行が、本棚にある本かどうか（なければ null）
function ownedBookFor(text) {
  const { title, vol } = splitVolume(text);
  const key = bookKey(title);
  if (!key || key.length < 2) return null;
  const b = state.books.find(x => bookKey(x.title) === key);
  if (!b) return null;
  if (b.single) return { book: b, label: BOOK_STATUS[b.status] || '持っている' };
  if (vol == null) return null;
  const v = volOf(b, vol);
  return v ? { book: b, label: `${vol}巻・${BOOK_STATUS[v.status]}` } : null;
}

// ── その他・ホームの入口 ─────────────────────────────────────────────────────

function bookshelfSummary() {
  if (!state.books.length) return '持っている小説・漫画を登録して、重複買いを防ぐ';
  const vols = state.books.reduce((s, b) => s + bookStats(b).owned, 0);
  const unread = state.books.reduce((s, b) => s + bookStats(b).unread, 0);
  return `${state.books.length}作品・${vols}冊${unread ? `（積読 ${unread}冊）` : ''}`;
}

const BOOK_ICON = '<path d="M5 4h4v16H5zM9 6h4v14H9z"/><path d="m14 6.5 3.6-1 3 13.6-3.6 1z"/>';

// ── 本棚の一覧 ───────────────────────────────────────────────────────────────

function renderBooks() {
  const kindBtn = (id, label) => `<button type="button" role="radio" aria-checked="${state.bookKind === id}"
    class="${state.bookKind === id ? 'active' : ''}" onclick="setBookKind('${id}')">${label}</button>`;
  return `
    <div class="book-search">
      <input type="search" id="book-q" value="${esc(state.bookQuery)}" placeholder="作品名で探す（例: 作品名 12）"
        aria-label="本棚を探す。作品名のあとに巻の数字を入れると、その巻を持っているか分かります"
        oninput="onBookQuery(this.value)" autocomplete="off" enterkeyhint="search">
    </div>
    <div class="book-filters">
      <div class="cal-modes" role="radiogroup" aria-label="種類">
        ${kindBtn('all', 'すべて')}${kindBtn('novel', '小説')}${kindBtn('manga', '漫画')}
      </div>
      <label class="book-unread-toggle"><input type="checkbox" ${state.bookUnreadOnly ? 'checked' : ''}
        onchange="state.bookUnreadOnly = this.checked; refreshBookResults()"> 積読のある作品だけ</label>
    </div>
    <div id="book-results">${renderBookResults()}</div>
    <div><button type="button" class="btn-primary" onclick="newBook()">＋ 本を登録</button></div>`;
}

function renderBookResults() {
  if (!state.books.length) {
    return '<p class="hint">まだ登録がありません。「＋ 本を登録」から、持っている作品と巻を登録しましょう。</p>';
  }
  let list = state.books;
  let answer = '';
  if (state.bookQuery.trim()) {
    const { matches, vol } = findBooks(state.bookQuery);
    list = matches;
    if (vol != null && matches.length) {
      answer = `<div class="book-answers">${matches.slice(0, 5).map(b => {
        if (b.single) return '';
        const v = volOf(b, vol);
        return `<button type="button" class="book-answer ${v ? 'owned' : 'missing'}" onclick="openBook(${b.id})">
          <span>${esc(b.title)} <strong>${vol}巻</strong></span>
          <span>${v ? `持っています（${BOOK_STATUS[v.status]}）` : '持っていません'}</span></button>`;
      }).join('')}</div>`;
    }
    if (!matches.length) {
      const { title } = splitVolume(state.bookQuery);
      return `<p class="hint">「${esc(state.bookQuery)}」は本棚にありません。</p>
        <div><button type="button" class="btn-ghost btn-small" onclick="newBook('${esc(title).replace(/'/g, '&#39;')}')">「${esc(title)}」を登録する</button></div>`;
    }
  }
  if (state.bookKind !== 'all') list = list.filter(b => b.kind === state.bookKind);
  if (state.bookUnreadOnly) list = list.filter(b => bookStats(b).unread > 0);

  const totals = list.reduce((s, b) => { const st = bookStats(b); s.v += st.owned; s.u += st.unread; return s; }, { v: 0, u: 0 });
  const rows = list.map(b => {
    const st = bookStats(b);
    const owned = b.single ? (BOOK_STATUS[b.status] || '') : st.owned ? `${compressVolumes(ownedNos(b))}巻` : '巻の登録なし';
    const extra = b.single ? '' : [st.unread ? `積読 ${st.unread}` : '', st.gaps.length ? `抜け ${compressVolumes(st.gaps)}巻` : ''].filter(Boolean).join('・');
    return `<button type="button" class="book-row" onclick="openBook(${b.id})">
      <span class="book-main">
        <span class="book-title">${esc(b.title)}<span class="book-kind">${BOOK_KINDS[b.kind] || ''}${b.single ? '・単巻' : ''}</span></span>
        <span class="book-sub">${esc(owned)}${b.author ? `　${esc(b.author)}` : ''}</span>
        ${extra ? `<span class="book-sub">${esc(extra)}</span>` : ''}
      </span>
      <span aria-hidden="true" class="muted">›</span>
    </button>`;
  }).join('');
  return `${answer}
    <p class="hint">${list.length}作品・${totals.v}冊${totals.u ? `・積読 ${totals.u}冊` : ''}</p>
    <div class="book-list">${rows || '<p class="hint">合う作品がありません。</p>'}</div>`;
}

// 入力のたびに一覧だけ書き換える（検索欄のフォーカスを保つ）
function onBookQuery(v) {
  state.bookQuery = v;
  refreshBookResults();
}

function refreshBookResults() {
  const box = document.getElementById('book-results');
  if (box) box.innerHTML = renderBookResults();
}

function setBookKind(kind) {
  state.bookKind = kind;
  document.querySelectorAll('.book-filters .cal-modes button').forEach(b => {
    const on = b.textContent === { all: 'すべて', novel: '小説', manga: '漫画' }[kind];
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  });
  refreshBookResults();
}

function openBook(id) {
  state.bookId = id;
  state.bookGridExtra = 0;
  showView('book');
}

// ── 作品の画面（巻の一覧） ───────────────────────────────────────────────────

function renderBook() {
  const b = state.books.find(x => x.id === state.bookId);
  if (!b) { state.view = 'books'; return renderBooks(); }
  const st = bookStats(b);
  const head = `
    <div class="book-head">
      <div><div class="book-detail-title">${esc(b.title)}</div>
        <div class="hint">${BOOK_KINDS[b.kind] || ''}${b.single ? '・単巻' : ''}${b.author ? `・${esc(b.author)}` : ''}</div></div>
      <button type="button" class="text-link" onclick="editBook(${b.id})">編集</button>
    </div>
    ${b.note ? `<p class="hint">${esc(b.note)}</p>` : ''}`;

  if (b.single) {
    const btn = (s, label) => `<button type="button" role="radio" aria-checked="${b.status === s}"
      class="${b.status === s ? 'active' : ''}" onclick="setSingleStatus(${b.id}, '${s}')">${label}</button>`;
    return `${head}
      <div class="field"><span class="field-label">状態</span>
        <div class="cal-modes" role="radiogroup" aria-label="状態">${btn('unread', '積読')}${btn('read', '読んだ')}</div></div>
      <div class="form-actions"><button type="button" class="btn-danger" onclick="removeBook(${b.id})">本棚から削除</button></div>`;
  }

  const maxOwned = st.owned ? Math.max(...ownedNos(b)) : 0;
  const upto = Math.max(10, Math.ceil((maxOwned + 3) / 5) * 5) + state.bookGridExtra;
  const hasZero = ownedNos(b).includes(0);
  const cells = [];
  for (let no = hasZero ? 0 : 1; no <= upto; no++) {
    const v = volOf(b, no);
    const s = v ? v.status : 'none';
    const label = v ? BOOK_STATUS[v.status] : '持っていない';
    cells.push(`<button type="button" class="vol vol-${s}" onclick="cycleVolume(${b.id}, ${no})"
      aria-label="${no}巻: ${label}。押すと切り替わります">${no}</button>`);
  }
  return `${head}
    <ul class="book-facts">
      <li><span>持っている</span><span>${st.owned ? `${compressVolumes(ownedNos(b))}巻（${st.owned}冊）` : 'なし'}</span></li>
      <li><span>積読</span><span>${st.unread ? `${compressVolumes((b.volumes || []).filter(v => v.status === 'unread').map(v => v.no))}巻（${st.unread}冊）` : 'なし'}</span></li>
      ${st.gaps.length ? `<li><span>抜けている巻</span><span class="warn">${compressVolumes(st.gaps)}巻</span></li>` : ''}
      <li><span>次に買う巻</span><span>${st.next}巻</span></li>
    </ul>
    <div class="vol-legend"><span><i class="vol vol-none"></i>持っていない</span><span><i class="vol vol-unread"></i>積読</span><span><i class="vol vol-read"></i>読んだ</span></div>
    <p class="hint">巻の番号を押すたびに「持っていない → 積読 → 読んだ」と切り替わります。</p>
    <div class="vol-grid">${cells.join('')}</div>
    <div><button type="button" class="text-link" onclick="state.bookGridExtra += 10; render()">もっと表示 ›</button></div>
    <form class="vol-bulk" onsubmit="submitVolumeBulk(event, ${b.id})" autocomplete="off">
      <span class="field-label">まとめて登録</span>
      <div class="vol-bulk-row">
        <input type="text" name="vols" inputmode="numeric" placeholder="例: 1-10, 12" aria-label="巻（範囲は 1-10 のように）" required>
        <select name="status" aria-label="状態"><option value="unread">積読</option><option value="read">読んだ</option><option value="none">持っていないに戻す</option></select>
        <button type="submit" class="btn-ghost">登録</button>
      </div>
    </form>
    <div class="form-actions"><button type="button" class="btn-danger" onclick="removeBook(${b.id})">この作品を本棚から削除</button></div>`;
}

async function saveBook(b) {
  await DB.putRecord('books', { ...b, updated_at: new Date().toISOString() });
  requestPersist({ silent: true });
  await loadBooks();
}

async function cycleVolume(id, no) {
  const b = state.books.find(x => x.id === id);
  if (!b) return;
  const v = volOf(b, no);
  const next = !v ? 'unread' : v.status === 'unread' ? 'read' : null;
  const volumes = (b.volumes || []).filter(x => x.no !== no);
  if (next) volumes.push({ no, status: next });
  volumes.sort((a, c) => a.no - c.no);
  await saveBook({ ...b, volumes });
  render();
}

async function submitVolumeBulk(e, id) {
  e.preventDefault();
  const b = state.books.find(x => x.id === id);
  const nos = parseVolumeList(e.target.elements.vols.value);
  const status = e.target.elements.status.value;
  if (!b || !nos.length) { alert('巻の番号を入れてください（例: 1-10, 12）'); return; }
  let volumes = (b.volumes || []).filter(v => !nos.includes(v.no));
  if (status !== 'none') volumes = volumes.concat(nos.map(no => ({ no, status })));
  volumes.sort((a, c) => a.no - c.no);
  await saveBook({ ...b, volumes });
  render();
  toast(`${compressVolumes(nos)}巻を「${status === 'none' ? '持っていない' : BOOK_STATUS[status]}」にしました`);
}

async function setSingleStatus(id, status) {
  const b = state.books.find(x => x.id === id);
  if (!b) return;
  await saveBook({ ...b, status });
  render();
}

async function removeBook(id) {
  const b = state.books.find(x => x.id === id);
  if (!b || !confirm(`「${b.title}」を本棚から削除しますか？`)) return;
  await DB.deleteRecord('books', id);
  await loadBooks();
  state.bookId = null;
  showView('books');
  toast(`「${b.title}」を削除しました`, async () => {
    await DB.putRecord('books', b);
    await loadBooks();
    render();
  });
}

// ── 登録・編集 ───────────────────────────────────────────────────────────────

function newBook(title = '') {
  state.bookDraft = { title, author: '', kind: state.bookKind === 'novel' ? 'novel' : 'manga', single: false, note: '' };
  showView('book-form');
}

function editBook(id) {
  const b = state.books.find(x => x.id === id);
  if (!b) return;
  state.bookDraft = { ...b };
  showView('book-form');
}

function renderBookForm() {
  const d = state.bookDraft;
  if (!d) { state.view = 'books'; return renderBooks(); }
  const isNew = d.id == null;
  const kindRadio = (k, label) => `<label class="radio-pill"><input type="radio" name="kind" value="${k}" ${d.kind === k ? 'checked' : ''}> ${label}</label>`;
  return `
    <form id="book-form" onsubmit="submitBook(event)" autocomplete="off">
      <label>作品名（シリーズ名）
        <input type="text" name="title" required maxlength="120" value="${esc(d.title)}" placeholder="例: 〇〇〇〇" oninput="checkBookDuplicate(this.value)">
      </label>
      <p id="book-dup" class="hint warn" hidden></p>
      <label>作者（任意）
        <input type="text" name="author" maxlength="80" value="${esc(d.author || '')}">
      </label>
      <div class="field"><span class="field-label">種類</span>
        <div class="radio-row">${kindRadio('manga', '漫画')}${kindRadio('novel', '小説')}</div></div>
      <label class="check-line"><input type="checkbox" name="single" ${d.single ? 'checked' : ''}
        onchange="document.getElementById('book-vols').hidden = this.checked; document.getElementById('book-single-status').hidden = !this.checked"> 1冊だけの本（シリーズではない）</label>
      ${isNew ? `
      <div id="book-vols" class="field" ${d.single ? 'hidden' : ''}>
        <label>持っている巻（任意）
          <input type="text" name="vols" inputmode="numeric" placeholder="例: 1-10, 12">
        </label>
        <div class="radio-row">
          <label class="radio-pill"><input type="radio" name="vstatus" value="unread" checked> 積読</label>
          <label class="radio-pill"><input type="radio" name="vstatus" value="read"> 読んだ</label>
        </div>
        <p class="hint">あとから巻の番号を押して1冊ずつ変えられます。</p>
      </div>` : ''}
      <div id="book-single-status" class="field" ${d.single ? '' : 'hidden'}>
        <span class="field-label">状態</span>
        <div class="radio-row">
          <label class="radio-pill"><input type="radio" name="sstatus" value="unread" ${d.status !== 'read' ? 'checked' : ''}> 積読</label>
          <label class="radio-pill"><input type="radio" name="sstatus" value="read" ${d.status === 'read' ? 'checked' : ''}> 読んだ</label>
        </div>
      </div>
      <label>メモ（任意）
        <input type="text" name="note" maxlength="200" value="${esc(d.note || '')}" placeholder="例: 外伝も持っている、紙と電子が混在">
      </label>
      <div class="form-actions">
        <button type="submit" class="btn-primary">${isNew ? '登録' : '保存'}</button>
        <button type="button" class="btn-ghost" onclick="cancelBookForm()">キャンセル</button>
      </div>
    </form>`;
}

// 同じ作品がもう本棚にあれば知らせる（二重登録を防ぐ）
function checkBookDuplicate(title) {
  const el = document.getElementById('book-dup');
  if (!el) return;
  const key = bookKey(title);
  const same = key && state.books.find(b => b.id !== state.bookDraft?.id && bookKey(b.title) === key);
  el.hidden = !same;
  if (same) el.innerHTML = `「${esc(same.title)}」はもう本棚にあります。<button type="button" class="text-link" onclick="openBook(${same.id})">開く ›</button>`;
}

async function submitBook(e) {
  e.preventDefault();
  const f = e.target.elements;
  const d = state.bookDraft || {};
  const title = f.title.value.trim();
  if (!title) return;
  const same = state.books.find(b => b.id !== d.id && bookKey(b.title) === bookKey(title));
  if (same && !confirm(`「${same.title}」はもう本棚にあります。別の作品として登録しますか？`)) return;
  const single = f.single.checked;
  const rec = {
    ...d, title, author: f.author.value.trim(), kind: f.kind.value, single,
    note: f.note.value.trim(),
    status: single ? f.sstatus.value : null,
    created_at: d.created_at || new Date().toISOString(),
  };
  if (d.id == null) {
    const nos = single ? [] : parseVolumeList(f.vols?.value);
    rec.volumes = nos.map(no => ({ no, status: f.vstatus.value }));
  } else {
    rec.volumes = single ? [] : (d.volumes || []);
  }
  const id = await DB.putRecord('books', { ...rec, updated_at: new Date().toISOString() });
  requestPersist({ silent: true });
  await loadBooks();
  state.bookDraft = null;
  state.bookId = id;
  state.bookQuery = '';
  showView('book');
}

function cancelBookForm() {
  const back = state.bookDraft?.id != null ? 'book' : 'books';
  state.bookDraft = null;
  showView(back);
}
