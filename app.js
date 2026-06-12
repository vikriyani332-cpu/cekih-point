/* ===== SCORE CEKIH V7 — APP.JS ===== */
'use strict';

// ===================== CONSTANTS =====================
const LS_KEY = 'scoreCekihV7';
const MAX_POS = 1000;
const PLAYER_COLORS = ['#c9a227','#4fc3f7','#81c784','#f48fb1'];
const SUIT_CHARS = ['♠','♥','♦','♣'];
const AI_COMMENTS = [
  'Wah tipis banget selisihnya!',
  'Kayaknya ada yang mau comeback nih',
  'Hati-hati yang di bawah lagi ngintip!',
  'Situasi makin panas!',
  'Siapa yang bakal menang ya?',
  'Jangan santai dulu, masih panjang!',
  'Fokus fokus!',
  'Wah berbahaya ini!'
];

// ===================== STATE =====================
let state = {
  screen: 'loading', // loading | setup | game | newround
  ronde: 1,
  puteran: 0,
  target: 1000,
  players: [], // {id, name, score, stars, burns, burned, tripleBurn, highestScore, isInRecoveryMode, recoveryStartPuteran, consecutiveMinus, consecutiveMinusAudioPlayed, prevRank}
  history: [], // [{ronde, puteran, scores:{}, burns:[], timestamp}]
  bakaranCandidates: [], // [{pelakuId, korbanId}]
  bakaranConfirmed: false,
  archive: {}, // {name: {stars, burns, burned, tripleBurn, highestScore}}
  achievements: {}, // {name: {id: bool}}
  chartData: [], // [{puteran, ronde, scores:{id:score}, burns:[korbanId]}]
  aiComment: '',
  undoStack: [], // snapshots
  bgSoundOn: true,
  lightMode: false,
  newRoundPending: false,
  winnerThisRound: null
};

// ===================== AUDIO =====================
let bgAudio = null;
let sfxMinus = null;
let sfxMinus2 = null;
let audioCtx = null;

function initAudio() {
  bgAudio = new Audio('casino_bg.mp3');
  bgAudio.loop = true;
  bgAudio.volume = state.bgSoundOn ? 1.0 : 0;
  sfxMinus = new Audio('mulai_dari_0_ya_bapak.wav');
  sfxMinus2 = new Audio('kok_minus_terus_sih_gamau_menang.wav');
  if (state.bgSoundOn) {
    bgAudio.play().catch(() => {});
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  } catch(e) {}
}

function ducklBg() {
  if (bgAudio) bgAudio.volume = 0.15;
}
function unduckBg() {
  if (bgAudio && state.bgSoundOn) bgAudio.volume = 1.0;
}

function playClick() {
  if (!audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);
    osc.start(); osc.stop(audioCtx.currentTime + 0.1);
  } catch(e) {}
}

async function getSuaraCowo() {
  return new Promise(resolve => {
    const tryFind = () => {
      const voices = speechSynthesis.getVoices();
      if (voices.length > 0) {
        const male = voices.find(v => v.lang === 'id-ID' && /male|pria|laki/i.test(v.name))
          || voices.find(v => v.lang === 'id-ID')
          || voices.find(v => v.lang.startsWith('id'))
          || voices[0];
        resolve(male);
      } else {
        resolve(null);
      }
    };
    if (speechSynthesis.getVoices().length > 0) {
      tryFind();
    } else {
      speechSynthesis.addEventListener('voiceschanged', tryFind, { once: true });
      setTimeout(tryFind, 1500); // fallback
    }
  });
}

async function speak(text) {
  return new Promise(async resolve => {
    if (!text) { resolve(); return; }
    speechSynthesis.cancel();
    ducklBg();
    await new Promise(r => setTimeout(r, 80));
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'id-ID';
    utter.rate = 1;
    utter.pitch = 0.8;
    utter.volume = 1;
    utter.voice = await getSuaraCowo();
    utter.onend = () => { resolve(); };
    utter.onerror = () => { resolve(); };
    speechSynthesis.speak(utter);
    // Fallback timeout
    setTimeout(() => resolve(), (text.length * 80) + 2000);
  });
}

async function playWav(audio) {
  return new Promise(resolve => {
    if (!audio) { resolve(); return; }
    ducklBg();
    audio.currentTime = 0;
    audio.play().catch(() => {});
    audio.onended = () => { unduckBg(); resolve(); };
    audio.onerror = () => { unduckBg(); resolve(); };
    setTimeout(() => { unduckBg(); resolve(); }, 8000);
  });
}

function stopAllAudio() {
  speechSynthesis.cancel();
  if (sfxMinus) { sfxMinus.pause(); sfxMinus.currentTime = 0; }
  if (sfxMinus2) { sfxMinus2.pause(); sfxMinus2.currentTime = 0; }
  unduckBg();
}

// ===================== NUMBER TO BAHASA =====================
function numberToBahasaIndonesia(n) {
  if (isNaN(n)) return 'nol';
  if (n < 0) return 'minus ' + numberToBahasaIndonesia(-n);
  n = Math.floor(n);
  if (n === 0) return 'nol';
  const satuan = ['','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan',
    'sepuluh','sebelas','dua belas','tiga belas','empat belas','lima belas','enam belas',
    'tujuh belas','delapan belas','sembilan belas'];
  if (n < 20) return satuan[n];
  if (n < 100) {
    const t = Math.floor(n/10);
    const s = n % 10;
    const tens = ['','','dua puluh','tiga puluh','empat puluh','lima puluh','enam puluh','tujuh puluh','delapan puluh','sembilan puluh'];
    return tens[t] + (s ? ' ' + satuan[s] : '');
  }
  if (n < 200) return 'seratus' + (n-100 ? ' ' + numberToBahasaIndonesia(n-100) : '');
  if (n < 1000) {
    const h = Math.floor(n/100);
    const r = n % 100;
    return satuan[h] + ' ratus' + (r ? ' ' + numberToBahasaIndonesia(r) : '');
  }
  if (n < 2000) return 'seribu' + (n-1000 ? ' ' + numberToBahasaIndonesia(n-1000) : '');
  if (n < 1000000) {
    const k = Math.floor(n/1000);
    const r = n % 1000;
    return numberToBahasaIndonesia(k) + ' ribu' + (r ? ' ' + numberToBahasaIndonesia(r) : '');
  }
  return n.toString();
}

// ===================== LOCAL STORAGE =====================
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch(e) {}
}
function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state = Object.assign(state, saved);
    }
  } catch(e) {}
}

// ===================== SUIT OVERLAY =====================
function initSuitOverlay() {
  const el = document.getElementById('suit-overlay');
  if (!el) return;
  el.innerHTML = '';
  const count = 20;
  for (let i = 0; i < count; i++) {
    const span = document.createElement('span');
    span.textContent = SUIT_CHARS[i % 4];
    span.style.left = (Math.random() * 100) + 'vw';
    span.style.top = (Math.random() * 100) + 'vh';
    span.style.animationDuration = (15 + Math.random() * 20) + 's';
    span.style.animationDelay = -(Math.random() * 20) + 's';
    span.style.fontSize = (40 + Math.random() * 80) + 'px';
    el.appendChild(span);
  }
}

