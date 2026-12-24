/* Osho Books: a small offline-capable reading app. No build step, no dependencies. */
(function () {
  'use strict';

  var STORE_KEY = 'osho-books-v1';
  var PDF_CACHE = 'osho-pdfs';
  var CUSTOM_COLORS = ['#3f6e5a', '#4a6b8a', '#b07a24', '#a33b3b', '#6b4a8a', '#2f5d7c', '#8a3a5c', '#5e7a2e'];

  var data = { groups: [], keywords: [], books: [], teachings: [] };
  var bookById = {};
  var savedOffline = {};
  var state = loadState();
  var ui = { query: '', filter: 'all', kwQuery: '', sheetOpen: false };
  var deferredInstall = null;

  var $view = document.getElementById('view');
  var $title = document.getElementById('page-title');
  var $sub = document.getElementById('page-sub');
  var $sheet = document.getElementById('sheet');
  var $backdrop = document.getElementById('sheet-backdrop');
  var $toast = document.getElementById('toast');

  /* ---------- State ---------- */
  function loadState() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { s = {}; }
    return {
      bookGroup: s.bookGroup || {},
      customGroups: s.customGroups || [],
      renamedGroups: s.renamedGroups || {},
      deletedGroups: s.deletedGroups || [],
      collapsed: s.collapsed || {},
      audioCollapsed: s.audioCollapsed || {},
      audioRate: s.audioRate || 1,
      favs: s.favs || {},
      status: s.status || {},
      bookKeywords: s.bookKeywords || {},
      customKeywords: s.customKeywords || [],
      notes: s.notes || [],
      reading: s.reading || {},
      fontSize: s.fontSize || 18,
      cards: s.cards || {},
      daily: s.daily || {},
      speechRate: s.speechRate || 1,
      speechLang: s.speechLang || 'en',
      voices: s.voices || {},
      showHindi: s.showHindi !== false,
      readLang: s.readLang || 'en'
    };
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('Could not save on this device'); } }

  /* ---------- Helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function h(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; }
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pdfUrl(b) { return encodeURIComponent(b.file); }
  function mb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function toast(msg) {
    $toast.textContent = msg; $toast.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(function () { $toast.classList.add('hidden'); }, 2200);
  }
  var ICON = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    star: '<svg viewBox="0 0 24 24"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    more: '<svg viewBox="0 0 24 24"><path d="M12 5.5v.01M12 12v.01M12 18.5v.01" stroke-width="3.2"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
  };

  function groups() {
    var base = data.groups.filter(function (g) { return state.deletedGroups.indexOf(g.id) < 0; });
    return base.concat(state.customGroups).map(function (g) {
      return { id: g.id, color: g.color, name: state.renamedGroups[g.id] || g.name, custom: !data.groups.some(function (d) { return d.id === g.id; }) };
    });
  }
  function groupOf(b) {
    var gid = state.bookGroup[b.id] || b.group;
    if (!groups().some(function (g) { return g.id === gid; })) gid = groups().some(function (g) { return g.id === b.group; }) ? b.group : 'talks';
    return gid;
  }
  function groupById(id) { return groups().filter(function (g) { return g.id === id; })[0] || { id: id, name: 'Ungrouped', color: '#777' }; }
  function allKeywords() { return data.keywords.concat(state.customKeywords); }
  function kwById(id) { return allKeywords().filter(function (k) { return k.id === id; })[0]; }
  function keywordsOf(b) {
    var extra = state.bookKeywords[b.id];
    if (extra) return extra;
    return b.keywords.slice();
  }
  function booksForKeyword(kid) { return data.books.filter(function (b) { return keywordsOf(b).indexOf(kid) >= 0; }); }

  function initials(b) {
    var t = (b.series || b.title).replace(/^(The|A|An)\s+/i, '').replace(/[^A-Za-z0-9\s]/g, ' ');
    var w = t.split(/\s+/).filter(function (x) { return x && !/^(the|a|an|of|and|to|in|is|on)$/i.test(x); });
    return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase();
  }
  function coverHtml(b) {
    var g = groupById(groupOf(b));
    return '<span class="cover" style="background:linear-gradient(160deg,' + g.color + ',' + shade(g.color) + ')">' +
      esc(initials(b)) + (b.vol ? '<small>' + b.vol + '</small>' : '') + '</span>';
  }
  function shade(hex) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
    function d(x) { return Math.round(x * 0.62); }
    return 'rgb(' + d(r) + ',' + d(gg) + ',' + d(bb) + ')';
  }

  function bookRow(b) {
    var st = state.status[b.id];
    var meta = [];
    meta.push(b.chapters ? '<span class="badge chap">Chapters</span>' : esc(mb(b.size)));
    if (st === 'reading') meta.push('<span class="badge">Reading</span>');
    if (st === 'done') meta.push('<span class="badge done">Finished</span>');
    if (savedOffline[b.id]) meta.push('<span>Offline</span>');
    return '<li class="book">' +
      '<button class="book-main" data-book="' + esc(b.id) + '">' + coverHtml(b) +
      '<span class="book-text"><span class="book-title">' + esc(b.title) + '</span>' +
      '<span class="book-meta">' + meta.join('') + '</span></span></button>' +
      '<button class="star' + (state.favs[b.id] ? ' on' : '') + '" data-fav="' + esc(b.id) + '" aria-label="Favourite">' + ICON.star + '</button>' +
      '</li>';
  }

  /* ---------- Listen mode (read aloud, in English or Hindi) ---------- */
  var listen = null, $player = null;
  var RATES = [0.6, 0.8, 1, 1.2, 1.5, 2];
  var LANGS = { en: { name: 'English', short: 'EN', re: /^en/i, pref: /^en[-_](IN|GB)/i }, hi: { name: 'हिंदी (Hindi)', short: 'हि', re: /^hi/i, pref: /^hi[-_]IN/i } };
  function canSpeak() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }
  function speechLang() { return state.speechLang === 'hi' ? 'hi' : 'en'; }
  function voicesFor(lang) {
    var vs = (canSpeak() && speechSynthesis.getVoices()) || [];
    return vs.filter(function (v) { return LANGS[lang].re.test(v.lang); });
  }
  function pickVoice(lang) {
    var vs = voicesFor(lang), want = (state.voices || {})[lang];
    return vs.filter(function (v) { return v.voiceURI === want; })[0] || vs.filter(function (v) { return LANGS[lang].pref.test(v.lang); })[0] || vs[0] || null;
  }
  // Voices load late on Android: refresh the settings sheet when they arrive.
  if (canSpeak()) speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', function () {
    if (ui.listenSheet && ui.sheetOpen) openListenSettings();
  });
  function splitText(t, lang) {
    var out = [], cur = '';
    var re = lang === 'hi' ? /[^।.?!;]+[।.?!;]*["”’]?\s*/g : /[^.?!;]+[.?!;]*["”’]?\s*/g;
    (t.match(re) || [t]).forEach(function (s) {
      if ((cur + s).length > 220 && cur) { out.push(cur); cur = ''; }
      cur += s;
    });
    if (cur.trim()) out.push(cur);
    return out;
  }

  /* Hindi: each paragraph is translated when it is reached (and the next one ahead of time),
     then kept for this session. Uses Google's free web translator; Chrome's built-in
     translator is the fallback when that fails. */
  var trCache = {}, trBuiltin = null;
  function gtx(text) {
    var parts = [], cur = '';
    splitText(text, 'en').forEach(function (s) { if ((cur + s).length > 1500 && cur) { parts.push(cur); cur = ''; } cur += s; });
    if (cur) parts.push(cur);
    return Promise.all(parts.map(function (q) {
      return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q=' + encodeURIComponent(q))
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (j) { return (j[0] || []).map(function (x) { return x[0] || ''; }).join(''); });
    })).then(function (r) { var t = r.join(' ').trim(); if (!t) throw new Error('empty'); return t; });
  }
  function builtinHi(text) {
    if (!('Translator' in self)) return Promise.reject(new Error('no translator'));
    if (!trBuiltin) trBuiltin = self.Translator.create({ sourceLanguage: 'en', targetLanguage: 'hi' });
    return trBuiltin.then(function (t) { return t.translate(text); });
  }
  // Translations are also kept on the phone (Cache Storage), so a chapter read once in Hindi opens instantly and works offline.
  var TR_CACHE = 'osho-hi-v1';
  function trKey(text) {
    var h = 5381; for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return new Request(location.pathname.replace(/[^/]*$/, '') + '__hi/' + (h >>> 0).toString(36) + '-' + text.length);
  }
  function fromStore(text) {
    if (!('caches' in window)) return Promise.resolve(null);
    return caches.open(TR_CACHE).then(function (c) { return c.match(trKey(text)); })
      .then(function (r) { return r ? r.text() : null; }).catch(function () { return null; });
  }
  function toStore(text, hi) {
    if ('caches' in window) caches.open(TR_CACHE).then(function (c) { return c.put(trKey(text), new Response(hi, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); }).catch(function () {});
  }
  // At most 3 translation requests at a time, so scrolling a long chapter doesn't flood the network.
  var trQueue = [], trActive = 0;
  function trSlot(fn) {
    return new Promise(function (res, rej) {
      trQueue.push(function () { return fn().then(res, rej); });
      trPump();
    });
  }
  function trPump() {
    while (trActive < 3 && trQueue.length) {
      trActive++;
      trQueue.shift()().then(function () { trActive--; trPump(); });
    }
  }
  function translateHi(text) {
    if (trCache[text]) return trCache[text];
    var p = fromStore(text).then(function (hit) {
      if (hit) return hit;
      return trSlot(function () { return gtx(text).catch(function () { return builtinHi(text); }); })
        .then(function (hi) { toStore(text, hi); return hi; });
    });
    trCache[text] = p;
    p.catch(function () { delete trCache[text]; });
    return p;
  }

  /* Reading the chapter itself in Hindi: English, Hindi, or both one under the other.
     Paragraphs are translated as they come near the screen. */
  function enText(el) { return el._en != null ? el._en : (el.innerText || el.textContent).trim(); }
  var readObs = null, readFailNote = false;
  function readLang() { return state.readLang === 'hi' || state.readLang === 'both' ? state.readLang : 'en'; }
  function readEls(article) { return [].slice.call(article.querySelectorAll(':scope > p:not(.ch-kicker):not(.ch-meta), :scope > blockquote')); }
  function applyReadLang(article) {
    var mode = readLang();
    if (readObs) { readObs.disconnect(); readObs = null; }
    article.querySelectorAll('.hi-tr').forEach(function (x) { x.remove(); });
    readEls(article).forEach(function (el) {
      if (el._enHtml != null) { el.innerHTML = el._enHtml; el.removeAttribute('lang'); }
      el.classList.remove('tr-wait', 'tr-hi');
    });
    if (mode === 'en') return;
    readFailNote = false;
    readObs = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { readObs.unobserve(e.target); trEl(e.target, mode); } });
    }, { rootMargin: '900px 0px' }) : null;
    readEls(article).forEach(function (el) {
      if (el._en == null) { el._en = (el.innerText || el.textContent).trim(); el._enHtml = el.innerHTML; }
      if (!el._en) return;
      el.classList.add('tr-wait');
      if (readObs) readObs.observe(el); else trEl(el, mode);
    });
  }
  function trEl(el, mode) {
    translateHi(el._en).then(function (hi) {
      if (readLang() !== mode || !el.isConnected || !el.classList.contains('tr-wait')) return;
      el.classList.remove('tr-wait');
      if (mode === 'hi') { el.textContent = hi; el.lang = 'hi'; el.classList.add('tr-hi'); }
      else { var d = document.createElement('div'); d.className = 'hi-tr'; d.lang = 'hi'; d.textContent = hi; el.insertAdjacentElement('afterend', d); }
    }).catch(function () {
      el.classList.remove('tr-wait');
      if (!readFailNote) { readFailNote = true; toast('Could not translate some paragraphs. Check your internet; they stay in English.'); }
    });
  }

  function stopListen() {
    if (canSpeak()) speechSynthesis.cancel();
    if (listen) listen.els.forEach(function (el) { el.classList.remove('speaking'); });
    document.querySelectorAll('.hi-line').forEach(function (x) { x.remove(); });
    listen = null;
    if ($player) $player.classList.add('hidden');
    updateAudioBar();
  }
  function startListen(article, label) {
    stopListen();
    if (!canSpeak()) { toast('Reading aloud is not supported in this browser'); return; }
    var els = [].slice.call(article.querySelectorAll(':scope > p:not(.ch-kicker):not(.ch-meta), :scope > blockquote, :scope > h3, :scope > h2'))
      .filter(function (el) { return enText(el); });
    if (!els.length) return;
    var start = 0;
    for (var i = 0; i < els.length; i++) { if (els[i].getBoundingClientRect().bottom > 90) { start = i; break; } }
    $audio.pause();
    listen = { els: els, p: start, s: 0, chunks: null, paused: false, label: label, lang: speechLang() };
    showPlayer();
    playPara();
  }
  // Prepare the sentences of the current paragraph in the chosen language, then speak.
  function playPara() {
    var L = listen;
    if (!L) return;
    if (L.p >= L.els.length) { stopListen(); toast('Finished reading this chapter'); return; }
    var el = L.els[L.p], text = enText(el);
    L.els.forEach(function (x) { x.classList.toggle('speaking', x === el); });
    document.querySelectorAll('.hi-line').forEach(function (x) { x.remove(); });
    var r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight - 160) window.scrollTo({ top: r.top + scrollY - 110, behavior: 'smooth' });
    L.chunks = null;
    if (L.lang !== 'hi') { L.chunks = splitText(text, 'en'); speakNext(); return; }
    L.loading = true; updatePlayer();
    translateHi(text).then(function (hi) {
      if (listen !== L || L.els[L.p] !== el) return;
      L.loading = false;
      if (state.showHindi !== false && readLang() === 'en') {
        var d = document.createElement('div'); d.className = 'hi-line'; d.lang = 'hi'; d.textContent = hi;
        el.insertAdjacentElement('afterend', d);
      }
      L.chunks = splitText(hi, 'hi');
      speakNext();
      var nx = L.els[L.p + 1]; if (nx) translateHi(enText(nx)).catch(function () {});
    }).catch(function () {
      if (listen !== L) return;
      L.loading = false; L.paused = true; updatePlayer();
      toast('Could not translate to Hindi. Check your internet, or switch to English.');
    });
  }
  function speakNext() {
    var L = listen;
    if (!L || L.paused || !L.chunks) return;
    if (L.s >= L.chunks.length) { L.p++; L.s = 0; playPara(); return; }
    var u = new SpeechSynthesisUtterance(L.chunks[L.s]);
    var v = pickVoice(L.lang);
    if (v) u.voice = v;
    u.lang = v ? v.lang : (L.lang === 'hi' ? 'hi-IN' : 'en-IN');
    if (L.lang === 'hi' && !v && !L.warned) { L.warned = true; toast('No Hindi voice found on this phone. Add one in Settings › Text-to-speech.'); }
    u.rate = state.speechRate || 1;
    L.cur = u;
    u.onend = function () { if (listen === L && L.cur === u && !L.paused) { L.s++; speakNext(); } };
    u.onerror = function (e) {
      if (listen !== L || L.cur !== u || L.paused || e.error === 'interrupted' || e.error === 'canceled') return;
      stopListen(); toast('Reading aloud stopped: this phone\'s voice is not available');
    };
    speechSynthesis.speak(u);
    updatePlayer();
  }
  // Restart the current sentence, e.g. after the speed or voice changed.
  function respeak() {
    if (!listen || listen.paused) { updatePlayer(); return; }
    listen.cur = null; speechSynthesis.cancel(); speakNext();
  }
  function skipPara(d) {
    var L = listen; if (!L) return;
    L.cur = null; speechSynthesis.cancel();
    L.p = Math.max(0, Math.min(L.els.length - 1, L.p + d)); L.s = 0; L.paused = false;
    playPara();
  }
  function setLang(lang) {
    state.speechLang = lang; save();
    var L = listen;
    if (L && L.lang !== lang) { L.lang = lang; L.cur = null; L.chunks = null; speechSynthesis.cancel(); L.s = 0; if (!L.paused) playPara(); }
    updatePlayer();
  }
  function showPlayer() {
    if (!$player) {
      $player = document.createElement('div');
      $player.className = 'player hidden';
      $player.innerHTML = '<button class="pl-prev" aria-label="Previous paragraph"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>' +
        '<button class="pl-play" aria-label="Pause"></button>' +
        '<button class="pl-next" aria-label="Next paragraph"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>' +
        '<span class="pl-label"></span><button class="pl-lang" aria-label="Language"></button><button class="pl-rate" aria-label="Voice and speed"></button><button class="pl-stop" aria-label="Stop">✕</button>';
      document.body.appendChild($player);
      $player.querySelector('.pl-play').addEventListener('click', function () {
        if (!listen) return;
        listen.paused = !listen.paused;
        if (listen.paused) { speechSynthesis.cancel(); updatePlayer(); } else if (listen.chunks) speakNext(); else playPara();
      });
      $player.querySelector('.pl-prev').addEventListener('click', function () { skipPara(-1); });
      $player.querySelector('.pl-next').addEventListener('click', function () { skipPara(1); });
      $player.querySelector('.pl-lang').addEventListener('click', function () { setLang(speechLang() === 'hi' ? 'en' : 'hi'); });
      $player.querySelector('.pl-rate').addEventListener('click', openListenSettings);
      $player.querySelector('.pl-stop').addEventListener('click', stopListen);
    }
    $player.classList.remove('hidden');
    updateAudioBar();
  }
  function updatePlayer() {
    if (!$player || !listen) return;
    $player.querySelector('.pl-play').innerHTML = listen.paused
      ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
    $player.querySelector('.pl-label').textContent = (listen.loading ? 'Translating… · ' : listen.paused ? 'Paused · ' : 'Listening · ') + listen.label;
    $player.querySelector('.pl-lang').textContent = LANGS[speechLang()].short;
    $player.querySelector('.pl-rate').textContent = (state.speechRate || 1) + '×';
  }
  function openListenSettings() {
    ui.listenSheet = true;
    var lang = speechLang(), vs = voicesFor(lang), cur = pickVoice(lang), rate = state.speechRate || 1;
    openSheet('<h2>Listen settings</h2><p class="sub">The voice comes from this phone. Hindi is translated from the English text as it reads.</p>' +
      '<h3 class="section-title">Language</h3><div class="seg ls-lang">' + Object.keys(LANGS).map(function (k) {
        return '<button data-lang="' + k + '" class="' + (k === lang ? 'on' : '') + '">' + LANGS[k].name + '</button>';
      }).join('') + '</div>' +
      '<h3 class="section-title">Voice</h3>' + (vs.length
        ? '<select id="ls-voice" class="ls-voice">' + vs.map(function (v) { return '<option value="' + esc(v.voiceURI) + '"' + (cur && v.voiceURI === cur.voiceURI ? ' selected' : '') + '>' + esc(v.name) + ' (' + esc(v.lang) + ')</option>'; }).join('') + '</select>' +
          '<button class="btn" id="ls-test">Play a sample</button>'
        : '<p class="sub">No ' + (lang === 'hi' ? 'Hindi' : 'English') + ' voice found on this phone. On Android open Settings › Text-to-speech › Speech Services by Google › Install voice data, and add ' + (lang === 'hi' ? 'Hindi' : 'English (India)') + '.</p>') +
      '<h3 class="section-title">Speed</h3><div class="seg ls-rate">' + RATES.map(function (r) {
        return '<button data-rate="' + r + '" class="' + (r === rate ? 'on' : '') + '">' + r + '×</button>';
      }).join('') + '</div>' +
      (lang === 'hi' ? '<label class="ls-check"><input type="checkbox" id="ls-show"' + (state.showHindi !== false ? ' checked' : '') + '> Show the Hindi text under each paragraph while reading</label>' : ''));
    $sheet.querySelectorAll('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); openListenSettings(); }); });
    $sheet.querySelectorAll('[data-rate]').forEach(function (b) { b.addEventListener('click', function () { state.speechRate = +b.dataset.rate; save(); respeak(); openListenSettings(); }); });
    var sel = document.getElementById('ls-voice');
    if (sel) sel.addEventListener('change', function () { state.voices = state.voices || {}; state.voices[lang] = sel.value; save(); respeak(); });
    var test = document.getElementById('ls-test');
    if (test) test.addEventListener('click', function () {
      if (listen && !listen.paused) { listen.paused = true; speechSynthesis.cancel(); updatePlayer(); }
      var u = new SpeechSynthesisUtterance(lang === 'hi' ? 'नमस्ते, मैं आपके लिए यह किताब पढ़ूँगा।' : 'Hello, I will read this book for you.');
      var v = pickVoice(lang); if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = state.speechRate || 1; speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
    var show = document.getElementById('ls-show');
    if (show) show.addEventListener('change', function () { state.showHindi = show.checked; save(); if (!show.checked) document.querySelectorAll('.hi-line').forEach(function (x) { x.remove(); }); });
  }

  /* ---------- Mapped books: daily idea and search ---------- */
  function mappedBooks() { return data.books.filter(function (b) { return b.chapters; }); }
  // Books with a hand-written map (themes, stories, hand-picked gists).
  function handBooks() { return data.books.filter(function (b) { return b.map === 'hand'; }); }
  var ideasP = null;
  function allIdeas() {
    if (ideasP) return ideasP;
    return (ideasP = Promise.all(handBooks().map(function (b) {
      return getJson('data/chapters/' + encodeURIComponent(b.id) + '.map.json').then(function (m) {
        var out = [];
        m.chapters.forEach(function (c) { (c.sections || []).forEach(function (s, k) { out.push({ b: b, n: c.n, k: k + 1, s: s }); }); });
        return out;
      }).catch(function () { return []; });
    })).then(function (rs) { return [].concat.apply([], rs); }));
  }
  function dayNumber() { var t = new Date(); return Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5); }
  function renderIdeaCard(box) {
    allIdeas().then(function (ideas) {
      if (!ideas.length || !box.isConnected) return;
      var i = ((dayNumber() * 7919) % ideas.length + (ui.ideaShift || 0)) % ideas.length;
      var x = ideas[i];
      box.innerHTML = '<div class="idea"><div class="idea-top"><span>Today\'s idea</span><button class="linkish" id="idea-next">Another</button></div>' +
        '<h3>' + esc(x.s.title) + '</h3><p>' + esc(x.s.gist) + '</p>' +
        '<a href="' + partHref(x.b.id, x.n, x.k) + '">' + esc(x.b.title) + ' · chapter ' + x.n + ' →</a></div>';
      document.getElementById('idea-next').addEventListener('click', function () { ui.ideaShift = (ui.ideaShift || 0) + 1; renderIdeaCard(box); });
    });
  }

  function snippet(text, q) {
    var ns = '', map = [];
    for (var k = 0; k < text.length; k++) { var n = norm(text[k]); for (var j = 0; j < n.length; j++) { ns += n[j]; map.push(k); } }
    var hit = ns.indexOf(q);
    if (hit < 0) return esc(text.slice(0, 180));
    var i = map[hit], e = map[hit + q.length - 1] + 1;
    var a = Math.max(0, i - 70), z = Math.min(text.length, e + 110);
    return (a ? '…' : '') + esc(text.slice(a, i)) + '<mark>' + esc(text.slice(i, e)) + '</mark>' + esc(text.slice(e, z)) + (z < text.length ? '…' : '');
  }
  function renderSearch(q) {
    stopScrollSave();
    var nq = norm(q.trim());
    var nm = mappedBooks().length, nh = handBooks().length;
    setHeader('Search', 'Parts of all ' + nm + ' books, full text of ' + nh + ' mapped ones');
    $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'Books</button>' +
      '<form class="search" id="sform">' + ICON.search + '<input id="sq" type="search" placeholder="Search a word or idea, e.g. fear" value="' + esc(q) + '" autocomplete="off"></form>' +
      '<div id="sres"><p class="empty">' + (nq.length > 1 ? 'Searching…' : 'Type at least two letters.') + '</p></div>';
    document.getElementById('back').addEventListener('click', function () { go('#/books'); });
    document.getElementById('sform').addEventListener('submit', function (e) { e.preventDefault(); go('#/search/' + encodeURIComponent(document.getElementById('sq').value.trim())); });
    if (nq.length < 2) { document.getElementById('sq').focus(); return; }
    var want = location.hash;
    var titles = data.books.filter(function (b) { return norm(b.title).indexOf(nq) >= 0; });
    // Part titles and gists of every book come from one small index; the full
    // text is searched only in hand-mapped books, so a phone never downloads the library.
    var pidx = getJson('data/parts.json').catch(function () { return []; });
    Promise.all([pidx].concat(handBooks().map(function (b) { return loadChapters(b.id).then(function (d) { return { b: b, d: d }; }).catch(function () { return null; }); }))).then(function (all) {
      if (location.hash !== want) return;
      var rs = all.slice(1), parts = [], text = [], total = 0, ptotal = 0;
      all[0].forEach(function (row) {
        var b = bookById[row[0]]; if (!b) return;
        row[2].forEach(function (ch) {
          ch[1].forEach(function (s, k) {
            if (norm(s[0] + ' ' + s[1]).indexOf(nq) < 0) return;
            ptotal++;
            parts.push({ b: b, c: { n: ch[0] }, k: k + 1, s: { title: s[0], gist: s[1] }, r: (row[1] ? 0 : 2) + (norm(s[0]).indexOf(nq) >= 0 ? 1 : 0) });
          });
        });
      });
      // Hand-mapped parts first, then parts whose title (often the question) names the word.
      parts = parts.map(function (x, i) { x.i = i; return x; }).sort(function (x, y) { return y.r - x.r || x.i - y.i; }).slice(0, 80);
      rs.forEach(function (r) {
        if (!r) return;
        r.d.chapters.forEach(function (c) {
          var secs = c.sections || [];
          c.blocks.forEach(function (bl, i) {
            var t = bl.type === 'sutra' ? sentenceCase(bl.lines).join(' ') : bl.text;
            if (norm(t).indexOf(nq) < 0) return;
            total++;
            if (text.length >= 60) return;
            var k = 0; secs.forEach(function (s, j) { if (s.at <= i) k = j + 1; });
            text.push({ b: r.b, c: c, k: k, t: t });
          });
        });
      });
      var html = '';
      if (parts.length) html += '<h3 class="section-title">Parts about “' + esc(q) + '” (' + ptotal + (ptotal > parts.length ? ', first ' + parts.length + ' shown' : '') + ')</h3><ol class="twigs">' + parts.map(function (x) {
        return '<li><a href="' + partHref(x.b.id, x.c.n, x.k) + '"><span class="twig-title">' + esc(x.s.title) + '</span><span class="twig-gist">' + esc(x.b.title) + ', ch ' + x.c.n + ' · ' + esc(x.s.gist) + '</span></a></li>';
      }).join('') + '</ol>';
      if (text.length) html += '<h3 class="section-title">In the text (' + total + (total > text.length ? ', first ' + text.length + ' shown' : '') + ')</h3><div class="hits">' + text.map(function (x) {
        var href = x.k ? partHref(x.b.id, x.c.n, x.k) : '#/read/' + encodeURIComponent(x.b.id) + '/' + x.c.n;
        return '<a class="hit" href="' + href + '"><small>' + esc(x.b.title) + ' · ' + esc(x.c.title) + (x.k ? ', part ' + x.k : '') + '</small><span>' + snippet(x.t, nq) + '</span></a>';
      }).join('') + '</div>';
      if (titles.length) html += '<h3 class="section-title">Book titles (' + titles.length + ')</h3><ul class="book-list">' + titles.map(bookRow).join('') + '</ul>';
      document.getElementById('sres').innerHTML = html || '<p class="empty">Nothing found for “' + esc(q) + '”. Try a shorter word.</p>';
      bindBookRows(document.getElementById('sres'));
    });
  }

  /* ---------- Connections between mapped books ---------- */
  function shortTitle(t) { return t.replace(/^The /, '').split(/[.:]/)[0].trim(); }
  function renderConnections(sel) {
    stopScrollSave();
    var books = handBooks();
    setHeader('Connections', books.length + ' mapped books, linked by the ideas they share');
    $view.innerHTML = '<p class="empty">Loading…</p>';
    var want = location.hash;
    Promise.all([getJson('data/themes.json')].concat(books.map(function (b) {
      return getJson('data/chapters/' + encodeURIComponent(b.id) + '.map.json').catch(function () { return null; });
    }))).then(function (r) {
      if (location.hash !== want) return;
      var themes = r[0], maps = r.slice(1);
      var bk = books.map(function (b, i) { return { b: b, m: maps[i], label: shortTitle(b.title) }; }).filter(function (x) { return x.m; });
      var count = {};
      themes.forEach(function (t) { count[t.id] = bk.map(function (x) { var th = (x.m.themes || []).filter(function (y) { return y.id === t.id; })[0]; return th ? th.parts.length : 0; }); });
      themes = themes.filter(function (t) { return count[t.id].some(Boolean); });
      var tot = function (id) { return count[id].reduce(function (a, c) { return a + c; }, 0); };
      var shared = themes.filter(function (t) { return count[t.id].every(Boolean); }).sort(function (a, c) { return tot(c.id) - tot(a.id); });
      var W = 360, C = W / 2, R = 128, rb = 56;
      var tp = themes.map(function (t, i) { var a = -Math.PI / 2 + i / themes.length * 2 * Math.PI; return { t: t, x: C + R * Math.cos(a), y: C + R * Math.sin(a), a: a }; });
      // Few books sit on one inner ring; many books spread over up to five rings, with dots
      // shrinking until every ring holds its share without overlapping.
      var dr = 13, rings = [rb];
      if (bk.length > 12) {
        rings = [100, 80, 60, 40, 20].slice(0, bk.length > 60 ? 5 : 3);
        for (dr = 9; dr > 3.5; dr -= 0.5) {
          if (rings.reduce(function (a, r) { return a + Math.floor(2 * Math.PI * r / (2 * dr + 3)); }, 0) >= bk.length) break;
        }
      }
      var caps = rings.map(function (r) { return Math.max(1, Math.floor(2 * Math.PI * r / (2 * dr + 3))); });
      var capSum = caps.reduce(function (a, c) { return a + c; }, 0), onRing = [], left = bk.length;
      if (capSum < bk.length) { caps = caps.map(function (c) { return Math.ceil(c * bk.length / capSum); }); capSum = bk.length; } // too many to fit: crowd every ring evenly
      rings.forEach(function (r, k) {
        var n = k === rings.length - 1 ? left : Math.min(left, caps[k], Math.ceil(bk.length * caps[k] / capSum));
        onRing.push(n); left -= n;
      });
      var bp = [];
      onRing.forEach(function (n, k) { for (var i = 0; i < n; i++) { var a = -Math.PI / 2 + (i + 0.5 + k * 0.5) / n * 2 * Math.PI; bp.push({ x: C + rings[k] * Math.cos(a), y: C + rings[k] * Math.sin(a) }); } });
      var lines = '';
      tp.forEach(function (p) {
        bk.forEach(function (x, j) {
          var n = count[p.t.id][j]; if (!n) return;
          lines += '<line data-t="' + p.t.id + '" data-b="' + j + '" x1="' + bp[j].x.toFixed(1) + '" y1="' + bp[j].y.toFixed(1) + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '" stroke="' + p.t.color + '" stroke-width="' + (1 + n / 3).toFixed(1) + '"/>';
        });
      });
      var nodes = tp.map(function (p) {
        var nr = 6 + Math.sqrt(tot(p.t.id)) * 1.3, off = R + nr + 6;
        var lx = C + off * Math.cos(p.a), ly = C + off * Math.sin(p.a) + (Math.abs(Math.cos(p.a)) < 0.3 ? (Math.sin(p.a) < 0 ? -4 : 10) : 0);
        var anchor = Math.abs(Math.cos(p.a)) < 0.3 ? 'middle' : (Math.cos(p.a) > 0 ? 'start' : 'end');
        return '<g class="cn-theme" data-t="' + p.t.id + '" tabindex="0" role="button" aria-label="' + esc(p.t.name) + '"><circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + nr.toFixed(1) + '" fill="' + p.t.color + '"/>' +
          '<text x="' + lx.toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '" text-anchor="' + anchor + '">' + esc(p.t.short || p.t.name) + '</text></g>';
      }).join('') + bk.map(function (x, j) {
        return '<g class="cn-book" data-b="' + j + '" tabindex="0" role="button" aria-label="' + esc(x.b.title) + '"><circle cx="' + bp[j].x.toFixed(1) + '" cy="' + bp[j].y.toFixed(1) + '" r="' + dr + '"/><text x="' + bp[j].x.toFixed(1) + '" y="' + (bp[j].y + (dr > 10 ? 4 : 3.5)).toFixed(1) + '" text-anchor="middle"' + (dr > 10 ? '' : ' style="font-size:' + Math.max(6, dr + 1) + 'px"') + '>' + (dr >= 6 ? j + 1 : '') + '</text></g>';
      }).join('');
      var grid = '<div class="cgrid" style="grid-template-columns:minmax(' + (bk.length > 8 ? 120 : 0) + 'px,1fr) repeat(' + bk.length + ',' + (bk.length > 8 ? 30 : 38) + 'px)"><span></span>' + bk.map(function (x, j) { return '<span class="cg-b">' + (j + 1) + '</span>'; }).join('') +
        themes.map(function (t) {
          var mx = Math.max.apply(null, count[t.id]);
          return '<button class="cg-t" data-t="' + t.id + '"><i style="background:' + t.color + '"></i>' + esc(t.name) + '</button>' + count[t.id].map(function (n) {
            return n ? '<button class="cg-c" data-t="' + t.id + '" style="background:' + t.color + ';opacity:' + (0.3 + 0.7 * n / Math.max(mx, 1)).toFixed(2) + '">' + n + '</button>' : '<span class="cg-c empty"></span>';
          }).join('');
        }).join('') + '</div>';
      $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'Books</button>' +
        '<p class="viz-note">Each colored dot on the ring is an idea; the numbered dots in the middle are books. A line means the book talks about that idea, and thicker lines mean more parts. Tap an idea or a book.</p>' +
        '<div class="cn-wrap"><svg class="cn" viewBox="-62 -14 ' + (W + 124) + ' ' + (W + 28) + '">' + '<g class="cn-lines">' + lines + '</g>' + nodes + '</svg></div>' +
        '<ol class="cn-legend">' + bk.map(function (x, j) { return '<li><button data-b="' + j + '"><b>' + (j + 1) + '</b>' + esc(x.b.title) + '</button></li>'; }).join('') + '</ol>' +
        '<div id="cn-detail"></div>' +
        (shared.length ? '<p class="cn-shared">Strongest threads through every book: ' + shared.slice(0, 5).map(function (t) { return '<button class="linkish" data-t="' + t.id + '">' + esc(t.short || t.name) + '</button>'; }).join(', ') + '.</p>' : '') +
        '<h3 class="section-title">Ideas × books</h3>' + grid;
      document.getElementById('back').addEventListener('click', function () { go('#/books'); });
      var svg = $view.querySelector('.cn');
      function highlight(kind, v) {
        svg.classList.toggle('focus', !!kind);
        svg.querySelectorAll('line').forEach(function (l) { l.classList.toggle('on', kind === 't' ? l.dataset.t === v : kind === 'b' ? l.dataset.b === String(v) : false); });
        svg.querySelectorAll('.cn-theme').forEach(function (g) { g.classList.toggle('on', kind === 't' ? g.dataset.t === v : kind === 'b' ? count[g.dataset.t][v] > 0 : false); });
        svg.querySelectorAll('.cn-book').forEach(function (g) { g.classList.toggle('on', kind === 'b' ? g.dataset.b === String(v) : kind === 't' ? count[v][+g.dataset.b] > 0 : false); });
      }
      function showTheme(id) {
        var t = themes.filter(function (x) { return x.id === id; })[0]; if (!t) return;
        highlight('t', id);
        document.getElementById('cn-detail').innerHTML = '<div class="cn-card" style="--tc:' + t.color + '"><h3><i></i>' + esc(t.name) + '</h3><p>' + esc(t.about) + '</p>' +
          bk.map(function (x, j) {
            var th = (x.m.themes || []).filter(function (y) { return y.id === id; })[0];
            if (!th) return '';
            return '<h4>' + (j + 1) + '. ' + esc(x.b.title) + ' <small>' + th.parts.length + ' parts</small></h4><ol class="twigs">' + th.parts.slice(0, 4).map(function (p) {
              var c = x.m.chapters.filter(function (cc) { return cc.n === p[0]; })[0], s = c && c.sections[p[1] - 1];
              return s ? '<li><a href="' + partHref(x.b.id, p[0], p[1]) + '"><span class="twig-title">' + esc(s.title) + '</span><span class="twig-gist">' + esc(s.gist) + '</span></a></li>' : '';
            }).join('') + '</ol>' + (th.parts.length > 4 ? '<a class="cn-more" href="#/read/' + encodeURIComponent(x.b.id) + '/themes">All ' + th.parts.length + ' in this book →</a>' : '');
          }).join('') + '</div>';
        document.getElementById('cn-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      function showBook(j) {
        var x = bk[j]; highlight('b', j);
        var ts = themes.filter(function (t) { return count[t.id][j]; }).sort(function (a, c) { return count[c.id][j] - count[a.id][j]; });
        document.getElementById('cn-detail').innerHTML = '<div class="cn-card"><h3>' + (j + 1) + '. ' + esc(x.b.title) + '</h3><p>' + esc(x.m.essence || '') + '</p>' +
          '<div class="cn-chips">' + ts.map(function (t) { return '<button class="chip" data-t="' + t.id + '"><i style="background:' + t.color + '"></i>' + esc(t.short || t.name) + '<span class="n">' + count[t.id][j] + '</span></button>'; }).join('') + '</div>' +
          '<a class="btn primary read-ch" href="#/read/' + encodeURIComponent(x.b.id) + '/river">Open its river map</a></div>';
        bindT(document.getElementById('cn-detail'));
        document.getElementById('cn-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      function bindT(root) {
        root.querySelectorAll('[data-t]').forEach(function (el) { if (el.tagName === 'line') return; el.addEventListener('click', function () { showTheme(el.dataset.t); }); });
      }
      bindT($view.querySelector('.cn')); bindT($view.querySelector('.cgrid')); var sh = $view.querySelector('.cn-shared'); if (sh) bindT(sh);
      $view.querySelectorAll('[data-b]').forEach(function (el) { if (el.tagName === 'line') return; el.addEventListener('click', function () { showBook(+el.dataset.b); }); });
      if (sel) showTheme(sel);
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load the connections. Check your connection.</p>'; });
  }

  /* ---------- Routing ---------- */
  function route() {
    var parts = (location.hash || '#/books').replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    var tab = ['books', 'audio', 'keywords', 'teachings'].indexOf(parts[0]) >= 0 ? parts[0] : 'books';
    stopListen();
    if (parts[0] === 'connections') {
      document.body.classList.remove('reading');
      document.querySelectorAll('.tab').forEach(function (a) { a.classList.toggle('active', a.dataset.tab === 'books'); });
      renderConnections(parts[1]);
      return;
    }
    if (parts[0] === 'search') {
      document.body.classList.remove('reading');
      document.querySelectorAll('.tab').forEach(function (a) { a.classList.toggle('active', a.dataset.tab === 'books'); });
      renderSearch(parts.slice(1).join('/'));
      return;
    }
    document.body.classList.toggle('reading', parts[0] === 'read' && /^\d+$/.test(parts[2] || ''));
    if (parts[0] === 'read') {
      document.querySelectorAll('.tab').forEach(function (a) { a.classList.toggle('active', a.dataset.tab === 'books'); });
      if (Object.prototype.hasOwnProperty.call(VIEWS, parts[2])) VIEWS[parts[2]](parts[1]);
      else parts[2] ? renderChapter(parts[1], +parts[2], parts[3] ? +parts[3] : 0) : renderContents(parts[1]);
      return;
    }
    stopScrollSave();
    document.querySelectorAll('.tab').forEach(function (a) { a.classList.toggle('active', a.dataset.tab === tab); });
    if (tab === 'books') renderBooks();
    else if (tab === 'audio') renderAudio();
    else if (tab === 'keywords') parts[1] ? renderKeyword(parts[1]) : renderKeywords();
    else parts[1] ? renderTeaching(parts[1]) : renderTeachings();
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function setHeader(t, s) { $title.textContent = t; $sub.textContent = s || ''; }

  /* ---------- Books tab ---------- */
  function filteredBooks() {
    var q = norm(ui.query.trim());
    return data.books.filter(function (b) {
      if (ui.filter === 'fav' && !state.favs[b.id]) return false;
      if (ui.filter === 'reading' && state.status[b.id] !== 'reading') return false;
      if (ui.filter === 'done' && state.status[b.id] !== 'done') return false;
      if (ui.filter === 'offline' && !savedOffline[b.id]) return false;
      if (q && norm(b.title).indexOf(q) < 0 && !keywordsOf(b).some(function (k) { var kw = kwById(k); return kw && norm(kw.name).indexOf(q) >= 0; })) return false;
      return true;
    });
  }

  function renderBooks() {
    var all = data.books.length;
    var gs = groups();
    setHeader('Books', all + ' books in ' + gs.length + ' groups');
    var count = function (f) { return data.books.filter(f).length; };
    var chips = [
      ['all', 'All', all],
      ['fav', '★ Favourites', count(function (b) { return state.favs[b.id]; })],
      ['reading', 'Reading', count(function (b) { return state.status[b.id] === 'reading'; })],
      ['done', 'Finished', count(function (b) { return state.status[b.id] === 'done'; })],
      ['offline', 'Offline', count(function (b) { return savedOffline[b.id]; })]
    ];
    var html = '<div class="search">' + ICON.search + '<input id="q" type="search" placeholder="Search titles or keywords" value="' + esc(ui.query) + '" autocomplete="off"></div>' +
      '<div class="chips">' + chips.map(function (c) {
        return '<button class="chip' + (ui.filter === c[0] ? ' on' : '') + '" data-filter="' + c[0] + '">' + c[1] + '<span class="n">' + c[2] + '</span></button>';
      }).join('') + '</div><div id="deep"></div><div id="idea-box"></div>' +
      '<a class="conn-link" id="conn-link" href="#/connections"><svg viewBox="0 0 24 24"><circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="12" cy="18" r="2.2"/><path d="M7 7l3.8 9M17 7l-3.8 9M7.2 6h9.6"/></svg><span><strong>Connections map</strong><small>See how ' + handBooks().length + ' mapped books link through shared ideas</small></span></a>' +
      '<div id="groups"></div>' +
      '<div class="row-actions"><button class="link-btn" id="manage-groups">Manage groups</button><button class="link-btn" id="expand-all">Expand all</button></div>';
    $view.innerHTML = html;
    renderGroupList();
    function updTop() {
      var q = ui.query.trim();
      document.getElementById('deep').innerHTML = q.length > 1 ? '<a class="btn deep-search" href="#/search/' + encodeURIComponent(q) + '">' + ICON.search + 'Search inside books for “' + esc(q) + '”</a>' : '';
      document.getElementById('idea-box').classList.toggle('hidden', !!q || ui.filter !== 'all');
      document.getElementById('conn-link').classList.toggle('hidden', !!q || ui.filter !== 'all' || handBooks().length < 2);
    }
    updTop();
    renderIdeaCard(document.getElementById('idea-box'));

    var input = document.getElementById('q');
    input.addEventListener('input', function () { ui.query = input.value; renderGroupList(); updTop(); });
    $view.querySelectorAll('[data-filter]').forEach(function (el) {
      el.addEventListener('click', function () { ui.filter = el.dataset.filter; renderBooks(); });
    });
    document.getElementById('manage-groups').addEventListener('click', openGroupManager);
    var exp = document.getElementById('expand-all');
    var anyOpen = gs.some(function (g) { return !state.collapsed[g.id]; });
    exp.textContent = anyOpen ? 'Collapse all' : 'Expand all';
    exp.addEventListener('click', function () {
      gs.forEach(function (g) { state.collapsed[g.id] = anyOpen; });
      save(); renderBooks();
    });
  }

  function renderGroupList() {
    var box = document.getElementById('groups');
    if (!box) return;
    var books = filteredBooks();
    var searching = ui.query.trim() || ui.filter !== 'all';
    var html = groups().map(function (g) {
      var list = books.filter(function (b) { return groupOf(b) === g.id; });
      if (!list.length && searching) return '';
      var collapsed = state.collapsed[g.id] && !searching;
      return '<section class="group' + (collapsed ? ' collapsed' : '') + '">' +
        '<button class="group-head" data-group="' + esc(g.id) + '"><span class="group-dot" style="background:' + g.color + '"></span>' +
        '<span class="group-name">' + esc(g.name) + '</span><span class="group-count">' + list.length + '</span>' + ICON.chev + '</button>' +
        (list.length ? '<ul class="book-list">' + list.map(bookRow).join('') + '</ul>' : '<ul class="book-list"><li class="book"><span class="book-meta">No books yet. Open a book and choose this group.</span></li></ul>') +
        '</section>';
    }).join('');
    box.innerHTML = html || '<p class="empty">No books match.</p>';
    box.querySelectorAll('[data-group]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.dataset.group;
        state.collapsed[id] = !state.collapsed[id]; save();
        el.parentNode.classList.toggle('collapsed', !!state.collapsed[id]);
      });
    });
    bindBookRows(box);
  }

  function bindBookRows(root) {
    root.querySelectorAll('[data-book]').forEach(function (el) {
      el.addEventListener('click', function () { openBook(el.dataset.book); });
    });
    root.querySelectorAll('[data-fav]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.dataset.fav;
        if (state.favs[id]) delete state.favs[id]; else state.favs[id] = 1;
        save(); el.classList.toggle('on', !!state.favs[id]);
        toast(state.favs[id] ? 'Added to favourites' : 'Removed from favourites');
      });
    });
  }

  /* ---------- Book sheet ---------- */
  function openBook(id) {
    var b = bookById[id];
    if (!b) return;
    var st = state.status[b.id] || 'none';
    var kws = keywordsOf(b);
    var html = '<h2>' + esc(b.title) + '</h2><p class="sub">' + esc(groupById(groupOf(b)).name) + ' · PDF · ' + mb(b.size) + '</p>' +
      '<div class="actions" style="margin-top:4px">' + (b.chapters
        ? '<a class="btn primary full" href="#/read/' + encodeURIComponent(b.id) + '" id="read-ch">Read by chapter</a><a class="btn full" href="' + pdfUrl(b) + '" target="_blank" rel="noopener" id="open-pdf">Open PDF</a>'
        : '<a class="btn primary full" href="' + pdfUrl(b) + '" target="_blank" rel="noopener" id="open-pdf">Open book</a>') + '</div>' +
      '<label class="field">Status</label><div class="seg" id="seg">' +
      [['none', 'Not started'], ['reading', 'Reading'], ['done', 'Finished']].map(function (s) {
        return '<button data-st="' + s[0] + '" class="' + (st === s[0] ? 'on' : '') + '">' + s[1] + '</button>';
      }).join('') + '</div>' +
      '<label class="field" for="grp">Group</label><select id="grp">' + groups().map(function (g) {
        return '<option value="' + esc(g.id) + '"' + (groupOf(b) === g.id ? ' selected' : '') + '>' + esc(g.name) + '</option>';
      }).join('') + '<option value="__new">+ New group…</option></select>' +
      '<label class="field">Keywords (tap to add or remove)</label><div class="kw-toggles">' + allKeywords().map(function (k) {
        return '<button class="chip' + (kws.indexOf(k.id) >= 0 ? ' on' : '') + '" data-kw="' + esc(k.id) + '">' + esc(k.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="actions">' +
      '<button class="btn" id="fav">' + (state.favs[b.id] ? '★ Favourite' : '☆ Favourite') + '</button>' +
      '<button class="btn" id="offline">' + (savedOffline[b.id] ? 'Remove offline copy' : 'Save for offline') + '</button>' +
      '</div>';
    openSheet(html);

    $sheet.querySelectorAll('[data-st]').forEach(function (el) {
      el.addEventListener('click', function () {
        if (el.dataset.st === 'none') delete state.status[b.id]; else state.status[b.id] = el.dataset.st;
        save();
        $sheet.querySelectorAll('[data-st]').forEach(function (x) { x.classList.toggle('on', x === el); });
        refreshBehind();
      });
    });
    document.getElementById('open-pdf').addEventListener('click', function () {
      if (!state.status[b.id]) { state.status[b.id] = 'reading'; save(); refreshBehind(); }
    });
    document.getElementById('grp').addEventListener('change', function (e) {
      var v = e.target.value;
      if (v === '__new') {
        var name = (prompt('Name of the new group') || '').trim();
        if (!name) { e.target.value = groupOf(b); return; }
        v = addGroup(name);
      }
      state.bookGroup[b.id] = v; save();
      toast('Moved to ' + groupById(v).name);
      refreshBehind(); openBook(b.id);
    });
    $sheet.querySelectorAll('[data-kw]').forEach(function (el) {
      el.addEventListener('click', function () {
        var list = keywordsOf(b).slice(), k = el.dataset.kw, i = list.indexOf(k);
        if (i >= 0) list.splice(i, 1); else list.push(k);
        state.bookKeywords[b.id] = list; save();
        el.classList.toggle('on', i < 0);
        refreshBehind();
      });
    });
    document.getElementById('fav').addEventListener('click', function (e) {
      if (state.favs[b.id]) delete state.favs[b.id]; else state.favs[b.id] = 1;
      save(); e.target.textContent = state.favs[b.id] ? '★ Favourite' : '☆ Favourite'; refreshBehind();
    });
    document.getElementById('offline').addEventListener('click', function (e) { toggleOffline(b, e.target); });
  }

  function toggleOffline(b, btn) {
    if (!('caches' in window)) { toast('Offline saving is not supported here'); return; }
    var url = new URL(pdfUrl(b), location.href).href;
    if (savedOffline[b.id]) {
      caches.open(PDF_CACHE).then(function (c) { return c.delete(url); }).then(function () {
        delete savedOffline[b.id]; btn.textContent = 'Save for offline'; toast('Offline copy removed'); refreshBehind();
      });
      return;
    }
    btn.textContent = 'Downloading…'; btn.disabled = true;
    caches.open(PDF_CACHE).then(function (c) {
      return Promise.all([c.add(url)].concat(b.chapters ? [c.add(new URL('data/chapters/' + encodeURIComponent(b.id) + '.json', location.href).href)] : []));
    }).then(function () {
      savedOffline[b.id] = true; btn.textContent = 'Remove offline copy'; toast('Saved. You can read it without internet.'); refreshBehind();
    }).catch(function () { btn.textContent = 'Save for offline'; toast('Download failed. Check your connection.'); })
      .then(function () { btn.disabled = false; });
  }

  function refreshOfflineList() {
    if (!('caches' in window)) return Promise.resolve();
    return caches.open(PDF_CACHE).then(function (c) { return c.keys(); }).then(function (reqs) {
      var have = {};
      reqs.forEach(function (r) { have[decodeURIComponent(r.url.split('/').pop())] = 1; });
      savedOffline = {};
      data.books.forEach(function (b) { if (have[b.file]) savedOffline[b.id] = true; });
    }).catch(function () {});
  }

  function addGroup(name) {
    var id = uid('g');
    state.customGroups.push({ id: id, name: name, color: CUSTOM_COLORS[state.customGroups.length % CUSTOM_COLORS.length] });
    save();
    return id;
  }

  function openGroupManager() {
    var gs = groups();
    var html = '<h2>Manage groups</h2><p class="sub">Rename, add or remove groups. Removing a group moves its books back to their default group and keeps its audio files. Books and Audio share these groups.</p>' +
      '<ul class="list-edit">' + gs.map(function (g) {
        var n = data.books.filter(function (b) { return groupOf(b) === g.id; }).length;
        return '<li><span class="group-dot" style="background:' + g.color + '"></span><span class="name">' + esc(g.name) + ' <span class="group-count">(' + n + ')</span></span>' +
          '<button class="mini" data-rename="' + esc(g.id) + '">Rename</button>' +
          '<button class="mini" data-del="' + esc(g.id) + '">Remove</button></li>';
      }).join('') + '</ul>' +
      '<div class="actions"><button class="btn primary" id="add-group">+ New group</button><button class="btn" id="reset-groups">Restore defaults</button></div>';
    openSheet(html);
    $sheet.querySelectorAll('[data-rename]').forEach(function (el) {
      el.addEventListener('click', function () {
        var g = groupById(el.dataset.rename);
        var name = (prompt('Rename group', g.name) || '').trim();
        if (!name) return;
        var c = state.customGroups.filter(function (x) { return x.id === g.id; })[0];
        if (c) c.name = name; else state.renamedGroups[g.id] = name;
        save(); refreshBehind(); openGroupManager();
      });
    });
    $sheet.querySelectorAll('[data-del]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.dataset.del, g = groupById(id);
        if (groups().length <= 1) { toast('Keep at least one group'); return; }
        if (!confirm('Remove the group "' + g.name + '"?')) return;
        state.customGroups = state.customGroups.filter(function (x) { return x.id !== id; });
        if (data.groups.some(function (d) { return d.id === id; })) state.deletedGroups.push(id);
        Object.keys(state.bookGroup).forEach(function (bid) { if (state.bookGroup[bid] === id) delete state.bookGroup[bid]; });
        save(); refreshBehind(); openGroupManager();
      });
    });
    document.getElementById('add-group').addEventListener('click', function () {
      var name = (prompt('Name of the new group') || '').trim();
      if (!name) return;
      addGroup(name); refreshBehind(); openGroupManager();
      toast('Group added. You can now move books or audio there.');
    });
    document.getElementById('reset-groups').addEventListener('click', function () {
      if (!confirm('Restore the original groups? Your own groups and moves will be cleared.')) return;
      state.customGroups = []; state.renamedGroups = {}; state.deletedGroups = []; state.bookGroup = {};
      save(); refreshBehind(); openGroupManager();
    });
  }

  /* ---------- Audio tab ----------
     Audio files picked from the phone are copied into IndexedDB and never leave the device.
     Details (name, group, position) and the file itself sit in separate stores, so listing stays fast. */
  var AUDIO_DB = 'osho-audio';
  var AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|weba|amr|3gp|wma)$/i;
  var AUDIO_RATES = [0.8, 1, 1.25, 1.5, 1.75, 2];
  var tracks = [], audioLoaded = false, audioDbP = null, audioBusy = '', audioQueue = Promise.resolve();
  var $audio = new Audio(), $abar = null, nowId = null, srcId = null, nowUrl = null, posSavedAt = 0;
  $audio.preload = 'metadata';

  function audioDb() {
    if (!audioDbP) {
      audioDbP = new Promise(function (res, rej) {
        var q = indexedDB.open(AUDIO_DB, 1);
        q.onupgradeneeded = function () { q.result.createObjectStore('tracks', { keyPath: 'id' }); q.result.createObjectStore('files'); };
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { rej(q.error); };
      });
      audioDbP.catch(function () { audioDbP = null; });
    }
    return audioDbP;
  }
  // Runs fn inside one transaction; resolves with the result of the request fn returns, once everything is saved.
  function audioTx(mode, fn) {
    return audioDb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(['tracks', 'files'], mode);
        var q = fn(tx.objectStore('tracks'), tx.objectStore('files'));
        tx.oncomplete = function () { res(q && q.result); };
        tx.onabort = tx.onerror = function () { rej(tx.error || new Error('storage')); };
      });
    });
  }
  function onAudioTab() { return /^#\/audio/.test(location.hash); }
  function loadAudio() {
    return audioTx('readonly', function (t) { return t.getAll(); }).then(function (list) { tracks = list || []; }).catch(function () {
      toast('Audio files cannot be saved in this browser');
    }).then(function () { audioLoaded = true; if (onAudioTab()) renderAudio(); });
  }
  function saveTrack(t) { return audioTx('readwrite', function (ts) { ts.put(t); }).catch(function () {}); }
  function clearAudio() {
    stopAudio();
    return audioTx('readwrite', function (t, f) { t.clear(); f.clear(); }).then(function () { tracks = []; });
  }
  function trackById(id) { return tracks.filter(function (t) { return t.id === id; })[0]; }
  // Tracks whose group was removed show up under "talks", or the first group left.
  function trackGroup(t) {
    var gs = groups(), has = function (id) { return gs.some(function (g) { return g.id === id; }); };
    return has(t.group) ? t.group : has('talks') ? 'talks' : gs[0].id;
  }
  function tracksIn(gid) {
    return tracks.filter(function (t) { return trackGroup(t) === gid; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); });
  }
  function clock(s) {
    s = Math.max(0, Math.floor(s || 0));
    var m = Math.floor(s / 60) % 60, hr = Math.floor(s / 3600), ss = ('0' + s % 60).slice(-2);
    return hr ? hr + ':' + ('0' + m).slice(-2) + ':' + ss : m + ':' + ss;
  }
  function isAudioFile(f) { return /^audio\//.test(f.type) || AUDIO_EXT.test(f.name); }

  // Opens the phone's file picker. With a group, files go there; for a folder, each folder becomes a group.
  function pickAudio(gid) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.className = 'hidden'; inp.id = 'audio-file';
    if (gid) inp.accept = 'audio/*,.mp3,.m4a,.m4b,.aac,.ogg,.opus,.wav,.flac'; else inp.webkitdirectory = true;
    var old = document.getElementById('audio-file'); if (old) old.remove();
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var files = [].slice.call(inp.files); inp.remove();
      closeSheet();
      if (files.length) audioQueue = audioQueue.then(function () { return addAudio(files, gid); });
    });
    inp.click();
  }
  function groupForFolder(file) {
    var dirs = (file.webkitRelativePath || '').split('/'), name = dirs.length > 1 ? dirs[dirs.length - 2] : 'Audio';
    var g = groups().filter(function (x) { return norm(x.name) === norm(name); })[0];
    return g ? g.id : addGroup(name);
  }
  function setAudioBusy(msg) {
    audioBusy = msg;
    var el = document.getElementById('au-busy');
    if (el) { el.textContent = msg; el.classList.toggle('hidden', !msg); }
  }
  function addAudio(files, gid) {
    var ok = files.filter(isAudioFile), added = 0, dup = 0, full = false, failed = 0;
    if (!ok.length) { toast('No audio files found there'); return Promise.resolve(); }
    // Ask the browser not to clear these files when the phone runs low on space.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    return ok.reduce(function (p, f, i) {
      return p.then(function () {
        if (full) return;
        if (tracks.some(function (t) { return t.file === f.name && t.size === f.size; })) { dup++; return; }
        setAudioBusy('Saving ' + (i + 1) + ' of ' + ok.length + ': ' + f.name);
        var t = { id: uid('a'), name: f.name.replace(/\.[^.]+$/, ''), file: f.name, size: f.size, group: gid || groupForFolder(f), pos: 0, dur: 0 };
        return audioTx('readwrite', function (ts, fs) { ts.put(t); fs.put(f, t.id); }).then(function () {
          tracks.push(t); added++; state.audioCollapsed[t.group] = false;
        }).catch(function (e) { if (e && e.name === 'QuotaExceededError') full = true; else failed++; });
      });
    }, Promise.resolve()).then(function () {
      save(); setAudioBusy('');
      if (onAudioTab() && !ui.sheetOpen) refreshBehind();
      var msg = [added + (added === 1 ? ' audio file added' : ' audio files added')];
      if (dup) msg.push(dup + ' already here');
      if (failed) msg.push(failed + ' could not be saved');
      if (full) msg.push('the phone has no space left for more');
      toast(msg.join(', '));
    });
  }

  function trackMeta(t) {
    if (!t.dur) return mb(t.size);
    return t.pos > 5 ? clock(t.pos) + ' of ' + clock(t.dur) : clock(t.dur) + ' · ' + mb(t.size);
  }
  function trackRow(t) {
    return '<li class="book track' + (t.id === nowId ? ' now' : '') + '" data-row="' + esc(t.id) + '">' +
      '<button class="book-main" data-play="' + esc(t.id) + '"><span class="tr-ic"></span>' +
      '<span class="book-text"><span class="book-title">' + esc(t.name) + '</span><span class="book-meta">' + esc(trackMeta(t)) + '</span></span></button>' +
      '<button class="star" data-edit="' + esc(t.id) + '" aria-label="Options for ' + esc(t.name) + '">' + ICON.more + '</button></li>';
  }
  function renderAudio() {
    var gs = groups(), total = tracks.reduce(function (n, t) { return n + t.size; }, 0);
    setHeader('Audio', !audioLoaded ? 'Loading…' : tracks.length ? tracks.length + (tracks.length === 1 ? ' file · ' : ' files · ') + mb(total) + ' on this phone' : 'Your own audio, by group');
    $view.innerHTML = '<button class="btn primary au-add" id="au-add">' + ICON.plus + 'Add audio files</button>' +
      '<p class="au-busy' + (audioBusy ? '' : ' hidden') + '" id="au-busy" role="status">' + esc(audioBusy) + '</p>' +
      (audioLoaded && !tracks.length ? '<p class="au-note">Pick audio from your phone and choose its group. Files are copied into this app, stay on this phone and play without internet.</p>' : '') +
      gs.map(function (g) {
        var list = tracksIn(g.id), shut = state.audioCollapsed[g.id] || !list.length;
        return '<section class="group' + (shut ? ' collapsed' : '') + '"><div class="au-head">' +
          '<button class="group-head" data-group="' + esc(g.id) + '"' + (list.length ? '' : ' disabled') + '><span class="group-dot" style="background:' + g.color + '"></span>' +
          '<span class="group-name">' + esc(g.name) + '</span><span class="group-count">' + list.length + '</span>' + (list.length ? ICON.chev : '') + '</button>' +
          '<button class="au-plus" data-addto="' + esc(g.id) + '" aria-label="Add audio to ' + esc(g.name) + '">' + ICON.plus + '</button></div>' +
          (list.length ? '<ul class="book-list">' + list.map(trackRow).join('') + '</ul>' : '') + '</section>';
      }).join('') +
      '<div class="row-actions"><button class="link-btn" id="manage-groups">Manage groups</button></div>';
    document.getElementById('au-add').addEventListener('click', openAddAudio);
    document.getElementById('manage-groups').addEventListener('click', openGroupManager);
    $view.querySelectorAll('[data-addto]').forEach(function (el) { el.addEventListener('click', function () { pickAudio(el.dataset.addto); }); });
    $view.querySelectorAll('[data-group]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.dataset.group;
        state.audioCollapsed[id] = !state.audioCollapsed[id]; save();
        el.closest('.group').classList.toggle('collapsed', !!state.audioCollapsed[id]);
      });
    });
    $view.querySelectorAll('[data-play]').forEach(function (el) { el.addEventListener('click', function () { playTrack(el.dataset.play); }); });
    $view.querySelectorAll('[data-edit]').forEach(function (el) { el.addEventListener('click', function () { openTrack(el.dataset.edit); }); });
    updateAudioBar();
  }
  function groupSelect(sel) {
    return '<select id="au-grp">' + groups().map(function (g) {
      return '<option value="' + esc(g.id) + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    }).join('') + '<option value="__new">+ New group…</option></select>';
  }
  // Calls back with the chosen group, creating it first when "New group" was picked.
  function bindGroupSelect(sel, cb) {
    var el = document.getElementById('au-grp'), cur = sel;
    el.addEventListener('change', function () {
      if (el.value === '__new') {
        var name = (prompt('Name of the new group') || '').trim();
        if (!name) { el.value = cur; return; }
        var id = addGroup(name);
        el.insertBefore(new Option(name, id), el.lastChild); el.value = id;
      }
      cur = el.value; cb(cur);
    });
  }
  function openAddAudio() {
    var gid = ui.audioGroup && groups().some(function (g) { return g.id === ui.audioGroup; }) ? ui.audioGroup : groups()[0].id;
    var folders = 'webkitdirectory' in document.createElement('input');
    openSheet('<h2>Add audio files</h2><p class="sub">You can select several files at once.</p>' +
      '<label class="field" for="au-grp">Group</label>' + groupSelect(gid) +
      '<div class="actions"><button class="btn primary full" id="au-files">Choose files</button></div>' +
      (folders ? '<label class="field">Already sorted in folders?</label><button class="btn au-wide" id="au-folder">Add a whole folder</button>' +
        '<p class="sub au-hint">Each folder becomes a group with the same name.</p>' : ''));
    bindGroupSelect(gid, function (v) { gid = ui.audioGroup = v; refreshBehind(); });
    document.getElementById('au-files').addEventListener('click', function () { pickAudio(gid); });
    if (folders) document.getElementById('au-folder').addEventListener('click', function () { pickAudio(null); });
  }
  function openTrack(id) {
    var t = trackById(id); if (!t) return;
    openSheet('<h2>' + esc(t.name) + '</h2><p class="sub">' + esc(t.file) + ' · ' + mb(t.size) + '</p>' +
      '<label class="field" for="au-name">Name</label><input type="text" id="au-name" value="' + esc(t.name) + '">' +
      '<label class="field" for="au-grp">Group</label>' + groupSelect(trackGroup(t)) +
      '<div class="actions"><button class="btn danger" id="au-del">Remove</button><button class="btn primary" id="au-done">Done</button></div>');
    var name = document.getElementById('au-name');
    name.addEventListener('change', function () {
      if (!name.value.trim()) { name.value = t.name; return; }
      t.name = name.value.trim(); saveTrack(t); refreshBehind();
    });
    bindGroupSelect(trackGroup(t), function (v) {
      t.group = v; state.audioCollapsed[v] = false; save(); saveTrack(t);
      toast('Moved to ' + groupById(v).name); refreshBehind();
    });
    document.getElementById('au-done').addEventListener('click', closeSheet);
    document.getElementById('au-del').addEventListener('click', function () {
      if (!confirm('Remove "' + t.name + '" from the app? The original file on your phone is not touched.')) return;
      if (nowId === id) stopAudio();
      audioTx('readwrite', function (ts, fs) { ts.delete(id); fs.delete(id); }).then(function () {
        tracks = tracks.filter(function (x) { return x.id !== id; });
        closeSheet(); refreshBehind(); toast('Removed');
      }).catch(function () { toast('Could not remove this file'); });
    });
  }

  /* Audio player: keeps playing while you move around the app, and from the lock screen. */
  function savePos() {
    var t = trackById(nowId);
    // srcId: while a new track is loading, the player still holds the previous one.
    if (!t || srcId !== nowId || $audio.readyState < 1) return;
    t.pos = $audio.ended ? 0 : $audio.currentTime;
    if (isFinite($audio.duration)) t.dur = $audio.duration;
    posSavedAt = Date.now(); saveTrack(t);
    var m = $view.querySelector('[data-row="' + t.id + '"] .book-meta'); if (m) m.textContent = trackMeta(t);
  }
  function startAudio() {
    var p = $audio.play();
    if (p) p.catch(function (e) { if (e.name === 'NotAllowedError') updateAudioBar(); });
  }
  function toggleAudio() { if ($audio.paused) { stopListen(); startAudio(); } else $audio.pause(); }
  function playTrack(id) {
    if (id === nowId) { toggleAudio(); return; }
    var t = trackById(id); if (!t) return;
    savePos(); stopListen(); $audio.pause(); nowId = id;
    audioTx('readonly', function (ts, fs) { return fs.get(id); }).then(function (blob) {
      if (nowId !== id) return;
      if (!blob) throw new Error('missing');
      if (nowUrl) URL.revokeObjectURL(nowUrl);
      nowUrl = URL.createObjectURL(blob);
      $audio.src = nowUrl; srcId = id;
      $audio.playbackRate = $audio.defaultPlaybackRate = state.audioRate;
      if ('mediaSession' in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: groupById(trackGroup(t)).name, album: 'Osho Books',
          artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
      }
      startAudio();
    }).catch(function () { if (nowId === id) { stopAudio(); toast('Could not open this audio file'); } });
    updateAudioBar();
  }
  function stopAudio() {
    savePos(); $audio.pause(); nowId = srcId = null;
    $audio.removeAttribute('src'); $audio.load();
    if (nowUrl) { URL.revokeObjectURL(nowUrl); nowUrl = null; }
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
    updateAudioBar();
  }
  function seekAudio(s) {
    if ($audio.readyState < 1) return;
    $audio.currentTime = Math.max(0, isFinite($audio.duration) ? Math.min($audio.duration, s) : s);
  }
  function nextTrack(d) {
    var t = trackById(nowId); if (!t) return null;
    var list = tracksIn(trackGroup(t));
    return list[list.indexOf(t) + d] || null;
  }
  function audioBar() {
    if ($abar) return $abar;
    $abar = document.createElement('div');
    $abar.className = 'player audio-bar hidden';
    $abar.innerHTML = '<input class="ab-seek" type="range" min="0" max="1000" value="0" aria-label="Position">' +
      '<button class="ab-back" aria-label="Back 15 seconds">−15</button><button class="pl-play"></button><button class="ab-fwd" aria-label="Forward 30 seconds">+30</button>' +
      '<span class="pl-label"><span class="ab-name"></span><small class="ab-time"></small></span>' +
      '<button class="pl-rate" aria-label="Speed"></button><button class="ab-stop" aria-label="Close player">✕</button>';
    document.body.appendChild($abar);
    var on = function (sel, fn) { $abar.querySelector(sel).addEventListener('click', fn); };
    on('.pl-play', toggleAudio);
    on('.ab-back', function () { seekAudio($audio.currentTime - 15); });
    on('.ab-fwd', function () { seekAudio($audio.currentTime + 30); });
    on('.ab-stop', stopAudio);
    on('.pl-rate', function () {
      state.audioRate = AUDIO_RATES[(AUDIO_RATES.indexOf(state.audioRate) + 1) % AUDIO_RATES.length];
      $audio.playbackRate = $audio.defaultPlaybackRate = state.audioRate; save(); updateAudioBar();
    });
    $abar.querySelector('.ab-seek').addEventListener('input', function (e) {
      if (isFinite($audio.duration)) seekAudio(e.target.value / 1000 * $audio.duration);
    });
    return $abar;
  }
  function updateAudioTime() {
    if (!$abar) return;
    var d = isFinite($audio.duration) ? $audio.duration : 0;
    $abar.querySelector('.ab-time').textContent = clock($audio.currentTime) + (d ? ' / ' + clock(d) : '');
    $abar.querySelector('.ab-seek').value = d ? Math.round($audio.currentTime / d * 1000) : 0;
  }
  function updateAudioBar() {
    var t = trackById(nowId);
    // The read-aloud player uses the same spot, so this bar steps aside while it is open.
    document.body.classList.toggle('has-audio', !!t && !listen);
    if (t || $abar) audioBar().classList.toggle('hidden', !t || !!listen);
    $view.querySelectorAll('[data-row]').forEach(function (el) {
      var now = el.dataset.row === nowId;
      el.classList.toggle('now', now);
      el.querySelector('.tr-ic').innerHTML = now && !$audio.paused ? ICON.pause : ICON.play;
    });
    if (!t) return;
    $abar.querySelector('.pl-play').innerHTML = $audio.paused ? ICON.play : ICON.pause;
    $abar.querySelector('.pl-play').setAttribute('aria-label', $audio.paused ? 'Play' : 'Pause');
    $abar.querySelector('.ab-name').textContent = t.name;
    $abar.querySelector('.pl-rate').textContent = state.audioRate + '×';
    updateAudioTime();
  }
  $audio.addEventListener('loadedmetadata', function () {
    var t = trackById(nowId);
    if (t && t.pos > 5 && (!isFinite($audio.duration) || t.pos < $audio.duration - 5)) $audio.currentTime = t.pos;
    updateAudioBar();
  });
  $audio.addEventListener('play', updateAudioBar);
  $audio.addEventListener('pause', function () { savePos(); updateAudioBar(); });
  $audio.addEventListener('timeupdate', function () {
    updateAudioTime();
    if (!$audio.paused && Date.now() - posSavedAt > 5000) savePos();
  });
  $audio.addEventListener('ended', function () {
    savePos();
    var n = nextTrack(1);
    if (n) playTrack(n.id); else updateAudioBar();
  });
  $audio.addEventListener('error', function () {
    if (!nowId || srcId !== nowId) return;
    stopAudio(); toast('This phone cannot play that audio format');
  });
  if ('mediaSession' in navigator) {
    [['play', toggleAudio], ['pause', toggleAudio],
      ['seekbackward', function () { seekAudio($audio.currentTime - 15); }], ['seekforward', function () { seekAudio($audio.currentTime + 30); }],
      ['seekto', function (e) { seekAudio(e.seekTime); }],
      ['previoustrack', function () { var t = nextTrack(-1); if (t) playTrack(t.id); else seekAudio(0); }],
      ['nexttrack', function () { var t = nextTrack(1); if (t) playTrack(t.id); }]
    ].forEach(function (a) { try { navigator.mediaSession.setActionHandler(a[0], a[1]); } catch (e) { /* action not supported here */ } });
  }

  /* ---------- Keywords tab ---------- */
  function renderKeywords() {
    var kws = allKeywords();
    setHeader('Keywords', kws.length + ' themes across the books');
    var q = norm(ui.kwQuery.trim());
    var list = kws.map(function (k) { return { k: k, n: booksForKeyword(k.id).length }; })
      .filter(function (x) { return !q || norm(x.k.name + ' ' + (x.k.about || '')).indexOf(q) >= 0; })
      .sort(function (a, b) { return b.n - a.n || a.k.name.localeCompare(b.k.name); });
    $view.innerHTML = '<div class="search">' + ICON.search + '<input id="kq" type="search" placeholder="Search keywords" value="' + esc(ui.kwQuery) + '" autocomplete="off"></div>' +
      '<div class="kw-grid">' + list.map(function (x) {
        return '<button class="kw-card" data-k="' + esc(x.k.id) + '"><h3>' + esc(x.k.name) + '</h3><p>' + esc(x.k.about || '') + '</p><span class="count">' + x.n + ' book' + (x.n === 1 ? '' : 's') + '</span></button>';
      }).join('') + '</div>' +
      (list.length ? '' : '<p class="empty">No keyword matches.</p>') +
      '<div class="row-actions"><button class="link-btn" id="add-kw">+ New keyword</button></div>';
    var input = document.getElementById('kq');
    input.addEventListener('input', function () {
      ui.kwQuery = input.value; var pos = input.selectionStart; renderKeywords();
      var n = document.getElementById('kq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {}
    });
    $view.querySelectorAll('[data-k]').forEach(function (el) {
      el.addEventListener('click', function () { go('#/keywords/' + encodeURIComponent(el.dataset.k)); });
    });
    document.getElementById('add-kw').addEventListener('click', function () { editKeyword(null); });
  }

  function editKeyword(id) {
    var k = id ? state.customKeywords.filter(function (x) { return x.id === id; })[0] : null;
    openSheet('<h2>' + (k ? 'Edit keyword' : 'New keyword') + '</h2><p class="sub">Add your own theme, then tag books with it from any book.</p>' +
      '<label class="field" for="kn">Name</label><input type="text" id="kn" value="' + esc(k ? k.name : '') + '" maxlength="40">' +
      '<label class="field" for="ka">What it means to you (optional)</label><textarea id="ka" style="min-height:90px">' + esc(k ? k.about : '') + '</textarea>' +
      '<div class="actions"><button class="btn primary" id="kw-save">Save</button>' + (k ? '<button class="btn danger" id="kw-del">Delete</button>' : '<button class="btn" id="kw-cancel">Cancel</button>') + '</div>');
    document.getElementById('kw-save').addEventListener('click', function () {
      var name = document.getElementById('kn').value.trim();
      if (!name) { toast('Give the keyword a name'); return; }
      var about = document.getElementById('ka').value.trim();
      if (k) { k.name = name; k.about = about; } else { k = { id: uid('k'), name: name, about: about }; state.customKeywords.push(k); }
      save(); closeSheet(); route();
    });
    var del = document.getElementById('kw-del');
    if (del) del.addEventListener('click', function () {
      if (!confirm('Delete this keyword?')) return;
      state.customKeywords = state.customKeywords.filter(function (x) { return x.id !== k.id; });
      Object.keys(state.bookKeywords).forEach(function (b) { state.bookKeywords[b] = state.bookKeywords[b].filter(function (x) { return x !== k.id; }); });
      save(); closeSheet(); go('#/keywords');
    });
    var cancel = document.getElementById('kw-cancel');
    if (cancel) cancel.addEventListener('click', closeSheet);
  }

  function renderKeyword(id) {
    var k = kwById(id);
    if (!k) { go('#/keywords'); return; }
    var books = booksForKeyword(id);
    var teach = data.teachings.filter(function (t) { return t.keywords.indexOf(id) >= 0; });
    var custom = state.customKeywords.some(function (x) { return x.id === id; });
    setHeader('Keywords', k.name);
    $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'All keywords</button>' +
      '<div class="hero"><h2>' + esc(k.name) + '</h2>' + (k.about ? '<p class="tagline">' + esc(k.about) + '</p>' : '') +
      (custom ? '<div class="row-actions"><button class="link-btn" id="edit-kw">Edit keyword</button></div>' : '') + '</div>' +
      (teach.length ? '<h3 class="section-title">Teachings</h3>' + teach.map(teachCard).join('') : '') +
      '<h3 class="section-title">Books (' + books.length + ')</h3>' +
      (books.length ? '<div class="group"><ul class="book-list" style="border-top:0">' + books.map(bookRow).join('') + '</ul></div>'
        : '<p class="empty">No books tagged yet. Open a book on the Books tab and tap this keyword to tag it.</p>');
    document.getElementById('back').addEventListener('click', function () { go('#/keywords'); });
    var ek = document.getElementById('edit-kw');
    if (ek) ek.addEventListener('click', function () { editKeyword(id); });
    bindTeachCards($view);
    bindBookRows($view);
  }

  /* ---------- Teachings tab ---------- */
  function teachCard(t) {
    var n = data.teachings.indexOf(t) + 1;
    return '<button class="t-card" data-t="' + esc(t.id) + '"><span class="t-num">' + n + '</span><span><h3>' + esc(t.title) + '</h3><p>' + esc(t.tagline) + '</p></span></button>';
  }
  function bindTeachCards(root) {
    root.querySelectorAll('[data-t]').forEach(function (el) {
      el.addEventListener('click', function () { go('#/teachings/' + encodeURIComponent(el.dataset.t)); });
    });
  }

  function renderTeachings() {
    setHeader('Teachings', data.teachings.length + ' core teachings, and your own notes');
    var notes = state.notes.slice().sort(function (a, b) { return b.updated - a.updated; });
    $view.innerHTML = data.teachings.map(teachCard).join('') +
      '<h3 class="section-title">My notes</h3>' +
      (notes.length ? notes.map(function (n) {
        return '<div class="note-card"><h3>' + esc(n.title || 'Untitled') + '</h3><p>' + esc(n.text) + '</p>' +
          '<div class="meta"><span>' + new Date(n.updated).toLocaleDateString() + '</span><button class="link-btn" data-note="' + esc(n.id) + '">Edit</button></div></div>';
      }).join('') : '<p class="empty" style="padding:14px">Write down a teaching or line that touched you while reading.</p>') +
      '<div class="row-actions"><button class="link-btn" id="add-note">+ New note</button></div>' +
      '<p class="sub" style="font-size:12.5px;color:var(--ink-2);margin:18px 4px 0">Teachings here are short summaries in plain words, not quotations. Read the books for Osho\'s own words.</p>';
    bindTeachCards($view);
    document.getElementById('add-note').addEventListener('click', function () { editNote(null); });
    $view.querySelectorAll('[data-note]').forEach(function (el) { el.addEventListener('click', function () { editNote(el.dataset.note); }); });
  }

  function editNote(id) {
    var n = id ? state.notes.filter(function (x) { return x.id === id; })[0] : null;
    openSheet('<h2>' + (n ? 'Edit note' : 'New note') + '</h2>' +
      '<label class="field" for="nt">Title</label><input type="text" id="nt" value="' + esc(n ? n.title : '') + '" placeholder="e.g. On watching the mind">' +
      '<label class="field" for="nx">Note</label><textarea id="nx" placeholder="What did you understand or want to remember?">' + esc(n ? n.text : '') + '</textarea>' +
      '<div class="actions"><button class="btn primary" id="n-save">Save</button>' + (n ? '<button class="btn danger" id="n-del">Delete</button>' : '<button class="btn" id="n-cancel">Cancel</button>') + '</div>');
    document.getElementById('n-save').addEventListener('click', function () {
      var title = document.getElementById('nt').value.trim(), text = document.getElementById('nx').value.trim();
      if (!title && !text) { toast('The note is empty'); return; }
      if (n) { n.title = title; n.text = text; n.updated = Date.now(); }
      else state.notes.push({ id: uid('n'), title: title, text: text, updated: Date.now() });
      save(); closeSheet(); route();
    });
    var del = document.getElementById('n-del');
    if (del) del.addEventListener('click', function () {
      if (!confirm('Delete this note?')) return;
      state.notes = state.notes.filter(function (x) { return x.id !== n.id; }); save(); closeSheet(); route();
    });
    var c = document.getElementById('n-cancel');
    if (c) c.addEventListener('click', closeSheet);
  }

  function renderTeaching(id) {
    var t = data.teachings.filter(function (x) { return x.id === id; })[0];
    if (!t) { go('#/teachings'); return; }
    setHeader('Teachings', t.title);
    var books = t.books.map(function (b) { return bookById[b]; }).filter(Boolean);
    $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'All teachings</button>' +
      '<div class="hero"><h2>' + esc(t.title) + '</h2><p class="tagline">' + esc(t.tagline) + '</p></div>' +
      '<div class="prose">' + t.summary.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>' +
      '<div class="practice"><h3>Try this</h3><ol>' + t.practice.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ol></div>' +
      '<h3 class="section-title">Keywords</h3><div class="chips" style="flex-wrap:wrap">' + t.keywords.map(function (k) {
        var kw = kwById(k); return kw ? '<button class="chip" data-k="' + esc(k) + '">' + esc(kw.name) + '</button>' : '';
      }).join('') + '</div>' +
      '<h3 class="section-title">Read more</h3><div class="group"><ul class="book-list" style="border-top:0">' + books.map(bookRow).join('') + '</ul></div>';
    document.getElementById('back').addEventListener('click', function () { go('#/teachings'); });
    $view.querySelectorAll('[data-k]').forEach(function (el) { el.addEventListener('click', function () { go('#/keywords/' + encodeURIComponent(el.dataset.k)); }); });
    bindBookRows($view);
  }


  /* ---------- Chapter reader ---------- */
  var chapterCache = {};
  function loadChapters(id) {
    if (chapterCache[id]) return Promise.resolve(chapterCache[id]);
    var base = 'data/chapters/' + encodeURIComponent(id);
    return Promise.all([
      getJson(base + '.json'),
      getJson(base + '.map.json').catch(function () { return null; })
    ]).then(function (r) {
      var d = r[0];
      if (r[1]) r[1].chapters.forEach(function (m) { var c = d.chapters[m.n - 1]; if (c) { c.key = m.key; c.sections = m.sections; } });
      d.essence = r[1] && r[1].essence;
      d.themes = (r[1] && r[1].themes) || null;
      d.stories = (r[1] && r[1].stories) || null;
      d.questions = (r[1] && r[1].questions) || null;
      d.auto = !!(r[1] && r[1].auto);
      chapterCache[id] = d; return d;
    });
  }
  function readInfo(id) { return state.reading[id] || (state.reading[id] = { last: 0, done: [], pos: {} }); }

  function renderContents(id) {
    var b = bookById[id];
    stopScrollSave();
    if (!b || !b.chapters) { go('#/books'); return; }
    setHeader(b.title, 'Loading chapters…');
    $view.innerHTML = '<p class="empty">Loading…</p>';
    var want = location.hash;
    loadChapters(id).then(function (d) {
      if (location.hash !== want) return;
      var info = readInfo(id);
      var hasMap = d.chapters.some(function (c) { return c.sections; });
      var mins = d.chapters.reduce(function (a, c) { return a + c.minutes; }, 0);
      setHeader(b.title, d.chapters.length + ' chapters · about ' + Math.round(mins / 60) + ' hours');
      var cont = info.last ? d.chapters.filter(function (c) { return c.n === info.last; })[0] : null;
      $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'Books</button>' +
        '<div class="hero book-hero">' + coverHtml(b) + '<div><h2>' + esc(b.title) + '</h2><p class="tagline">' + esc(d.about || '') + '</p>' +
        '<p class="progress-line">' + info.done.length + ' of ' + d.chapters.length + ' chapters read</p></div></div>' +
        '<a class="btn primary full continue" href="#/read/' + encodeURIComponent(id) + '/' + (cont ? cont.n : 1) + '">' +
        (cont ? 'Continue: Chapter ' + cont.n + ', ' + esc(cont.title) : 'Start reading: Chapter 1') + '</a>' +
        (d.essence ? '<div class="essence"><span>The book in one line</span>' + esc(d.essence) + '</div>' : '') +
        viewSwitch(id, 'tree', d) +
        '<div class="row-actions"><h3 class="section-title" style="margin:18px 4px 10px">' + (hasMap ? 'Book map' : 'Chapters') + '</h3>' +
        (hasMap ? '<button class="link-btn" id="tree-all">Open all</button>' : '') + '</div>' +
        (d.auto ? '<p class="auto-note">Parts here were found automatically, from the questions and sutras in each talk. A hand-made map with themes and stories comes later.</p>' : '') +
        '<ol class="toc tree">' + d.chapters.map(function (c) {
          var done = info.done.indexOf(c.n) >= 0, href = '#/read/' + encodeURIComponent(id) + '/' + c.n;
          var head = '<span class="toc-n">' + (done ? '✓' : c.n) + '</span><span class="toc-text"><span class="toc-title">' + esc(c.title) + '</span>' +
            '<span class="toc-meta">' + esc(c.date.replace(/ in .*$/, '')) + (c.date ? ' · ' : '') + c.minutes + ' min' +
            (c.sections ? ' · ' + c.sections.length + ' parts' : '') + '</span></span>';
          if (!c.sections) return '<li><a href="' + href + '" class="' + (done ? 'done' : '') + '">' + head + '</a></li>';
          return '<li><details' + (openCh[id + '/' + c.n] ? ' open' : '') + ' data-ch="' + c.n + '"><summary class="' + (done ? 'done' : '') + '">' + head + ICON.chev + '</summary>' +
            '<div class="branch"><p class="key-idea">' + esc(c.key) + '</p>' +
            '<ol class="twigs">' + c.sections.map(function (s, k) {
              return '<li><a href="' + href + '/' + (k + 1) + '"><span class="twig-title">' + esc(s.title) + '</span><span class="twig-gist">' + esc(s.gist) + '</span></a></li>';
            }).join('') + '</ol>' +
            '<a class="btn primary read-ch" href="' + href + '">Read chapter ' + c.n + '</a></div></details></li>';
        }).join('') + '</ol>';
      document.getElementById('back').addEventListener('click', function () { go('#/books'); });
      $view.querySelectorAll('details[data-ch]').forEach(function (el) {
        el.addEventListener('toggle', function () { openCh[id + '/' + el.dataset.ch] = el.open; });
      });
      var ta = document.getElementById('tree-all');
      if (ta) ta.addEventListener('click', function () {
        var all = $view.querySelectorAll('details[data-ch]'), anyClosed = [].some.call(all, function (x) { return !x.open; });
        all.forEach(function (x) { x.open = anyClosed; });
        ta.textContent = anyClosed ? 'Close all' : 'Open all';
      });
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load the chapters. Check your connection.</p>'; });
  }

  var openCh = {};
  var scrollSaver = null;
  function stopScrollSave() { if (scrollSaver) { window.removeEventListener('scroll', scrollSaver); scrollSaver = null; } }

  function renderChapter(id, n, sec) {
    var b = bookById[id];
    stopScrollSave();
    if (!b || !b.chapters) { go('#/books'); return; }
    var want = location.hash;
    loadChapters(id).then(function (d) {
      if (location.hash !== want) return;
      var c = d.chapters.filter(function (x) { return x.n === n; })[0];
      if (!c) { go('#/read/' + encodeURIComponent(id)); return; }
      var info = readInfo(id); info.last = n; save();
      var total = d.chapters.length;
      setHeader('Chapter ' + n + ' of ' + total, b.title);
      var prev = n > 1 ? d.chapters[n - 2] : null, next = n < total ? d.chapters[n] : null;
      var link = function (x) { return '#/read/' + encodeURIComponent(id) + '/' + x.n; };
      var secAt = {};
      (c.sections || []).forEach(function (s, k) { secAt[s.at] = k + 1; });
      $view.innerHTML =
        '<div class="reader-bar"><button class="back" id="toc">' + ICON.back + 'Contents</button>' +
        '<span class="font-ctl"><button id="listen" aria-label="Listen to this chapter"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg></button><button id="fs-down" aria-label="Smaller text">A−</button><button id="fs-up" aria-label="Larger text">A+</button></span></div>' +
        '<div class="seg read-lang" role="group" aria-label="Reading language">' + [['en', 'English'], ['hi', 'हिंदी'], ['both', 'Both']].map(function (x) {
          return '<button data-rl="' + x[0] + '" class="' + (readLang() === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<article class="reader" style="font-size:' + state.fontSize + 'px">' +
        '<p class="ch-kicker">Chapter ' + n + '</p><h2 class="ch-title">' + esc(c.title) + '</h2>' +
        '<p class="ch-meta">' + esc(c.date) + (c.date ? ' · ' : '') + c.minutes + ' min read</p>' +
        (c.sections ? '<div class="in-chapter"><p class="key-idea">' + esc(c.key) + '</p><details><summary>' + c.sections.length + ' parts in this chapter' + ICON.chev + '</summary><ol class="twigs">' +
          c.sections.map(function (s, k) { return '<li><a href="#" data-jump="' + (k + 1) + '"><span class="twig-title">' + esc(s.title) + '</span><span class="twig-gist">' + esc(s.gist) + '</span></a></li>'; }).join('') +
          '</ol></details></div>' : '') +
        c.blocks.map(function (bl, i) {
          var hk = secAt[i];
          var head = hk ? '<h3 class="sec-head" id="sec-' + hk + '"><small>Part ' + hk + '</small>' + esc(c.sections[hk - 1].title) + '</h3>' : '';
          return head + (bl.type === 'sutra'
            ? '<blockquote class="sutra">' + sentenceCase(bl.lines).map(esc).join('<br>') + '</blockquote>'
            : '<p>' + esc(bl.text) + '</p>');
        }).join('') + '</article>' +
        '<div class="ch-nav">' +
        (prev ? '<a class="btn" href="' + link(prev) + '"><small>Previous</small>' + esc(prev.title) + '</a>' : '<span></span>') +
        (next ? '<a class="btn primary" id="next-ch" href="' + link(next) + '"><small>Next</small>' + esc(next.title) + '</a>'
          : '<a class="btn primary" id="next-ch" href="#/read/' + encodeURIComponent(id) + '"><small>Finished</small>Back to contents</a>') +
        '</div>' +
        '<div class="read-progress"><span id="rp"></span></div>' +
        (c.sections ? '<button class="fab" id="parts-btn" aria-label="Parts of this chapter"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h11M4 18h7"/></svg></button>' : '');

      var article = $view.querySelector('.reader');
      function setFont(delta) {
        state.fontSize = Math.max(14, Math.min(26, state.fontSize + delta)); save();
        article.style.fontSize = state.fontSize + 'px';
      }
      document.getElementById('fs-down').addEventListener('click', function () { setFont(-1); });
      document.getElementById('fs-up').addEventListener('click', function () { setFont(1); });
      document.getElementById('toc').addEventListener('click', function () { go('#/read/' + encodeURIComponent(id)); });
      document.getElementById('listen').addEventListener('click', function () { startListen(article, c.title); });
      $view.querySelectorAll('[data-rl]').forEach(function (bt) {
        bt.addEventListener('click', function () {
          state.readLang = bt.dataset.rl; save();
          $view.querySelectorAll('[data-rl]').forEach(function (x) { x.classList.toggle('on', x === bt); });
          applyReadLang(article);
        });
      });
      if (readLang() !== 'en') applyReadLang(article);
      document.getElementById('next-ch').addEventListener('click', function () { markDone(); });
      function jump(k) {
        var h = document.getElementById('sec-' + k);
        if (h) window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 76);
      }
      $view.querySelectorAll('[data-jump]').forEach(function (a) {
        a.addEventListener('click', function (e) { e.preventDefault(); jump(+a.dataset.jump); });
      });
      var heads = [].slice.call($view.querySelectorAll('.sec-head'));
      var pb = document.getElementById('parts-btn');
      if (pb) pb.addEventListener('click', function () {
        var cur = currentSec();
        openSheet('<h2>' + esc(c.title) + '</h2><p class="sub">' + esc(c.key) + '</p><ol class="twigs sheet-twigs">' + c.sections.map(function (s, k) {
          return '<li><a href="#" data-go="' + (k + 1) + '" class="' + (cur === k + 1 ? 'here' : '') + '"><span class="twig-title">' + (k + 1) + '. ' + esc(s.title) + '</span><span class="twig-gist">' + esc(s.gist) + '</span></a></li>';
        }).join('') + '</ol>');
        $sheet.querySelectorAll('[data-go]').forEach(function (a) {
          a.addEventListener('click', function (e) { e.preventDefault(); var k = +a.dataset.go; closeSheet(); setTimeout(function () { jump(k); }, 60); });
        });
      });
      function currentSec() {
        var k = 0;
        for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top < 120) k = i + 1; else break; }
        return k;
      }
      var lastSec = -1;

      function markDone() { if (info.done.indexOf(n) < 0) { info.done.push(n); save(); } }
      var bar = document.getElementById('rp'), t = 0;
      scrollSaver = function () {
        var max = document.documentElement.scrollHeight - innerHeight;
        var r = max > 0 ? Math.min(1, scrollY / max) : 1;
        bar.style.width = (r * 100) + '%';
        if (max > 0 && r > 0.97) markDone();
        if (heads.length) {
          var k = currentSec();
          if (k !== lastSec) { lastSec = k; $sub.textContent = k ? 'Part ' + k + ': ' + c.sections[k - 1].title : b.title; }
        }
        clearTimeout(t); t = setTimeout(function () { info.pos[n] = r; save(); }, 300);
      };
      window.addEventListener('scroll', scrollSaver, { passive: true });
      var r0 = info.pos[n] || 0;
      requestAnimationFrame(function () {
        if (sec) { jump(sec); scrollSaver(); return; }
        window.scrollTo(0, r0 > 0.02 && r0 < 0.97 ? r0 * (document.documentElement.scrollHeight - innerHeight) : 0);
        if (r0 > 0.02 && r0 < 0.97) toast('Back where you left off');
        scrollSaver();
      });
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load this chapter. Check your connection.</p>'; });
  }


  /* ---------- Book views: river journey and themes ---------- */
  function viewSwitch(id, cur, d) {
    if (!d.chapters.some(function (c) { return c.sections; })) return '';
    var base = '#/read/' + encodeURIComponent(id);
    var v = [['tree', 'Tree', base], ['river', 'River map', base + '/river']];
    if (d.themes) v.push(['themes', 'Themes', base + '/themes']);
    v.push(['cards', 'Quick cards', base + '/cards']);
    if (d.stories) v.push(['stories', 'Stories', base + '/stories']);
    v.push(['sutras', 'Sutras', base + '/sutras'], ['daily', 'Daily', base + '/daily']);
    return '<nav class="seg views">' + v.map(function (x) {
      return '<a href="' + x[2] + '" class="' + (x[0] === cur ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('') + '</nav>';
  }
  var VIEWS = {
    river: function (id) { renderRiver(id); },
    themes: function (id) { renderThemes(id); },
    cards: function (id) { renderCards(id); },
    stories: function (id) { renderStories(id); },
    sutras: function (id) { renderSutras(id); },
    daily: function (id) { renderDaily(id); }
  };
  function flatParts(d) {
    var out = [];
    d.chapters.forEach(function (c) { (c.sections || []).forEach(function (s, k) { out.push({ c: c, k: k + 1, s: s }); }); });
    return out;
  }
  function partThemes(d, n, k) {
    return (d.themes || []).filter(function (t) { return t.parts.some(function (p) { return p[0] === n && p[1] === k; }); });
  }
  function dots(ts) {
    return ts.length ? '<div class="theme-dots">' + ts.map(function (t) { return '<span style="background:' + t.color + '" title="' + esc(t.name) + '"></span>'; }).join('') + '</div>' : '';
  }
  var PROPER = { i: 'I', tao: 'Tao', chuang: 'Chuang', tzu: 'Tzu', hui: 'Hui', liang: 'Liang', confucius: 'Confucius', sung: 'Sung', hu: 'Hu' };
  function sentenceCase(lines) {
    var start = true;
    return lines.map(function (l) {
      var s = l.toLowerCase().replace(/[a-z’']+/g, function (w) { return PROPER[w] || w; });
      s = s.replace(/[a-zA-Z]/g, function (ch, i) {
        var before = s.slice(0, i);
        if (start && /^[\s"“”‘’'(]*$/.test(before)) return ch.toUpperCase();
        return ch;
      });
      s = s.replace(/([.?!:]["”’]?\s+["“‘]?)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
      start = /[.?!:]["”’]?\s*$/.test(s);
      return s;
    });
  }
  function viewShell(id, cur, d, note) {
    return '<button class="back" id="back">' + ICON.back + 'Contents</button>' + viewSwitch(id, cur, d) + (note ? '<p class="viz-note">' + note + '</p>' : '');
  }
  function bindBack(id) {
    document.getElementById('back').addEventListener('click', function () { go('#/read/' + encodeURIComponent(id)); });
    var on = $view.querySelector('.seg.views a.on');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function withMap(id, fn) {
    var b = bookById[id];
    stopScrollSave();
    if (!b || !b.chapters) { go('#/books'); return; }
    var want = location.hash;
    loadChapters(id).then(function (d) {
      if (location.hash !== want) return;
      if (!d.chapters.some(function (c) { return c.sections; })) { go('#/read/' + encodeURIComponent(id)); return; }
      fn(b, d);
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load this book. Check your connection.</p>'; });
  }

  // Quick cards: one idea per card, swipe through the whole book.
  function renderCards(id) {
    withMap(id, function (b, d) {
      var parts = flatParts(d);
      var pos = Math.min(state.cards[id] || 0, parts.length - 1);
      setHeader(b.title, 'Quick cards · the whole book, one idea at a time');
      $view.innerHTML = viewShell(id, 'cards', d, 'Swipe or tap the arrows. Each card is one part of a talk in a single line.') +
        '<div class="qc-bar"><span id="qc-fill"></span></div><div class="qc" id="qc"></div>' +
        '<div class="qc-nav"><button class="btn" id="qc-prev" aria-label="Previous card">‹ Back</button><span id="qc-count"></span><button class="btn primary" id="qc-next" aria-label="Next card">Next ›</button></div>';
      bindBack(id);
      var box = document.getElementById('qc');
      function show(i, dir) {
        pos = Math.max(0, Math.min(parts.length - 1, i));
        state.cards[id] = pos; save();
        var p = parts[pos];
        box.className = 'qc' + (dir ? ' in-' + dir : '');
        box.innerHTML = '<div class="qc-ch">Chapter ' + p.c.n + ' · ' + esc(p.c.title) + '</div>' +
          '<h2 class="qc-title">' + esc(p.s.title) + '</h2><p class="qc-gist">' + esc(p.s.gist) + '</p>' + dots(partThemes(d, p.c.n, p.k)) +
          '<a class="qc-read" href="' + partHref(id, p.c.n, p.k) + '">Read this part →</a>';
        document.getElementById('qc-count').textContent = (pos + 1) + ' / ' + parts.length;
        document.getElementById('qc-fill').style.width = ((pos + 1) / parts.length * 100) + '%';
        document.getElementById('qc-prev').disabled = pos === 0;
        document.getElementById('qc-next').textContent = pos === parts.length - 1 ? 'Start again' : 'Next ›';
      }
      document.getElementById('qc-prev').addEventListener('click', function () { show(pos - 1, 'r'); });
      document.getElementById('qc-next').addEventListener('click', function () { show(pos === parts.length - 1 ? 0 : pos + 1, 'l'); });
      var x0 = null, y0 = null;
      box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      box.addEventListener('touchend', function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(pos + (dx < 0 ? 1 : -1), dx < 0 ? 'l' : 'r');
      });
      show(pos);
    });
  }

  // Stories only: every parable and joke, in order.
  function renderStories(id) {
    withMap(id, function (b, d) {
      var list = d.stories || [];
      setHeader(b.title, list.length + ' stories that carry the teaching');
      var by = {};
      list.forEach(function (p) { (by[p[0]] = by[p[0]] || []).push(p[1]); });
      $view.innerHTML = viewShell(id, 'stories', d, 'Osho teaches through stories. Read only these and you will have the whole book in a form that is easy to remember.') +
        d.chapters.filter(function (c) { return by[c.n]; }).map(function (c) {
          return '<h3 class="section-title">' + c.n + '. ' + esc(c.title) + '</h3><div class="stories">' + by[c.n].map(function (k) {
            var s = (c.sections || [])[k - 1];
            return s ? '<a class="story" href="' + partHref(id, c.n, k) + '"><strong>' + esc(s.title) + '</strong><span>' + esc(s.gist) + '</span></a>' : '';
          }).join('') + '</div>';
        }).join('');
      bindBack(id);
    });
  }

  // Sutra first: Chuang Tzu's verses on their own.
  function renderSutras(id) {
    withMap(id, function (b, d) {
      setHeader(b.title, 'Chuang Tzu\'s verses, before the commentary');
      $view.innerHTML = viewShell(id, 'sutras', d, 'Each talk opens with a short text by Chuang Tzu. Read it slowly, sit with it, then open Osho\'s commentary.') +
        d.chapters.map(function (c, i) {
          var blk = c.blocks && c.blocks[0] && c.blocks[0].type === 'sutra' ? c.blocks[0] : null;
          if (!blk) return '';
          var lines = sentenceCase(blk.lines);
          var next = c.sections && c.sections.length > 1 ? partHref(id, c.n, 2) : '#/read/' + encodeURIComponent(id) + '/' + c.n;
          return '<details class="sutra-card"' + (i === 0 ? ' open' : '') + '><summary><span class="sutra-n">' + c.n + '</span><span><strong>' + esc(c.title) + '</strong><small>' + esc(lines[0]) + '</small></span>' + ICON.chev + '</summary>' +
            '<blockquote class="sutra-text">' + lines.map(esc).join('<br>') + '</blockquote>' +
            '<a class="btn primary read-ch" href="' + next + '">Read Osho\'s commentary</a></details>';
        }).join('');
      bindBack(id);
    });
  }

  // One part a day, with a question to reflect on.
  function today() { var t = new Date(); return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2); }
  function renderDaily(id) {
    withMap(id, function (b, d) {
      var parts = flatParts(d);
      var st = state.daily[id] || (state.daily[id] = { pos: 0, doneDate: '', read: {}, answers: {} });
      st.read = st.read || {};
      var nRead = Object.keys(st.read).length;
      var now = today();
      if (st.doneDate && st.doneDate !== now && st.donePos === st.pos) { st.pos = (st.pos + 1) % parts.length; save(); }
      var p = parts[st.pos], done = st.doneDate === now && st.donePos === st.pos;
      var qs = (d.questions && d.questions[p.c.n]) || ['What in this part speaks to your life today?'];
      var q = qs[p.k % qs.length];
      setHeader(b.title, 'One part a day · ' + nRead + ' of ' + parts.length + ' parts read');
      var past = Object.keys(st.answers).map(Number).filter(function (i) { return i !== st.pos && st.answers[i]; }).sort(function (a, c) { return c - a; });
      $view.innerHTML = viewShell(id, 'daily', d, 'Read one small part each day, then answer one question in a line or two. It takes about ten minutes.') +
        '<div class="daily">' +
        '<div class="qc-bar"><span style="width:' + Math.min(100, nRead / parts.length * 100) + '%"></span></div>' +
        '<div class="qc-ch">Today · Chapter ' + p.c.n + ', part ' + p.k + '</div>' +
        '<h2 class="qc-title">' + esc(p.s.title) + '</h2><p class="qc-gist">' + esc(p.s.gist) + '</p>' + dots(partThemes(d, p.c.n, p.k)) +
        '<a class="btn primary read-ch" href="' + partHref(id, p.c.n, p.k) + '">Read today\'s part</a>' +
        '<label class="daily-q" for="daily-a">' + esc(q) + '</label>' +
        '<textarea id="daily-a" rows="4" placeholder="Write a line or two…">' + esc(st.answers[st.pos] || '') + '</textarea>' +
        (done ? '<p class="daily-done">Done for today. Your next part opens tomorrow. <button class="linkish" id="daily-more">Read one more now</button></p>'
              : '<button class="btn read-ch" id="daily-done">I have read it today</button>') +
        '</div>' +
        (past.length ? '<h3 class="section-title">Your earlier reflections</h3>' + past.map(function (i) {
          var pp = parts[i];
          return pp ? '<div class="reflection"><small>Ch ' + pp.c.n + ' · ' + esc(pp.s.title) + '</small><p>' + esc(st.answers[i]) + '</p></div>' : '';
        }).join('') : '');
      bindBack(id);
      document.getElementById('daily-a').addEventListener('input', function (e) { st.answers[st.pos] = e.target.value; save(); });
      var doneBtn = document.getElementById('daily-done');
      if (doneBtn) doneBtn.addEventListener('click', function () { st.doneDate = now; st.donePos = st.pos; st.read[st.pos] = 1; save(); toast('Well done. See you tomorrow.'); renderDaily(id); });
      var more = document.getElementById('daily-more');
      if (more) more.addEventListener('click', function () { st.pos = (st.pos + 1) % parts.length; st.donePos = -1; save(); renderDaily(id); });
    });
  }

  function partHref(id, n, k) { return '#/read/' + encodeURIComponent(id) + '/' + n + '/' + k; }
  function chapterThemes(d, n) {
    return (d.themes || []).filter(function (t) { return t.parts.some(function (p) { return p[0] === n; }); });
  }

  var BOAT = '<svg viewBox="0 0 64 40" class="boat"><path d="M4 22h56l-8 12H12z" fill="currentColor"/><path d="M31 4v18M31 4l14 14H31" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linejoin="round"/></svg>';

  function renderRiver(id) {
    var b = bookById[id];
    stopScrollSave();
    if (!b || !b.chapters) { go('#/books'); return; }
    var want = location.hash;
    loadChapters(id).then(function (d) {
      if (location.hash !== want) return;
      setHeader(b.title, 'The book as a river journey');
      $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'Contents</button>' + viewSwitch(id, 'river', d) +
        '<p class="viz-note">Follow the river from top to bottom. Each stop is a talk; tap a stop to see its parts.</p>' +
        '<div class="river-wrap" id="river"><svg class="river-svg" aria-hidden="true"></svg>' +
        '<div class="river-source"><span class="river-dot src"></span><div>' + BOAT + '<p class="essence-text">' + esc(d.essence || b.title) + '</p></div></div>' +
        d.chapters.map(function (c, i) {
          var th = chapterThemes(d, c.n);
          return '<div class="stop ' + (i % 2 ? 'r' : 'l') + '" data-n="' + c.n + '">' +
            '<button class="river-dot" data-open="' + c.n + '">' + c.n + '</button>' +
            '<div class="stop-card"><button class="stop-head" data-open="' + c.n + '"><span class="stop-title">' + esc(c.title) + '</span>' +
            '<span class="stop-key">' + esc(c.key || '') + '</span></button>' +
            (th.length ? '<div class="theme-dots">' + th.map(function (t) { return '<span style="background:' + t.color + '" title="' + esc(t.name) + '"></span>'; }).join('') + '</div>' : '') +
            '<div class="stop-parts hidden"><ol class="twigs">' + (c.sections || []).map(function (s, k) {
              return '<li><a href="' + partHref(id, c.n, k + 1) + '"><span class="twig-title">' + esc(s.title) + '</span><span class="twig-gist">' + esc(s.gist) + '</span></a></li>';
            }).join('') + '</ol><a class="btn primary read-ch" href="#/read/' + encodeURIComponent(id) + '/' + c.n + '">Read chapter ' + c.n + '</a></div>' +
            '</div></div>';
        }).join('') +
        '<div class="river-sea"><span class="river-dot sea"></span><div><strong>The ocean</strong><p>' +
        esc((d.chapters[d.chapters.length - 1].sections || []).slice(-1).map(function (s) { return s.gist; })[0] || '') + '</p></div></div>' +
        '</div>' +
        (d.themes ? '<div class="legend"><h3 class="section-title">Colour dots = themes</h3>' + d.themes.map(function (t) {
          return '<span><i style="background:' + t.color + '"></i>' + esc(t.name) + '</span>';
        }).join('') + '</div>' : '');
      document.getElementById('back').addEventListener('click', function () { go('#/read/' + encodeURIComponent(id)); });
      var wrap = document.getElementById('river');
      $view.querySelectorAll('[data-open]').forEach(function (el) {
        el.addEventListener('click', function () {
          var stop = el.closest('.stop');
          stop.querySelector('.stop-parts').classList.toggle('hidden');
          stop.classList.toggle('open');
          drawRiver(wrap);
        });
      });
      drawRiver(wrap);
      if (!renderRiver.bound) { renderRiver.bound = true; window.addEventListener('resize', function () { var w = document.getElementById('river'); if (w) drawRiver(w); }); }
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load the map. Check your connection.</p>'; });
  }

  function drawRiver(wrap) {
    var svg = wrap.querySelector('.river-svg');
    var box = wrap.getBoundingClientRect();
    var pts = [].map.call(wrap.querySelectorAll('.river-dot'), function (el) {
      var r = el.getBoundingClientRect();
      return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
    });
    if (pts.length < 2) return;
    svg.setAttribute('width', box.width); svg.setAttribute('height', box.height);
    svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
    var dpath = 'M' + pts[0][0] + ' ' + pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], c = pts[i], my = (a[1] + c[1]) / 2;
      dpath += ' C' + a[0] + ' ' + my + ' ' + c[0] + ' ' + my + ' ' + c[0] + ' ' + c[1];
    }
    svg.innerHTML = '<path d="' + dpath + '" class="river-bank"/><path d="' + dpath + '" class="river-water"/><path d="' + dpath + '" class="river-flow"/>';
  }

  function renderThemes(id) {
    var b = bookById[id];
    stopScrollSave();
    if (!b || !b.chapters) { go('#/books'); return; }
    var want = location.hash;
    loadChapters(id).then(function (d) {
      if (location.hash !== want) return;
      if (!d.themes) { go('#/read/' + encodeURIComponent(id)); return; }
      setHeader(b.title, d.themes.length + ' themes across ' + d.chapters.length + ' chapters');
      var nCh = d.chapters.length;
      var grid = '<div class="tgrid" style="grid-template-columns: minmax(' + (nCh > 10 ? 112 : 0) + 'px,1fr) repeat(' + nCh + ', 24px)">' +
        '<span class="tg-corner">Chapter →</span>' + d.chapters.map(function (c) { return '<span class="tg-ch">' + c.n + '</span>'; }).join('') +
        d.themes.map(function (t, ti) {
          return '<button class="tg-name" data-t="' + ti + '"><i style="background:' + t.color + '"></i>' + esc(t.name) + '</button>' +
            d.chapters.map(function (c) {
              var ks = t.parts.filter(function (p) { return p[0] === c.n; });
              if (!ks.length) return '<span class="tg-cell"></span>';
              var op = Math.min(1, 0.35 + 0.25 * ks.length);
              return '<a class="tg-cell on" href="' + partHref(id, c.n, ks[0][1]) + '" style="background:' + t.color + ';opacity:' + op + '" aria-label="' + esc(t.name) + ', chapter ' + c.n + '">' + (ks.length > 1 ? ks.length : '') + '</a>';
            }).join('');
        }).join('') + '</div>';
      $view.innerHTML = '<button class="back" id="back">' + ICON.back + 'Contents</button>' + viewSwitch(id, 'themes', d) +
        '<p class="viz-note">Each row is an idea that runs through the book. A coloured square means that chapter talks about it (the number is how many parts). Tap a square to jump there, or a theme name to read its thread.</p>' +
        grid +
        '<h3 class="section-title">Read by theme</h3>' +
        d.themes.map(function (t, ti) {
          return '<details class="theme-card" id="theme-' + ti + '" style="--tc:' + t.color + '"><summary><i></i><span><strong>' + esc(t.name) + '</strong><small>' + esc(t.about) + '</small></span>' + ICON.chev + '</summary>' +
            '<ol class="twigs">' + t.parts.map(function (p) {
              var c = d.chapters[p[0] - 1], s = c && c.sections && c.sections[p[1] - 1];
              if (!s) return '';
              return '<li><a href="' + partHref(id, p[0], p[1]) + '"><span class="twig-title">' + esc(s.title) + '</span><span class="twig-gist">Ch ' + p[0] + ', ' + esc(c.title) + ' · ' + esc(s.gist) + '</span></a></li>';
            }).join('') + '</ol></details>';
        }).join('');
      document.getElementById('back').addEventListener('click', function () { go('#/read/' + encodeURIComponent(id)); });
      $view.querySelectorAll('.tg-name').forEach(function (el) {
        el.addEventListener('click', function () {
          var card = document.getElementById('theme-' + el.dataset.t);
          card.open = true;
          window.scrollTo(0, card.getBoundingClientRect().top + scrollY - 80);
        });
      });
    }).catch(function () { $view.innerHTML = '<p class="empty">Could not load the themes. Check your connection.</p>'; });
  }

  /* ---------- Settings ---------- */
  function openSettings() {
    var standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    openSheet('<h2>Settings</h2><p class="sub">Your groups, keywords, notes, reading status and audio files are saved on this phone. A backup does not include the audio files themselves.</p>' +
      (standalone ? '' : '<div class="help"><strong>Install on your phone</strong>' + (ios
        ? '<ol><li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>'
        : '<ol><li>Open this page in Chrome.</li><li>Tap the ⋮ menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>') + '</div>') +
      '<div class="actions"><button class="btn" id="exp">Back up my data</button><button class="btn" id="imp">Restore backup</button>' +
      '<button class="btn danger full" id="wipe">Clear all my data</button></div><input type="file" id="impfile" accept="application/json" class="hidden">');
    document.getElementById('exp').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'osho-books-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
    });
    var f = document.getElementById('impfile');
    document.getElementById('imp').addEventListener('click', function () { f.click(); });
    f.addEventListener('change', function () {
      var file = f.files[0]; if (!file) return;
      file.text().then(function (txt) {
        var obj = JSON.parse(txt);
        if (typeof obj !== 'object' || !obj) throw new Error('bad');
        localStorage.setItem(STORE_KEY, JSON.stringify(obj)); state = loadState();
        toast('Backup restored'); closeSheet(); route();
      }).catch(function () { toast('That file is not a valid backup'); });
    });
    document.getElementById('wipe').addEventListener('click', function () {
      if (!confirm('Clear all your groups, keywords, notes, reading status and audio files on this phone?')) return;
      localStorage.removeItem(STORE_KEY); state = loadState(); closeSheet();
      clearAudio().then(function () { toast('Cleared'); }, function () { toast('Cleared, but the audio files could not be removed'); }).then(route);
    });
  }

  /* ---------- Sheet ---------- */
  function openSheet(html) {
    $sheet.innerHTML = '';
    $sheet.appendChild(h(html));
    $sheet.scrollTop = 0;
    if (!ui.sheetOpen) {
      ui.sheetOpen = true;
      history.pushState({ sheet: true }, '', location.href);
    }
    $sheet.classList.remove('hidden'); $backdrop.classList.remove('hidden');
  }
  function hideSheet() {
    ui.sheetOpen = false; ui.listenSheet = false;
    $sheet.classList.add('hidden'); $backdrop.classList.add('hidden');
  }
  function closeSheet() { if (ui.sheetOpen) history.back(); }
  // Re-render the page behind an open sheet, keeping scroll position and search focus.
  function refreshBehind() {
    var y = window.scrollY, q = document.getElementById('q'), focused = q && document.activeElement === q;
    route();
    window.scrollTo(0, y);
    if (focused && document.getElementById('q')) document.getElementById('q').focus();
  }

  $backdrop.addEventListener('click', closeSheet);
  window.addEventListener('popstate', function () { if (ui.sheetOpen) hideSheet(); });
  window.addEventListener('hashchange', function () { if (ui.sheetOpen) hideSheet(); route(); window.scrollTo(0, 0); });
  document.getElementById('settings-btn').addEventListener('click', openSettings);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.sheetOpen) closeSheet(); });

  /* ---------- Install ---------- */
  var $install = document.getElementById('install-btn');
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredInstall = e; $install.classList.remove('hidden');
  });
  $install.addEventListener('click', function () {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function () { deferredInstall = null; $install.classList.add('hidden'); });
  });
  window.addEventListener('appinstalled', function () { $install.classList.add('hidden'); toast('Installed. Find Osho Books on your home screen.'); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  /* ---------- Boot ---------- */
  function getJson(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url); return r.json(); }); }
  Promise.all([getJson('data/books.json'), getJson('data/teachings.json')]).then(function (res) {
    data.groups = res[0].groups; data.keywords = res[0].keywords; data.books = res[0].books; data.teachings = res[1];
    data.books.forEach(function (b) { bookById[b.id] = b; });
    // First visit: start with groups collapsed so the list is easy to scan.
    if (!localStorage.getItem(STORE_KEY)) { data.groups.forEach(function (g) { state.collapsed[g.id] = true; }); save(); }
    loadAudio();
    return refreshOfflineList();
  }).then(route).catch(function () {
    $view.innerHTML = '<p class="empty">Could not load the library. Check your connection and try again.</p>';
  });
})();
