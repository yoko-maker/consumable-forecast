// app.js — 体調の隠れ相関発見ノート (localStorage版)

// ── 定数 ─────────────────────────────────────────────────────────────────────

const MAX_METRICS = 6;
const DISCLAIMER  = '※これは関連であって、原因とは限りません。';

const PREFECTURES = [
  {name:'北海道',lat:43.06,lon:141.35},{name:'青森県',lat:40.82,lon:140.74},
  {name:'岩手県',lat:39.70,lon:141.15},{name:'宮城県',lat:38.27,lon:140.87},
  {name:'秋田県',lat:39.72,lon:140.10},{name:'山形県',lat:38.24,lon:140.36},
  {name:'福島県',lat:37.75,lon:140.47},{name:'茨城県',lat:36.34,lon:140.45},
  {name:'栃木県',lat:36.57,lon:139.88},{name:'群馬県',lat:36.39,lon:139.06},
  {name:'埼玉県',lat:35.86,lon:139.65},{name:'千葉県',lat:35.61,lon:140.12},
  {name:'東京都',lat:35.69,lon:139.69},{name:'神奈川県',lat:35.45,lon:139.64},
  {name:'新潟県',lat:37.90,lon:139.02},{name:'富山県',lat:36.70,lon:137.21},
  {name:'石川県',lat:36.59,lon:136.63},{name:'福井県',lat:36.07,lon:136.22},
  {name:'山梨県',lat:35.66,lon:138.57},{name:'長野県',lat:36.65,lon:138.18},
  {name:'岐阜県',lat:35.39,lon:136.72},{name:'静岡県',lat:34.98,lon:138.38},
  {name:'愛知県',lat:35.18,lon:136.91},{name:'三重県',lat:34.73,lon:136.51},
  {name:'滋賀県',lat:35.00,lon:135.87},{name:'京都府',lat:35.02,lon:135.76},
  {name:'大阪府',lat:34.69,lon:135.50},{name:'兵庫県',lat:34.69,lon:135.20},
  {name:'奈良県',lat:34.69,lon:135.83},{name:'和歌山県',lat:34.23,lon:135.17},
  {name:'鳥取県',lat:35.50,lon:134.24},{name:'島根県',lat:35.47,lon:133.06},
  {name:'岡山県',lat:34.66,lon:133.93},{name:'広島県',lat:34.40,lon:132.46},
  {name:'山口県',lat:34.19,lon:131.47},{name:'徳島県',lat:34.07,lon:134.56},
  {name:'香川県',lat:34.34,lon:134.04},{name:'愛媛県',lat:33.84,lon:132.77},
  {name:'高知県',lat:33.56,lon:133.53},{name:'福岡県',lat:33.61,lon:130.42},
  {name:'佐賀県',lat:33.25,lon:130.30},{name:'長崎県',lat:32.74,lon:129.87},
  {name:'熊本県',lat:32.79,lon:130.74},{name:'大分県',lat:33.24,lon:131.61},
  {name:'宮崎県',lat:31.91,lon:131.42},{name:'鹿児島県',lat:31.56,lon:130.56},
  {name:'沖縄県',lat:26.21,lon:127.68},
];

const PREF_ADMIN1 = {
  '北海道':'Hokkaido','青森県':'Aomori','岩手県':'Iwate','宮城県':'Miyagi',
  '秋田県':'Akita','山形県':'Yamagata','福島県':'Fukushima','茨城県':'Ibaraki',
  '栃木県':'Tochigi','群馬県':'Gunma','埼玉県':'Saitama','千葉県':'Chiba',
  '東京都':'Tokyo','神奈川県':'Kanagawa','新潟県':'Niigata','富山県':'Toyama',
  '石川県':'Ishikawa','福井県':'Fukui','山梨県':'Yamanashi','長野県':'Nagano',
  '岐阜県':'Gifu','静岡県':'Shizuoka','愛知県':'Aichi','三重県':'Mie',
  '滋賀県':'Shiga','京都府':'Kyoto','大阪府':'Osaka','兵庫県':'Hyogo',
  '奈良県':'Nara','和歌山県':'Wakayama','鳥取県':'Tottori','島根県':'Shimane',
  '岡山県':'Okayama','広島県':'Hiroshima','山口県':'Yamaguchi','徳島県':'Tokushima',
  '香川県':'Kagawa','愛媛県':'Ehime','高知県':'Kochi','福岡県':'Fukuoka',
  '佐賀県':'Saga','長崎県':'Nagasaki','熊本県':'Kumamoto','大分県':'Oita',
  '宮崎県':'Miyazaki','鹿児島県':'Kagoshima','沖縄県':'Okinawa',
};

// 記録不要で自動付与される要因。value(気象レコード, 日付) が null なら欠損扱い
// 二値の要因は label を「前日が◯◯であることが多め」の形で言語化する
const AUTO_FACTORS = [
  // 曜日(0〜6)を連続値として扱うと意味のない相関になるので「週末かどうか」の二値にする
  {key:'auto_weekend',     name:'週末（土日）', dtype:'binary',     label:'週末（土日）', value:(a,date)=>weekdayOf(date)>=5?1:0},
  // 降水量は偏りが大きいので「雨の日（1mm以上）」の二値で見る
  {key:'auto_rainy',       name:'雨',           dtype:'binary',     label:'雨の日',       value:a=>a.precipitation==null?null:(a.precipitation>=1?1:0)},
  {key:'auto_pressure',    name:'気圧',         dtype:'continuous', up:'高め', down:'低め', value:a=>a.pressure},
  {key:'auto_temperature', name:'気温',         dtype:'continuous', up:'高め', down:'低め', value:a=>a.temperature},
  {key:'auto_humidity',    name:'湿度',         dtype:'continuous', up:'高め', down:'低め', value:a=>a.humidity},
  {key:'auto_sunshine',    name:'日照時間',     dtype:'continuous', up:'長め', down:'短め', value:a=>a.sunshine},
];

const ALGORITHM_VERSION     = '0.3'; // IMP-11: 気づきの生成元を追跡する
const DISMISS_SUPPRESS_DAYS = 30;    // 閉じた気づきは同じ組み合わせを30日間再提示しない
const SHOWN_DAYS_FADE       = 14;    // IMP-4: この日数以上表示した気づきは、ほかの気づきに場所を譲る
const HISTORY_MAX           = 100;
// IMP-1: 比較に使えた日数で信頼度を決める（UIには数値を出さない）
const CONFIDENCE_DAYS       = { medium:30, high:60 };
const CONFIDENCE_NOTE = {
  low:    '記録がもっと集まると、より確かな傾向か判断しやすくなります。',
  medium: 'ある程度の期間の記録から見られた傾向です。',
  high:   '長い期間の記録で、くり返し見られている傾向です。',
};

const ONBOARDING_TEXT =
  "このツールについて\n\n" +
  "● 本ツールは医療機器でも診断ツールでもなく、医療の代替にはなりません。\n" +
  "  気になる症状は、専門家（医師・医療機関）にご相談ください。\n\n" +
  "● 記録が負担に感じたら、いつでも中断してかまいません。\n" +
  "  記録をやめたほうが体調がよくなる場合もあります。\n\n" +
  "● 本ツールが見つけた「関連」は、原因ではありません。\n" +
  "  あくまで参考として、穏やかに受け取ってください。\n\n" +
  "記録項目は3〜4個を推奨します（上限6個）。\n" +
  "少ない項目で始めることをおすすめします。";

const SEVERE_SYMPTOM_MESSAGE =
  "最近、強いつらさが続いているようです。" +
  "体調が心配な場合は、医療機関への相談をご検討ください。" +
  "本ツールの記録を中断することも、いつでもできます（設定→一時停止）。";

const THRESHOLDS = {
  conservative: { n_min:5, d_min:0.5, lift_min:1.5, min_days:14 },
  standard:     { n_min:4, d_min:0.4, lift_min:1.3, min_days:14 },
};

// ── ユーティリティ ────────────────────────────────────────────────────────────

// 日付はすべて端末ローカル時刻の YYYY-MM-DD で扱う（toISOString は UTC なので使わない）
function dateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function todayStr() { return dateStr(new Date()); }
function parseDate(s) { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); }
function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate()+n); return dateStr(d); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
function weekdayOf(s) { const j = parseDate(s).getDay(); return j===0 ? 6 : j-1; } // 月=0 … 日=6
function isAutoFactor(ref) { return String(ref).startsWith('auto_'); }

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/\n/g,'<br>');
}

// ── DB (localStorage) ─────────────────────────────────────────────────────────

const KEYS = {
  settings:'hc_settings', metrics:'hc_metrics', entries:'hc_entries',
  autoFactors:'hc_auto_factors', insights:'hc_insights', experiments:'hc_experiments',
  history:'hc_insight_history',
};

