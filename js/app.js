/* Mission Manche : logique de l'application.
   Principe : des « événements » (chrono de la traversée, vraie coupure réseau,
   boutons démo) appellent tous applyEvent(), qui modifie l'interface
   et affiche un message clair. */
(() => {
  'use strict';

  /* ---------- Outils ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Sauvegarde locale : tout reste disponible hors connexion et après rechargement
  const store = {
    get(k, d) { try { const v = localStorage.getItem('mm_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('mm_' + k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué */ } }
  };

  /* ---------- Constantes ---------- */
  const TOTAL = 35, TUNNEL_START = 5, TUNNEL_END = 30;
  const SPEEDS = { real: 60000, demo: 3500, fast: 1000 }; // ms réelles par minute de trajet
  const RATE = 0.86; // taux €→£ indicatif enregistré
  const BADGES = [
    { id: 'explorer', icon: '🧭' }, { id: 'quiz', icon: '🧠' }, { id: 'words', icon: '🗣️' },
    { id: 'hunt', icon: '🔍' }, { id: 'post', icon: '📮' }
  ];
  const WEATHER_PLACES = {
    out: { city: 'Folkestone', lat: 51.08, lon: 1.17 },
    back: { city: 'Calais', lat: 50.95, lon: 1.86 }
  };

  /* Programme de la traversée : [minute, événement] */
  const TIMELINES = {
    out: [[0, 'depart'], [2, 'ukBorder'], [4, 'weak'], [5, 'tunnelIn'], [7, 'fact:f_depth'], [10, 'remous'],
      [13, 'pause'], [17, 'fact:f_half'], [21, 'remous'], [24, 'fact:f_sea'], [27, 'fact:f_speed'],
      [30, 'tunnelOut'], [31, 'online'], [35, 'arrival']],
    back: [[0, 'depart'], [2, 'frBorder'], [4, 'weak'], [5, 'tunnelIn'], [7, 'fact:f_depth'], [10, 'remous'],
      [13, 'pause'], [17, 'fact:f_half'], [21, 'remous'], [24, 'fact:f_sea'], [27, 'fact:f_speed'],
      [30, 'tunnelOut'], [31, 'online'], [35, 'arrival']]
  };

  /* ---------- État ---------- */
  const state = {
    lang: store.get('lang', 'fr'),
    simNet: 'good',                 // réseau simulé : good | weak | off
    realOnline: navigator.onLine,   // vrai réseau détecté par le navigateur
    tunnel: false,
    badges: store.get('badges', []),
    postcards: store.get('postcards', []),
    hunt: store.get('hunt', []),
    weather: store.get('weather', {}),
    weatherError: false,
    news: store.get('news', {}),
    newsCat: store.get('newsCat', 'sport'),
    newsError: false,
    readLater: store.get('readLater', []),
    best: store.get('best', {})
  };
  const journey = Object.assign({ dir: 'out', speed: 'demo', elapsed: 0, fired: [] }, store.get('journey', {}));
  let running = false, loopId = null, lastTs = 0;
  let game = { screen: 'menu' };

  /* ---------- Traduction ---------- */
  function t(key, vars = {}) {
    let s = (I18N[state.lang] && I18N[state.lang][key]) ?? I18N.fr[key] ?? key;
    for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }
  const L = obj => obj[state.lang] ?? obj.fr;

  function applyI18n() {
    root.lang = state.lang;
    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    $$('[data-lang]').forEach(b => {
      const on = b.dataset.lang === state.lang;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    $('#resetBtn').setAttribute('aria-label', t('restart_aria'));
    document.title = t('appName');
    $('#convNote').textContent = t('conv_note', { r: state.lang === 'fr' ? String(RATE).replace('.', ',') : RATE });
  }

  function setLang(lang) {
    if (lang === state.lang) return;
    state.lang = lang;
    store.set('lang', lang);
    root.classList.remove('lang-flip'); void root.offsetWidth; root.classList.add('lang-flip');
    renderAll();
    refreshNews(); // les actualités suivent la langue (franceinfo / BBC)
  }

  /* ---------- Messages (toasts) ---------- */
  function toast(title, desc = '', type = 'info', ms = 4800) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast toast-' + type;
    el.style.setProperty('--life', ms + 'ms');
    // Le titre commence par un emoji : on l'affiche en grande icône
    const m = title.match(/^(\S+)\s+(.*)$/u);
    const icon = m ? m[1] : '💬', text = m ? m[2] : title;
    el.innerHTML = `<span class="toast-ico" aria-hidden="true">${esc(icon)}</span>
      <span class="toast-text"><strong>${esc(text)}</strong>${desc ? `<span>${esc(desc)}</span>` : ''}</span>
      <span class="toast-life" aria-hidden="true"></span>`;
    el.addEventListener('click', () => el.remove());
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  }
  const toastKey = (k, type, vars) => toast(t(k + '_t', vars), t(k + '_d', vars), type);

  /* ---------- Réseau ---------- */
  const netLevel = () => (state.realOnline ? state.simNet : 'off');
  let lastNet = null;

  function renderNet() {
    const n = netLevel();
    root.dataset.net = n;
    const pill = $('#netPill');
    pill.className = 'net-chip pill-' + n;
    pill.textContent = t('net_' + n);
    pill.hidden = n === 'good'; // affiché seulement quand le réseau pose problème
    const bar = $('#netBar');
    bar.hidden = n === 'good';
    bar.className = 'net-banner net-bar-' + n;
    bar.textContent = n === 'good' ? '' : t('bar_' + n);
    if (n !== lastNet) {
      lastNet = n;
      if (n === 'good') {
        flushPostcards(); refreshWeather(); refreshNews();
        if (state.readLater.length) setTimeout(() => toastKey('news_ready', 'info', { n: state.readLater.length }), 1500);
      }
      renderWeather();
      renderNews();
    }
  }
  function setNet(level) { state.simNet = level; renderNet(); }

  /* ---------- Effets visuels ---------- */
  function setTunnel(on) {
    state.tunnel = on;
    root.classList.toggle('tunnel', on);
    $('meta[name=theme-color]').content = on ? '#05080f' : '#0b2545';
  }

  function shake() {
    root.classList.remove('shake'); void root.offsetWidth; root.classList.add('shake');
    clearTimeout(shake.timer);
    shake.timer = setTimeout(() => root.classList.remove('shake'), 1000);
    try { navigator.vibrate && navigator.vibrate([90, 50, 90, 50, 90]); } catch { /* non supporté */ }
  }

  function showFact(key) {
    const el = $('#fact');
    el.dataset.i18n = key;      // retraduit automatiquement si la langue change
    el.textContent = t(key);
    el.hidden = false;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(showFact.timer);
    showFact.timer = setTimeout(hideFact, 12000);
  }
  function hideFact() { const el = $('#fact'); el.hidden = true; delete el.dataset.i18n; }

  /* ---------- Événements de la traversée ---------- */
  function applyEvent(key, silent = false) {
    const say = (k, type) => { if (!silent) toastKey(k, type); };
    if (key.startsWith('fact:')) { if (!silent) showFact(key.slice(5)); return; }

    switch (key) {
      case 'depart':
        if (!silent) setLang(journey.dir === 'out' ? 'fr' : 'en');
        say('ev_depart', 'info'); break;
      case 'ukBorder':
        if (!silent) setLang('en');
        say('ev_ukBorder', 'lang'); break;
      case 'frBorder':
        if (!silent) setLang('fr');
        say('ev_frBorder', 'lang'); break;
      case 'weak':
        setNet('weak'); say('ev_weak', 'warn'); break;
      case 'tunnelIn':
        setTunnel(true); setNet('off'); say('ev_tunnelIn', 'dark'); break;
      case 'tunnelOut':
        setTunnel(false); setNet('weak'); say('ev_tunnelOut', 'info'); break;
      case 'online':
        setNet('good'); if (state.realOnline) say('ev_online', 'ok'); break;
      case 'offline':
        setNet('off'); say('ev_offline', 'warn'); break;
      case 'remous':
        if (!silent) { shake(); say('ev_remous', 'warn'); } break;
      case 'pause':
        if (!silent) openPause(); break;
      case 'arrival':
        say(journey.dir === 'out' ? 'ev_arrivalUK' : 'ev_arrivalFR', 'ok');
        if (!silent) addBadge('explorer'); break;
    }
  }

  /* ---------- Chronologie ---------- */
  const timeline = () => TIMELINES[journey.dir];
  const saveJourney = () => store.set('journey', journey);

  function fireDue() {
    timeline().forEach(([m, k], i) => {
      if (m <= journey.elapsed && !journey.fired.includes(i)) { journey.fired.push(i); applyEvent(k); }
    });
  }

  function tick() {
    const now = performance.now();
    journey.elapsed = Math.min(TOTAL, journey.elapsed + (now - lastTs) / SPEEDS[journey.speed]);
    lastTs = now;
    fireDue();
    if (journey.elapsed >= TOTAL) stop();
    renderJourney();
    saveJourney();
  }

  function play() {
    if (journey.elapsed >= TOTAL) resetJourney();
    running = true;
    lastTs = performance.now();
    clearInterval(loopId);
    loopId = setInterval(tick, 200);
    tick();
  }
  function stop() { running = false; clearInterval(loopId); saveJourney(); renderJourney(); }

  function resetJourney() {
    stop();
    journey.elapsed = 0; journey.fired = [];
    setTunnel(false); setNet('good'); hideFact();
    saveJourney(); renderJourney(); renderWeather(); renderTicket();
  }

  // Après un rechargement : on rejoue en silence les événements déjà passés
  function restoreJourney() {
    const done = journey.fired.slice().sort((a, b) => a - b);
    journey.fired = [];
    done.forEach(i => { const ev = timeline()[i]; if (ev) { journey.fired.push(i); applyEvent(ev[1], true); } });
  }

  /* ---------- Carte : train à plusieurs voitures qui suit la courbe ---------- */
  const STOPS = [[2, '🛂'], [5, '🌑'], [13, '🎲'], [17, '🎯'], [30, '☀️'], [35, '🏁']];
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

  // Position de l'avant du train sur la voie (sens aller), calée sur les portails du tunnel
  function frontAt(min, len) {
    const keys = [[0, 60], [TUNNEL_START, 98], [TUNNEL_END, len - 72], [TOTAL, len - 12]];
    for (let i = 1; i < keys.length; i++) {
      const [m0, d0] = keys[i - 1], [m1, d1] = keys[i];
      if (min <= m1) return d0 + (d1 - d0) * ((min - m0) / (m1 - m0));
    }
    return len - 12;
  }

  function pointAndAngle(path, len, d) {
    d = clampN(d, 0, len);
    const p = path.getPointAtLength(d);
    const a = path.getPointAtLength(clampN(d - 1, 0, len));
    const b = path.getPointAtLength(clampN(d + 1, 0, len));
    return { x: p.x, y: p.y, deg: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
  }

  function placeTrain(min, out) {
    const path = $('#trackPath');
    if (!path || !path.getTotalLength) return;
    const len = path.getTotalLength();
    const front = frontAt(min, len);
    let offset = 0;
    $$('#train .car').forEach(car => {
      const L = +car.dataset.len;
      const center = front - offset - L / 2;   // distance en sens aller
      offset += L + 1.6;
      const pa = pointAndAngle(path, len, out ? center : len - center);
      car.setAttribute('transform', `translate(${pa.x.toFixed(2)} ${pa.y.toFixed(2)}) rotate(${pa.deg.toFixed(1)}) scale(${out ? 1 : -1} 1)`);
    });
    const d = out ? front : len - front;
    $('#trackDone').style.strokeDasharray = out ? `${d} ${len}` : `0 ${d} ${len - d} ${len}`;
    renderMarkers(min, out, path, len);
  }

  // Repères d'étapes le long du trajet ; ceux déjà passés s'allument
  function renderMarkers(min, out, path, len) {
    const g = $('#markers');
    if (g.dataset.dir !== journey.dir) {
      g.dataset.dir = journey.dir;
      g.innerHTML = STOPS.map(([m, ico]) => {
        const f = frontAt(m, len) - (m === TOTAL ? 0 : 11);
        const p = path.getPointAtLength(clampN(out ? f : len - f, 0, len));
        const y = p.y - 15;
        return `<g class="mk" data-m="${m}"><line x1="${p.x.toFixed(1)}" y1="${(y + 5).toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${(p.y - 2).toFixed(1)}"/>
          <circle cx="${p.x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/>
          <text x="${p.x.toFixed(1)}" y="${(y + 2.4).toFixed(1)}" text-anchor="middle">${ico}</text></g>`;
      }).join('');
    }
    $$('#markers .mk').forEach(mk => mk.classList.toggle('done', min >= +mk.dataset.m));
  }

  /* ---------- Logo SupNum : chargé s'il est présent dans img/ ---------- */
  const LOGO_FILES = ['img/supnum.png', 'img/supnum.svg', 'img/supnum.jpg', 'img/supnum.jpeg', 'img/supnum.webp'];
  function loadLogo(i = 0) {
    if (i >= LOGO_FILES.length) return; // pas de fichier : le texte « SupNum » reste affiché
    const im = new Image();
    im.onload = () => {
      const src = LOGO_FILES[i];
      $$('.logo-img').forEach(el => el.setAttribute('href', src));
      $$('.logo-html').forEach(el => { el.src = src; el.hidden = false; });
      root.classList.add('has-logo');
    };
    im.onerror = () => loadLogo(i + 1);
    im.src = LOGO_FILES[i];
  }

  function renderJourney() {
    const e = journey.elapsed, out = journey.dir === 'out';
    const ratio = e / TOTAL;
    placeTrain(e, out);
    const live = $('#live');
    live.classList.toggle('back', !out);
    $('#liveTag').textContent = (state.tunnel ? '🌑 ' : '☀️ ') + (running ? Math.round(state.tunnel ? 140 : 80) + ' km/h' : (e >= TOTAL ? '🏁' : '0 km/h'));
    $('#routeLine').textContent = (out ? 'Calais → Folkestone' : 'Folkestone → Calais') + ' · 35 min';

    let phase;
    if (e >= TOTAL) phase = 'phase_arrived';
    else if (e === 0 && !running) phase = 'phase_ready';
    else if (e < 2) phase = 'phase_boarding';
    else if (e < TUNNEL_START) phase = out ? 'phase_border_uk' : 'phase_border_fr';
    else if (e < TUNNEL_END) phase = 'phase_tunnel';
    else phase = 'phase_exit';
    $('#phaseLabel').textContent = t(phase);

    $('#statLeft').textContent = e >= TOTAL ? '🏁' : Math.ceil(TOTAL - e) + ' min';
    const inTunnel = e >= TUNNEL_START && e < TUNNEL_END;
    $('#statDepth').textContent = inTunnel
      ? '−' + Math.max(10, Math.round(75 * Math.sin(Math.PI * (e - TUNNEL_START) / (TUNNEL_END - TUNNEL_START)))) + ' m'
      : '—';
    $('#statProg').textContent = Math.round(ratio * 100) + ' %';

    const play = $('#playBtn');
    play.textContent = t(running ? 'pause' : e >= TOTAL ? 'restart' : e > 0 ? 'resume' : 'start');
    play.classList.toggle('is-running', running);
    $$('[data-dir]').forEach(b => {
      const on = b.dataset.dir === journey.dir;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      b.disabled = e > 0 && !on;
    });
    $$('[data-speed]').forEach(b => {
      const on = b.dataset.speed === journey.speed;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    root.classList.toggle('is-running', running);
  }

  /* ---------- Billet ---------- */
  // Départ 14:20 heure locale ; le Royaume-Uni a 1 h de moins que la France
  function renderTicket() {
    const out = journey.dir === 'out';
    const lt = `<small>${esc(t('local_time'))}</small>`;
    $('#tkFromCode').textContent = out ? 'FR' : 'UK';
    $('#tkToCode').textContent = out ? 'UK' : 'FR';
    $('#tkFrom').textContent = out ? 'Calais' : 'Folkestone';
    $('#tkTo').textContent = out ? 'Folkestone' : 'Calais';
    $('#tkDep').innerHTML = '14:20 ' + lt;
    $('#tkArr').innerHTML = (out ? '13:55 ' : '15:55 ') + lt;
  }

  // QR code décoratif (billet de démo), généré localement
  function buildQR(seed) {
    const n = 25;
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
    const inFinder = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
    let cells = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!inFinder(x, y) && rnd() < 0.5) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    const finder = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`;
    return `<svg viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges" aria-hidden="true"><rect x="-1" y="-1" width="${n + 2}" height="${n + 2}" fill="#fff"/><g fill="#0f1e33">${cells}${finder(0, 0)}${finder(n - 7, 0)}${finder(0, n - 7)}</g></svg>`;
  }

  /* ---------- Météo (vraie donnée réseau, mise en cache) ---------- */
  function weatherInfo(code) {
    if (code === 0) return ['☀️', 'w_clear'];
    if (code <= 3) return ['⛅', 'w_cloudy'];
    if (code <= 48) return ['🌫️', 'w_fog'];
    if (code <= 67) return ['🌧️', 'w_rain'];
    if (code <= 77) return ['❄️', 'w_snow'];
    if (code <= 82) return ['🌦️', 'w_showers'];
    return ['⛈️', 'w_storm'];
  }
  const fmtTime = ts => new Date(ts).toLocaleTimeString(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

  function renderWeather() {
    const place = WEATHER_PLACES[journey.dir];
    $('#weatherCity').textContent = place.city;
    const w = state.weather[journey.dir];
    const n = netLevel();
    const body = $('#weatherBody');
    if (!w) {
      const msg = n === 'good' && !state.weatherError ? 'weather_loading' : 'weather_none';
      body.innerHTML = `<p class="muted">${esc(t(msg))}</p>`;
      return;
    }
    const [ico, label] = weatherInfo(w.code);
    const status = n === 'good' ? t('weather_updated', { t: fmtTime(w.ts) })
      : n === 'weak' ? t('weather_eco', { t: fmtTime(w.ts) })
        : t('weather_cached', { t: fmtTime(w.ts) });
    body.innerHTML = `
      <div class="weather-now">
        <span class="weather-ico" aria-hidden="true">${ico}</span>
        <div><div class="weather-temp">${Math.round(w.temp)}°C</div>
        <div>${esc(t(label))} · ${esc(t('wind', { n: Math.round(w.wind) }))}</div></div>
      </div>
      <p class="data-status data-${n}">${esc(status)}</p>`;
  }

  async function refreshWeather() {
    const dir = journey.dir;
    const cached = state.weather[dir];
    if (netLevel() !== 'good' || refreshWeather.busy) return;
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return;
    refreshWeather.busy = true;
    const p = WEATHER_PLACES[dir];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,wind_speed_10m`, { signal: ctrl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      state.weather[dir] = { temp: d.current.temperature_2m, code: d.current.weather_code, wind: d.current.wind_speed_10m, ts: Date.now() };
      state.weatherError = false;
      store.set('weather', state.weather);
    } catch {
      state.weatherError = true; // on garde les anciennes données
    } finally {
      clearTimeout(timer);
      refreshWeather.busy = false;
      renderWeather();
    }
  }

  /* ---------- Actualités (vrais flux RSS, mis en cache pour le tunnel) ---------- */
  const NEWS_FEEDS = {
    fr: {
      src: 'franceinfo',
      sport: { rss: 'https://www.francetvinfo.fr/sports.rss', site: 'https://www.franceinfo.fr/sports/' },
      politics: { rss: 'https://www.francetvinfo.fr/politique.rss', site: 'https://www.franceinfo.fr/politique/' }
    },
    en: {
      src: 'BBC',
      sport: { rss: 'https://feeds.bbci.co.uk/sport/rss.xml', site: 'https://www.bbc.co.uk/sport' },
      politics: { rss: 'https://feeds.bbci.co.uk/news/politics/rss.xml', site: 'https://www.bbc.co.uk/news/politics' }
    }
  };
  const isHttp = u => /^https?:\/\//i.test(u || '');
  const stripHtml = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.trim();

  function timeAgo(ts) {
    const rtf = new Intl.RelativeTimeFormat(state.lang, { numeric: 'auto' });
    const min = Math.round((ts - Date.now()) / 60000);
    if (Math.abs(min) < 60) return rtf.format(min, 'minute');
    const h = Math.round(min / 60);
    if (Math.abs(h) < 24) return rtf.format(h, 'hour');
    return rtf.format(Math.round(h / 24), 'day');
  }

  async function fetchFeed(lang, cat) {
    const feed = NEWS_FEEDS[lang][cat];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      // rss2json convertit le flux RSS en JSON et autorise l'appel depuis le navigateur (CORS)
      const r = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feed.rss), { signal: ctrl.signal });
      const d = await r.json();
      if (d.status !== 'ok' || !Array.isArray(d.items)) throw new Error('feed');
      const items = d.items.filter(i => isHttp(i.link) && i.title).slice(0, 6).map(i => {
        const img = i.thumbnail || (i.enclosure && (i.enclosure.thumbnail || i.enclosure.link)) || '';
        const date = Date.parse(String(i.pubDate).replace(' ', 'T') + 'Z');
        return {
          title: stripHtml(i.title),
          link: i.link,
          desc: stripHtml(i.description).slice(0, 140),
          img: isHttp(img) ? img : '',
          ts: isNaN(date) ? null : date
        };
      });
      state.news[lang + '_' + cat] = { items, ts: Date.now() };
      store.set('news', state.news);
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshNews() {
    if (netLevel() !== 'good' || refreshNews.busy) return;
    const lang = state.lang;
    const stale = ['sport', 'politics'].filter(c => {
      const d = state.news[lang + '_' + c];
      return !d || Date.now() - d.ts > 15 * 60 * 1000;
    });
    if (!stale.length) return;
    refreshNews.busy = true;
    const res = await Promise.allSettled(stale.map(c => fetchFeed(lang, c)));
    state.newsError = res.some(r => r.status === 'rejected');
    refreshNews.busy = false;
    renderNews();
  }

  function renderNews() {
    $$('[data-news-cat]').forEach(b => {
      const on = b.dataset.newsCat === state.newsCat;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    const feeds = NEWS_FEEDS[state.lang];
    const feed = feeds[state.newsCat];
    const data = state.news[state.lang + '_' + state.newsCat];
    const n = netLevel();
    const body = $('#newsBody');
    const siteLink = `<a class="news-site" href="${esc(feed.site)}" target="_blank" rel="noopener noreferrer">${esc(t('news_open_site', { s: feeds.src }))}</a>`;

    if (!data || !data.items.length) {
      const msg = n === 'good' && !state.newsError ? 'news_loading' : 'news_none';
      body.innerHTML = `<p class="news-empty">${esc(t(msg))}</p>${n === 'good' ? siteLink : ''}`;
      return;
    }
    const ph = state.newsCat === 'sport' ? '⚽' : '🏛️';
    const list = data.items.map((it, i) => {
      const saved = state.readLater.includes(it.link);
      const thumb = n === 'good' && it.img
        ? `<img class="news-img" src="${esc(it.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : `<span class="news-img news-ph" aria-hidden="true">${ph}</span>`;
      return `<li><a class="news-item${saved ? ' saved' : ''}" href="${esc(it.link)}" target="_blank" rel="noopener noreferrer" data-news="${i}">
        ${thumb}
        <span class="news-text">
          <strong>${esc(it.title)}</strong>
          <small>${esc(feeds.src)}${it.ts ? ' · ' + esc(timeAgo(it.ts)) : ''}${saved ? ' · <b>' + esc(t('news_later')) + '</b>' : ''}</small>
        </span>
        <span class="news-go" aria-hidden="true">↗</span>
      </a></li>`;
    }).join('');
    const status = n === 'good' ? t('news_updated', { t: fmtTime(data.ts), s: feeds.src })
      : n === 'weak' ? t('news_eco', { t: fmtTime(data.ts) })
        : t('news_cached', { t: fmtTime(data.ts) });
    body.innerHTML = `<ul class="news-list">${list}</ul><p class="data-status data-${n}">${esc(status)}</p>${n === 'good' ? siteLink : ''}`;
  }

  // Hors connexion : on ne peut pas ouvrir le lien → on le garde pour plus tard
  function onNewsClick(e) {
    const a = e.target.closest('.news-item');
    if (!a) return;
    const link = a.getAttribute('href');
    if (netLevel() !== 'good') {
      e.preventDefault();
      if (!state.readLater.includes(link)) {
        state.readLater.push(link);
        store.set('readLater', state.readLater);
      }
      toastKey('news_saved', 'warn');
      renderNews();
    } else if (state.readLater.includes(link)) {
      state.readLater = state.readLater.filter(l => l !== link);
      store.set('readLater', state.readLater);
      setTimeout(renderNews, 300);
    }
  }

  /* ---------- Badges ---------- */
  function addBadge(id) {
    if (state.badges.includes(id)) return;
    state.badges.push(id);
    store.set('badges', state.badges);
    renderBadges();
    setTimeout(() => toastKey('badge', 'ok', { b: t('b_' + id) }), 600);
  }
  function renderBadges() {
    $('#badges').innerHTML = BADGES.map(b => {
      const on = state.badges.includes(b.id);
      return `<div class="badge ${on ? 'on' : ''}"><span class="badge-ico" aria-hidden="true">${on ? b.icon : '🔒'}</span><span>${esc(t('b_' + b.id))}</span></div>`;
    }).join('');
  }

  /* ---------- Jeux ---------- */
  const GAMES = {
    quiz: { ico: '🧠', meta: 'meta_quiz' },
    words: { ico: '🗣️', meta: 'meta_words' },
    hunt: { ico: '🔍', meta: 'meta_hunt' }
  };
  const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

  // Anneau de progression circulaire (SVG)
  function ring(pct, label, size = 120) {
    const r = 52, c = 2 * Math.PI * r;
    return `<div class="ring" style="width:${size}px;height:${size}px">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="${r}" class="ring-bg"/>
        <circle cx="60" cy="60" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/>
      </svg><div class="ring-label">${label}</div></div>`;
  }

  // En-tête coloré d'un jeu en cours
  function shell(id, title, right, progress) {
    return `<div class="gs-head gt-${id}">
      <button class="gs-back" data-act="menu" aria-label="${esc(t('back'))}">${chevron}</button>
      <div class="gs-title"><span class="gs-ico" aria-hidden="true">${GAMES[id].ico}</span><strong>${esc(title)}</strong></div>
      <span class="gs-chip">${right}</span>
      ${progress || ''}
    </div>`;
  }

  // Barre de progression segmentée : vert = juste, rouge = faux
  function segments(n, history, current) {
    return `<div class="segbar" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
      const cls = i < history.length ? (history[i] ? 'ok' : 'ko') : i === current ? 'cur' : '';
      return `<span class="${cls}"></span>`;
    }).join('')}</div>`;
  }

  function confetti() {
    const colors = ['#ff7a45', '#ffc94d', '#0fa3b1', '#6d4aff', '#34d1bf', '#ff5c8a'];
    return `<div class="confetti" aria-hidden="true">${Array.from({ length: 28 }, (_, i) =>
      `<i style="left:${(i * 37) % 100}%;background:${colors[i % colors.length]};animation-delay:${(i % 7) * 0.08}s;--x:${((i * 53) % 60) - 30}px;--r:${(i * 97) % 360}deg"></i>`).join('')}</div>`;
  }

  function resultScreen(id, score, n, extra, replayAct) {
    const pct = n ? score / n : 0;
    const msg = pct >= 0.85 ? 'res_great' : pct >= 0.5 ? 'res_good' : 'res_try';
    const trophy = pct >= 0.85 ? '🏆' : pct >= 0.5 ? '🥈' : '💪';
    return shell(id, t('g_' + id), '') + `
      <div class="gs-body result">
        ${pct >= 0.5 ? confetti() : ''}
        <div class="result-trophy" aria-hidden="true">${trophy}</div>
        ${ring(pct, `<b>${score}</b><small>/ ${n}</small>`)}
        <h3 class="result-msg">${esc(t(msg))}</h3>
        ${extra || ''}
        <div class="result-actions">
          <button class="btn btn-primary" data-act="${replayAct}">${esc(t('replay'))}</button>
          <button class="btn btn-ghost" data-act="menu">${esc(t('other_game'))}</button>
        </div>
      </div>`;
  }

  function renderGame() {
    const area = $('#gameArea');
    const g = game;
    area.className = 'game-area' + (g.screen === 'menu' ? '' : ' game-on');

    /* ----- Menu ----- */
    if (g.screen === 'menu') {
      const bestQuiz = Math.max(state.best.quiz_kids || 0, state.best.quiz_all || 0);
      const found = state.hunt.length;
      const card = (id, big, foot) => `
        <button class="gm-card gt-${id} ${big ? 'gm-big' : ''}" data-act="open" data-game="${id}">
          <span class="gm-deco" aria-hidden="true"></span>
          ${big ? `<span class="gm-flag">${esc(t('featured'))}</span>` : ''}
          <span class="gm-ico" aria-hidden="true">${GAMES[id].ico}</span>
          <span class="gm-text">
            <strong>${esc(t('g_' + id))}</strong>
            <small>${esc(t('g_' + id + '_d'))}</small>
          </span>
          <span class="gm-foot"><span class="gm-meta">${esc(t(GAMES[id].meta))}</span>${foot}</span>
          ${big ? `<span class="gm-play">${esc(t('play'))} <span aria-hidden="true">▶</span></span>` : ''}
        </button>`;
      area.innerHTML = `<div class="gm-grid">
        ${card('quiz', true, bestQuiz ? `<span class="gm-best">🏅 ${esc(t('best', { s: bestQuiz + '/8' }))}</span>` : '')}
        ${card('words', false, state.best.words ? `<span class="gm-best">🏅 ${state.best.words}/10</span>` : '')}
        ${card('hunt', false, `<span class="gm-best">${found}/${HUNT.length}</span>`)}
      </div>`;
      return;
    }

    /* ----- Choix du niveau ----- */
    if (g.screen === 'quizLevel') {
      const lvl = (id, ico, best) => `
        <button class="lvl-card lvl-${id}" data-act="level" data-level="${id}">
          <span class="lvl-ico" aria-hidden="true">${ico}</span>
          <span class="lvl-text"><strong>${esc(t('lvl_' + id))}</strong><small>${esc(t('lvl_' + id + '_d'))}</small></span>
          <span class="lvl-tags"><span>${esc(t('lvl_' + id + '_age'))}</span><span>8 Q</span>${best ? `<span>🏅 ${best}/8</span>` : ''}</span>
        </button>`;
      area.innerHTML = shell('quiz', t('g_quiz'), '') + `
        <div class="gs-body">
          <h3 class="gs-prompt">${esc(t('choose_level'))}</h3>
          <div class="lvl-grid">${lvl('kids', '🧒', state.best.quiz_kids)}${lvl('all', '🧑‍🎓', state.best.quiz_all)}</div>
        </div>`;
      return;
    }

    /* ----- Quiz ----- */
    if (g.screen === 'quiz') {
      const n = g.qs.length;
      if (g.i >= n) {
        const extra = g.newRecord ? `<p class="record">${esc(t('new_record'))}</p>` : '';
        area.innerHTML = resultScreen('quiz', g.score, n, extra, 'replayQuiz');
        return;
      }
      const cur = g.qs[g.i];
      const answered = g.picked !== null;
      const choices = cur.order.map((ai, k) => {
        let cls = '';
        if (answered) { if (ai === cur.q.c) cls = 'correct'; else if (ai === g.picked) cls = 'wrong'; }
        const mark = cls === 'correct' ? '✓' : cls === 'wrong' ? '✕' : 'ABCD'[k];
        return `<button class="choice ${cls}" data-act="answer" data-a="${ai}" ${answered ? 'disabled' : ''}>
          <span class="choice-key" aria-hidden="true">${mark}</span><span class="choice-txt">${esc(L(cur.q.a[ai]))}</span></button>`;
      }).join('');
      let fb = '';
      if (answered) {
        const ok = g.picked === cur.q.c;
        fb = `<div class="fb ${ok ? 'ok' : 'ko'}" role="status">
            <div class="fb-head"><span class="fb-ico" aria-hidden="true">${ok ? '🎉' : '😅'}</span>
              <strong>${esc(ok ? t('correct') : t('wrong', { a: L(cur.q.a[cur.q.c]) }))}</strong></div>
            <div class="fb-fact"><span>${esc(t('did_you_know'))}</span>${esc(L(cur.q.f))}</div>
          </div>
          <button class="btn btn-primary btn-block btn-next" data-act="nextQ">${esc(g.i < n - 1 ? t('next') : t('see_result'))}</button>`;
      }
      area.innerHTML = shell('quiz', t('q_count', { i: g.i + 1, n }), `⭐ ${g.score}`, segments(n, g.history, g.i)) + `
        <div class="gs-body">
          <h3 class="q-text">${esc(L(cur.q.q))}</h3>
          <div class="choices">${choices}</div>
          ${fb}
        </div>`;
      return;
    }

    /* ----- Défi bilingue ----- */
    if (g.screen === 'words') {
      if (g.round >= g.n) {
        const extra = `<div class="result-stats">
            <div><b>${g.score}</b><small>${esc(t('stat_correct'))}</small></div>
            <div><b>🔥 ${g.bestStreak}</b><small>${esc(t('stat_streak'))}</small></div>
          </div>${g.newRecord ? `<p class="record">${esc(t('new_record'))}</p>` : ''}`;
        area.innerHTML = resultScreen('words', g.score, g.n, extra, 'replayWords');
        return;
      }
      const w = g.pool[g.round];
      const from = state.lang, to = state.lang === 'fr' ? 'en' : 'fr';
      const flag = l => (l === 'fr' ? '🇫🇷' : '🇬🇧');
      const answered = g.picked !== null;
      const opts = g.opts.map((o, i) => {
        let cls = '';
        if (answered) { if (o === w) cls = 'correct'; else if (i === g.picked) cls = 'wrong'; }
        return `<button class="choice tile-choice ${cls}" data-act="word" data-i="${i}" ${answered ? 'disabled' : ''}>${esc(o[to])}</button>`;
      }).join('');
      const state2 = answered ? (g.opts[g.picked] === w ? 'ok' : 'ko') : '';
      area.innerHTML = shell('words', t('words_round', { i: g.round + 1, n: g.n }),
        `<span class="${g.streak >= 3 ? 'hot' : ''}">🔥 ${g.streak}</span>`, segments(g.n, g.history, g.round)) + `
        <div class="gs-body">
          <div class="lang-route"><span>${flag(from)} ${from.toUpperCase()}</span><span aria-hidden="true">→</span><span>${flag(to)} ${to.toUpperCase()}</span></div>
          <div class="flash ${state2}">
            <span class="flash-emoji" aria-hidden="true">${w.e}</span>
            <span class="flash-word">${esc(w[from])}</span>
            <span class="flash-hint">${esc(t('words_prompt'))}</span>
          </div>
          <div class="choices grid2">${opts}</div>
        </div>`;
      return;
    }

    /* ----- Chasse au trésor ----- */
    if (g.screen === 'hunt') {
      const found = state.hunt.length, total = HUNT.length;
      const done = found === total;
      area.innerHTML = shell('hunt', t('g_hunt'), `${found}/${total}`) + `
        <div class="gs-body">
          ${done ? confetti() : ''}
          <div class="hunt-top">
            ${ring(found / total, `<b>${found}</b><small>/ ${total}</small>`, 84)}
            <div><h3 class="gs-prompt left">${esc(done ? t('hunt_done_t') : t('hunt_title2'))}</h3>
            <p class="muted small">${esc(done ? t('hunt_done_d') : t('hunt_sub'))}</p></div>
          </div>
          <div class="hunt">${HUNT.map((h, i) => {
            const on = state.hunt.includes(i);
            return `<button class="hunt-item ${on ? 'on' : ''}" data-act="hunt" data-i="${i}" aria-pressed="${on}">
              <span class="hunt-ico" aria-hidden="true">${h.e}</span>
              <span class="hunt-txt">${esc(L(h.t))}</span>
              <span class="hunt-check" aria-hidden="true">✓</span></button>`;
          }).join('')}</div>
          <button class="btn btn-ghost btn-block" data-act="huntReset">${esc(t('hunt_reset'))}</button>
        </div>`;
    }
  }

  function openGame(id) {
    if (id === 'quiz') game = { screen: 'quizLevel' };
    else if (id === 'words') startWords();
    else game = { screen: 'hunt' };
    renderGame();
  }
  function startQuiz(level) {
    const qs = shuffle(QUIZ.filter(q => q.level === level)).slice(0, 8).map(q => ({ q, order: shuffle([0, 1, 2, 3]) }));
    game = { screen: 'quiz', level, qs, i: 0, score: 0, picked: null, history: [] };
    renderGame();
  }
  function startWords() {
    game = { screen: 'words', round: 0, n: 10, score: 0, streak: 0, bestStreak: 0, history: [], pool: shuffle(WORDS).slice(0, 10), picked: null };
    makeWordOptions();
  }
  function makeWordOptions() {
    const w = game.pool[game.round];
    if (!w) return;
    game.opts = shuffle([w, ...shuffle(WORDS.filter(x => x !== w)).slice(0, 3)]);
    game.picked = null;
  }
  // Enregistre le record ; renvoie true si battu
  function saveBest(key, score) {
    if (score <= (state.best[key] || 0)) return false;
    state.best[key] = score;
    store.set('best', state.best);
    return true;
  }

  function onGameClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act, g = game;
    switch (act) {
      case 'menu': game = { screen: 'menu' }; break;
      case 'open': openGame(btn.dataset.game); return;
      case 'level': startQuiz(btn.dataset.level); return;
      case 'answer': {
        if (g.picked !== null) return;
        g.picked = +btn.dataset.a;
        const ok = g.picked === g.qs[g.i].q.c;
        if (ok) g.score++;
        g.history.push(ok);
        break;
      }
      case 'nextQ':
        g.i++; g.picked = null;
        if (g.i >= g.qs.length) {
          g.newRecord = saveBest('quiz_' + g.level, g.score);
          if (g.score >= g.qs.length - 1) addBadge('quiz');
        }
        break;
      case 'replayQuiz': startQuiz(g.level); return;
      case 'word': {
        if (g.picked !== null) return;
        g.picked = +btn.dataset.i;
        const ok = g.opts[g.picked] === g.pool[g.round];
        if (ok) { g.score++; g.streak++; g.bestStreak = Math.max(g.bestStreak, g.streak); } else g.streak = 0;
        g.history.push(ok);
        const round = g.round;
        setTimeout(() => {
          if (game !== g || g.round !== round) return;
          g.round++; makeWordOptions();
          if (g.round >= g.n) {
            g.newRecord = saveBest('words', g.score);
            if (g.score >= g.n - 2) addBadge('words');
          }
          renderGame();
        }, ok ? 750 : 1500);
        break;
      }
      case 'replayWords': startWords(); break;
      case 'hunt': {
        const i = +btn.dataset.i;
        state.hunt = state.hunt.includes(i) ? state.hunt.filter(x => x !== i) : [...state.hunt, i];
        store.set('hunt', state.hunt);
        if (state.hunt.length === HUNT.length) { toastKey('hunt_done', 'ok'); addBadge('hunt'); }
        break;
      }
      case 'huntReset': state.hunt = []; store.set('hunt', state.hunt); break;
    }
    renderGame();
  }

  /* ---------- Cartes postales (file d'attente hors ligne) ---------- */
  const savePostcards = () => store.set('postcards', state.postcards);

  function renderPostcards() {
    const list = $('#postList');
    const pending = state.postcards.filter(c => c.status === 'pending').length;
    const count = $('#postCount');
    count.hidden = pending === 0;
    count.textContent = pending;
    if (!state.postcards.length) { list.innerHTML = `<li class="muted">${esc(t('post_empty'))}</li>`; return; }
    list.innerHTML = state.postcards.map(c => `
      <li class="postcard ${c.status}">
        <div class="pc-top"><strong>${esc(c.to || '💌')}</strong><span class="pc-status">${esc(t('st_' + c.status))}</span></div>
        <p>${esc(c.msg)}</p><small class="muted">${esc(fmtTime(c.ts))}</small>
      </li>`).join('');
  }

  /* Envoi simulé : il n'y a pas de serveur dans cette démo.
     Pour un vrai projet, remplacer le setTimeout par un fetch() vers l'API. */
  function sendCards(cards, auto) {
    setTimeout(() => {
      if (netLevel() !== 'good') return; // réseau reperdu entre-temps : la carte reste en attente
      cards.forEach(c => { c.status = 'sent'; });
      savePostcards(); renderPostcards();
      if (auto) toastKey('synced', 'ok', { n: cards.length }); else toastKey('post_sent', 'ok');
      addBadge('post');
    }, 800);
  }
  function flushPostcards() {
    const pending = state.postcards.filter(c => c.status === 'pending');
    if (pending.length) sendCards(pending, true);
  }

  function onPostSubmit(e) {
    e.preventDefault();
    const msg = $('#postMsg').value.trim();
    if (!msg) return;
    const card = { id: Date.now(), to: $('#postTo').value.trim(), msg, ts: Date.now(), status: 'pending' };
    state.postcards.unshift(card);
    savePostcards();
    e.target.reset();
    renderPostcards();
    if (netLevel() === 'good') sendCards([card], false);
    else toastKey('post_queued', 'warn');
  }

  /* ---------- Pause en famille ---------- */
  function openPause() {
    const m = $('#pauseModal');
    m.hidden = false;
    m.querySelector('button').focus();
  }
  function closePause() { $('#pauseModal').hidden = true; }

  /* ---------- Onglets ---------- */
  function showTab(id) {
    $$('.tab').forEach(b => { const on = b.dataset.tab === id; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    $$('.panel').forEach(p => { p.hidden = p.id !== 'panel-' + id; });
    store.set('tab', id);
  }

  /* ---------- Rendu global ---------- */
  function renderAll() {
    applyI18n();
    renderNet();
    renderJourney();
    renderTicket();
    renderWeather();
    renderNews();
    renderGame();
    renderBadges();
    renderPostcards();
  }

  /* ---------- Hors connexion : Service Worker ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    navigator.serviceWorker.register('sw.js').catch(() => { /* l'appli marche quand même, sans cache */ });
  }

  /* ---------- Démarrage ---------- */
  function bind() {
    $$('[data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
    $('#playBtn').addEventListener('click', () => (running ? stop() : play()));
    $('#resetBtn').addEventListener('click', resetJourney);
    $$('[data-dir]').forEach(b => b.addEventListener('click', () => {
      if (journey.elapsed > 0 || journey.dir === b.dataset.dir) return;
      journey.dir = b.dataset.dir; saveJourney();
      renderJourney(); renderTicket(); renderWeather(); refreshWeather();
    }));
    $$('[data-speed]').forEach(b => b.addEventListener('click', () => {
      journey.speed = b.dataset.speed; saveJourney(); renderJourney();
    }));

    $$('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('#gameArea').addEventListener('click', onGameClick);
    $('#newsBody').addEventListener('click', onNewsClick);
    $$('[data-news-cat]').forEach(b => b.addEventListener('click', () => {
      state.newsCat = b.dataset.newsCat; store.set('newsCat', state.newsCat); renderNews();
    }));
    $('#postForm').addEventListener('submit', onPostSubmit);

    // Convertisseur € ⇄ £
    const eur = $('#eur'), gbp = $('#gbp');
    const num = v => parseFloat(String(v).replace(',', '.'));
    eur.addEventListener('input', () => { const v = num(eur.value); gbp.value = isNaN(v) ? '' : (v * RATE).toFixed(2); });
    gbp.addEventListener('input', () => { const v = num(gbp.value); eur.value = isNaN(v) ? '' : (v / RATE).toFixed(2); });
    eur.dispatchEvent(new Event('input'));

    // Fenêtre pause en famille
    $('#pauseModal').addEventListener('click', e => {
      if (e.target.id === 'pauseModal' || e.target.closest('[data-close]')) return closePause();
      const g = e.target.closest('[data-game]');
      if (g) { closePause(); showTab('games'); openGame(g.dataset.game); $('main').scrollIntoView({ behavior: 'smooth' }); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closePause(); });

    // Vraie détection réseau du navigateur
    window.addEventListener('offline', () => { state.realOnline = false; renderNet(); toastKey('ev_offline', 'warn'); });
    window.addEventListener('online', () => {
      state.realOnline = true; renderNet();
      if (state.simNet === 'good') toastKey('ev_online', 'ok');
    });

    // Sauvegarde si on quitte la page en pleine traversée
    window.addEventListener('pagehide', saveJourney);
  }

  function init() {
    $('#qr').innerHTML = buildQR('MM-4821');
    loadLogo();
    restoreJourney();
    bind();
    showTab(store.get('tab', 'ticket'));
    renderAll();
    registerSW();
  }

  init();
})();
