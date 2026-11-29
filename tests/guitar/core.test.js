import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, validateState, freshDraft, dateKey, shiftDate, elapsedSeconds, pauseDraft, formatTime, dailyLog, stats, safeUrl, isComplete } from '../../web/guitar/core.js';

test('initial routine has exactly the three supplied videos and no fabricated activity', () => {
  const s = validateState(defaultState());
  assert.deepEqual(s.menus.map(m => new URL(m.url).searchParams.get('v')), ['bHZeNfLyGHA', 'df0cyV9hB_A', 'l2x1sSxSdhM']);
  assert.equal(s.menus.reduce((n, m) => n + m.minutes, 0), 15);
  assert.equal(s.logs.length, 0);
  assert.equal(stats(s.logs).days, 0);
});
test('timer survives reload, never adds paused time, and handles clocks moving backward', () => {
  let d = freshDraft(['a']); d.startedAt = 1000;
  d = JSON.parse(JSON.stringify(d));
  assert.equal(elapsedSeconds(d, 31000), 30);
  pauseDraft(d, 31000); assert.equal(elapsedSeconds(d, 90000), 30);
  d.startedAt = 90000; assert.equal(elapsedSeconds(d, 89000), 30);
  pauseDraft(d, 100000); assert.equal(d.elapsed, 40);
  assert.equal(formatTime(3661), '61:01');
});
test('video completion does not invent fifteen minutes; partial practice counts', () => {
  const s = defaultState(), date = '2026-11-19';
  s.drafts[date] = freshDraft(s.routine);
  assert.throws(() => dailyLog(s, date));
  s.drafts[date].completed = ['video-1'];
  const partial = dailyLog(s, date);
  assert.equal(partial.seconds, 0); assert.equal(isComplete(partial), false);
  assert.equal(stats([partial], date).days, 1);
  s.drafts[date].completed = [...s.routine];
  assert.equal(isComplete(dailyLog(s, date)), true);
});
test('repeated daily save uses stable id and captures the menu names and BPM', () => {
  const s = defaultState(), date = '2026-11-19';
  s.drafts[date] = freshDraft(s.routine); s.drafts[date].elapsed = 61; s.menus[0].bpm = '60';
  const first = dailyLog(s, date); s.drafts[date].elapsed += 30;
  const next = dailyLog(s, date);
  assert.equal(first.id, next.id); assert.equal(next.seconds, 91);
  assert.equal(next.bpm[0].value, 60);
  s.menus[0].name = 'Changed'; assert.equal(first.menuNames[0], 'いつもの動画 1');
});
function log(date, seconds = 60) { return { id: `manual-${date}`, kind: 'manual', date, seconds, menuIds: [], completed: [], menuNames: [], note: '', feeling: '', bpm: [] }; }
test('statistics deduplicate dates, week starts Monday, streak may end yesterday', () => {
  const logs = [log('2026-11-15'), log('2026-11-16'), log('2026-11-17'), { ...log('2026-11-17'), id: 'extra' }, log('2026-11-18')];
  const st = stats(logs, '2026-11-19');
  assert.equal(st.days, 4); assert.equal(st.streak, 4); assert.equal(st.weekDays, 3); assert.equal(st.weekSeconds, 240);
  assert.equal(stats(logs, '2026-11-20').streak, 0);
});
test('calendar rolls correctly through years and leap days using local dates', () => {
  assert.equal(shiftDate('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDate('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftDate('2026-02-28', 1), '2026-03-01');
  assert.equal(dateKey(new Date(2026, 10, 19, 0, 1)), '2026-11-19');
});
test('backup roundtrip preserves drafts, logs and sets', () => {
  const s = defaultState(); s.drafts['2026-11-19'] = freshDraft(s.routine);
  s.drafts['2026-11-19'].completed = ['video-1'];
  s.logs.push(dailyLog(s, '2026-11-19')); s.sets.push({ id: 'set-1', name: '毎日15分', ids: [...s.routine] });
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);
});
test('backup rejects malformed dates, unsafe links, unknown ids and corrupt nested fields', () => {
  for (const mutate of [
    s => s.menus[0].url = 'javascript:alert(1)',
    s => s.menus[0].bpm = 'NaN',
    s => s.menus[1].id = s.menus[0].id,
    s => s.routine.push('unknown'),
    s => s.drafts['2026-02-30'] = freshDraft([]),
    s => s.drafts['2026-11-19'] = { ...freshDraft(['a']), completed: ['b'] },
    s => s.logs.push({ ...log('2026-11-19'), seconds: -1 }),
    s => s.logs.push({ ...log('2026-11-19'), bpm: [{ name: 'bad' }] }),
    s => s.sets.push({ id: 's', name: 'bad', ids: ['unknown'] }),
    s => s.target = 0
  ]) { const s = defaultState(); mutate(s); assert.throws(() => validateState(s)); }
  assert.equal(safeUrl('data:text/html,bad'), '');
  assert.equal(safeUrl('https://youtu.be/bHZeNfLyGHA'), 'https://youtu.be/bHZeNfLyGHA');
});