const db = {
  _load(key, def) {
    try { const v = localStorage.getItem(key); return v !== null ? JSON.parse(v) : def; }
    catch { return def; }
  },
  _save(key, val) { localStorage.setItem(key, JSON.stringify(val)); },

  getSettings() {
    const s = { onboarded:0, sensitivity:'conservative', paused:0, last_scan:null,
                ...this._load(KEYS.settings, {}) };
    return { ...s, onboarding_text:ONBOARDING_TEXT, max_metrics:MAX_METRICS,
             active_metric_count:this.getActiveMetrics().length };
  },
  updateSettings(patch) {
    const cur = this._load(KEYS.settings, {});
    const { onboarding_text, max_metrics, active_metric_count, ...bare } = { ...cur, ...patch };
    this._save(KEYS.settings, bare);
    return this.getSettings();
  },

  getMetrics()       { return this._load(KEYS.metrics, []); },
  getActiveMetrics() { return this.getMetrics().filter(m => !m.archived); },
  addMetric(name, role, dtype) {
    if (this.getActiveMetrics().length >= MAX_METRICS) return null;
    const m = { id:Date.now(), name, role, dtype, archived:0, created_at:new Date().toISOString() };
    this._save(KEYS.metrics, [...this.getMetrics(), m]);
    return m;
  },
  archiveMetric(id) {
    this._save(KEYS.metrics, this.getMetrics().map(m => m.id==id ? {...m,archived:1} : m));
  },

  getEntries() { return this._load(KEYS.entries, []); },
  getExistingFor(date) {
    const map = {};
    for (const e of this.getEntries().filter(e => e.date===date)) map[e.metric_id] = e.value;
    return map;
  },
  saveEntries(date, items) {
    let entries = this.getEntries();
    for (const item of items) {
      const idx = entries.findIndex(e => e.date===date && e.metric_id==item.metric_id);
      if (item.value === null) { if (idx >= 0) entries.splice(idx, 1); continue; }
      if (idx >= 0) entries[idx] = {...entries[idx], value:item.value};
      else entries.push({ id:Date.now()+Math.random(), date, metric_id:item.metric_id, value:item.value });
    }
    this._save(KEYS.entries, entries);
    this._ensureAutoFactor(date);
  },
  _ensureAutoFactor(date) {
    const afs = this._load(KEYS.autoFactors, []);
    if (!afs.find(a => a.date===date)) {
      afs.push({ date, weekday: weekdayOf(date) });
      this._save(KEYS.autoFactors, afs);
    }
  },

  _getAllInsights()    { return this._load(KEYS.insights, []); },
  getActiveInsights() { return this._getAllInsights().filter(i => !i.dismissed); },
  getInsightsForUI() {
    const active = new Set(this.getActiveMetrics().map(m => String(m.id)));
    return this.getActiveInsights()
      // 削除（アーカイブ）した項目に関する気づきは出さない
      .filter(i => active.has(String(i.symptom_id)) && (isAutoFactor(i.factor_ref) || active.has(String(i.factor_ref))))
      .map(i => {
        const parts = (i.text||'').split('\n');
        return { ...i, text:parts[0], disclaimer:parts.slice(1).join('\n'),
                 // 気圧・曜日などは本人が変えられないので実験の対象外
                 can_experiment:!isAutoFactor(i.factor_ref) && !this.hasExperimentForInsight(i.id) };
      });
  },
  saveInsights(insights) { this._save(KEYS.insights, insights); },
  dismissInsight(id) {
    const all = this._getAllInsights();
    const target = all.find(i => i.id==id);
    if (target) this.archiveInsights([target]);
    this._save(KEYS.insights, all.map(i =>
      i.id==id ? {...i, dismissed:1, dismissed_at:new Date().toISOString()} : i));
  },
  // IMP-4: 実際に表示した日を数える（1日1回まで）
  markInsightsShown(ids) {
    const today = todayStr();
    const set = new Set(ids.map(String));
    let changed = false;
    const all = this._getAllInsights().map(i => {
      if (!set.has(String(i.id)) || i.last_shown_at === today) return i;
      changed = true;
      return { ...i, last_shown_at:today, show_count:(i.show_count||0)+1 };
    });
    if (changed) this._save(KEYS.insights, all);
  },

  // IMP-3: 提示されなくなった気づきを「過去の気づき」として残す
  getHistory() { return this._load(KEYS.history, []); },
  archiveInsights(insights) {
    if (!insights.length) return;
    const hist = this.getHistory();
    const today = todayStr();
    for (const i of insights) {
      const text = (i.text||'').split('\n')[0];
      const same = hist.find(h => h.symptom_id==i.symptom_id && h.factor_ref===i.factor_ref && h.text===text);
      if (same) { same.last_seen = today; continue; }
      hist.push({ id:Date.now()+Math.random(), symptom_id:i.symptom_id, factor_ref:i.factor_ref, text,
                  first_seen: i.detected_at ? dateStr(new Date(i.detected_at)) : today, last_seen:today,
                  algorithm_version:i.algorithm_version ?? null });
    }
    hist.sort((a,b) => b.last_seen.localeCompare(a.last_seen));
    this._save(KEYS.history, hist.slice(0, HISTORY_MAX));
  },

  hasExperimentForInsight(id) { return this.getExperimentsRaw().some(e => e.insight_id==id && !e.end_date); },
  getExperimentsRaw() { return this._load(KEYS.experiments, []); },
  getExperimentsForUI() {
    const exps = this.getExperimentsRaw();
    const today = todayStr();
    const entries = this.getEntries();
    let changed = false;
    for (const exp of exps) {
      if (exp.end_date || !exp.start_date) continue;
      // 実験期間は開始翌日から3日間。3日目の記録が付くか、その翌日になったら判定する
      const lastDay = addDays(exp.start_date, 3);
      const symId = exp.symptom_id ?? this._getAllInsights().find(i => i.id==exp.insight_id)?.symptom_id;
      if (symId == null) continue;
      const vals = entries
        .filter(e => e.metric_id==symId && e.date>exp.start_date && e.date<=lastDay && e.value!=null)
        .map(e => e.value);
      exp.completed_days = vals.length; // IMP-12: 期間中に記録できた日数
      const lastRecorded = entries.some(e => e.metric_id==symId && e.date===lastDay);
      if (today <= lastDay && !(today === lastDay && lastRecorded)) continue;
      const sym = this.getMetrics().find(m => m.id==symId);
      const scale = sym?.dtype === 'continuous' ? 10 : 1;
      exp.end_date = lastDay;
      if (!vals.length) {
        exp.after_rate = null;
        exp.conclusion = 'この期間の記録がなかったため、比較できませんでした。';
      } else {
        exp.after_rate = _mean(vals);
        exp.conclusion = buildExperimentConclusion((exp.before_rate||0)/scale, exp.after_rate/scale);
      }
      changed = true;
    }
    if (changed) this._save(KEYS.experiments, exps);
    return [...exps].reverse();
  },
  getActiveExperiment() { return this.getExperimentsForUI().find(e => !e.end_date) || null; },
  addExperiment(exp) { this._save(KEYS.experiments, [...this.getExperimentsRaw(), exp]); },

  getDatesWithWeather() {
    return this._load(KEYS.autoFactors, []).filter(a => a.pressure != null).length;
  },
  getDatesNeedingWeather() {
    // 当日以前に取得した値は予報なので、日付が過ぎたら観測値で取り直す
    return this._load(KEYS.autoFactors, [])
      // sunshine が undefined = 日照時間に対応する前に取得したデータ
      .filter(a => a.pressure == null || a.sunshine === undefined || !a.weather_fetched_on || a.weather_fetched_on <= a.date)
      .map(a => a.date);
  },
  saveWeather(weatherMap) {
    const afs = this._load(KEYS.autoFactors, []);
    const fetchedOn = todayStr();
    for (const [date, w] of Object.entries(weatherMap)) {
      const idx = afs.findIndex(a => a.date === date);
      if (idx >= 0) Object.assign(afs[idx], w, {weather_fetched_on:fetchedOn});
      else afs.push({date, weekday:weekdayOf(date), ...w, weather_fetched_on:fetchedOn});
    }
    this._save(KEYS.autoFactors, afs);
  },
  clearWeather() {
    // 地点を変えたときは、別地点の値が混ざらないように取り直す
    this._save(KEYS.autoFactors, this._load(KEYS.autoFactors, []).map(a => ({date:a.date, weekday:a.weekday})));
  },

  exportAll() {
    return {
      format:       'hidden-correlation-note',
      version:      3,
      metrics:      this.getMetrics(),
      entries:      this.getEntries(),
      auto_factors: this._load(KEYS.autoFactors, []),
      insights:     this._getAllInsights(),
      insight_history: this.getHistory(),
      experiments:  this.getExperimentsRaw(),
      settings:     this._load(KEYS.settings, {}),
      exported_at:  new Date().toISOString(),
    };
  },
  importAll(data) {
    if (!data || !Array.isArray(data.metrics) || !Array.isArray(data.entries)) {
      throw new Error('このファイルは本ツールのエクスポートデータではないようです。');
    }
    const { onboarding_text, max_metrics, active_metric_count, ...settings } = data.settings || {};
    this.deleteAll();
    this._save(KEYS.metrics,     data.metrics);
    this._save(KEYS.entries,     data.entries);
    this._save(KEYS.autoFactors, Array.isArray(data.auto_factors) ? data.auto_factors : []);
    this._save(KEYS.insights,    Array.isArray(data.insights) ? data.insights : []);
    this._save(KEYS.history,     Array.isArray(data.insight_history) ? data.insight_history : []);
    this._save(KEYS.experiments, Array.isArray(data.experiments) ? data.experiments : []);
    this._save(KEYS.settings,    { ...settings, onboarded:1, last_scan:null });
  },

  deleteAll() { Object.values(KEYS).forEach(k => localStorage.removeItem(k)); },
};

