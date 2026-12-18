// memos.js — 買い物メモ・やりたいこと
//
// 買い物メモ: 店を選んで（登録済みの店から選ぶか、新しく追加）、その店で買うもの（と個数）を書く。
//   同じ品名をもう一度追加したら、行を増やさずに個数を足す。品名の後ろの「×2」「2個」も個数として読む。
//   買ったらチェック。チェックしたものは下に回り、「買ったものを消す」でまとめて消せる。
//   ストックで「そろそろ」「超過」の品目を、その店のメモに足すこともできる。
// やりたいこと: 日付に結びつけず、「これをやりたい」を思いついたときに書いておくリスト。
//   終わったらチェック（「完了」にたたまれる）。
// 保存先は IndexedDB の shop_stores・shop_items・todos（エクスポートに含まれる）。

const SHOP_STORE_KEY = 'mylog-shop-store';   // 最後に選んだ店（この端末だけ）

Object.assign(state, {
  shopStores: [],
  shopItems: [],
  todos: [],
  shopStoreId: null,
  addingStore: false,
});

const MEMO_ICONS = {
  shopping: '<path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  todo: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
};
const memoIcon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MEMO_ICONS[name]}</svg>`;
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 12.5 4 4 8-9"/></svg>';

async function loadMemos() {
  const [stores, items, todos] = await Promise.all([
    DB.getAllOf('shop_stores'), DB.getAllOf('shop_items'), DB.getAllOf('todos'),
  ]);
  state.shopStores = stores.sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id));
  state.shopItems = items.sort((a, b) => a.id - b.id);
  state.todos = todos.sort((a, b) => b.id - a.id);   // 新しいものが上
  let sel = state.shopStoreId;
  if (sel == null) {
    try { sel = Number(localStorage.getItem(SHOP_STORE_KEY)) || null; } catch { sel = null; }
  }
  if (!state.shopStores.some(s => s.id === sel)) sel = state.shopStores[0]?.id ?? null;
  state.shopStoreId = sel;
}

async function reloadMemos(focusSelector) {
  await loadMemos();
  render();
  if (focusSelector) document.querySelector(focusSelector)?.focus();
}

// ── ホーム・その他の入口 ─────────────────────────────────────────────────────

function shoppingSummary() {
  const open = state.shopItems.filter(i => !i.done);
  if (!open.length) return state.shopStores.length ? '買うものはありません' : '店を選んで、買うものを書く';
  const byStore = state.shopStores.filter(s => open.some(i => i.store_id === s.id)).map(s => s.name);
  return `${open.length}品（${byStore.slice(0, 2).join('・')}${byStore.length > 2 ? ' ほか' : ''}）`;   // 個数ではなく品目の数
}

function todoSummary() {
  const open = state.todos.filter(t => !t.done);
  return open.length ? `${open.length}件` : 'やりたいことを書いておく';
}

function renderMemoLinks() {
  const row = (view, icon, label, sub) => `
    <button type="button" class="more-item" onclick="showView('${view}')">
      ${memoIcon(icon)}<span>${label}<small>${esc(sub)}</small></span>
      <span aria-hidden="true" style="flex:none;color:var(--muted)">›</span>
    </button>`;
  return row('shopping', 'shopping', '買い物メモ', shoppingSummary())
    + row('todo', 'todo', 'やりたいこと', todoSummary())
    + `<button type="button" class="more-item" onclick="showView('books')">
      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BOOK_ICON}</svg>
      <span>本棚<small>${esc(bookshelfSummary())}</small></span>
      <span aria-hidden="true" style="flex:none;color:var(--muted)">›</span>
    </button>`;
}

// ホームのメモ欄
function renderHomeMemos() {
  return `<section class="home-memos" aria-label="メモ"><div class="more-list">${renderMemoLinks()}</div></section>`;
}

// ── 買い物メモ ───────────────────────────────────────────────────────────────

function renderShopping() {
  const stores = state.shopStores;
  const sel = stores.find(s => s.id === state.shopStoreId);

  const chips = `
    <div class="store-chips" role="radiogroup" aria-label="お店">
      ${stores.map(s => {
        const n = state.shopItems.filter(i => i.store_id === s.id && !i.done).length;
        return `<button type="button" role="radio" aria-checked="${s.id === state.shopStoreId}"
          class="qcat ${s.id === state.shopStoreId ? 'selected' : ''}" onclick="selectShopStore(${s.id})">
          ${esc(s.name)}${n ? `<span class="chip-count">${n}</span>` : ''}</button>`;
      }).join('')}
      <button type="button" class="qcat qcat-add" onclick="toggleAddStore()" aria-expanded="${state.addingStore || !stores.length}">＋ 店を追加</button>
    </div>`;

  const addStore = state.addingStore || !stores.length ? `
    <form class="memo-add" id="store-add" onsubmit="submitStore(event)" autocomplete="off">
      <input type="text" name="name" maxlength="40" required aria-label="お店の名前"
        placeholder="${stores.length ? '新しいお店の名前' : 'よく行くお店の名前（例: 〇〇スーパー）'}">
      <button type="submit" class="btn-primary">追加</button>
    </form>` : '';

  if (!sel) {
    return chips + addStore + `<p class="hint">お店を追加すると、そのお店で買うものを書けます。</p>`;
  }

  const items = state.shopItems.filter(i => i.store_id === sel.id);
  const open = items.filter(i => !i.done);
  const done = items.filter(i => i.done);
  const openNames = new Set(open.map(i => i.text));
  const restock = state.items.filter(i => i.status !== 'ok' && !openNames.has(i.name));

  return `
    ${chips}
    ${addStore}
    <div class="section-head">
      <h2>${esc(sel.name)}</h2>
      <span class="store-actions">
        <button type="button" class="text-link" onclick="renameShopStore(${sel.id})">名前を変える</button>
        <button type="button" class="text-link" onclick="removeShopStore(${sel.id})">店を削除</button>
      </span>
    </div>
    <form class="memo-add shop-add" id="shop-add" onsubmit="submitShopItem(event)" autocomplete="off">
      <input type="text" name="text" maxlength="100" required aria-label="${esc(sel.name)}で買うもの" placeholder="買うものを書く">
      <div class="shop-add-row">
        <div class="qty-stepper" role="group" aria-label="個数">
          <button type="button" onclick="stepAddQty(-1)" aria-label="個数を減らす">−</button>
          <input type="number" name="qty" value="1" min="1" max="99" step="1" inputmode="numeric" aria-label="個数">
          <button type="button" onclick="stepAddQty(1)" aria-label="個数を増やす">＋</button>
        </div>
        <button type="submit" class="btn-primary">追加</button>
      </div>
    </form>
    ${restock.length ? `<button type="button" class="text-link" onclick="addRestockToShop()">
      ストックの補充が必要な品目（${restock.length}件）をこのメモに足す ›</button>` : ''}
    <ul class="memo-list">
      ${open.map(i => memoRow('shop', i)).join('') || '<li class="memo-empty">買うものはまだありません</li>'}
      ${done.map(i => memoRow('shop', i)).join('')}
    </ul>
    ${done.length ? `<div><button type="button" class="btn-ghost btn-small" onclick="clearShopDone(${sel.id})">買ったものを消す（${done.length}）</button></div>` : ''}`;
}

const qtyOf = r => (Number(r.qty) > 0 ? Number(r.qty) : 1);   // 個数のない以前のメモは1個

function memoRow(kind, r) {
  const label = kind === 'shop' ? (r.done ? '買ったのを取り消す' : '買った') : (r.done ? '未完了に戻す' : '完了にする');
  const qty = qtyOf(r);
  // 買い物メモの個数: まだ買っていないものは − ＋ で直せる。買ったものは「×2」と表示だけ
  const qtyHtml = kind !== 'shop' ? ''
    : r.done ? (qty > 1 ? `<span class="memo-qty">×${qty}</span>` : '')
    : `<span class="qty-stepper qty-small" role="group" aria-label="${esc(r.text)}の個数">
        <button type="button" onclick="changeShopQty(${r.id}, -1)" aria-label="減らす" ${qty <= 1 ? 'disabled' : ''}>−</button>
        <span class="qty-value" aria-live="polite">${qty}</span>
        <button type="button" onclick="changeShopQty(${r.id}, 1)" aria-label="増やす" ${qty >= 99 ? 'disabled' : ''}>＋</button>
      </span>`;
  return `
    <li class="memo-row ${r.done ? 'done' : ''}">
      <button type="button" class="check-btn" role="checkbox" aria-checked="${!!r.done}" aria-label="${esc(r.text)}を${label}"
        onclick="toggleMemo('${kind}', ${r.id})">${r.done ? CHECK_SVG : ''}</button>
      <span class="memo-text" ${kind === 'todo' ? `onclick="editTodo(${r.id})"` : ''}>${esc(r.text)}${ownedBadge(kind, r)}</span>
      ${qtyHtml}
      <button type="button" class="btn-del" aria-label="${esc(r.text)}を削除" onclick="deleteMemo('${kind}', ${r.id})">✕</button>
    </li>`;
}

// 買い物メモに書いた本が本棚にあれば「本棚にあり（5巻・積読）」と出す（重複買いを防ぐ）
function ownedBadge(kind, r) {
  if (kind !== 'shop' || r.done) return '';
  const hit = ownedBookFor(r.text);
  return hit ? `<button type="button" class="memo-owned" onclick="openBook(${hit.book.id})">本棚にあり（${esc(hit.label)}）</button>` : '';
}

// 品名の後ろの個数（「卵 ×2」「牛乳2本」「パン 3個」「ポテトチップス 2」など）を取り出す。
// 「単3電池」のように品名に入っている数字は、後ろに単位も空白もないので個数にしない
function splitQty(text) {
  const t = text.normalize('NFKC').trim();
  const m = t.match(/^(.*?\S)\s*[x×X*＊]\s*(\d{1,2})$/)
    || t.match(/^(.*?\S)\s*(\d{1,2})\s*(?:個|本|袋|パック|枚|箱|缶|つ|コ|P)$/)
    || t.match(/^(.*?\D)\s+(\d{1,2})$/);   // 「ポテトチップス 2」（空白のあとの数字だけ）
  return m ? { text: m[1].trim(), qty: Number(m[2]) } : { text: text.trim(), qty: null };
}

function clampQty(n) {
  return Math.min(99, Math.max(1, Math.round(Number(n) || 1)));
}

function stepAddQty(delta) {
  const input = document.querySelector('#shop-add input[name="qty"]');
  if (input) input.value = clampQty(Number(input.value) + delta);
}

async function changeShopQty(id, delta) {
  const r = state.shopItems.find(x => x.id === id);
  if (!r) return;
  const qty = clampQty(qtyOf(r) + delta);
  if (qty === qtyOf(r)) return;
  await DB.putRecord('shop_items', { ...r, qty });
  await reloadMemos();
}

function selectShopStore(id) {
  state.shopStoreId = id;
  state.addingStore = false;
  try { localStorage.setItem(SHOP_STORE_KEY, String(id)); } catch { /* 保存できなくても使える */ }
  render();
}

function toggleAddStore() {
  state.addingStore = !state.addingStore;
  render();
  if (state.addingStore) document.querySelector('#store-add input')?.focus();
}

async function submitStore(e) {
  e.preventDefault();
  const name = e.target.elements.name.value.trim();
  if (!name) return;
  const same = state.shopStores.find(s => s.name === name);
  if (same) { selectShopStore(same.id); return; }
  const order = state.shopStores.reduce((m, s) => Math.max(m, s.order ?? s.id), 0) + 1;
  const id = await DB.putRecord('shop_stores', { name, order, created_at: new Date().toISOString() });
  requestPersist({ silent: true });
  state.addingStore = false;
  state.shopStoreId = id;
  try { localStorage.setItem(SHOP_STORE_KEY, String(id)); } catch { /* なにもしない */ }
  await reloadMemos('#shop-add input');
}

async function renameShopStore(id) {
  const store = state.shopStores.find(s => s.id === id);
  if (!store) return;
  const name = prompt('お店の名前', store.name)?.trim();
  if (!name || name === store.name) return;
  await DB.putRecord('shop_stores', { ...store, name });
  await reloadMemos();
}

async function removeShopStore(id) {
  const store = state.shopStores.find(s => s.id === id);
  if (!store) return;
  const n = state.shopItems.filter(i => i.store_id === id).length;
  if (!confirm(`「${store.name}」を削除しますか？${n ? `\nこのお店のメモ ${n}件も消えます。` : ''}`)) return;
  await DB.deleteShopStore(id);
  state.shopStoreId = null;
  await reloadMemos();
}

async function submitShopItem(e) {
  e.preventDefault();
  const form = e.target;
  const parsed = splitQty(form.elements.text.value);
  if (!parsed.text || state.shopStoreId == null) return;
  const fieldQty = clampQty(form.elements.qty.value);
  // 個数の欄を変えていなければ（1のまま）、品名の後ろの「×2」などを使う
  const qty = fieldQty === 1 && parsed.qty ? clampQty(parsed.qty) : fieldQty;
  const same = state.shopItems.find(i => i.store_id === state.shopStoreId && !i.done && i.text === parsed.text);
  if (same) {
    // 同じものがまだ買っていないまま残っていれば、行を増やさずに個数を足す
    const total = clampQty(qtyOf(same) + qty);
    await DB.putRecord('shop_items', { ...same, qty: total });
    await reloadMemos('#shop-add input[name="text"]');
    toast(`${parsed.text}を${total}個にしました`);
    return;
  }
  await DB.putRecord('shop_items', { store_id: state.shopStoreId, text: parsed.text, qty, done: false, created_at: new Date().toISOString() });
  requestPersist({ silent: true });
  await reloadMemos('#shop-add input[name="text"]');   // 続けて書けるように入力欄に戻る（個数は1に戻る）
  const owned = ownedBookFor(parsed.text);
  if (owned) toast(`本棚にあります: 「${owned.book.title}」${owned.book.single ? '' : ' '}${owned.label}`);
}

async function addRestockToShop() {
  const openNames = new Set(state.shopItems.filter(i => i.store_id === state.shopStoreId && !i.done).map(i => i.text));
  const names = sortByUrgency(state.items.filter(i => i.status !== 'ok')).map(i => i.name).filter(n => !openNames.has(n));
  const now = new Date().toISOString();
  for (const text of names) {
    await DB.putRecord('shop_items', { store_id: state.shopStoreId, text, qty: 1, done: false, created_at: now });
  }
  await reloadMemos();
  toast(`${names.length}品をメモに足しました`);
}

async function clearShopDone(storeId) {
  await DB.clearDone('shop_items', storeId);
  await reloadMemos();
}

// ── やりたいこと ─────────────────────────────────────────────────────────────

function renderTodo() {
  const open = state.todos.filter(t => !t.done);
  const done = state.todos.filter(t => t.done)
    .sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
  return `
    <form class="memo-add" id="todo-add" onsubmit="submitTodo(event)" autocomplete="off">
      <input type="text" name="text" maxlength="300" required aria-label="やりたいこと" placeholder="やりたいことを書く">
      <button type="submit" class="btn-primary">追加</button>
    </form>
    <ul class="memo-list">
      ${open.map(t => memoRow('todo', t)).join('') || '<li class="memo-empty">思いついたら、ここに書いておきましょう</li>'}
    </ul>
    ${open.length ? '<p class="hint">文字を押すと書き直せます。</p>' : ''}
    ${done.length ? `
      <details class="done-list">
        <summary class="detail-toggle">完了（${done.length}）</summary>
        <ul class="memo-list">${done.map(t => memoRow('todo', t)).join('')}</ul>
        <div><button type="button" class="btn-ghost btn-small" onclick="clearTodoDone()">完了したものを消す</button></div>
      </details>` : ''}`;
}

async function submitTodo(e) {
  e.preventDefault();
  const text = e.target.elements.text.value.trim();
  if (!text) return;
  await DB.putRecord('todos', { text, done: false, created_at: new Date().toISOString() });
  requestPersist({ silent: true });
  await reloadMemos('#todo-add input');
}

async function editTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  const text = prompt('やりたいこと', t.text);
  if (text == null) return;
  if (!text.trim()) { await deleteMemo('todo', id); return; }
  await DB.putRecord('todos', { ...t, text: text.trim() });
  await reloadMemos();
}

async function clearTodoDone() {
  if (!confirm('完了したやりたいことを消しますか？')) return;
  await DB.clearDone('todos');
  await reloadMemos();
}

// ── 共通: チェック・削除 ─────────────────────────────────────────────────────

const memoStore = kind => (kind === 'shop' ? 'shop_items' : 'todos');
const memoList = kind => (kind === 'shop' ? state.shopItems : state.todos);

async function toggleMemo(kind, id) {
  const r = memoList(kind).find(x => x.id === id);
  if (!r) return;
  const done = !r.done;
  await DB.putRecord(memoStore(kind), { ...r, done, done_at: done ? new Date().toISOString() : null });
  await reloadMemos();
  if (done && kind === 'todo') {
    toast('完了にしました', async () => {
      await DB.putRecord('todos', { ...r, done: false, done_at: null });
      await reloadMemos();
    });
  }
}

async function deleteMemo(kind, id) {
  const r = memoList(kind).find(x => x.id === id);
  if (!r) return;
  await DB.deleteRecord(memoStore(kind), id);
  await reloadMemos();
  toast('削除しました', async () => {
    await DB.putRecord(memoStore(kind), r);   // 同じ id で戻す
    await reloadMemos();
  });
}
