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
    weatherError: false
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
    const bar = $('#netBar');
    bar.hidden = n === 'good';
    bar.className = 'net-banner net-bar-' + n;
    bar.textContent = n === 'good' ? '' : t('bar_' + n);
    if (n !== lastNet) {
      lastNet = n;
      if (n === 'good') { flushPostcards(); refreshWeather(); }
      renderWeather();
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

  // Place la navette sur la courbe du tunnel (France à gauche, Angleterre à droite)
  function placeShuttle(ratio, out) {
    const path = $('#trackPath');
    if (!path.getTotalLength) return;
    const len = path.getTotalLength();
    const d = (out ? ratio : 1 - ratio) * len;
    const p = path.getPointAtLength(d);
    const q = path.getPointAtLength(Math.min(len, d + 1));
    const p0 = path.getPointAtLength(Math.max(0, d - 1));
    const deg = Math.atan2(q.y - p0.y, q.x - p0.x) * 180 / Math.PI;
    $('#shuttle').setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${deg.toFixed(1)})`);
    const done = $('#trackDone');
    done.style.strokeDasharray = out ? `${d} ${len}` : `0 ${d} ${len - d} ${len}`;
  }

  function renderJourney() {
    const e = journey.elapsed, out = journey.dir === 'out';
    const ratio = e / TOTAL;
    placeShuttle(ratio, out);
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
  const head = (title, right = '') => `
    <div class="game-head">
      <button class="link-btn" data-act="menu">${esc(t('back'))}</button>
      <strong>${esc(title)}</strong><span class="game-score">${right}</span>
    </div>`;
  const bar = pct => `<div class="progress"><div style="width:${pct}%"></div></div>`;

  function renderGame() {
    const area = $('#gameArea');
    const g = game;
    area.className = 'game-area' + (g.screen === 'menu' ? '' : ' card');
    if (g.screen === 'menu') {
      area.innerHTML = `<div class="game-menu">
        ${[['quiz', '🧠'], ['words', '🗣️'], ['hunt', '🔍']].map(([id, ico]) => `
          <button class="game-card gt-${id}" data-act="open" data-game="${id}">
            <span class="gc-ico" aria-hidden="true">${ico}</span>
            <span class="gc-text"><strong>${esc(t('g_' + id))}</strong><small>${esc(t('g_' + id + '_d'))}</small></span>
            <span class="gc-go" aria-hidden="true">›</span>
          </button>`).join('')}
      </div>`;
    } else if (g.screen === 'quizLevel') {
      area.innerHTML = head(t('g_quiz')) + `<p class="center">${esc(t('choose_level'))}</p>
        <div class="game-menu">
          <button class="game-card" data-act="level" data-level="kids"><span><strong>${esc(t('level_kids'))}</strong><small>${esc(t('level_kids_d'))}</small></span></button>
          <button class="game-card" data-act="level" data-level="all"><span><strong>${esc(t('level_all'))}</strong><small>${esc(t('level_all_d'))}</small></span></button>
        </div>`;
    } else if (g.screen === 'quiz') {
      const n = g.qs.length;
      if (g.i >= n) {
        const msg = g.score >= n - 1 ? 'res_great' : g.score >= n / 2 ? 'res_good' : 'res_try';
        area.innerHTML = head(t('g_quiz')) + `
          <div class="result"><div class="result-big">${g.score} / ${n}</div>
          <div class="stars" aria-hidden="true">${'⭐'.repeat(Math.round((g.score / n) * 5)) || '💪'}</div>
          <p>${esc(t(msg))}</p>
          <button class="btn btn-primary" data-act="replayQuiz">${esc(t('replay'))}</button></div>`;
        return;
      }
      const cur = g.qs[g.i];
      const answered = g.picked !== null;
      const choices = cur.order.map((ai, k) => {
        let cls = '';
        if (answered) { if (ai === cur.q.c) cls = 'correct'; else if (ai === g.picked) cls = 'wrong'; }
        return `<button class="choice ${cls}" data-act="answer" data-a="${ai}" ${answered ? 'disabled' : ''}><span class="choice-key" aria-hidden="true">${'ABCD'[k]}</span><span>${esc(L(cur.q.a[ai]))}</span></button>`;
      }).join('');
      let fb = '';
      if (answered) {
        const ok = g.picked === cur.q.c;
        fb = `<div class="feedback ${ok ? 'ok' : 'ko'}" role="status"><strong>${esc(ok ? t('correct') : t('wrong', { a: L(cur.q.a[cur.q.c]) }))}</strong><span>💡 ${esc(L(cur.q.f))}</span></div>
          <button class="btn btn-primary btn-block" data-act="nextQ">${esc(g.i < n - 1 ? t('next') : t('see_result'))}</button>`;
      }
      area.innerHTML = head(t('q_count', { i: g.i + 1, n }), esc(t('score', { s: g.score }))) + bar((g.i / n) * 100) +
        `<h3 class="question">${esc(L(cur.q.q))}</h3><div class="choices">${choices}</div>${fb}`;
    } else if (g.screen === 'words') {
      if (g.round >= g.n) {
        const msg = g.score >= g.n - 2 ? 'res_great' : g.score >= g.n / 2 ? 'res_good' : 'res_try';
        area.innerHTML = head(t('g_words')) + `
          <div class="result"><div class="result-big">${g.score} / ${g.n}</div>
          <p>${esc(t(msg))}</p>
          <button class="btn btn-primary" data-act="replayWords">${esc(t('replay'))}</button></div>`;
        return;
      }
      const w = g.pool[g.round];
      const from = state.lang, to = state.lang === 'fr' ? 'en' : 'fr';
      const opts = g.opts.map((o, i) => {
        let cls = '';
        if (g.picked !== null) { if (o === w) cls = 'correct'; else if (i === g.picked) cls = 'wrong'; }
        return `<button class="choice ${cls}" data-act="word" data-i="${i}" ${g.picked !== null ? 'disabled' : ''}>${esc(o[to])}</button>`;
      }).join('');
      area.innerHTML = head(t('words_round', { i: g.round + 1, n: g.n }), esc(t('streak', { n: g.streak }))) + bar((g.round / g.n) * 100) +
        `<p class="center muted">${esc(t('words_prompt'))}</p>
         <div class="word-card"><span class="word-emoji" aria-hidden="true">${w.e}</span><span class="word">${esc(w[from])}</span></div>
         <div class="choices grid2">${opts}</div>`;
    } else if (g.screen === 'hunt') {
      const found = state.hunt.length, total = HUNT.length;
      area.innerHTML = head(t('g_hunt'), esc(t('hunt_progress', { n: found, t: total }))) + bar((found / total) * 100) +
        `<p class="center muted">${esc(t('hunt_sub'))}</p>
         <div class="hunt">${HUNT.map((h, i) => {
          const on = state.hunt.includes(i);
          return `<button class="hunt-item ${on ? 'on' : ''}" data-act="hunt" data-i="${i}" aria-pressed="${on}">
            <span class="hunt-ico" aria-hidden="true">${on ? '✅' : h.e}</span><span>${esc(L(h.t))}</span></button>`;
        }).join('')}</div>
         <button class="btn btn-ghost btn-block" data-act="huntReset">${esc(t('hunt_reset'))}</button>`;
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
    game = { screen: 'quiz', level, qs, i: 0, score: 0, picked: null };
    renderGame();
  }
  function startWords() {
    game = { screen: 'words', round: 0, n: 10, score: 0, streak: 0, pool: shuffle(WORDS).slice(0, 10), picked: null };
    makeWordOptions();
  }
  function makeWordOptions() {
    const w = game.pool[game.round];
    if (!w) return;
    game.opts = shuffle([w, ...shuffle(WORDS.filter(x => x !== w)).slice(0, 3)]);
    game.picked = null;
  }

  function onGameClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act, g = game;
    switch (act) {
      case 'menu': game = { screen: 'menu' }; break;
      case 'open': openGame(btn.dataset.game); return;
      case 'level': startQuiz(btn.dataset.level); return;
      case 'answer':
        if (g.picked !== null) return;
        g.picked = +btn.dataset.a;
        if (g.picked === g.qs[g.i].q.c) g.score++;
        break;
      case 'nextQ':
        g.i++; g.picked = null;
        if (g.i >= g.qs.length && g.score >= g.qs.length - 1) addBadge('quiz');
        break;
      case 'replayQuiz': startQuiz(g.level); return;
      case 'word': {
        if (g.picked !== null) return;
        g.picked = +btn.dataset.i;
        const ok = g.opts[g.picked] === g.pool[g.round];
        if (ok) { g.score++; g.streak++; } else g.streak = 0;
        const round = g.round;
        setTimeout(() => {
          if (game !== g || g.round !== round) return;
          g.round++; makeWordOptions();
          if (g.round >= g.n && g.score >= g.n - 2) addBadge('words');
          renderGame();
        }, ok ? 700 : 1400);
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
    $('#postForm').addEventListener('submit', onPostSubmit);
    $$('[data-sticker]').forEach(b => b.addEventListener('click', () => {
      const ta = $('#postMsg');
      if (ta.value.length + b.dataset.sticker.length <= 280) ta.value += b.dataset.sticker;
      ta.focus();
    }));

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
    restoreJourney();
    bind();
    showTab(store.get('tab', 'ticket'));
    renderAll();
    registerSW();
  }

  init();
})();