// ── 気象データ取得 ────────────────────────────────────────────────────────────

async function fetchWeatherForDates(lat, lon, dates) {
  if (!dates.length) return {};
  const sorted = [...dates].sort();
  const start = sorted[0], end = sorted[sorted.length - 1];
  const base = start < addDays(todayStr(), -88)
    ? 'https://archive-api.open-meteo.com/v1/archive'
    : 'https://api.open-meteo.com/v1/forecast';
  const url = `${base}?latitude=${lat}&longitude=${lon}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration` +
    `&hourly=surface_pressure,relative_humidity_2m` +
    `&timezone=Asia%2FTokyo&start_date=${start}&end_date=${end}`;
  try {
    const r = await fetch(url); if (!r.ok) return {};
    const data = await r.json();
    const results = {};
    for (let i = 0; i < (data.daily?.time||[]).length; i++) {
      const date = data.daily.time[i];
      if (!dates.includes(date)) continue;
      const tMax = data.daily.temperature_2m_max?.[i];
      const tMin = data.daily.temperature_2m_min?.[i];
      const noonIdx = (data.hourly?.time||[]).findIndex(t => t===`${date}T12:00`);
      const p = noonIdx>=0 ? data.hourly.surface_pressure?.[noonIdx] : null;
      const h = noonIdx>=0 ? data.hourly.relative_humidity_2m?.[noonIdx] : null;
      results[date] = {
        temperature: (tMax!=null&&tMin!=null) ? Math.round((tMax+tMin)/2*10)/10 : null,
        precipitation: data.daily.precipitation_sum?.[i] ?? null,
        // 欠測(null)を 0 にすると極端な外れ値になるので null のまま残す
        pressure: p!=null ? Math.round(p*10)/10 : null,
        humidity: h!=null ? Math.round(h) : null,
        sunshine: data.daily.sunshine_duration?.[i]!=null ? Math.round(data.daily.sunshine_duration[i]/360)/10 : null, // 秒→時間
      };
    }
    return results;
  } catch { return {}; }
}

function debounce(fn, ms) {
  let t; return function(...a){ clearTimeout(t); t=setTimeout(()=>fn.apply(this,a),ms); };
}