// ===================== LOADING SCREEN =====================
function showLoadingScreen() {
  const ls = document.getElementById('loading-screen');
  if (ls) ls.style.display = 'flex';
}
function hideLoadingScreen() {
  const ls = document.getElementById('loading-screen');
  if (ls) {
    ls.classList.add('fade-out');
    setTimeout(() => { ls.style.display = 'none'; }, 900);
  }
}

// ===================== TOAST =====================
function showToast(msg, duration = 2800) {
  const wrap = document.getElementById('toast-wrap');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

// ===================== CONFIRM DIALOG =====================
function showConfirm(msg, onYes, onNo) {
  const d = document.getElementById('confirm-dialog');
  document.getElementById('confirm-msg').textContent = msg;
  d.classList.add('visible');
  document.getElementById('confirm-yes').onclick = () => {
    d.classList.remove('visible');
    if (onYes) onYes();
  };
  document.getElementById('confirm-no').onclick = () => {
    d.classList.remove('visible');
    if (onNo) onNo();
  };
}

// ===================== PUSH/POP UNDO =====================
function pushUndo() {
  const snap = JSON.parse(JSON.stringify({
    ronde: state.ronde,
    puteran: state.puteran,
    players: state.players,
    history: state.history,
    bakaranCandidates: state.bakaranCandidates,
    bakaranConfirmed: state.bakaranConfirmed,
    chartData: state.chartData,
    archive: state.archive,
    achievements: state.achievements,
    aiComment: state.aiComment,
    winnerThisRound: state.winnerThisRound,
    newRoundPending: state.newRoundPending
  }));
  state.undoStack.push(snap);
  if (state.undoStack.length > 20) state.undoStack.shift();
}

function popUndo() {
  if (state.undoStack.length === 0) { showToast('Tidak ada yang bisa di-undo'); return; }
  stopAllAudio();
  const snap = state.undoStack.pop();
  state.ronde = snap.ronde;
  state.puteran = snap.puteran;
  state.players = snap.players;
  state.history = snap.history;
  state.bakaranCandidates = snap.bakaranCandidates;
  state.bakaranConfirmed = snap.bakaranConfirmed;
  state.chartData = snap.chartData;
  state.archive = snap.archive;
  state.achievements = snap.achievements;
  state.aiComment = snap.aiComment;
  state.winnerThisRound = snap.winnerThisRound;
  state.newRoundPending = snap.newRoundPending;
  saveState();
  renderScoreInputs();
  renderGame();
  showToast('⏪ Undo berhasil');
}

// ===================== RANKING HELPERS =====================
function computeRanking(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score || players.indexOf(a) - players.indexOf(b));
  const ranked = players.map(p => {
    return { id: p.id, rank: sorted.findIndex(s => s.id === p.id) + 1 };
  });
  return ranked;
}

function applyRanking(players) {
  const ranked = computeRanking(players);
  players.forEach(p => {
    const r = ranked.find(x => x.id === p.id);
    if (r) p.rank = r.rank;
  });
}

// ===================== SETUP SCREEN =====================
function showSetupScreen(isNewRound = false) {
  state.screen = isNewRound ? 'newround' : 'setup';
  document.getElementById('setup-screen').style.display = 'block';
  document.getElementById('game-screen').style.display = 'none';
  const nr = document.getElementById('new-round-screen');
  if (nr) nr.classList.remove('visible');

  const title = document.getElementById('setup-title');
  if (isNewRound && title) {
    title.textContent = 'RONDE BARU';
  } else if (title) {
    title.textContent = 'SCORE CEKIH';
  }

  // Pre-fill player names if new round
  if (isNewRound) {
    state.players.forEach((p, i) => {
      const el = document.getElementById('player-name-' + i);
      if (el) el.value = p.name;
    });
    const tgt = document.getElementById('target-input');
    if (tgt) tgt.value = state.target;
    highlightTarget(state.target);
  }
}

function highlightTarget(val) {
  document.querySelectorAll('.target-opt').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.val) === parseInt(val));
  });
}

function startGame() {
  playClick();
  const names = [];
  for (let i = 0; i < 4; i++) {
    const el = document.getElementById('player-name-' + i);
    const name = el ? el.value.trim() : '';
    names.push(name || ('Pemain ' + (i+1)));
  }
  const tgt = document.getElementById('target-input');
  state.target = parseInt(tgt ? tgt.value : 1000) || 1000;

  const isNewRound = state.screen === 'newround';
  const prevPlayers = isNewRound ? state.players : [];

  state.players = names.map((name, i) => {
    const existing = prevPlayers.find(p => p.name === name);
    const archiveData = state.archive[name] || {};
    return {
      id: 'p' + i,
      name: name,
      score: 0,
      rank: i + 1,
      prevRank: 0, // 0 = no prev (first puteran of ronde)
      stars: existing ? existing.stars : (archiveData.stars || 0),
      burns: existing ? existing.burns : (archiveData.burns || 0),
      burned: existing ? existing.burned : (archiveData.burned || 0),
      tripleBurn: existing ? existing.tripleBurn : (archiveData.tripleBurn || 0),
      highestScore: existing ? existing.highestScore : (archiveData.highestScore || 0),
      isInRecoveryMode: false,
      recoveryStartPuteran: -1,
      recoveryExitPuteran: -1,
      consecutiveMinus: 0,
      consecutiveMinusAudioPlayed: false
    };
  });

  if (!isNewRound) {
    state.ronde = 1;
    state.history = [];
    state.chartData = [];
  } else {
    state.ronde += 1;
  }
  state.puteran = 0;
  state.bakaranCandidates = [];
  state.bakaranConfirmed = false;
  state.winnerThisRound = null;
  state.newRoundPending = false;
  state.undoStack = [];
  state.screen = 'game';

  // Update archive
  state.players.forEach(p => {
    if (!state.archive[p.name]) {
      state.archive[p.name] = { stars: p.stars, burns: p.burns, burned: p.burned, tripleBurn: p.tripleBurn, highestScore: p.highestScore };
    }
  });

  applyRanking(state.players);
  saveState();

  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('game-screen').style.display = 'block';
  renderScoreInputs();
  renderGame();

  // TTS
  speak('Permainan dimulai');
}

// ===================== RENDER GAME =====================
function renderGame() {
  renderInfoBar();
  renderPlayerCards();
  renderBakaranSection();
  renderAIComment();
  renderTabContent(currentTab);
  updateProgressBars();
}

function renderInfoBar() {
  const r = document.getElementById('info-ronde');
  const p = document.getElementById('info-puteran');
  const t = document.getElementById('info-target');
  if (r) r.textContent = state.ronde;
  if (p) p.textContent = state.puteran;
  if (t) t.textContent = state.target;
}

