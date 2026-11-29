import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, STORAGE_KEY, validateState } from '../../web/guitar/core.js';

// Exercise the actual app module and its registered event handlers. Unlike a
// syntax check, this catches ReferenceErrors in template expressions on routes.
function createDOM() {
  const elements = new Map();
  const listeners = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      innerHTML: '', textContent: '', value: '', style: {}, open: false,
      classList: { add() {}, remove() {} },
      addEventListener(type, callback) { listeners.set(`${id}:${type}`, callback); },
      focus() {}, showModal() { this.open = true; }, close() { this.open = false; },
    });
    return elements.get(id);
  }
  for (const id of ['main', 'navigation', 'modal', 'modal-content', 'toast', 'settings-open']) element(id);
  const document = {
    querySelector(selector) {
      const id = selector.slice(1);
      const html = element('main').innerHTML + element('modal-content').innerHTML;
      return elements.has(id) || html.includes(`id="${id}"`) ? element(id) : null;
    },
    addEventListener(type, callback) { listeners.set(`document:${type}`, callback); },
  };
  return { document, element, listeners };
}

test('app renders today, navigates, records practice, and edits menus without links', async t => {
  const savedGlobals = new Map();
  const dom = createDOM(), stored = new Map();
  const replace = (name, value) => { savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  replace('document', dom.document);
  replace('window', { addEventListener: (type, cb) => dom.listeners.set(`window:${type}`, cb), scrollTo() {} });
  replace('location', { hash: '#today' });
  replace('navigator', {});
  replace('localStorage', { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) });
  replace('setInterval', () => 1); replace('setTimeout', () => 1); replace('clearTimeout', () => {});
  replace('FormData', class { constructor(form) { this.fields = form.fields; } get(name) { return this.fields[name] ?? null; } });
  t.after(() => { for (const [key, descriptor] of savedGlobals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } });

  const html = () => dom.element('main').innerHTML;
  const click = (action, id) => dom.listeners.get('document:click')({ target: { closest: () => ({ dataset: { action, id } }) } });
  const navigate = hash => { location.hash = hash; dom.listeners.get('window:hashchange')(); };
  const state = () => validateState(JSON.parse(stored.get(STORAGE_KEY)));

  await t.test('initial today rendering executes without a ReferenceError', async () => {
    await import('../../web/guitar/app.js');
    assert.equal((html().match(/data-action="complete"/g) || []).length, 3);
    assert.match(html(), /id="timer"/);
    assert.equal(dom.element('timer').textContent, '00:00');
    assert.doesNotMatch(html(), /target="_blank"|youtube\.com|youtu\.be|class="hero"|<h1/);
    assert.match(dom.element('navigation').innerHTML, /aria-current="page"/);
  });
  await t.test('all routes render and returning to today works', () => {
    for (const route of ['#menus', '#history', '#insights', '#today', '#unknown']) {
      navigate(route); assert.ok(html().length > 100);
      assert.doesNotMatch(html(), /PRACTICE LIBRARY|PRACTICE JOURNAL|YOUR PROGRESS|target="_blank"|<h1/);
    }
    assert.match(html(), /id="timer"/);
  });
  await t.test('complete, timer start/pause, save and re-save keep one daily record', async () => {
    await click('complete', 'video-1');
    assert.deepEqual(state().drafts[dateKey()].completed, ['video-1']);
    await click('timer'); assert.equal(typeof state().drafts[dateKey()].startedAt, 'number');
    await click('timer'); assert.equal(state().drafts[dateKey()].startedAt, null);
    await click('save-daily'); await click('save-daily');
    assert.equal(state().logs.length, 1); assert.deepEqual(state().logs[0].completed, ['video-1']);
    navigate('#history'); assert.match(html(), /data-action="edit-log"/);
    navigate('#today'); assert.match(html(), /data-action="save-daily"/);
  });
  await t.test('menu edit no longer exposes a URL field and saves without losing old records', async () => {
    navigate('#menus'); await click('edit-menu', 'video-1');
    assert.doesNotMatch(dom.element('modal-content').innerHTML, /name="url"|https:\/\//);
    dom.listeners.get('document:submit')({ preventDefault() {}, target: { id: 'menu-form', dataset: { id: 'video-1' }, fields: { name: '基礎練習 1', category: '基礎', minutes: '5', note: '', bpm: '', targetBpm: '' } } });
    assert.equal(state().menus[0].name, '基礎練習 1'); assert.equal(state().logs.length, 1);
    navigate('#today'); assert.match(html(), /基礎練習 1/);
  });
  await t.test('empty routine after reload still renders and records are kept', async () => {
    for (const id of ['video-1', 'video-2', 'video-3']) dom.listeners.get('document:change')({ target: { dataset: { routine: id }, checked: false } });
    assert.equal(state().routine.length, 0);
    const nextSession = state(); nextSession.drafts = {};
    stored.set(STORAGE_KEY, JSON.stringify(nextSession));
    location.hash = '#today'; await import('../../web/guitar/app.js?empty-routine');
    assert.match(html(), /id="timer"/);
    assert.equal((html().match(/data-action="complete"/g) || []).length, 0);
    assert.equal(state().logs.length, 1);
  });
});
