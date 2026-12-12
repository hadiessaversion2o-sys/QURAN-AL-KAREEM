(() => {
'use strict';

const API = 'https://api.alquran.cloud/v1';
const AUDIO = n => `https://server7.mp3quran.net/basit/Almusshaf-Al-Mojawwad/${n}.mp3`;
const TIMING = n => `https://cdn.mualim.app/abdul-basit-abdul-samad-mujawwad/${n}.json`;

const $ = id => document.getElementById(id);
const audio = $('audio');
const S = { surahs: [], cur: null, ayahs: [], pages: [], page: 0, audioUrl: '',
            timings: [], active: 0, token: 0, draw: 0, scale: 1 };

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* التخزين غير متاح */ } }
};
const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const norm = s => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
                   .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const shortName = n => n.replace(/^\S+\s+/, ''); // حذف كلمة "سورة" لمنع تكرارها

let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

async function getJSON(url, ms = 15000) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

/* ---------- قائمة السور ---------- */
async function loadSurahs() {
  S.surahs = store.get('surahs', []);
  if (S.surahs.length) renderList();
  try {
    const d = await getJSON(API + '/surah');
    S.surahs = d.data; store.set('surahs', S.surahs); renderList();
  } catch (e) {
    if (!S.surahs.length) {
      const list = $('surahList'); list.textContent = '';
      const li = document.createElement('li');
      li.className = 'msg'; li.textContent = '⚠️ تعذّر الاتصال بالإنترنت — اضغط للمحاولة';
      li.onclick = loadSurahs; list.appendChild(li);
    }
  }
}

function renderList() {
  const q = norm($('search').value.trim()), list = $('surahList');
  list.textContent = '';
  S.surahs.forEach(s => {
    const name = shortName(s.name);
    if (q && !norm(name).includes(q) && String(s.number) !== q && toAr(s.number) !== q) return;
    const li = document.createElement('li');
    if (S.cur && S.cur.num === s.number) li.classList.add('active');
    const no = document.createElement('span'); no.className = 'no'; no.textContent = toAr(s.number);
    const box = document.createElement('div');
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = name;
    const sub = document.createElement('span'); sub.className = 'sub';
    sub.textContent = `${s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} • ${toAr(s.numberOfAyahs)} آية`;
    box.append(nm, sub); li.append(no, box);
    li.onclick = () => openSurah(s.number);
    list.appendChild(li);
  });
  if (!list.children.length) {
    const li = document.createElement('li'); li.className = 'msg'; li.textContent = 'لا توجد نتائج';
    list.appendChild(li);
  }
}

/* ---------- تحميل السورة ---------- */
function showMsg(html, retry) {
  const box = $('page'); box.textContent = '';
  const m = document.createElement('div'); m.className = 'msgbox'; m.textContent = html;
  if (retry) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'إعادة المحاولة'; b.onclick = retry; m.appendChild(b); }
  box.appendChild(m);
}

async function openSurah(num, startAyah = 1) {
  const tok = ++S.token;
  closeDrawer();
  audio.pause(); audio.removeAttribute('src'); audio.load();
  S.timings = []; S.active = 0;
  showMsg('جارٍ تحميل السورة…');
  try {
    const d = (await getJSON(`${API}/surah/${num}/quran-uthmani`)).data;
    if (tok !== S.token) return; // ضغط المستخدم سورة أخرى أثناء التحميل
    const hasBism = num !== 1 && num !== 9;
    S.cur = { num, name: shortName(d.name), type: d.revelationType, count: d.numberOfAyahs, bism: hasBism };
    // البسملة جزء من نص الآية الأولى في كل السور عدا الفاتحة والتوبة: نفصلها ونعرضها كعنوان
    S.ayahs = d.ayahs.map((a, i) => ({
      n: a.numberInSurah,
      t: (i === 0 && hasBism) ? a.text.split(' ').slice(4).join(' ').trim() : a.text
    }));
    S.audioUrl = AUDIO(String(num).padStart(3, '0'));
    paginate(); S.page = pageOf(startAyah);
    renderList(); draw(false);
    loadTimings(num, tok);
  } catch (e) {
    if (tok === S.token) showMsg('⚠️ تعذّر تحميل السورة. تأكد من الاتصال بالإنترنت.', () => openSurah(num, startAyah));
  }
}

async function loadTimings(num, tok) {
  try {
    const d = await getJSON(TIMING(String(num).padStart(3, '0')), 10000);
    if (tok === S.token) S.timings = parseTimings(d.verses);
  } catch (e) { S.timings = []; } // المزامنة اختيارية، التلاوة تعمل بدونها
}

function parseTimings(v) {
  const out = [];
  Object.entries(v || {}).forEach(([k, d]) => {
    const n = parseInt(String(k).split(':').pop(), 10);
    let from = d && d.timestamp_from, to = d && d.timestamp_to;
    const seg = d && d.segments;
    if (seg && seg.length) { from = seg[0].timestamp_from; to = seg[seg.length - 1].timestamp_to; }
    if (Number.isFinite(n) && Number.isFinite(from)) out.push({ n, from, to });
  });
  return out.sort((a, b) => a.from - b.from);
}

/* ---------- الصفحات ---------- */
function paginate() {
  const limit = Math.round(640 / S.scale);
  S.pages = []; let cur = [], len = 0;
  S.ayahs.forEach(a => {
    if (cur.length && len + a.t.length > limit) { S.pages.push(cur); cur = []; len = 0; }
    cur.push(a); len += a.t.length;
  });
  if (cur.length) S.pages.push(cur);
}
const pageOf = n => Math.max(0, S.pages.findIndex(p => p.some(a => a.n >= n)));