function renderPlayerCards() {
  const grid = document.getElementById('players-grid');
  if (!grid) return;
  grid.innerHTML = '';
  applyRanking(state.players);
  const sorted = [...state.players].sort((a,b) => a.rank - b.rank);
  sorted.forEach(p => {
    const card = createPlayerCard(p);
    grid.appendChild(card);
  });
  // Update input labels
  state.players.forEach((p, i) => {
    const lbl = document.getElementById('input-label-' + p.id);
    if (lbl) lbl.textContent = p.name;
  });
}

function createPlayerCard(p) {
  const card = document.createElement('div');
  card.className = 'player-card rank-' + p.rank;
  card.id = 'card-' + p.id;

  // Stars
  const starsHtml = p.stars > 0 ? '⭐'.repeat(p.stars) : '';

  // Danger status
  const dangerInfo = getDangerStatus(p);

  // Progress bar
  const pct = Math.max(0, Math.min(100, (p.score / state.target) * 100));

  // Badges
  let badges = '';
  if (p.isInRecoveryMode) badges += '<span class="badge badge-recovery">🔄 Recovery</span>';
  if (p.score < 0) badges += '<span class="badge-thumb">👎</span>';
  badges += '<span class="badge ' + dangerInfo.cls + '">' + dangerInfo.label + '</span>';

  card.innerHTML = `
    <div class="card-rank-badge r${p.rank}" id="rank-badge-${p.id}">#${p.rank}</div>
    <div style="font-size:9px;color:rgba(255,255,255,0.3);margin-bottom:2px;letter-spacing:0.5px">R${state.ronde} · P${state.puteran}</div>
    <div class="card-player-name">${escHtml(p.name)}</div>
    <div class="card-stars">${starsHtml}</div>
    <div class="card-score ${p.score < 0 ? 'negative' : ''}" id="score-display-${p.id}">${p.score}</div>
    <div class="card-score-delta" id="delta-${p.id}"></div>
    <div class="card-progress-wrap">
      <div class="card-progress-bar" id="progress-${p.id}" style="width:${pct}%"></div>
    </div>
    <div class="card-badges">${badges}</div>
  `;
  return card;
}

function getDangerStatus(p) {
  const diff = state.target - p.score;
  const maxScore = Math.max(...state.players.map(x => x.score));
  const gap = maxScore - p.score;
  if (p.score < 0 || gap > state.target * 0.8) return { cls: 'badge-crit', label: '🔴 Kritis' };
  if (gap > state.target * 0.5) return { cls: 'badge-danger', label: '🟠 Bahaya' };
  if (gap > state.target * 0.25) return { cls: 'badge-warn', label: '🟡 Waspada' };
  return { cls: 'badge-ok', label: '🟢 Aman' };
}