async function searchCities(query, prefName) {
  if (!query) return [];
  const admin1En = PREF_ADMIN1[prefName] || '';
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=ja&countryCode=JP`;
  try {
    const r = await fetch(url); if (!r.ok) return [];
    const data = await r.json();
    return (data.results||[])
      .filter(c => {
        if (!prefName) return true;
        const a1 = c.admin1 || '';
        // language=ja returns Japanese admin1 ("東京都" etc.), fallback to English
        return a1 === prefName || a1 === admin1En;
      })
      .slice(0, 5)
      .map(c => ({name:c.name, lat:c.latitude, lon:c.longitude}));
  } catch { return []; }
}

// 取得できたら true。取得後は再走査して気づきを更新する
async function backfillWeather() {
  const loc = db.getSettings().location;
  if (!loc) return false;
  const dates = db.getDatesNeedingWeather();
  if (!dates.length) return false;
  const weather = await fetchWeatherForDates(loc.lat, loc.lon, dates);
  if (!Object.keys(weather).length) return false;
  db.saveWeather(weather);
  runFullScan();
  loadInsights();
  return true;
}

let citySearchSeq = 0;
async function handleCitySearch(e) {
  const query = e.target.value.trim();
  state.cityQuery = e.target.value;
  state.cityFocus = true;
  const prefName = state.settings.location?.pref;
  const seq = ++citySearchSeq;
  const results = (query && prefName) ? await searchCities(query, prefName) : [];
  if (seq !== citySearchSeq || state.screen !== 'settings') return; // 古い検索結果は捨てる
  state.citySearchResults = results;
  state.cityFocus = true;
  render();
}

// ── 統計関数 (correlate.py 移植) ─────────────────────────────────────────────

function _mean(a)   { return a.reduce((s,x)=>s+x,0)/a.length; }
function _pstdev(a) { const m=_mean(a); return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/a.length); }

function cohensD(a, b) {
  if (a.length<2||b.length<2) return null;
  const pv = ((a.length-1)*_pstdev(a)**2+(b.length-1)*_pstdev(b)**2)/(a.length+b.length-2);
  return pv<=0 ? null : (_mean(a)-_mean(b))/Math.sqrt(pv);
}

function liftValue(n11,n10,n01,n00) {
  const t=n11+n10+n01+n00; if(!t) return null;
  const d=((n11+n10)/t)*((n11+n01)/t); return d?(n11/t)/d:null;
}

function _rankData(d) {
  const n=d.length, idx=[...Array(n).keys()].sort((a,b)=>d[a]-d[b]), r=new Array(n).fill(0);
  let i=0;
  while(i<n){let j=i;while(j<n-1&&d[idx[j+1]]===d[idx[i]])j++;const avg=(i+j)/2+1;for(let k=i;k<=j;k++)r[idx[k]]=avg;i=j+1;}
  return r;
}

function spearmanRho(xs,ys) {
  const n=xs.length; if(n<4) return null;
  const rx=_rankData(xs),ry=_rankData(ys),d2=rx.reduce((s,r,i)=>s+(r-ry[i])**2,0),dn=n*(n**2-1);
  return dn?1-6*d2/dn:null;
}

function _strength(d,lft) {
  const ad=d!==null?Math.abs(d):0,lv=lft??0;
  return(ad>=0.8||lv>=2.0)?'clear':(ad>=0.5||lv>=1.5)?'mild':null;
}

function _evalPair(sv,fv,sd,fd,cfg) {
  const {n_min,d_min,lift_min}=cfg;
  if(sd==='binary'&&fd==='continuous'){
    const w=fv.filter((_,i)=>sv[i]===1),wo=fv.filter((_,i)=>sv[i]===0);
    if(w.length<n_min||wo.length<n_min)return null;
    const d=cohensD(w,wo);if(d===null||Math.abs(d)<d_min)return null;
    const s=_strength(d,null);if(!s)return null;
    return{effect:d,effect_type:'cohens_d',strength:s,direction_positive:d>0,n_pos:w.length,n_neg:wo.length};
  }
  if(sd==='binary'&&(fd==='binary'||fd==='category')){
    let n11=0,n10=0,n01=0,n00=0;
    for(let i=0;i<sv.length;i++){if(sv[i]===1&&fv[i]===1)n11++;else if(sv[i]===1&&fv[i]===0)n10++;else if(sv[i]===0&&fv[i]===1)n01++;else n00++;}
    if(n11<n_min||(n10+n00)<n_min)return null;
    const lft=liftValue(n11,n10,n01,n00);if(lft===null||lft<lift_min)return null;
    const s=_strength(null,lft);if(!s)return null;
    return{effect:lft,effect_type:'lift',strength:s,direction_positive:true,n_pos:n11,n_neg:n10+n00};
  }
  if(sd==='continuous'&&fd==='continuous'){
    if(sv.length<4)return null;
    const rho=spearmanRho(sv,fv);if(rho===null||Math.abs(rho)<d_min)return null;
    const s=_strength(rho,null);if(!s)return null;
    return{effect:rho,effect_type:'spearman',strength:s,direction_positive:rho>0,n_pos:sv.length,n_neg:0};
  }
  if(sd==='continuous'&&(fd==='binary'||fd==='category')){
    const g1=sv.filter((_,i)=>fv[i]===1),g0=sv.filter((_,i)=>fv[i]===0);
    if(g1.length<n_min||g0.length<n_min)return null;
    const d=cohensD(g1,g0);if(d===null||Math.abs(d)<d_min)return null;
    const s=_strength(d,null);if(!s)return null;
    return{effect:d,effect_type:'cohens_d',strength:s,direction_positive:d>0,n_pos:g1.length,n_neg:g0.length};
  }
  return null;
}

// 足切りなしの効果量（向きの確認用）。正 = 症状と要因が同じ向きに動く
function _rawEffect(sv,fv,sd,fd){
  const fBin=fd!=='continuous';
  if(sd==='binary'&&!fBin)return cohensD(fv.filter((_,i)=>sv[i]===1),fv.filter((_,i)=>sv[i]===0));
  if(sd==='binary'&&fBin){
    let n11=0,n10=0,n01=0,n00=0;
    for(let i=0;i<sv.length;i++){if(sv[i]===1&&fv[i]===1)n11++;else if(sv[i]===1)n10++;else if(fv[i]===1)n01++;else n00++;}
    const l=liftValue(n11,n10,n01,n00);return l==null?null:l-1;
  }
  if(sd==='continuous'&&!fBin)return spearmanRho(sv,fv);
  return cohensD(sv.filter((_,i)=>fv[i]===1),sv.filter((_,i)=>fv[i]===0));
}

// IMP-2: 記録期間を前半・後半に分け、どちらでも同じ向きの関連が見えるときだけ採用する
// （繁忙期など、短い期間の偶然を気づきとして出さないため）
function _isStable(sv,fv,sd,fd,dirPos){
  const h=Math.floor(sv.length/2);
  const sign=dirPos?1:-1;
  const e1=_rawEffect(sv.slice(0,h),fv.slice(0,h),sd,fd);
  const e2=_rawEffect(sv.slice(h),fv.slice(h),sd,fd);
  return e1!=null&&e2!=null&&Math.sign(e1)===sign&&Math.sign(e2)===sign;
}

function _confidence(nDays){
  return nDays>=CONFIDENCE_DAYS.high?'high':nDays>=CONFIDENCE_DAYS.medium?'medium':'low';
}

// ラグは「記録した行」ではなく「暦日」でずらす（記録しなかった日があってもずれない）
function _scanPair(daily,dates,sk,fk,sd,fd,cfg){
  let best=null;
  for(const lag of[0,1,2]){
    const sv=[],fv=[],used=[];
    for(const date of dates){
      const s=daily[date][sk];if(s==null)continue;
      const f=daily[lag?addDays(date,-lag):date]?.[fk];if(f==null)continue;
      sv.push(s);fv.push(f);used.push(date);
    }
    const r=_evalPair(sv,fv,sd,fd,cfg);
    if(!r||!_isStable(sv,fv,sd,fd,r.direction_positive))continue;
    if(!best||Math.abs(r.effect)>Math.abs(best.effect))
      best={...r,lag,n_days:sv.length,confidence:_confidence(sv.length),period_start:used[0],period_end:used[used.length-1]};
  }
  return best;
}

function _buildDailyTable(entries){
  const daily={};
  const row=d=>(daily[d]??={});
  for(const e of entries)row(e.date)[`m_${e.metric_id}`]=e.value;
  const weather={};
  for(const a of db._load(KEYS.autoFactors,[])){weather[a.date]=a;row(a.date);}
  for(const [d,r] of Object.entries(daily)){
    for(const af of AUTO_FACTORS){const v=af.value(weather[d]||{},d);if(v!=null)r[af.key]=v;}
  }
  return daily;
}

// IMP-4: 強さ・信頼度で優先し、長く表示し続けた気づきは後回しにする
function _priority(r,showCount){
  let p=(r.strength==='clear'?2:1)+({low:0,medium:0.3,high:0.6}[r.confidence]||0);
  if(showCount>=SHOWN_DAYS_FADE)p-=1.5; // 長く出した「はっきり」より、新しい「ややあり」を先に見せる
  return p;
}

function runFullScan(){
  const settings=db.getSettings();
  if(settings.paused)return 0;
  const cfg=THRESHOLDS[settings.sensitivity]||THRESHOLDS.conservative;
  const entries=db.getEntries();
  if(new Set(entries.map(e=>e.date)).size<cfg.min_days)return 0;
  const metrics=db.getActiveMetrics();
  const symptoms=metrics.filter(m=>m.role==='symptom'),factors=metrics.filter(m=>m.role==='factor');
  if(!symptoms.length)return 0;

  const daily=_buildDailyTable(entries);
  const dates=Object.keys(daily).sort();
  const candidates=[
    ...factors.map(f=>({ref:String(f.id),key:`m_${f.id}`,name:f.name,dtype:f.dtype})),
    ...AUTO_FACTORS.map(a=>({ref:a.key,key:a.key,name:a.name,dtype:a.dtype})),
  ];

  const results=[];
  for(const sym of symptoms){
    for(const fac of candidates){
      const r=_scanPair(daily,dates,`m_${sym.id}`,fac.key,sym.dtype,fac.dtype,cfg);
      if(r)results.push({symptom_id:sym.id,symptom_name:sym.name,sym_dtype:sym.dtype,
        factor_ref:fac.ref,factor_name:fac.name,factor_dtype:fac.dtype,...r});
    }
  }

  const all=db._getAllInsights();
  const now=Date.now();
  const pairKey=i=>`${i.symptom_id}|${i.factor_ref}`;
  // 閉じてから一定期間内の気づきは、同じ組み合わせを再提示しない
  const dismissed=all.filter(i=>i.dismissed&&now-new Date(i.dismissed_at||i.detected_at).getTime()<DISMISS_SUPPRESS_DAYS*864e5);
  const suppressed=new Set(dismissed.map(pairKey));
  const prevActive=new Map(all.filter(i=>!i.dismissed).map(i=>[pairKey(i),i]));

  const shown=r=>prevActive.get(pairKey(r))?.show_count||0;
  const top=results.filter(r=>!suppressed.has(pairKey(r)))
    .map(r=>({...r,priority:_priority(r,shown(r))}))
    .sort((a,b)=>b.priority-a.priority||Math.abs(b.effect)-Math.abs(a.effect)).slice(0,2);

  const newInsights=[...dismissed];
  for(const r of top){
    // 同じ組み合わせが続けて見つかった場合は id を引き継ぐ（実験との紐づけを保つ）
    const prev=prevActive.get(pairKey(r));
    newInsights.push({id:prev?.id??now+Math.random(),symptom_id:r.symptom_id,factor_ref:r.factor_ref,
      lag:r.lag,effect:r.effect,direction_positive:r.direction_positive,strength:r.strength,
      confidence:r.confidence,period_start:r.period_start,period_end:r.period_end,
      text:buildText(r),explanation:buildExplanation(r),algorithm_version:ALGORITHM_VERSION,
      show_count:prev?.show_count||0,last_shown_at:prev?.last_shown_at??null,
      dismissed:0,detected_at:prev?.detected_at??new Date(now).toISOString(),
      updated_at:new Date(now).toISOString()});
  }
  // 入れ替わりで提示されなくなった気づきは履歴へ
  const kept=new Set(top.map(pairKey));
  // （v0.2以前の気づきは表示記録を持たないので、表示済みとみなす）
  db.archiveInsights([...prevActive.values()].filter(i=>!kept.has(pairKey(i))&&(i.last_shown_at||i.show_count===undefined)));
  db.saveInsights(newInsights);
  db.updateSettings({last_scan:todayStr()});
  return top.length;
}

// ── 言語化 (verbalize.py 移植) ───────────────────────────────────────────────

// 1行目が本文、2行目が免責（SAFE-3）
function buildText(r){
  const {symptom_name:sName,factor_name:fName,factor_ref:fRef,lag,direction_positive:dirPos,strength,factor_dtype:fDtype,sym_dtype:sDtype}=r;
  const ss=strength==='clear'?'はっきり':'ややあり';
  const head=sDtype==='continuous'?`${sName}が強めの日は`:`${sName}が出た日は`;
  const af=AUTO_FACTORS.find(a=>a.key===fRef);
  let body;
  if(af?.label){
    const ls=['','前日が','一昨日が'][lag]??'';
    body=`${head}、${ls}${af.label}${dirPos?'である':'でない'}ことが多めの傾向があります（${ss}）。`;
  }else if(fDtype==='binary'||fDtype==='category'){
    const ls=['','前日に','一昨日に'][lag]??'';
    body=`${head}、${ls}${fName}が${dirPos?'あった':'なかった'}ことが多めの傾向があります（${ss}）。`;
  }else{
    const ls=['','前日の','一昨日の'][lag]??'';
    const dw=dirPos?(af?.up??'多め'):(af?.down??'少なめ');
    body=`${head}、${ls}${fName}が普段より${dw}の傾向があります（${ss}）。`;
  }
  return body+'\n'+DISCLAIMER;
}

// IMP-9: 気づきの根拠を、統計用語を使わずに説明する
function buildExplanation(r){
  const {symptom_name:sName,factor_name:fName,factor_ref:fRef,lag,factor_dtype:fDtype,sym_dtype:sDtype}=r;
  const af=AUTO_FACTORS.find(a=>a.key===fRef);
  const day=['同じ日','前日','一昨日'][lag]??'同じ日';
  const fBin=fDtype!=='continuous';
  let how;
  if(sDtype==='binary'&&!fBin)
    how=`「${sName}」が出た日と出なかった日で、${day}の「${fName}」の記録を比べて見つかりました。`;
  else if(sDtype==='binary')
    how=`「${sName}」が出た日と出なかった日で、${day}が「${af?.label??fName+'があった日'}」だったかどうかを比べて見つかりました。`;
  else if(!fBin)
    how=`「${sName}」と${day}の「${fName}」を日ごとに並べて、一緒に増えたり減ったりするかを見て見つかりました。`;
  else
    how=`${day}が「${af?.label??fName+'があった日'}」だった日とそうでない日で、「${sName}」の記録を比べて見つかりました。`;
  const fmt=d=>d?d.replace(/-/g,'/'):'';
  return [
    how,
    r.period_start?`${fmt(r.period_start)}〜${fmt(r.period_end)}の記録をもとにしています。`:'',
    '記録期間の前半と後半のどちらでも、同じ向きの傾向が見られました。',
  ].filter(Boolean).join('\n');
}

// SAFE-4/FR-6.2: 強い除去・制限ではなく、小さく穏当な提案にとどめる
function buildExperimentProposal(fName,dirPos){
  return dirPos?`3日間だけ、${fName}を意識して少し控えめにしてみましょう（無理のない範囲で）。`
               :`3日間だけ、${fName}を意識して少し増やしてみましょう（無理のない範囲で）。`;
}

function buildExperimentConclusion(before,after){
  const d=after-before;
  return Math.abs(d)<0.05?'実験の前後で、はっきりした変化は見られませんでした。'
    :d<0?'実験後、症状の頻度がやや下がる傾向が見られました。引き続き様子を見てみましょう。'
        :'実験後、症状の頻度に変化が見られました。別の要因も関係しているかもしれません。';
}

// ── 安全チェック ──────────────────────────────────────────────────────────────

// SAFE-7: 直近2週間の最新7件の記録がすべて重い（あり / 8以上）なら相談を促す
function checkSevereSymptoms(m){
  const since=addDays(todayStr(),-13);
  const rows=db.getEntries().filter(e=>e.metric_id==m.id&&e.date>=since)
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,7);
  const severe=v=>m.dtype==='continuous'?v>=8:v===1;
  return rows.length>=7&&rows.every(r=>severe(r.value));
}

const AUTO_FACTOR_NAMES = {
  // 旧バージョンの気づきの表示用
  auto_weekday:'曜日', auto_precipitation:'降水量',
  ...Object.fromEntries(AUTO_FACTORS.map(a => [a.key, a.name])),
};

function getFactorName(factorRef){
  if(AUTO_FACTOR_NAMES[factorRef]) return AUTO_FACTOR_NAMES[factorRef];
  const m=db.getMetrics().find(m=>String(m.id)===String(factorRef));
  return m?m.name:factorRef;
}

// ── アプリ状態 ──────────────────────────────────────────────────────────────

const state = {
  screen: 'loading',
  settings: {},
  todayData: null,
  metrics: [],
  formValues: {},
  insights: [],
  experiments: [],
  newMetric: { name:'', role:'symptom', dtype:'binary' },
  citySearchResults: [],
  cityQuery: '',
  cityFocus: false,
  recordDate: null,
  fromSettings: false,
};

// ── レンダリング ────────────────────────────────────────────────────────────

function render() {
  const app = document.getElementById('app');
  switch (state.screen) {
    case 'loading':           app.innerHTML = `<div class="loading">読み込み中...</div>`; break;
    case 'onboarding-safety': app.innerHTML = renderOnboardingSafety(); break;
    case 'onboarding-metrics':app.innerHTML = renderOnboardingMetrics(); break;
    case 'record':            app.innerHTML = renderRecord(); break;
    case 'insights':          app.innerHTML = renderInsights(); break;
    case 'insight-history':   app.innerHTML = renderInsightHistory(); break;
    case 'experiments':       app.innerHTML = renderExperiments(); break;
    case 'settings':          app.innerHTML = renderSettings(); break;
  }
  attachListeners();
  // マイログに埋め込まれているとき: 今の画面を知らせる（上部の切り替えボタンの表示を合わせる）
  try { window.parent?.onEmbeddedScreen?.('health', state.screen); } catch {}
}

function renderOnboardingSafety() {
  const text = state.settings.onboarding_text || '';
  return `
    <div class="screen">
      <div class="onboard-header">
        <div class="onboard-icon">🌿</div>
        <div class="onboard-title">体調の隠れ相関発見ノート</div>
      </div>
      <div class="card mt-12">
        <div class="onboard-body">${escHtml(text)}</div>
      </div>
      <div class="notice">
        このツールは医療の代替にはなりません。<br>
        気になる症状があれば、専門家にご相談ください。
      </div>
      <div class="mt-12">
        <button class="btn btn-primary btn-full" data-action="onboard-next">
          理解しました。記録を始める
        </button>
      </div>
    </div>
  `;
}

function renderOnboardingMetrics() {
  const metrics = state.metrics;
  const symptoms = metrics.filter(m => m.role === 'symptom');
  const factors  = metrics.filter(m => m.role === 'factor');
  const maxM = state.settings.max_metrics || 6;
  const count = metrics.length;

  return `
    <div class="screen">
      <div class="screen-title">記録する項目を設定</div>
      <p class="text-muted" style="margin-bottom:12px;line-height:1.6">
        症状（追いたい体の不調）と要因（関係しそうな生活習慣）を登録します。<br>
        最初は 3〜4 個を推奨します（上限 ${maxM} 個）。
      </p>

      ${symptoms.length ? `
        <div class="screen-title" style="font-size:0.85rem;margin-bottom:6px">症状</div>
        ${symptoms.map(m => renderMetricChip(m)).join('')}
      ` : ''}
      ${factors.length ? `
        <div class="screen-title" style="font-size:0.85rem;margin-bottom:6px;margin-top:12px">要因</div>
        ${factors.map(m => renderMetricChip(m)).join('')}
      ` : ''}

      ${count < maxM ? `
        <div class="card mt-12">
          <div class="screen-title" style="font-size:0.9rem;margin-bottom:10px">項目を追加</div>
          <div class="form-group">
            <label class="form-label">名前</label>
            <input class="form-input" id="new-metric-name" type="text" placeholder="例: 頭痛、睡眠時間" value="${escHtml(state.newMetric.name)}">
          </div>
          <div class="form-group">
            <label class="form-label">種類</label>
            <div class="chip-group">
              <button class="chip ${state.newMetric.role === 'symptom' ? 'selected' : ''}" data-action="set-role" data-val="symptom">症状</button>
              <button class="chip ${state.newMetric.role === 'factor'  ? 'selected' : ''}" data-action="set-role" data-val="factor">要因</button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">入力形式</label>
            <div class="chip-group" style="flex-wrap:wrap">
              <button class="chip ${state.newMetric.dtype === 'binary'     ? 'selected' : ''}" data-action="set-dtype" data-val="binary">あり/なし</button>
              <button class="chip ${state.newMetric.dtype === 'continuous' ? 'selected' : ''}" data-action="set-dtype" data-val="continuous">数値(0-10)</button>
            </div>
          </div>
          <button class="btn btn-secondary btn-full btn-sm" data-action="add-metric">追加する</button>
        </div>
      ` : `<div class="notice mt-12">項目数の上限（${maxM}件）に達しています。</div>`}

      <div class="mt-12">
        ${symptoms.length && factors.length ? `
          <button class="btn btn-primary btn-full" data-action="onboard-complete">
            ${state.fromSettings ? '完了' : '記録を開始する'}
          </button>
        ` : `
          <p class="text-muted" style="text-align:center">症状と要因を1つずつ以上追加してください</p>
          ${state.fromSettings ? `<button class="btn btn-secondary btn-full mt-8" data-action="onboard-complete">設定に戻る</button>` : ''}
        `}
      </div>
    </div>
  `;
}

function renderMetricChip(m) {
  const roleLabel = m.role === 'symptom' ? '症状' : '要因';
  const dtypeLabel = { binary:'あり/なし', continuous:'数値', category:'タグ' }[m.dtype] || m.dtype;
  return `
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;margin-bottom:6px">
      <div>
        <span style="font-weight:600">${escHtml(m.name)}</span>
        <span class="metric-role-badge">${roleLabel} · ${dtypeLabel}</span>
      </div>
      <button class="btn btn-sm" style="padding:6px 10px;border:1px solid var(--border);background:var(--bg);color:var(--text-muted);border-radius:6px"
              data-action="archive-metric" data-id="${m.id}">削除</button>
    </div>
  `;
}

function renderRecord() {
  const d = state.todayData;
  if (!d) return `<div class="screen"><div class="loading">読み込み中...</div></div>` + renderNav('record');

  if (d.paused) {
    return `
      <div class="screen">
        <div class="screen-title">記録</div>
        <div class="empty-state">
          <div class="empty-icon">⏸</div>
          <div class="empty-text">記録は一時停止中です。<br>設定から再開できます。</div>
        </div>
      </div>
      ${renderNav('record')}
    `;
  }

  const metrics = d.metrics || [];
  const existing = d.existing_values || {};
  for (const m of metrics) {
    if (!(m.id in state.formValues)) state.formValues[m.id] = existing[m.id] ?? null;
  }
  const symptoms = metrics.filter(m => m.role === 'symptom');
  const factors  = metrics.filter(m => m.role === 'factor');

  if (!metrics.length) {
    return `
      <div class="screen">
        <div class="screen-title">今日の記録</div>
        <div class="empty-state">
          <div class="empty-icon">📝</div>
          <div class="empty-text">記録項目がありません。<br>設定から項目を追加してください。</div>
        </div>
      </div>
      ${renderNav('record')}
    `;
  }

  const saved = Object.keys(existing).length > 0;
  const isToday = d.date === todayStr();
  const navBtn = 'style="padding:6px 12px;border:1px solid var(--border);background:var(--card);border-radius:8px;color:var(--text)"';
  return `
    <div class="screen">
      <div class="screen-title" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span>${isToday ? '今日の記録' : '過去の記録'}</span>
        <span style="display:flex;align-items:center;gap:6px;font-size:0.85rem;font-weight:400">
          <button class="btn btn-sm" ${navBtn} data-action="record-prev" aria-label="前の日">‹</button>
          <span>${d.date.slice(5).replace('-','/')}（${'月火水木金土日'[weekdayOf(d.date)]}）</span>
          ${isToday ? '<span style="display:inline-block;width:34px"></span>'
                    : `<button class="btn btn-sm" ${navBtn} data-action="record-next" aria-label="次の日">›</button>`}
        </span>
      </div>
      ${!isToday ? `<p class="text-muted" style="font-size:0.8rem;margin:-4px 0 10px">記録し忘れた日をあとから入力・修正できます。<a href="#" data-action="record-today">今日に戻る</a></p>` : ''}
      ${renderRecentStatus(d)}
      ${d.severe_warning ? `<div class="notice" style="margin-bottom:12px">${escHtml(d.severe_warning)}</div>` : ''}
      ${d.experiment && isToday ? `
        <div class="notice" style="margin-bottom:12px;font-size:0.85rem;line-height:1.6">
          🧪 試し中：${escHtml(d.experiment.intervention)}<br>
          <span style="opacity:.8">${experimentDayLabel(d.experiment)}。できなかった日があっても大丈夫です。</span>
        </div>` : ''}
      <div class="card">
        ${symptoms.length ? `
          <div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-bottom:8px;text-transform:uppercase;letter-spacing:.05em">症状</div>
          ${symptoms.map(m => renderMetricInput(m)).join('')}
        ` : ''}
        ${factors.length ? `
          <div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-top:${symptoms.length?'16px':'0'};margin-bottom:8px;text-transform:uppercase;letter-spacing:.05em">要因</div>
          ${factors.map(m => renderMetricInput(m)).join('')}
        ` : ''}
      </div>
      <button class="btn btn-primary btn-full" data-action="save-record" style="margin-top:4px">
        ${saved ? '更新する' : '保存する'}
      </button>
      ${saved ? `<p class="text-muted mt-8" style="text-align:center;font-size:0.8rem">${isToday ? '今日' : 'この日'}は記録済みです</p>` : ''}
      <p class="text-muted mt-8" style="text-align:center;font-size:0.75rem">選んだボタンをもう一度押すと未入力に戻せます</p>
    </div>
    ${renderNav('record')}
  `;
}

// IMP-5: 最近の記録状況を点だけで示す（SAFE-2: 連続日数・達成演出は出さない）
function renderRecentStatus(d) {
  const dots = (d.recent || []).map(r => `
    <button data-action="record-goto" data-date="${r.date}" aria-label="${r.date}${r.recorded ? ' 記録あり' : ' 記録なし'}"
      style="border:none;background:none;padding:4px 3px;font-size:1rem;line-height:1;cursor:pointer;
             color:${r.recorded ? 'var(--primary)' : 'var(--border)'};
             ${r.date === d.date ? 'outline:1px solid var(--text-muted);border-radius:4px;' : ''}">${r.recorded ? '●' : '○'}</button>
  `).join('');
  return `
    <div style="margin:-4px 0 12px">
      <div class="text-muted" style="font-size:0.72rem;margin-bottom:2px">最近の記録状況（点を押すとその日を入力できます）</div>
      <div style="display:flex;flex-wrap:wrap;gap:2px">${dots}</div>
    </div>
  `;
}

function experimentDayLabel(exp) {
  const n = daysBetween(exp.start_date, todayStr());
  return n <= 0 ? '明日から3日間です' : `${Math.min(n, 3)}日目です`;
}

function renderMetricInput(m) {
  const val = state.formValues[m.id];
  if (m.dtype === 'binary') {
    return `
      <div class="metric-row">
        <div class="metric-label">${escHtml(m.name)}</div>
        <div class="binary-btns">
          <button class="binary-btn ${val === 1 ? 'selected-yes' : ''}" data-action="set-binary" data-id="${m.id}" data-val="1">あり</button>
          <button class="binary-btn ${val === 0 ? 'selected-no'  : ''}" data-action="set-binary" data-id="${m.id}" data-val="0">なし</button>
        </div>
      </div>
    `;
  }
  if (m.dtype === 'continuous') {
    // 未入力のときは薄く表示し「—」にする（つまみの初期位置 5 が記録されたと誤解しないように）
    const unset = val === null || val === undefined;
    const v = unset ? 5 : val;
    return `
      <div class="metric-row">
        <div class="metric-label">${escHtml(m.name)}${unset ? '' : ` <button class="btn btn-sm" style="padding:0 6px;border:none;background:none;color:var(--text-muted);font-size:0.75rem" data-action="clear-continuous" data-id="${m.id}">クリア</button>`}</div>
        <div class="slider-wrap">
          <span style="color:var(--text-muted);font-size:0.8rem">0</span>
          <input type="range" min="0" max="10" step="0.5" value="${v}" style="opacity:${unset ? 0.4 : 1}"
                 data-id="${m.id}">
          <span class="slider-val" id="sv-${m.id}">${unset ? '—' : v}</span>
          <span style="color:var(--text-muted);font-size:0.8rem">10</span>
        </div>
      </div>
    `;
  }
  return '';
}

function renderInsights() {
  const insights = state.insights;
  const noData = !state.todayData || (state.todayData.metrics || []).length === 0;

  const settings = state.settings;
  const minDays = (THRESHOLDS[settings.sensitivity] || THRESHOLDS.conservative).min_days;
  const recordedDays = new Set(db.getEntries().map(e => e.date)).size;
  let content;
  if (noData) {
    content = `<div class="empty-state"><div class="empty-icon">🔍</div><div class="empty-text">記録項目を設定すると、<br>ここに気づきが届きます。</div></div>`;
  } else if (!insights.length && settings.paused) {
    content = `<div class="empty-state"><div class="empty-icon">⏸</div><div class="empty-text">一時停止中のため、分析はお休みしています。</div></div>`;
  } else if (!insights.length && recordedDays < minDays) {
    content = `<div class="empty-state"><div class="empty-icon">🌱</div><div class="empty-text">記録が${minDays}日分ほど集まると、関連を探し始めます。<br><br>毎日でなくても大丈夫です。記録できた日の分だけ使います。</div></div>`;
  } else if (!insights.length) {
    // IMP-8: 「見つからない＝失敗」ではないことを伝える
    content = `<div class="empty-state"><div class="empty-icon">🌿</div><div class="empty-text">今のところ、特定の要因だけで説明できる強い傾向は見つかっていません。<br><br>体調は、いくつもの要因が重なって変化することもあります。<br>気づきがないことも、ひとつの正常な結果です。</div></div>`;
  } else {
    content = insights.map(ins => `
      <div class="card insight-card">
        <span class="strength-badge strength-${ins.strength}">
          ${ins.strength === 'clear' ? 'はっきり' : 'ややあり'}
        </span>
        <div class="insight-text">${escHtml(ins.text)}</div>
        ${ins.confidence ? `<div class="text-muted" style="font-size:0.8rem;line-height:1.6;margin-top:6px">（${escHtml(CONFIDENCE_NOTE[ins.confidence])}）</div>` : ''}
        <div class="insight-disclaimer">${escHtml(ins.disclaimer)}</div>
        ${ins.explanation ? `
          <details style="margin-top:8px;font-size:0.82rem;line-height:1.7">
            <summary style="cursor:pointer;color:var(--text-muted)">この気づきについて</summary>
            <div style="margin-top:6px;color:var(--text)">${escHtml(ins.explanation)}</div>
          </details>` : ''}
        <div class="insight-actions">
          ${ins.can_experiment ? `<button class="btn btn-secondary btn-sm" data-action="start-experiment" data-id="${ins.id}">試してみる</button>` : ''}
          <button class="btn btn-sm" style="border:1px solid var(--border);background:var(--bg);color:var(--text-muted)" data-action="dismiss-insight" data-id="${ins.id}">閉じる</button>
        </div>
      </div>
    `).join('');
  }

  const hasHistory = db.getHistory().length > 0;
  return `
    <div class="screen">
      <div class="screen-title">気づき</div>
      ${content}
      ${hasHistory ? `<button class="btn btn-secondary btn-full btn-sm mt-12" data-action="nav" data-screen="insight-history">過去の気づきを見る</button>` : ''}
    </div>
    ${renderNav('insights')}
  `;
}

// IMP-3: 過去の気づき（正解扱いはせず、SAFE-3 の免責を必ず付ける）
function renderInsightHistory() {
  const hist = db.getHistory();
  const fmt = d => d.replace(/-/g, '/');
  const content = hist.length ? hist.map(h => `
    <div class="card" style="margin-bottom:10px">
      <div class="text-muted" style="font-size:0.75rem;margin-bottom:4px">
        ${h.first_seen === h.last_seen ? fmt(h.first_seen) : `${fmt(h.first_seen)}〜${fmt(h.last_seen)}`}
      </div>
      <div style="line-height:1.7">${escHtml(h.text)}</div>
      <div class="insight-disclaimer">${escHtml(DISCLAIMER)}</div>
    </div>
  `).join('') : `<div class="empty-state"><div class="empty-text">過去の気づきはまだありません。</div></div>`;
  return `
    <div class="screen">
      <div class="screen-title">過去の気づき</div>
      <p class="text-muted" style="font-size:0.82rem;line-height:1.7;margin-bottom:12px">
        以前に見られた傾向です。当時の記録から見えたもので、正しかったというわけではありません。
      </p>
      ${content}
      <button class="btn btn-secondary btn-full btn-sm mt-12" data-action="nav" data-screen="insights">気づきに戻る</button>
    </div>
    ${renderNav('insights')}
  `;
}

function renderExperiments() {
  const exps = state.experiments;
  let content;
  if (!exps.length) {
    content = `<div class="empty-state"><div class="empty-icon">🧪</div><div class="empty-text">気づきカードから「試してみる」を選ぶと、<br>ここに実験が表示されます。</div></div>`;
  } else {
    content = exps.map(exp => {
      const done = !!exp.end_date;
      return `
        <div class="card experiment-card">
          <div class="exp-row"><div class="exp-label">介入内容</div><div class="exp-value">${escHtml(exp.intervention)}</div></div>
          <div class="exp-row"><div class="exp-label">開始日</div><div class="exp-value">${exp.start_date}</div></div>
          <div class="exp-row"><div class="exp-label">期間中の記録</div><div class="exp-value">${exp.completed_days ?? 0}日分</div></div>
          ${done ? `
            <div class="exp-row"><div class="exp-label">終了日</div><div class="exp-value">${exp.end_date}</div></div>
            <div class="exp-conclusion">${escHtml(exp.conclusion||'')}</div>
          ` : `<div class="notice">実験中です（${experimentDayLabel(exp)}）。3日分の期間が終わると結果が表示されます。</div>`}
        </div>
      `;
    }).join('');
  }
  return `<div class="screen"><div class="screen-title">検証実験</div>${content}</div>${renderNav('experiments')}`;
}

function renderSettings() {
  const s = state.settings;
  const paused = !!s.paused;
  const sensitivity = s.sensitivity || 'conservative';

  return `
    <div class="screen">
      <div class="screen-title">設定</div>
      <div class="card">
        <div class="toggle-row">
          <div>
            <div class="toggle-label">記録を一時停止</div>
            <div class="toggle-desc">気づきの分析も停止します</div>
          </div>
          <label class="toggle">
            <input type="checkbox" ${paused ? 'checked' : ''} data-action="toggle-pause">
            <span class="toggle-slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div>
            <div class="toggle-label">分析感度</div>
            <div class="toggle-desc">「控えめ」は誤発見を減らします（推奨）</div>
          </div>
          <div class="chip-group">
            <button class="chip btn-sm ${sensitivity==='conservative'?'selected':''}" data-action="set-sensitivity" data-val="conservative">控えめ</button>
            <button class="chip btn-sm ${sensitivity==='standard'?'selected':''}" data-action="set-sensitivity" data-val="standard">標準</button>
          </div>
        </div>
      </div>

      <div class="card mt-12">
        <div class="screen-title" style="font-size:0.9rem;margin-bottom:10px">記録項目を管理</div>
        ${(state.todayData?.metrics || []).map(m => renderMetricChip(m)).join('') || '<p class="text-muted">項目がありません</p>'}
        ${(s.active_metric_count||0)<(s.max_metrics||6) ? `
          <button class="btn btn-secondary btn-full btn-sm" style="margin-top:10px" data-action="add-metric-flow">項目を追加する</button>
        ` : ''}
      </div>

      <div class="card mt-12">
        <div class="screen-title" style="font-size:0.9rem;margin-bottom:10px">気象データ（自動要因）</div>
        <p class="text-muted" style="font-size:0.82rem;line-height:1.6;margin-bottom:10px">
          地点を設定すると、気圧・気温・湿度・雨・日照時間を自動取得して相関分析に加えます。
        </p>
        <div class="form-group">
          <label class="form-label">都道府県</label>
          <select class="form-select" data-action="set-location">
            <option value="">-- 設定しない --</option>
            ${PREFECTURES.map(p=>`<option value="${p.name}" ${s.location?.pref===p.name?'selected':''}>${p.name}</option>`).join('')}
          </select>
        </div>
        ${s.location?.pref ? `
          <div class="form-group">
            <label class="form-label">市区町村（任意・より正確な気象データ）</label>
            <input class="form-input" id="city-search" type="text" autocomplete="off"
              placeholder="例: 新宿区、横浜市" value="${escHtml(state.cityQuery || s.location.city||'')}">
            ${state.citySearchResults.length ? `
              <div style="border:1px solid var(--border);border-radius:8px;margin-top:4px;overflow:hidden;background:var(--card)">
                ${state.citySearchResults.map(c=>`
                  <button style="display:block;width:100%;text-align:left;padding:10px 14px;border:none;border-bottom:1px solid var(--border);background:none;font-size:0.95rem;cursor:pointer"
                          data-action="select-city" data-name="${escHtml(c.name)}" data-lat="${c.lat}" data-lon="${c.lon}">
                    ${escHtml(c.name)}
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}
        ${s.location ? `<p class="text-muted" style="font-size:0.8rem;margin-top:4px">
          現在の地点: ${escHtml(s.location.city ? s.location.city+'（'+s.location.pref+')' : s.location.pref)}
          　気象データ取得済み: ${db.getDatesWithWeather()}日分
        </p>` : ''}
      </div>

      <div class="card mt-12">
        <div class="screen-title" style="font-size:0.9rem;margin-bottom:10px">アプリ</div>
        <button class="btn btn-secondary btn-full btn-sm" data-action="update-app">アップデートを確認・適用</button>
        <p class="text-muted mt-4" style="font-size:0.78rem">キャッシュをクリアして最新版を取得します。データは消えません。</p>
      </div>

      <div class="card mt-12">
        <div class="screen-title" style="font-size:0.9rem;margin-bottom:10px">データ</div>
        <button class="btn btn-secondary btn-full btn-sm" data-action="export-data">データをエクスポート（JSON）</button>
        <div class="mt-8">
          <button class="btn btn-secondary btn-full btn-sm" data-action="import-data">データをインポート（JSON）</button>
        </div>
        <p class="text-muted mt-4" style="font-size:0.78rem;line-height:1.6">機種変更やブラウザのデータ消去に備えて、ときどきエクスポートしておくと安心です。</p>
        <div class="mt-8">
          <button class="btn btn-full btn-sm" style="border:1px solid var(--danger);color:var(--danger);background:var(--danger-light)" data-action="delete-all">全データを削除する</button>
        </div>
        <p class="text-muted mt-8" style="font-size:0.78rem;line-height:1.6">
          削除すると元に戻せません。記録が負担なら、削除より一時停止をおすすめします。
        </p>
      </div>

      <div class="card mt-12">
        <div style="font-size:0.8rem;color:var(--text-muted);line-height:1.7">
          本ツールは医療機器でも診断ツールでもありません。<br>
          気になる症状は医療機関にご相談ください。<br><br>
          体調の隠れ相関発見ノート v0.3
        </div>
      </div>
    </div>
    ${renderNav('settings')}
  `;
}

function renderNav(active) {
  const tabs = [
    { id:'record',      icon:'📝', label:'記録' },
    { id:'insights',    icon:'💡', label:'気づき' },
    { id:'experiments', icon:'🧪', label:'実験' },
    { id:'settings',    icon:'⚙️', label:'設定' },
  ];
  return `
    <nav class="bottom-nav">
      ${tabs.map(t=>`
        <button class="nav-btn ${active===t.id?'active':''}" data-action="nav" data-screen="${t.id}">
          <span class="nav-icon">${t.icon}</span><span>${t.label}</span>
        </button>
      `).join('')}
    </nav>
  `;
}

// ── データロード ──────────────────────────────────────────────────────────────

function loadRecord(date = state.recordDate || todayStr()) {
  const today = todayStr();
  if (date > today) date = today;
  state.recordDate = date;
  const metrics = db.getActiveMetrics();
  const existing = db.getExistingFor(date);
  const settings = db.getSettings();
  const severeWarnings = date !== today ? [] : metrics
    .filter(m => m.role==='symptom' && checkSevereSymptoms(m))
    .map(m => m.name);
  const recordedDates = new Set(db.getEntries().map(e => e.date));
  const recent = [];
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    recent.push({ date:day, recorded:recordedDates.has(day) });
  }
  state.todayData = {
    date, paused:!!settings.paused, metrics, recent,
    experiment: db.getActiveExperiment(),
    existing_values:existing,
    severe_warning: severeWarnings.length ? SEVERE_SYMPTOM_MESSAGE : null,
  };
  state.metrics = metrics;
  state.formValues = {};
  for (const m of metrics) state.formValues[m.id] = existing[m.id] ?? null;
}

function loadInsights() { state.insights = db.getInsightsForUI(); }
function loadExperiments() { state.experiments = db.getExperimentsForUI(); }
function reloadSettings() { state.settings = db.getSettings(); }

// ── イベント処理 ──────────────────────────────────────────────────────────────

function attachListeners() {
  document.querySelectorAll('[data-action]').forEach(el => {
    const evt = el.tagName === 'SELECT' ? 'change' : 'click';
    el.addEventListener(evt, handleAction);
  });
  document.querySelectorAll('input[type=range]').forEach(el => {
    el.addEventListener('input', handleSlider);
    // つまみを動かさずにタップしただけでも値を確定させる
    el.addEventListener('change', e => { handleSlider(e); render(); });
    el.addEventListener('click', e => { if (state.formValues[e.target.dataset.id] == null) { handleSlider(e); render(); } });
  });
  document.querySelectorAll('#new-metric-name').forEach(el => el.addEventListener('input', e => { state.newMetric.name = e.target.value; }));
  const cityInput = document.getElementById('city-search');
  if (cityInput) {
    cityInput.addEventListener('input', debounce(handleCitySearch, 400));
    // 検索結果で再描画したときだけフォーカスを戻す（他の操作でキーボードが出ないように）
    if (state.cityFocus) {
      state.cityFocus = false;
      cityInput.focus();
      cityInput.setSelectionRange(cityInput.value.length, cityInput.value.length);
    }
  }
}

async function handleAction(e) {
  const el = e.currentTarget;
  const action = el.dataset.action;

  switch (action) {
    case 'nav':
      navigateTo(el.dataset.screen);
      break;

    case 'onboard-next':
      state.screen = 'onboarding-metrics';
      render();
      break;

    case 'onboard-complete':
      db.updateSettings({ onboarded:1 });
      reloadSettings();
      runFullScan();
      loadRecord();
      loadInsights();
      state.screen = state.fromSettings ? 'settings' : 'record';
      state.fromSettings = false;
      render();
      break;

    case 'record-prev':
      loadRecord(addDays(state.recordDate, -1));
      render();
      break;

    case 'record-next':
      loadRecord(addDays(state.recordDate, 1));
      render();
      break;

    case 'record-today':
      e.preventDefault();
      loadRecord(todayStr());
      render();
      break;

    case 'record-goto':
      loadRecord(el.dataset.date);
      render();
      break;

    case 'set-role':
      state.newMetric.role = el.dataset.val;
      render();
      break;

    case 'set-dtype':
      state.newMetric.dtype = el.dataset.val;
      render();
      break;

    case 'add-metric': {
      const nameInput = document.getElementById('new-metric-name');
      const name = (nameInput ? nameInput.value : state.newMetric.name).trim();
      if (!name) { alert('名前を入力してください'); return; }
      const m = db.addMetric(name, state.newMetric.role, state.newMetric.dtype);
      if (!m) { alert(`記録項目が${MAX_METRICS}件に達しています。`); return; }
      state.metrics.push(m);
      state.newMetric.name = '';
      render();
      break;
    }

    case 'add-metric-flow':
      state.metrics = db.getActiveMetrics();
      state.fromSettings = true;
      state.screen = 'onboarding-metrics';
      render();
      break;

    case 'archive-metric':
      if (!confirm('この項目を削除しますか？過去の記録は残ります。')) return;
      db.archiveMetric(el.dataset.id);
      state.metrics = state.metrics.filter(m => m.id != el.dataset.id);
      if (state.todayData) state.todayData.metrics = state.todayData.metrics.filter(m => m.id != el.dataset.id);
      reloadSettings();
      render();
      break;

    case 'set-binary': {
      const v = Number(el.dataset.val);
      // 同じボタンをもう一度押したら未入力に戻す
      state.formValues[el.dataset.id] = state.formValues[el.dataset.id] === v ? null : v;
      render();
      break;
    }

    case 'clear-continuous':
      state.formValues[el.dataset.id] = null;
      render();
      break;

    case 'save-record': {
      const existing = state.todayData?.existing_values || {};
      const entries = Object.entries(state.formValues)
        // 未入力でも、既に保存済みの値を消した場合は削除として反映する
        .filter(([id, v]) => v != null || existing[id] != null)
        .map(([id, value]) => ({ metric_id:Number(id), value: value ?? null }));
      if (!entries.length) { alert('何か入力してください'); return; }
      db.saveEntries(state.recordDate, entries);
      runFullScan();
      loadRecord();
      loadInsights();
      render();
      showToast('記録しました');
      backfillWeather().then(ok => { if (ok) render(); });
      break;
    }

    case 'dismiss-insight':
      db.dismissInsight(el.dataset.id);
      state.insights = state.insights.filter(i => i.id != el.dataset.id);
      render();
      break;

    case 'start-experiment': {
      const insightId = el.dataset.id;
      const rawIns = db._getAllInsights().find(i => i.id == insightId);
      if (!rawIns) return;
      const today = todayStr();
      const beforeVals = db.getEntries()
        .filter(e => e.metric_id==rawIns.symptom_id && e.date<today && e.value!==null)
        .sort((a,b) => b.date.localeCompare(a.date))
        .slice(0, 14)
        .map(e => e.value);
      const beforeRate = beforeVals.length ? beforeVals.reduce((a,b)=>a+b,0)/beforeVals.length : 0;
      if (isAutoFactor(rawIns.factor_ref)) return;
      const fName = getFactorName(rawIns.factor_ref);
      const intervention = buildExperimentProposal(fName, rawIns.direction_positive ?? rawIns.effect > 0);
      // 気づきは再走査で入れ替わるので、判定に必要な症状IDは実験側にも持たせる
      db.addExperiment({ id:Date.now(), insight_id:rawIns.id, symptom_id:rawIns.symptom_id, factor_ref:rawIns.factor_ref,
                         start_date:today, end_date:null, intervention, before_rate:beforeRate, after_rate:null, conclusion:null });
      showToast('実験を開始しました');
      state.insights = state.insights.map(i => i.id==insightId ? {...i,can_experiment:false} : i);
      loadExperiments();
      render();
      break;
    }

    case 'toggle-pause':
      db.updateSettings({ paused: state.settings.paused ? 0 : 1 });
      reloadSettings();
      runFullScan();
      loadRecord();
      loadInsights();
      render();
      break;

    case 'set-sensitivity':
      db.updateSettings({ sensitivity: el.dataset.val });
      reloadSettings();
      runFullScan();
      loadInsights();
      render();
      break;

    case 'set-location': {
      const name = el.value;
      state.cityQuery = '';
      state.citySearchResults = [];
      db.clearWeather();
      if (!name) {
        db.updateSettings({ location: null });
        runFullScan();
        loadInsights();
      } else {
        const pref = PREFECTURES.find(p => p.name === name);
        if (pref) {
          db.updateSettings({ location: { pref: pref.name, city: null, lat: pref.lat, lon: pref.lon } });
          refetchWeatherWithToast();
        }
      }
      reloadSettings();
      render();
      break;
    }

    case 'select-city': {
      const loc = state.settings.location;
      if (!loc) break;
      const cityName = el.dataset.name;
      const lat = parseFloat(el.dataset.lat);
      const lon = parseFloat(el.dataset.lon);
      db.updateSettings({ location: { pref: loc.pref, city: cityName, lat, lon } });
      db.clearWeather();
      state.citySearchResults = [];
      state.cityQuery = '';
      refetchWeatherWithToast();
      reloadSettings();
      render();
      break;
    }

    case 'update-app': {
      showToast('アップデートを確認中...');
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) await reg.update();
        }
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
        showToast('最新版を取得します...');
        setTimeout(() => location.reload(true), 800);
      } catch {
        showToast('再読み込みします...');
        setTimeout(() => location.reload(true), 800);
      }
      break;
    }

    case 'export-data': {
      const blob = new Blob([JSON.stringify(db.exportAll(), null, 2)], { type:'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href=url; a.download=`health_export_${todayStr()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;
    }

    case 'import-data': {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        let data;
        try { data = JSON.parse(await file.text()); }
        catch { alert('ファイルを読み込めませんでした。JSON形式か確認してください。'); return; }
        if (!confirm(`記録 ${data?.entries?.length ?? 0} 件を読み込みます。\n現在のデータはすべて置き換えられます。よろしいですか？`)) return;
        try { db.importAll(data); }
        catch (err) { alert(err.message); return; }
        showToast('インポートしました');
        init();
      });
      input.click();
      break;
    }

    case 'delete-all':
      if (!confirm('全データを削除します。この操作は元に戻せません。\n\n本当に削除しますか？')) return;
      if (!confirm('最終確認：全データを削除してよろしいですか？')) return;
      db.deleteAll();
      init();
      break;
  }
}

