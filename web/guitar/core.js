export const STORAGE_KEY = 'guitar-days-v1';
export const VIDEO_IDS = ['bHZeNfLyGHA', 'df0cyV9hB_A', 'l2x1sSxSdhM'];
export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function shiftDate(key, offset) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + offset, 12));
}
export function defaultState() {
  return {
    version: 1,
    menus: VIDEO_IDS.map((id, i) => ({ id: `video-${i + 1}`, name: `いつもの動画 ${i + 1}`, category: 'ギターに慣れる', minutes: 5, url: `https://www.youtube.com/watch?v=${id}`, note: '無理のない範囲で1回。', bpm: '', targetBpm: '' })),
    routine: ['video-1', 'video-2', 'video-3'],
    sets: [], drafts: {}, logs: [], target: 15
  };
}
export function freshDraft(ids) { return { ids: [...ids], completed: [], elapsed: 0, startedAt: null, note: '', feeling: '' }; }
export function elapsedSeconds(draft, now = Date.now()) {
  return draft.elapsed + (draft.startedAt === null ? 0 : Math.max(0, Math.floor((now - draft.startedAt) / 1000)));
}
export function pauseDraft(draft, now = Date.now()) {
  draft.elapsed = elapsedSeconds(draft, now); draft.startedAt = null; return draft;
}
export function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function isComplete(log) { return log.kind === 'daily' && log.menuIds.length > 0 && log.menuIds.every(id => log.completed.includes(id)); }
export function stats(logs, today = dateKey()) {
  const days = new Set(logs.filter(l => l.seconds > 0 || l.completed.length > 0).map(l => l.date));
  let streak = 0, cursor = days.has(today) ? today : shiftDate(today, -1);
  while (days.has(cursor)) { streak++; cursor = shiftDate(cursor, -1); }
  const weekStart = shiftDate(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
  const week = logs.filter(l => l.date >= weekStart && l.date <= today);
  return { days: days.size, streak, totalSeconds: logs.reduce((s, l) => s + l.seconds, 0), weekSeconds: week.reduce((s, l) => s + l.seconds, 0), weekDays: new Set(week.filter(l => l.seconds > 0 || l.completed.length > 0).map(l => l.date)).size, completeDays: new Set(logs.filter(isComplete).map(l => l.date)).size };
}
export function dailyLog(state, date, now = Date.now()) {
  const draft = state.drafts[date];
  const seconds = elapsedSeconds(draft, now);
  if (!seconds && !draft.completed.length) throw new Error('練習時間か、できた動画を記録してください。');
  return { id: `daily-${date}`, kind: 'daily', date, seconds, menuIds: [...draft.ids], completed: [...draft.completed], menuNames: draft.ids.map(id => state.menus.find(m => m.id === id)?.name || '以前のメニュー'), note: draft.note.trim(), feeling: draft.feeling, bpm: state.menus.filter(m => draft.ids.includes(m.id) && m.bpm).map(m => ({ id: m.id, name: m.name, value: Number(m.bpm) })) };
}
export function safeUrl(value) {
  if (!value) return '';
  try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; }
}
function validDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dateKey(new Date(`${v}T12:00:00`)) === v; }
function text(v, max = 2000) { return typeof v === 'string' && v.length <= max; }
function ids(v) { return Array.isArray(v) && v.length <= 100 && v.every(x => text(x, 100)); }
function number(v, max = 31536000) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max; }
export function validateState(s) {
  const fail = () => { throw new Error('このバックアップは形式が異なるか、データが壊れています。'); };
  if (!s || s.version !== 1 || !Array.isArray(s.menus) || s.menus.length > 100 || !ids(s.routine) || !Array.isArray(s.logs) || s.logs.length > 50000 || !Array.isArray(s.sets) || s.sets.length > 100 || !s.drafts || typeof s.drafts !== 'object' || Array.isArray(s.drafts) || !number(s.target, 1440) || s.target < 1) fail();
  const unique = new Set();
  for (const m of s.menus) {
    if (!m || !text(m.id, 100) || !m.id || unique.has(m.id) || !text(m.name, 100) || !m.name.trim() || !text(m.category, 50) || !number(m.minutes, 1440) || m.minutes < 1 || !text(m.note) || !text(m.url) || (m.url && !safeUrl(m.url)) || ![m.bpm, m.targetBpm].every(v => v === '' || (Number.isInteger(Number(v)) && Number(v) >= 30 && Number(v) <= 300))) fail();
    unique.add(m.id);
  }
  if (new Set(s.routine).size !== s.routine.length || s.routine.some(id => !unique.has(id))) fail();
  for (const set of s.sets) if (!set || !text(set.id, 100) || !text(set.name, 100) || !ids(set.ids) || !set.ids.length || new Set(set.ids).size !== set.ids.length || set.ids.some(id => !unique.has(id))) fail();
  for (const [key, d] of Object.entries(s.drafts)) {
    if (!validDate(key) || !d || !ids(d.ids) || !ids(d.completed) || new Set(d.ids).size !== d.ids.length || new Set(d.completed).size !== d.completed.length || d.completed.some(id => !d.ids.includes(id)) || !number(d.elapsed) || !(d.startedAt === null || number(d.startedAt, 9999999999999)) || !text(d.note) || !['', 'good', 'normal', 'hard'].includes(d.feeling)) fail();
  }
  const logIds = new Set();
  for (const l of s.logs) {
    if (!l || !text(l.id, 100) || logIds.has(l.id) || !['daily', 'manual'].includes(l.kind) || !validDate(l.date) || !number(l.seconds) || !ids(l.menuIds) || !ids(l.completed) || l.completed.some(id => !l.menuIds.includes(id)) || !Array.isArray(l.menuNames) || l.menuNames.length !== l.menuIds.length || !l.menuNames.every(n => text(n, 100)) || !text(l.note) || !['', 'good', 'normal', 'hard'].includes(l.feeling) || !Array.isArray(l.bpm) || !l.bpm.every(b => b && text(b.id, 100) && text(b.name, 100) && number(b.value, 300) && b.value >= 30)) fail();
    logIds.add(l.id);
  }
  return s;
}