function banner() {
  const b = document.createElement('div'); b.className = 'banner';
  const h = document.createElement('h2'); h.textContent = 'سورة ' + S.cur.name;
  const m = document.createElement('div'); m.className = 'meta';
  m.textContent = `${S.cur.type === 'Meccan' ? 'مكية' : 'مدنية'} • ${toAr(S.cur.count)} آية`;
  b.append(h, m);
  if (S.cur.bism) {
    const x = document.createElement('div'); x.className = 'bism';
    x.textContent = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ'; b.append(x);
  }
  return b;
}

function draw(animate) {
  const box = $('page'), pg = S.pages[S.page] || [], my = ++S.draw;
  const build = () => {
    if (my !== S.draw) return;
    box.textContent = '';
    if (S.page === 0) box.appendChild(banner());
    const p = document.createElement('p'); p.className = 'verses';
    pg.forEach(a => {
      const sp = document.createElement('span'); sp.className = 'ayah'; sp.dataset.n = a.n;
      const num = document.createElement('span'); num.className = 'num'; num.textContent = toAr(a.n);
      sp.append(a.t + ' ', num, ' ');
      sp.onclick = () => seek(a.n);
      p.appendChild(sp);
    });
    box.appendChild(p);
    $('reader').scrollTop = 0;
    markActive();
    const total = S.pages.length;
    $('pageNo').textContent = `صفحة ${toAr(S.page + 1)} من ${toAr(total)}`;
    $('prev').disabled = S.page === 0; $('next').disabled = S.page >= total - 1;
    $('bar').style.width = ((S.page + 1) / total * 100) + '%';
    box.classList.remove('flip');
  };
  if (animate) { box.classList.add('flip'); setTimeout(build, 220); } else build();
  if (S.cur && pg[0]) store.set('last', { num: S.cur.num, n: pg[0].n });
}

function go(p, animate = true) {
  if (!S.cur || p < 0 || p >= S.pages.length || p === S.page) return;
  S.page = p; draw(animate);
}

/* ---------- الصوت والمزامنة ---------- */
function markActive() {
  document.querySelectorAll('.ayah.active').forEach(e => e.classList.remove('active'));
  const el = S.active && document.querySelector(`.ayah[data-n="${S.active}"]`);
  if (el) { el.classList.add('active'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

function ensureSrc() {
  if (audio.getAttribute('src')) return false;
  audio.src = S.audioUrl; return true;
}

function seek(n) {
  if (!S.cur || !S.timings.length) return;
  const t = S.timings.find(x => x.n === n);
  if (!t) return;
  ensureSrc();
  const start = () => { audio.currentTime = t.from / 1000; audio.play().catch(() => toast('تعذّر تشغيل التلاوة')); };
  if (audio.readyState > 0) start(); else audio.addEventListener('loadedmetadata', start, { once: true });
}

audio.addEventListener('timeupdate', () => {
  if (!S.timings.length) return;
  const ms = audio.currentTime * 1000;
  let n = 0;
  for (const t of S.timings) { if (t.from <= ms) n = t.n; else break; }
  if (n && n !== S.active) {
    S.active = n;
    const pg = pageOf(n);
    if (pg !== S.page) { S.page = pg; draw(false); } else markActive();
  }
});
audio.addEventListener('play', () => { $('play').textContent = '⏸ إيقاف مؤقت'; });
audio.addEventListener('pause', () => { $('play').textContent = '▶ تشغيل التلاوة'; });
audio.addEventListener('ended', () => { S.active = 0; markActive(); });
audio.addEventListener('error', () => { if (audio.getAttribute('src')) toast('تعذّر تحميل التلاوة، تحقق من الاتصال'); });

$('play').onclick = () => {
  if (!S.cur) return toast('اختر سورة أولاً');
  ensureSrc();
  if (audio.paused) audio.play().catch(() => toast('تعذّر تشغيل التلاوة')); else audio.pause();
};

$('download').onclick = () => {
  if (!S.cur) return toast('اختر سورة أولاً');
  const name = `سورة ${S.cur.name}.mp3`;
  if (window.native) { window.native.download(S.audioUrl, name); toast('اختر مكان الحفظ…'); }
  else { window.open(S.audioUrl, '_blank'); }
};
if (window.native) window.native.onDownloadDone(st => toast(st === 'completed' ? '✅ تم التنزيل' : '❌ فشل التنزيل'));

/* ---------- الواجهة ---------- */
$('prev').onclick = () => go(S.page - 1);
$('next').onclick = () => go(S.page + 1);
$('search').addEventListener('input', renderList);

function closeDrawer() { document.body.classList.remove('drawer'); }
$('menuBtn').onclick = () => document.body.classList.toggle('drawer');
$('scrim').onclick = closeDrawer;

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('theme').textContent = t === 'dark' ? '☀️ نهاري' : '🌙 ليلي';
  store.set('theme', t);
}
$('theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

function setScale(v) {
  S.scale = Math.min(1.6, Math.max(0.8, Math.round(v * 10) / 10));
  document.documentElement.style.setProperty('--fs', S.scale); store.set('scale', S.scale);
  if (S.cur) { const n = (S.pages[S.page] || [{ n: 1 }])[0].n; paginate(); S.page = pageOf(n); draw(false); }
}
$('fontPlus').onclick = () => setScale(S.scale + 0.1);
$('fontMinus').onclick = () => setScale(S.scale - 0.1);

document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft') go(S.page + 1);   // في الاتجاه العربي: اليسار = التالي
  else if (e.key === 'ArrowRight') go(S.page - 1);
});

/* ---------- البدء ---------- */
applyTheme(store.get('theme', 'dark'));
S.scale = store.get('scale', 1); document.documentElement.style.setProperty('--fs', S.scale);
loadSurahs();
const last = store.get('last', null);
if (last && last.num) openSurah(last.num, last.n || 1);
})();