function updateProgressBars() {
  state.players.forEach(p => {
    const bar = document.getElementById('progress-' + p.id);
    if (bar) {
      const pct = Math.max(0, Math.min(100, (p.score / state.target) * 100));
      bar.style.width = pct + '%';
    }
  });
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ===================== SCORE INPUT =====================
function renderScoreInputs() {
  const wrap = document.getElementById('score-inputs-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';
  state.players.forEach(p => {
    const div = document.createElement('div');
    div.className = 'score-input-wrap';
    div.innerHTML = `
      <label class="score-input-label" id="input-label-${p.id}">${escHtml(p.name)}</label>
      <input class="score-input-field" type="number" id="score-input-${p.id}" placeholder="0" inputmode="numeric">
    `;
    wrap.appendChild(div);
  });
}

// ===================== SAVE PUTERAN =====================
async function savePuteran() {
  playClick();
  if (state.newRoundPending) { showToast('Selesaikan ronde dulu!'); return; }

  // Read inputs
  const inputs = {};
  let hasInput = false;
  for (const p of state.players) {
    const el = document.getElementById('score-input-' + p.id);
    const val = el ? (parseInt(el.value) || 0) : 0;
    // Validate max positive
    const clamped = val > MAX_POS ? MAX_POS : val;
    inputs[p.id] = clamped;
    if (val !== 0) hasInput = true;
  }
  if (!hasInput) { showToast('Masukkan skor terlebih dahulu!'); return; }

  pushUndo();
  state.puteran += 1;

  // Save prev ranks (before score update)
  const prevRanks = {};
  const isFirstPuteran = state.puteran === 1;

  state.players.forEach(p => {
    prevRanks[p.id] = isFirstPuteran ? 0 : (p.rank || 0);
  });

  // Apply scores
  const deltas = {};
  state.players.forEach(p => {
    const delta = inputs[p.id] || 0;
    deltas[p.id] = delta;
    p.score += delta;
    // Update highest score
    if (p.score > p.highestScore) {
      p.highestScore = p.score;
      if (state.archive[p.name]) state.archive[p.name].highestScore = p.highestScore;
    }
    // Consecutive minus tracking
    if (delta < 0) {
      p.consecutiveMinus = (p.consecutiveMinus || 0) + 1;
    } else {
      p.consecutiveMinus = 0;
      p.consecutiveMinusAudioPlayed = false;
    }
  });

  // Compute new ranks
  applyRanking(state.players);
  const newRanks = {};
  state.players.forEach(p => { newRanks[p.id] = p.rank; });

  // NOTE: isInRecoveryMode is checked DURING detectBakaran (korban protection).
  // Recovery check: burned at puteran N → protected during puteran N+1 → normal at puteran N+2
  // At this point, state.puteran is already incremented.
  // Recovery is STILL ACTIVE for this puteran (detectBakaran reads isInRecoveryMode).

  // Detect bakaran candidates (uses current isInRecoveryMode of each player)
  const bakaranCandidates = [];
  if (!isFirstPuteran) {
    bakaranCandidates.push(...detectBakaran(state.players, prevRanks, newRanks));
  }
  state.bakaranCandidates = bakaranCandidates;
  state.bakaranConfirmed = false;

  // Update prevRank for next puteran
  state.players.forEach(p => {
    p.prevRank = newRanks[p.id];
  });

  // Update mode recovery status AFTER bakaran detection
  // Burned at puteran R → isInRecoveryMode=true, recoveryStartPuteran=R
  // Protected during puteran R+1 (current puteran = R+1, condition: puteran <= R+1 → still recovery)
  // Normal at puteran R+2 (puteran > R+1 → exit recovery)
  state.players.forEach(p => {
    if (p.isInRecoveryMode && p.recoveryStartPuteran >= 0) {
      // Exit recovery when current puteran is more than 1 ahead of burn puteran
      if (state.puteran > p.recoveryStartPuteran + 1) {
        p.isInRecoveryMode = false;
        p.recoveryExitPuteran = state.puteran; // track when they exited
        p.recoveryStartPuteran = -1;
      }
    }
  });

  // History
  const histEntry = {
    ronde: state.ronde,
    puteran: state.puteran,
    scores: {},
    burns: [],
    timestamp: new Date().toISOString()
  };
  state.players.forEach(p => { histEntry.scores[p.id] = { name: p.name, delta: deltas[p.id], total: p.score }; });
  state.history.unshift(histEntry);

  // Chart data
  const chartPt = { ronde: state.ronde, puteran: state.puteran, scores: {}, burns: [] };
  state.players.forEach(p => { chartPt.scores[p.id] = p.score; });
  state.chartData.push(chartPt);

  // Check consecutive minus 3x audio
  for (const p of state.players) {
    if (p.consecutiveMinus >= 3 && !p.consecutiveMinusAudioPlayed) {
      p.consecutiveMinusAudioPlayed = true;
      setTimeout(() => playWav(sfxMinus2), 500);
      break;
    }
  }

  // Update archive stats
  state.players.forEach(p => {
    if (!state.archive[p.name]) state.archive[p.name] = {};
    state.archive[p.name].highestScore = p.highestScore;
    state.archive[p.name].stars = p.stars;
    state.archive[p.name].burns = p.burns;
    state.archive[p.name].burned = p.burned;
    state.archive[p.name].tripleBurn = p.tripleBurn;
  });

  // Check achievements
  checkAchievements();

  // AI comment
  state.aiComment = generateAIComment();

  saveState();

  // Animate cards
  animateCardFlips(deltas);
  animateScoreCounters(deltas);

  // Render
  renderGame();
  clearScoreInputs();

  // Check win BEFORE audio
  checkWin();

  // Audio sequence
  if (state.bakaranCandidates.length === 0 && !state.newRoundPending) {
    await runPostPuteranAudio(false);
  }
  // If there are bakaran candidates, audio is deferred until confirmation
}

function detectBakaran(players, prevRanks, newRanks) {
  const candidates = [];
  for (const pelaku of players) {
    const pelakuPrevRank = prevRanks[pelaku.id] || 0;
    const pelakuNewRank = newRanks[pelaku.id];
    if (pelakuPrevRank === 0) continue; // safety
    // Pelaku must have moved UP (lower rank number = higher position)
    if (pelakuNewRank >= pelakuPrevRank) continue;

    for (const korban of players) {
      if (korban.id === pelaku.id) continue;
      const korbanPrevRank = prevRanks[korban.id] || 0;
      const korbanNewRank = newRanks[korban.id];
      if (korbanPrevRank === 0) continue;

      // Korban must have been above pelaku before
      if (korbanPrevRank >= pelakuPrevRank) continue;
      // Korban must now be below pelaku
      if (korbanNewRank <= pelakuNewRank) continue;

      // Korban score must be > 0
      if (korban.score <= 0) continue;

      // Korban must NOT be in recovery mode
      if (korban.isInRecoveryMode) continue;

      // Rule: if both pelaku AND korban just exited recovery THIS puteran → they cannot burn each other
      const pelakuJustExited = (pelaku.recoveryExitPuteran === state.puteran);
      const korbanJustExited = (korban.recoveryExitPuteran === state.puteran);
      if (pelakuJustExited && korbanJustExited) continue;

      // Pelaku in recovery can still burn (pelaku.isInRecoveryMode is allowed)
      candidates.push({ pelakuId: pelaku.id, korbanId: korban.id });
    }
  }
  // Deduplicate
  const seen = new Set();
  return candidates.filter(c => {
    const key = c.pelakuId + '-' + c.korbanId;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function checkWin() {
  if (state.newRoundPending) return;
  for (const p of state.players) {
    if (p.score >= state.target) {
      p.stars += 1;
      if (state.archive[p.name]) state.archive[p.name].stars = p.stars;
      state.winnerThisRound = p.id;
      state.newRoundPending = true;
      state.bakaranCandidates = []; // clear pending bakaran
      saveState();
      showWinScreen(p);
      break;
    }
  }
}

// ===================== BAKARAN =====================
function renderBakaranSection() {
  const section = document.getElementById('bakaran-section');
  if (!section) return;
  if (state.bakaranCandidates.length === 0 || state.newRoundPending) {
    section.classList.remove('visible');
    return;
  }
  section.classList.add('visible');

  const list = document.getElementById('bakaran-candidates-list');
  if (!list) return;
  list.innerHTML = '';

  state.bakaranCandidates.forEach((cand, idx) => {
    const pelaku = state.players.find(p => p.id === cand.pelakuId);
    const korban = state.players.find(p => p.id === cand.korbanId);
    if (!pelaku || !korban) return;

    const item = document.createElement('div');
    item.className = 'bakaran-candidate-item';
    item.dataset.idx = idx;
    item.innerHTML = `
      <div class="bakaran-check ${cand.checked ? 'checked' : ''}" id="bc-check-${idx}"></div>
      <div class="bakaran-candidate-text">🔥 <strong>${escHtml(pelaku.name)}</strong> membakar <strong>${escHtml(korban.name)}</strong></div>
    `;
    item.onclick = () => toggleBakaranCheck(idx);
    list.appendChild(item);
  });
}

function toggleBakaranCheck(idx) {
  playClick();
  if (state.bakaranCandidates[idx]) {
    state.bakaranCandidates[idx].checked = !state.bakaranCandidates[idx].checked;
  }
  renderBakaranSection();
}

function selectAllBakaran() {
  playClick();
  state.bakaranCandidates.forEach(c => { c.checked = true; });
  renderBakaranSection();
}

async function konfirmasiBakaran() {
  playClick();
  const checked = state.bakaranCandidates.filter(c => c.checked);
  if (checked.length === 0) {
    showToast('Pilih minimal satu kandidat!');
    return;
  }

  // Group by pelaku
  const byPelaku = {};
  checked.forEach(c => {
    if (!byPelaku[c.pelakuId]) byPelaku[c.pelakuId] = [];
    byPelaku[c.pelakuId].push(c.korbanId);
  });

  // Execute burning
  const burnedPlayers = [];
  const burnEvents = [];

  for (const pelakuId in byPelaku) {
    const korbanIds = byPelaku[pelakuId];
    const pelaku = state.players.find(p => p.id === pelakuId);
    if (!pelaku) continue;

    korbanIds.forEach(korbanId => {
      const korban = state.players.find(p => p.id === korbanId);
      if (!korban) return;

      // Execute burn
      const prevScore = korban.score;
      korban.score = 0;
      korban.burned = (korban.burned || 0) + 1;
      korban.isInRecoveryMode = true;
      korban.recoveryStartPuteran = state.puteran;
      korban.recoveryExitPuteran = -1; // reset on re-entry
      pelaku.burns = (pelaku.burns || 0) + 1;

      burnedPlayers.push(korban.id);
      burnEvents.push({ pelaku: pelaku.name, korban: korban.name, korbanId: korban.id });

      // History entry
      if (state.history[0]) {
        state.history[0].burns.push({ pelakuId: pelakuId, korbanId: korbanId, pelakuName: pelaku.name, korbanName: korban.name });
      }
    });

    // Triple burn check
    if (korbanIds.length >= 3) {
      pelaku.tripleBurn = (pelaku.tripleBurn || 0) + 1;
      if (state.archive[pelaku.name]) state.archive[pelaku.name].tripleBurn = pelaku.tripleBurn;
      // Screen shake for triple burn
      document.getElementById('app').classList.add('screen-shake');
      setTimeout(() => document.getElementById('app').classList.remove('screen-shake'), 700);
    }
  }

  // Chart update — mark burns
  if (state.chartData.length > 0) {
    const last = state.chartData[state.chartData.length - 1];
    burnedPlayers.forEach(id => {
      if (!last.burns.includes(id)) last.burns.push(id);
      last.scores[id] = 0;
    });
  }

  // Update archive stats
  state.players.forEach(p => {
    if (!state.archive[p.name]) state.archive[p.name] = {};
    state.archive[p.name].burns = p.burns;
    state.archive[p.name].burned = p.burned;
    state.archive[p.name].tripleBurn = p.tripleBurn;
  });

  // Re-rank after burn
  applyRanking(state.players);

  // Clear bakaran
  state.bakaranCandidates = [];
  state.bakaranConfirmed = true;

  checkAchievements();
  saveState();

  // Animate fire + shake on burned cards
  burnedPlayers.forEach(id => {
    fireAnimation(id);
    const card = document.getElementById('card-' + id);
    if (card) card.classList.add('shake-anim');
    setTimeout(() => {
      const c2 = document.getElementById('card-' + id);
      if (c2) c2.classList.remove('shake-anim');
    }, 600);
  });

  renderGame();

  // Audio sequence
  ducklBg();
  for (const ev of burnEvents) {
    await speak(ev.pelaku + ' membakar ' + ev.korban);
    // Check if mulai_dari_0_ya_bapak needed
    const korban = state.players.find(p => p.id === ev.korbanId);
    if (korban && korban.burned > 1) {
      await playWav(sfxMinus);
    }
  }

  // Post burn audio
  await runPostPuteranAudio(true);
}

function cancelBakaran() {
  playClick();
  state.bakaranCandidates = [];
  state.bakaranConfirmed = true;
  saveState();
  renderBakaranSection();
  runPostPuteranAudio(false);
}

// ===================== POST PUTERAN AUDIO =====================
async function runPostPuteranAudio(hasBurn) {
  // Find who shuffles cards
  const shuffler = findShuffler(hasBurn);
  if (shuffler) {
    await speak(shuffler.name + ' tolong kocok kartunya ya');
  }

  // Total score announcement
  for (const p of state.players) {
    const scoreText = numberToBahasaIndonesia(p.score);
    await speak(p.name + ' mendapatkan ' + scoreText + ' poin');
  }

  unduckBg();

  // AI comment TTS (random)
  const aiLine = AI_COMMENTS[Math.floor(Math.random() * AI_COMMENTS.length)];
  await speak(aiLine);
}

function findShuffler(hasBurn) {
  const players = state.players;
  // Priority 1: If first puteran and someone has tutup tangan (+250) or triss (+300) -- simplified: skip, use score logic
  // Priority 2: Someone with minus score → most minus
  const minusPlayers = players.filter(p => p.score < 0);
  if (minusPlayers.length > 0) {
    return minusPlayers.reduce((a,b) => a.score < b.score ? a : b);
  }
  // Priority 3: Multiple just burned (score=0)
  const burned0 = players.filter(p => p.isInRecoveryMode && p.score === 0);
  if (hasBurn && burned0.length >= 2) {
    // Find who had highest score before burn — use highestScore as proxy
    return burned0.reduce((a,b) => a.highestScore > b.highestScore ? a : b);
  }
  // Priority 4: Lowest score
  return players.reduce((a,b) => a.score < b.score ? a : b);
}

// ===================== FIRE ANIMATION =====================
function fireAnimation(playerId) {
  const card = document.getElementById('card-' + playerId);
  const overlay = document.getElementById('fire-overlay');
  if (!overlay) return;
  const rect = card ? card.getBoundingClientRect() : { left: window.innerWidth/2, top: window.innerHeight/2, width: 100, height: 100 };
  const colors = ['#ff6b35','#ff8c00','#ffd700','#ff4500','#ff0000'];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('div');
    p.className = 'fire-particle';
    const size = 8 + Math.random() * 16;
    p.style.width = size + 'px';
    p.style.height = size + 'px';
    p.style.background = colors[Math.floor(Math.random() * colors.length)];
    p.style.left = (rect.left + Math.random() * rect.width) + 'px';
    p.style.top = (rect.top + Math.random() * rect.height) + 'px';
    p.style.animationDuration = (0.8 + Math.random() * 1.2) + 's';
    p.style.animationDelay = (Math.random() * 0.3) + 's';
    overlay.appendChild(p);
    setTimeout(() => p.remove(), 2000);
  }
}

// ===================== ANIMATE CARD FLIP & SCORE COUNTER =====================
function animateCardFlips(deltas) {
  for (const id in deltas) {
    const card = document.getElementById('card-' + id);
    if (card) {
      card.classList.remove('flip-anim');
      void card.offsetWidth; // reflow
      card.classList.add('flip-anim');
      setTimeout(() => card.classList.remove('flip-anim'), 700);
    }
  }
}

function animateScoreCounters(deltas) {
  for (const p of state.players) {
    const delta = deltas[p.id] || 0;
    if (delta === 0) continue;
    const el = document.getElementById('score-display-' + p.id);
    const deltaEl = document.getElementById('delta-' + p.id);
    if (!el) continue;

    const startVal = p.score - delta;
    const endVal = p.score;
    const duration = 600;
    const start = Date.now();

    if (deltaEl) {
      deltaEl.textContent = (delta > 0 ? '+' : '') + delta;
      deltaEl.className = 'card-score-delta ' + (delta > 0 ? 'pos' : 'neg');
      setTimeout(() => { if(deltaEl) deltaEl.textContent = ''; }, 2500);
    }

    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      const cur = Math.round(startVal + (endVal - startVal) * easeOut(progress));
      if (el) {
        el.textContent = cur;
        el.className = 'card-score ' + (cur < 0 ? 'negative' : '');
        el.classList.add('score-counter-anim');
      }
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

function clearScoreInputs() {
  state.players.forEach(p => {
    const el = document.getElementById('score-input-' + p.id);
    if (el) el.value = '';
  });
}

// ===================== WIN SCREEN =====================
function showWinScreen(player) {
  const ov = document.getElementById('win-overlay');
  if (!ov) return;
  document.getElementById('win-player-name').textContent = player.name;
  document.getElementById('win-stars-count').textContent = '⭐'.repeat(player.stars);
  ov.classList.add('visible');

  // Gold flash
  const flash = document.getElementById('flash-overlay');
  if (flash) {
    flash.classList.remove('flash');
    void flash.offsetWidth;
    flash.classList.add('flash');
  }

  // Stars canvas
  startStarAnimation();

  // Audio
  (async () => {
    await speak('Selamat ya ' + player.name + ' mendapatkan bintang satu');
    await speak('Ronde selesai, selamat berjuang dan fokus');
    unduckBg();
  })();
}

let starAnimFrame = null;
function startStarAnimation() {
  const canvas = document.getElementById('win-stars-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const stars = Array.from({length:80}, () => ({
    x: Math.random() * canvas.width,
    y: -20,
    vy: 2 + Math.random() * 4,
    vx: (Math.random()-0.5) * 2,
    rot: Math.random() * 360,
    size: 10 + Math.random() * 20,
    color: ['#c9a227','#f0d060','#fff','#ff6b35'][Math.floor(Math.random()*4)]
  }));
  const animate = () => {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    stars.forEach(s => {
      s.y += s.vy; s.x += s.vx; s.rot += 3;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot * Math.PI / 180);
      ctx.font = s.size + 'px serif';
      ctx.fillStyle = s.color;
      ctx.textAlign = 'center';
      ctx.fillText('⭐', 0, 0);
      ctx.restore();
      if (s.y > canvas.height) { s.y = -20; s.x = Math.random() * canvas.width; }
    });
    starAnimFrame = requestAnimationFrame(animate);
  };
  if (starAnimFrame) cancelAnimationFrame(starAnimFrame);
  starAnimFrame = requestAnimationFrame(animate);
}

function hideWinScreen() {
  const ov = document.getElementById('win-overlay');
  if (ov) ov.classList.remove('visible');
  if (starAnimFrame) cancelAnimationFrame(starAnimFrame);
}

function goToNewRound() {
  playClick();
  hideWinScreen();
  showSetupScreen(true);
}

// ===================== EDIT NAME =====================
function showEditNameModal() {
  playClick();
  const modal = document.getElementById('edit-name-modal');
  if (!modal) return;
  const form = document.getElementById('edit-name-form');
  form.innerHTML = '';
  state.players.forEach(p => {
    const div = document.createElement('div');
    div.className = 'input-group';
    div.innerHTML = `<label class="input-label">${escHtml(p.name)}</label>
    <input class="input-field" type="text" id="edit-name-${p.id}" value="${escHtml(p.name)}" placeholder="${escHtml(p.name)}">`;
    form.appendChild(div);
  });
  modal.style.display = 'flex';
}

function confirmEditName() {
  playClick();
  state.players.forEach(p => {
    const el = document.getElementById('edit-name-' + p.id);
    if (el && el.value.trim()) {
      const newName = el.value.trim();
      // Update archive
      if (state.archive[p.name] && newName !== p.name) {
        state.archive[newName] = state.archive[p.name];
        delete state.archive[p.name];
      }
      p.name = newName;
    }
  });
  document.getElementById('edit-name-modal').style.display = 'none';
  saveState();
  renderGame();
  showToast('Nama berhasil diperbarui!');
}

// ===================== AI COMMENT =====================
function generateAIComment() {
  const comments = [];
  // Ranking analysis
  const sorted = [...state.players].sort((a,b) => b.score - a.score);
  const leader = sorted[0];
  const last = sorted[3];
  const diff = leader.score - sorted[1].score;

  if (diff < 20) comments.push('Wah tipis banget selisihnya! Siapa yang bakal unggul?');
  if (last.score < 0) comments.push(last.name + ' sudah masuk zona minus, bahaya nih!');
  const nearWin = state.players.find(p => p.score >= state.target * 0.8);
  if (nearWin) comments.push(nearWin.name + ' sudah menjelang bintang! Fokus semua!');
  const recovery = state.players.find(p => p.isInRecoveryMode);
  if (recovery) comments.push(recovery.name + ' sedang recovery, awas jangan sampai kena bakar lagi!');
  if (state.bakaranConfirmed && state.history[0] && state.history[0].burns.length > 0) {
    comments.push('Dramatis! Ada yang baru kena bakar!');
  }

  if (comments.length === 0) {
    comments.push(AI_COMMENTS[Math.floor(Math.random() * AI_COMMENTS.length)]);
  }

  return comments[Math.floor(Math.random() * comments.length)];
}

function renderAIComment() {
  const section = document.getElementById('ai-section');
  const text = document.getElementById('ai-text');
  if (!section || !text) return;
  if (state.aiComment && state.puteran > 0) {
    section.classList.add('visible');
    text.textContent = state.aiComment;
  } else {
    section.classList.remove('visible');
  }
}

// ===================== ACHIEVEMENTS =====================
const ACHIEVEMENTS_DEF = [
  { id: 'tukang_ngocok', name: 'Tukang Ngocok Kartu', desc: 'Skor < 0', icon: '🃏', check: p => p.score < 0 },
  { id: 'tukang_bakar', name: 'Tukang Bakar', desc: 'Burns >= 3', icon: '🔥', check: p => (p.burns||0) >= 3 },
  { id: 'hari_apes', name: 'Hari Apes Gak Ada Yang Tau', desc: 'Burned >= 5', icon: '😢', check: p => (p.burned||0) >= 5 },
  { id: 'dewa_kartu', name: 'Dewa Kartu', desc: 'Highest score >= 500', icon: '👑', check: p => (p.highestScore||0) >= 500 },
  { id: 'dewa_dewa', name: 'Dewa Dari Segala Dewa', desc: 'Stars > 1', icon: '⚡', check: p => (p.stars||0) > 1 },
  { id: 'triple_burn', name: 'Triple Burn', desc: 'Triple Burn > 0', icon: '💥', check: p => (p.tripleBurn||0) > 0 }
];

function checkAchievements() {
  state.players.forEach(p => {
    if (!state.achievements[p.name]) state.achievements[p.name] = {};
    ACHIEVEMENTS_DEF.forEach(def => {
      if (!state.achievements[p.name][def.id] && def.check(p)) {
        state.achievements[p.name][def.id] = true;
        showToast('🏆 ' + p.name + ' unlock: ' + def.name);
      }
    });
  });
}

// ===================== TABS =====================
let currentTab = 'ranking';

function switchTab(tabName) {
  playClick();
  currentTab = tabName;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabName));
  renderTabContent(tabName);
}

function renderTabContent(tab) {
  switch(tab) {
    case 'ranking': renderRankingTab(); break;
    case 'history': renderHistoryTab(); break;
    case 'achievement': renderAchievementTab(); break;
    case 'stats': renderStatsTab(); break;
    case 'archive': renderArchiveTab(); break;
    case 'chart': renderChartTab(); break;
  }
}

function renderRankingTab() {
  const el = document.getElementById('tab-ranking');
  if (!el) return;
  applyRanking(state.players);
  const sorted = [...state.players].sort((a,b) => a.rank - b.rank);
  el.innerHTML = sorted.map(p => `
    <div class="ranking-row">
      <div class="ranking-pos r${p.rank}">${p.rank}</div>
      <div>
        <div class="ranking-name">${escHtml(p.name)} ${p.isInRecoveryMode ? '<span class="badge badge-recovery">🔄</span>' : ''}</div>
        <div style="font-size:11px;color:rgba(255,255,255,0.4)">${p.isInRecoveryMode ? 'Recovery Mode' : getDangerStatus(p).label}</div>
      </div>
      <div style="text-align:right">
        <div class="ranking-score ${p.score<0?'negative':''}">${p.score}</div>
        <div class="ranking-stars">${'⭐'.repeat(p.stars)}</div>
      </div>
    </div>
  `).join('');
}

function renderHistoryTab() {
  const el = document.getElementById('tab-history');
  if (!el) return;
  if (state.history.length === 0) {
    el.innerHTML = '<div class="empty-state">Belum ada riwayat puteran</div>';
    return;
  }
  el.innerHTML = state.history.slice(0, 30).map(h => {
    const time = new Date(h.timestamp).toLocaleTimeString('id-ID', {hour:'2-digit',minute:'2-digit'});
    let content = `<div class="h-ronde">Ronde ${h.ronde} · Puteran ${h.puteran} <span class="h-time">${time}</span></div>`;
    for (const id in h.scores) {
      const s = h.scores[id];
      const cls = s.delta > 0 ? 'h-pos' : (s.delta < 0 ? 'h-neg' : '');
      content += `<div class="${cls}">${escHtml(s.name)}: <b>${s.delta > 0 ? '+' : ''}${s.delta}</b> (Total: ${s.total})</div>`;
    }
    if (h.burns && h.burns.length > 0) {
      h.burns.forEach(b => {
        content += `<div class="h-fire">🔥 ${escHtml(b.pelakuName)} membakar ${escHtml(b.korbanName)}</div>`;
      });
    }
    return `<div class="history-entry">${content}</div>`;
  }).join('');
}

function renderAchievementTab() {
  const el = document.getElementById('tab-achievement');
  if (!el) return;
  const playerAchs = {};
  state.players.forEach(p => {
    if (!playerAchs[p.name]) playerAchs[p.name] = state.achievements[p.name] || {};
  });

  let html = '';
  state.players.forEach(p => {
    html += `<div style="font-family:Cinzel,serif;color:var(--gold);font-size:12px;margin:10px 0 6px;letter-spacing:1px;">${escHtml(p.name)}</div>`;
    ACHIEVEMENTS_DEF.forEach(def => {
      const unlocked = !!(state.achievements[p.name] && state.achievements[p.name][def.id]);
      html += `<div class="achievement-card ${unlocked ? 'unlocked' : ''}">
        <div class="achievement-icon">${def.icon}</div>
        <div class="achievement-info">
          <div class="achievement-name">${def.name}</div>
          <div class="achievement-desc">${def.desc}</div>
        </div>
        <div class="achievement-lock">${unlocked ? '✅' : '🔒'}</div>
      </div>`;
    });
  });
  el.innerHTML = html;
}

function renderStatsTab() {
  const el = document.getElementById('tab-stats');
  if (!el) return;
  el.innerHTML = state.players.map(p => `
    <div class="stats-player-card">
      <div class="stats-player-name">${escHtml(p.name)}</div>
      <div class="stats-grid">
        <div class="stat-item"><div class="stat-value">${'⭐'.repeat(p.stars) || '0'}</div><div class="stat-label">Bintang</div></div>
        <div class="stat-item"><div class="stat-value">${p.highestScore}</div><div class="stat-label">Skor Tertinggi</div></div>
        <div class="stat-item"><div class="stat-value">🔥 ${p.burns||0}</div><div class="stat-label">Total Bakar</div></div>
        <div class="stat-item"><div class="stat-value">💀 ${p.burned||0}</div><div class="stat-label">Total Terbakar</div></div>
        <div class="stat-item"><div class="stat-value">💥 ${p.tripleBurn||0}</div><div class="stat-label">Triple Burn</div></div>
        <div class="stat-item"><div class="stat-value">${p.score}</div><div class="stat-label">Skor Sekarang</div></div>
      </div>
    </div>
  `).join('');
}

function renderArchiveTab() {
  const el = document.getElementById('tab-archive');
  if (!el) return;
  const names = Object.keys(state.archive);
  if (names.length === 0) {
    el.innerHTML = '<div class="empty-state">Belum ada pemain tersimpan</div>';
    return;
  }
  el.innerHTML = names.map(name => {
    const a = state.archive[name];
    return `<div class="archive-row">
      <div class="archive-avatar">${escHtml(name.charAt(0).toUpperCase())}</div>
      <div>
        <div class="archive-name">${escHtml(name)}</div>
        <div style="font-size:11px;color:rgba(255,255,255,0.4)">🔥${a.burns||0} 💀${a.burned||0} 💥${a.tripleBurn||0} 🏆${a.highestScore||0}</div>
      </div>
      <div class="archive-stars">${'⭐'.repeat(a.stars||0) || '—'}</div>
    </div>`;
  }).join('');
}

function renderChartTab() {
  const canvas = document.getElementById('chart-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const data = state.chartData;
  if (data.length === 0) {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.font = '14px Inter';
    ctx.textAlign = 'center';
    ctx.fillText('Belum ada data grafik', canvas.width/2, canvas.height/2);
    return;
  }

  canvas.width = canvas.offsetWidth || 400;
  canvas.height = 260;

  const pad = { top: 20, right: 20, bottom: 30, left: 50 };
  const w = canvas.width - pad.left - pad.right;
  const h = canvas.height - pad.top - pad.bottom;

  // Find min/max
  let minScore = 0, maxScore = state.target;
  data.forEach(pt => {
    state.players.forEach(p => {
      const s = pt.scores[p.id] !== undefined ? pt.scores[p.id] : 0;
      if (s < minScore) minScore = s;
      if (s > maxScore) maxScore = s;
    });
  });
  const range = maxScore - minScore || 1;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Grid
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (h / 4) * i;
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + w, y); ctx.stroke();
    const val = Math.round(maxScore - (range / 4) * i);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '10px Inter';
    ctx.textAlign = 'right';
    ctx.fillText(val, pad.left - 4, y + 4);
  }

  // Target line
  const targetY = pad.top + h - (state.target - minScore) / range * h;
  ctx.strokeStyle = 'rgba(201,162,39,0.4)';
  ctx.setLineDash([4,4]);
  ctx.beginPath(); ctx.moveTo(pad.left, targetY); ctx.lineTo(pad.left+w, targetY); ctx.stroke();
  ctx.setLineDash([]);

  // Lines per player
  state.players.forEach((p, i) => {
    const color = PLAYER_COLORS[i];
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((pt, j) => {
      const score = pt.scores[p.id] !== undefined ? pt.scores[p.id] : 0;
      const x = pad.left + (j / Math.max(data.length - 1, 1)) * w;
      const y = pad.top + h - ((score - minScore) / range) * h;
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Burn markers
    data.forEach((pt, j) => {
      if (pt.burns && pt.burns.includes(p.id)) {
        const score = pt.scores[p.id] !== undefined ? pt.scores[p.id] : 0;
        const x = pad.left + (j / Math.max(data.length - 1, 1)) * w;
        const y = pad.top + h - ((score - minScore) / range) * h;
        ctx.fillStyle = '#ff4500';
        ctx.font = '12px serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔥', x, y - 4);
      }
    });
  });

  // Legend
  const legend = document.getElementById('chart-legend');
  if (legend) {
    legend.innerHTML = state.players.map((p, i) => `
      <div class="legend-item">
        <div class="legend-dot" style="background:${PLAYER_COLORS[i]}"></div>
        <span>${escHtml(p.name)}</span>
      </div>
    `).join('');
  }
}

// ===================== SCREENSHOT =====================
async function takeScreenshot() {
  playClick();
  showToast('📸 Menyimpan screenshot...');
  try {
    const { default: html2canvas } = await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.esm.js');
    const canvas = await html2canvas(document.getElementById('game-screen'), { backgroundColor: '#071507', scale: 2 });
    const link = document.createElement('a');
    link.download = 'score-cekih-' + Date.now() + '.png';
    link.href = canvas.toDataURL();
    link.click();
  } catch(e) {
    showToast('Screenshot gagal — gunakan browser screenshot');
  }
}

// ===================== FULLSCREEN =====================
function toggleFullscreen() {
  playClick();
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

// ===================== BG SOUND =====================
function toggleBgSound() {
  playClick();
  state.bgSoundOn = !state.bgSoundOn;
  const btn = document.getElementById('bg-sound-btn');
  if (state.bgSoundOn) {
    if (bgAudio) { bgAudio.volume = 1; bgAudio.play().catch(() => {}); }
    if (btn) { btn.textContent = '🔊'; btn.classList.add('active'); }
  } else {
    if (bgAudio) { bgAudio.volume = 0; bgAudio.pause(); }
    if (btn) { btn.textContent = '🔇'; btn.classList.remove('active'); }
  }
  saveState();
}

// ===================== LIGHT MODE =====================
function toggleLightMode() {
  playClick();
  state.lightMode = !state.lightMode;
  document.body.classList.toggle('light-mode', state.lightMode);
  const btn = document.getElementById('light-mode-btn');
  if (btn) btn.textContent = state.lightMode ? '🌙' : '☀️';
  saveState();
}

// ===================== RESET =====================
function resetGame() {
  playClick();
  showConfirm('Reset seluruh permainan?', () => {
    stopAllAudio();
    state.screen = 'setup';
    state.ronde = 1;
    state.puteran = 0;
    state.players = [];
    state.history = [];
    state.chartData = [];
    state.bakaranCandidates = [];
    state.bakaranConfirmed = false;
    state.winnerThisRound = null;
    state.newRoundPending = false;
    state.undoStack = [];
    state.aiComment = '';
    saveState();
    document.getElementById('game-screen').style.display = 'none';
    document.getElementById('setup-screen').style.display = 'block';
    const title = document.getElementById('setup-title');
    if (title) title.textContent = 'SCORE CEKIH';
    // Reset form
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById('player-name-' + i);
      if (el) el.value = '';
    }
    const tgt = document.getElementById('target-input');
    if (tgt) tgt.value = 1000;
    highlightTarget(1000);
  });
}

// ===================== INIT DOM =====================
function initDOM() {
  // Loading screen
  const ls = document.getElementById('loading-screen');
  if (ls) {
    // App loads, then restore state
    setTimeout(() => {
      loadState();
      initAudio();
      initSuitOverlay();
      if (state.lightMode) document.body.classList.add('light-mode');
      const bgBtn = document.getElementById('bg-sound-btn');
      if (bgBtn) {
        bgBtn.textContent = state.bgSoundOn ? '🔊' : '🔇';
        bgBtn.classList.toggle('active', state.bgSoundOn);
      }
      const lmBtn = document.getElementById('light-mode-btn');
      if (lmBtn) lmBtn.textContent = state.lightMode ? '🌙' : '☀️';

      // Restore screen
      if (state.screen === 'game' && state.players.length > 0) {
        document.getElementById('setup-screen').style.display = 'none';
        document.getElementById('game-screen').style.display = 'block';
        renderScoreInputs();
        renderGame();
        // Restore bakaran if any
        if (state.bakaranCandidates.length > 0) {
          renderBakaranSection();
        }
      } else {
        document.getElementById('setup-screen').style.display = 'block';
        document.getElementById('game-screen').style.display = 'none';
        if (state.players.length > 0) {
          state.players.forEach((p, i) => {
            const el = document.getElementById('player-name-' + i);
            if (el) el.value = p.name;
          });
          const tgt = document.getElementById('target-input');
          if (tgt) tgt.value = state.target;
          highlightTarget(state.target);
        }
      }

      hideLoadingScreen();
    }, 2800);
  }

  // Setup form events
  document.querySelectorAll('.target-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      playClick();
      const val = parseInt(btn.dataset.val);
      const tgt = document.getElementById('target-input');
      if (tgt) tgt.value = val;
      highlightTarget(val);
    });
  });

  document.getElementById('target-input').addEventListener('input', function() {
    highlightTarget(parseInt(this.value));
  });

  document.getElementById('start-game-btn').addEventListener('click', startGame);

  // Game buttons
  document.getElementById('save-puteran-btn').addEventListener('click', savePuteran);
  document.getElementById('undo-btn').addEventListener('click', popUndo);
  document.getElementById('edit-name-btn').addEventListener('click', showEditNameModal);
  document.getElementById('screenshot-btn').addEventListener('click', takeScreenshot);
  document.getElementById('fullscreen-btn').addEventListener('click', toggleFullscreen);
  document.getElementById('bg-sound-btn').addEventListener('click', toggleBgSound);
  document.getElementById('light-mode-btn').addEventListener('click', toggleLightMode);
  document.getElementById('reset-btn').addEventListener('click', resetGame);

  // Bakaran
  document.getElementById('confirm-bakar-btn').addEventListener('click', konfirmasiBakaran);
  document.getElementById('select-all-bakar-btn').addEventListener('click', selectAllBakaran);
  document.getElementById('cancel-bakar-btn').addEventListener('click', cancelBakaran);

  // Edit name modal
  document.getElementById('confirm-edit-name-btn').addEventListener('click', confirmEditName);
  document.getElementById('cancel-edit-name-btn').addEventListener('click', () => {
    document.getElementById('edit-name-modal').style.display = 'none';
  });

  // Win screen
  document.getElementById('next-round-btn').addEventListener('click', goToNewRound);

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // First tab active
  switchTab('ranking');
}

// ===================== BOOT =====================
document.addEventListener('DOMContentLoaded', () => {
  initDOM();
  // renderScoreInputs is called from restoring state if game is active

  // Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});