function handleSlider(e) {
  const id = e.target.dataset.id;
  const val = parseFloat(e.target.value);
  state.formValues[id] = val;
  e.target.style.opacity = 1;
  const display = document.getElementById(`sv-${id}`);
  if (display) display.textContent = val;
}

function refetchWeatherWithToast() {
  showToast('気象データを取得中...');
  backfillWeather().then(ok => {
    reloadSettings();
    render();
    showToast(ok ? '気象データを取得しました' : '気象データを取得できませんでした');
  });
}

function navigateTo(screen) {
  state.screen = screen;
  if (screen==='record')      loadRecord(todayStr());
  if (screen==='insights') {
    loadInsights();
    db.markInsightsShown(state.insights.map(i => i.id));
  }
  if (screen==='experiments') loadExperiments();
  if (screen==='settings')    reloadSettings();
  render();
}

// ── トースト ──────────────────────────────────────────────────────────────────

function showToast(msg) {
  const t = document.createElement('div');
  t.textContent = msg;
  Object.assign(t.style, {
    position:'fixed', bottom: document.documentElement.classList.contains('embedded') ? '16px' : '80px',
    left:'50%', transform:'translateX(-50%)',
    background:'#293d33', color:'#fff', padding:'10px 20px',
    borderRadius:'8px', fontSize:'0.875rem', zIndex:'9999', whiteSpace:'nowrap',
  });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ── 初期化 ────────────────────────────────────────────────────────────────────

function init() {
  state.recordDate = null;
  state.fromSettings = false;
  state.settings = db.getSettings();
  db._ensureAutoFactor(todayStr());

  if (!state.settings.onboarded) {
    state.metrics = db.getActiveMetrics();
    state.screen = 'onboarding-safety';
  } else {
    loadRecord();
    runFullScan();
    loadInsights();
    loadExperiments();
    state.screen = 'record';
    backfillWeather().then(ok => {
      reloadSettings();
      if (ok) render();
    });
  }
  render();
}

init();
