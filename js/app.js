/* =========================================================
   Kartu 24 — App Controller (Step 4 / Full Game)
   Training / 2P / 3P / 4P, Standar (24) & Compe (1–100),
   Buzzer Rebutan, Tunjuk Pemain, Timer 30s, Skor 8 Ronde (x2),
   Show Solution (Training), Reroll, Aesthetic Card Pop-ups
   ========================================================= */
(() => {
  'use strict';

  const GE = window.GameEngine;
  if (!GE) {
    console.error('GameEngine belum dimuat. Pastikan js/engine.js dimuat sebelum js/app.js.');
    return;
  }

  // Konfigurasi layout sudut sesuai jumlah pemain
  const SEAT_SUITS = [
    { symbol: '♠', isRed: false },
    { symbol: '♥', isRed: true },
    { symbol: '♦', isRed: true },
    { symbol: '♣', isRed: false }
  ];

  const SEAT_LAYOUT = {
    1: [],           // Training: semua pad sudut disembunyikan biar lega
    2: [0, 3],       // P1 kiri-atas, P2 kanan-bawah (berhadapan)
    3: [0, 1, 2],    // P1, P2, P3
    4: [0, 1, 2, 3]  // Semua sudut
  };

  const ANSWER_SECONDS = 30;
  const TOTAL_ROUNDS = 8;

  // ====== Sound & Haptic (Web Audio API — 0 KB offline) ======
  const Sound = (() => {
    let ctx = null;
    let muted = false;

    function getCtx() {
      if (muted) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function vibrate(pattern) {
      if (muted) return;
      if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      try {
        navigator.vibrate(pattern);
      } catch (_) {}
    }

    function tone(opts) {
      const c = getCtx();
      if (!c) return;
      const from = opts.from;
      const to = opts.to || from;
      const dur = opts.dur !== undefined ? opts.dur : 0.08;
      const type = opts.type || 'sine';
      const gain = opts.gain !== undefined ? opts.gain : 0.14;
      const delay = opts.delay || 0;
      const now = c.currentTime + delay;

      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, now);
      if (to !== from) {
        osc.frequency.exponentialRampToValueAtTime(to, now + dur);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gain, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    function whoosh() {
      const c = getCtx();
      if (!c) return;
      const dur = 0.18;
      const bufferSize = Math.floor(c.sampleRate * dur);
      const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = c.createBufferSource();
      noise.buffer = buffer;

      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(550, c.currentTime);
      filter.frequency.exponentialRampToValueAtTime(1600, c.currentTime + dur);
      filter.Q.value = 1.2;

      const g = c.createGain();
      g.gain.setValueAtTime(0.001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.18, c.currentTime + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);

      noise.connect(filter);
      filter.connect(g);
      g.connect(c.destination);
      noise.start();
    }

    return {
      isMuted: () => muted,
      toggleMute() {
        muted = !muted;
        if (!muted) this.tap();
        return muted;
      },
      tap() {
        tone({ from: 640, to: 420, dur: 0.045, type: 'triangle', gain: 0.12 });
        vibrate(12);
      },
      aceToggle(val) {
        if (val === 11) {
          tone({ from: 520, to: 780, dur: 0.08, type: 'triangle', gain: 0.14 });
        } else {
          tone({ from: 660, to: 440, dur: 0.08, type: 'triangle', gain: 0.14 });
        }
        vibrate(16);
      },
      deal() {
        whoosh();
        vibrate(15);
      },
      merge() {
        tone({ from: 320, to: 520, dur: 0.09, type: 'sine', gain: 0.16 });
        tone({ from: 480, to: 660, dur: 0.08, type: 'triangle', gain: 0.08, delay: 0.04 });
        vibrate(25);
      },
      undo() {
        tone({ from: 460, to: 260, dur: 0.09, type: 'sine', gain: 0.12 });
        vibrate(15);
      },
      buzz(order) {
        const idx = order || 1;
        const base = 420 + (idx - 1) * 95;
        tone({ from: base, to: base * 1.15, dur: 0.12, type: 'square', gain: 0.085 });
        vibrate(32);
      },
      tick() {
        tone({ from: 920, to: 760, dur: 0.045, type: 'sine', gain: 0.07 });
      },
      win() {
        [523, 659, 784, 1047].forEach((freq, i) => {
          tone({ from: freq, to: freq, dur: 0.16, type: 'triangle', gain: 0.14, delay: i * 0.075 });
        });
        vibrate([30, 40, 60]);
      },
      wrong() {
        tone({ from: 200, to: 150, dur: 0.14, type: 'sawtooth', gain: 0.09 });
        tone({ from: 170, to: 120, dur: 0.18, type: 'sawtooth', gain: 0.09, delay: 0.14 });
        vibrate([65, 35, 65]);
      }
    };
  })();

  // ====== Referensi DOM ======
  const elRoundLabel = document.getElementById('round-label');
  const elDoubleBadge = document.getElementById('double-badge');
  const elTargetValue = document.getElementById('target-value');
  const elExprDisplay = document.getElementById('expr-display');
  const elTimerWrap = document.getElementById('timer-wrap');
  const elTimerBar = document.getElementById('timer-bar');
  const elTimerText = document.getElementById('timer-text');
  const elDeckPile = document.getElementById('deck-pile');
  const elBottomControls = document.querySelector('.bottom-controls');
  const elBtnReset = document.getElementById('btn-reset-cards');
  const elBtnMenu = document.getElementById('btn-menu');
  const elBtnMute = document.getElementById('btn-mute');
  const elModalSetup = document.getElementById('modal-setup');
  const elModalOp = document.getElementById('modal-operator');
  const elModalEnd = document.getElementById('modal-endgame');
  const elSlots = Array.from(document.querySelectorAll('.card-slot'));
  const elZones = Array.from(document.querySelectorAll('.player-zone'));
  const elUndoBtns = Array.from(document.querySelectorAll('.corner-mini-btn[data-action="undo"]'));

  // Tombol dinamis di kontrol bawah
  const elBtnReroll = createCtrlButton('btn-reroll', 'ctrl-chip ctrl-chip--gold hidden', '↻ Acak', 'Acak kartu baru');
  const elBtnUndoBar = createCtrlButton('btn-undo-bar', 'ctrl-chip hidden', '↩ Undo', 'Urungkan 1 langkah');
  const elBtnSolution = createCtrlButton('btn-solution', 'ctrl-chip hidden', '💡 Intip', 'Lihat contoh jawaban');
  const elBtnGiveup = createCtrlButton('btn-giveup', 'ctrl-chip ctrl-chip--red hidden', '✕ Menyerah', 'Menyerah ronde ini');

  elBottomControls.insertBefore(elBtnUndoBar, elBtnReset);
  elBottomControls.insertBefore(elBtnReroll, elBtnReset);
  elBottomControls.insertBefore(elBtnSolution, elBtnMute);
  elBottomControls.insertBefore(elBtnGiveup, elBtnMute);

  // Tag kecil "TAP" di tumpukan deck khusus mode Training
  const elDeckTapTag = document.createElement('span');
  elDeckTapTag.className = 'deck-tap-tag hidden';
  elDeckTapTag.textContent = 'TAP ACAK';
  elDeckPile.appendChild(elDeckTapTag);

  function createCtrlButton(id, className, text, title) {
    const btn = document.createElement('button');
    btn.id = id;
    btn.type = 'button';
    btn.className = className;
    btn.textContent = text;
    btn.title = title;
    return btn;
  }

  // ====== Toast Notifikasi ======
  const elToast = document.createElement('div');
  elToast.className = 'toast';
  document.body.appendChild(elToast);
  let toastTimer = null;

  function showToast(msg, ms) {
    elToast.textContent = msg;
    elToast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      elToast.classList.remove('is-show');
    }, ms || 1800);
  }

  // ====== Helper Markup Box Kartu Klasik ======
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function wrapCardBox(innerHtml, extraClass) {
    const cls = extraClass ? `modal-card ${extraClass}` : 'modal-card';
    return (
      `<div class="${cls}" role="dialog" aria-modal="true">` +
        `<span class="modal-corner tl" aria-hidden="true">♠</span>` +
        `<span class="modal-corner tr" aria-hidden="true">♥</span>` +
        `<span class="modal-corner bl" aria-hidden="true">♦</span>` +
        `<span class="modal-corner br" aria-hidden="true">♣</span>` +
        innerHtml +
      `</div>`
    );
  }

  function closeAllModals() {
    [elModalSetup, elModalOp, elModalEnd].forEach((m) => {
      m.classList.add('hidden');
      m.innerHTML = '';
    });
  }

  function createFractionHTML(num, den) {
    if (den === 1) return String(num);
    const sign = num < 0 ? '<span class="fraction-sign">−</span>' : '';
    const absNum = Math.abs(num);
    return (
      `<span class="fraction-wrap">${sign}` +
        `<span class="fraction"><span class="num">${absNum}</span><span class="den">${den}</span></span>` +
      `</span>`
    );
  }

  // ====== State Utama ======
  const deckManager = new GE.DeckManager();
  const state = {
    playerCount: 1,
    savedNames: ['Player 1', 'Player 2', 'Player 3', 'Player 4'],
    ruleMode: 'standard', // 'standard' | 'compe'
    players: [],
    round: 1,
    totalRounds: TOTAL_ROUNDS,
    trainingSolved: 0,
    phase: 'setup', // 'setup' | 'training' | 'buzzing' | 'picking' | 'answering' | 'roundEnd' | 'gameEnd'
    target: 24,
    solution: null,
    initialCards: [],
    slots: [null, null, null, null],
    history: [],
    roundStatus: 'idle', // 'idle' | 'win' | 'wrong'
    buzzOrder: [],       // indeks di state.players
    lastPlayerIdx: null,
    targetPlayerIdx: null,
    timeLeft: ANSWER_SECONDS,
    lastTickSec: ANSWER_SECONDS
  };

  let dragState = null;
  let resultTimer = null;
  let countdownId = null;

  function isTraining() {
    return state.playerCount === 1;
  }

  function cardsLocked() {
    return state.phase !== 'training' && state.phase !== 'answering';
  }

  function findPlayerIdxBySeat(seatIndex) {
    for (let i = 0; i < state.players.length; i += 1) {
      if (state.players[i].seatIndex === seatIndex) return i;
    }
    return -1;
  }

  // ====== Render Deck Back ======
  function renderDeckBack() {
    const img = document.createElement('img');
    img.src = GE.getDeckBackPath();
    img.alt = 'Tumpukan kartu';
    img.onerror = () => {
      img.remove();
    };
    const fallback = elDeckPile.querySelector('.deck-fallback');
    if (fallback) {
      elDeckPile.insertBefore(img, fallback);
      img.onload = () => {
        fallback.classList.add('hidden');
      };
    }
  }

  // ====== Menu Setup (Step 1: Mode Player, Step 2: Aturan & Nama) ======
  function openSetupStep1() {
    stopTimer();
    clearTimeout(resultTimer);
    closeAllModals();
    state.phase = 'setup';

    const inner =
      `<span class="modal-tag">No Luck • Just Logic</span>` +
      `<div class="modal-title">Kartu 24</div>` +
      `<div class="modal-divider">♦</div>` +
      `<div class="modal-sub">Pilih mode permainan di bawah untuk mulai.</div>` +
      `<div class="choice-grid">` +
        `<button class="choice-tile choice-tile--green" type="button" data-count="1">` +
          `<span class="choice-suit">♠</span>` +
          `<span class="choice-label">Training</span>` +
          `<span class="choice-desc">1 Pemain • Bisa acak & intip</span>` +
        `</button>` +
        `<button class="choice-tile" type="button" data-count="2">` +
          `<span class="choice-suit">♥</span>` +
          `<span class="choice-label">2 Player</span>` +
          `<span class="choice-desc">Duel berhadapan</span>` +
        `</button>` +
        `<button class="choice-tile" type="button" data-count="3">` +
          `<span class="choice-suit">♦</span>` +
          `<span class="choice-label">3 Player</span>` +
          `<span class="choice-desc">Rebutan 3 sudut</span>` +
        `</button>` +
        `<button class="choice-tile choice-tile--red" type="button" data-count="4">` +
          `<span class="choice-suit">♣</span>` +
          `<span class="choice-label">4 Player</span>` +
          `<span class="choice-desc">Full meja 4 sudut</span>` +
        `</button>` +
      `</div>`;

    elModalSetup.innerHTML = wrapCardBox(inner, 'modal-card--wide');
    elModalSetup.classList.remove('hidden');

    elModalSetup.querySelectorAll('[data-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound.tap();
        state.playerCount = Number(btn.dataset.count);
        openSetupStep2();
      });
    });
  }

  function openSetupStep2() {
    const count = state.playerCount;
    const seats = SEAT_LAYOUT[count];
    const modeTitle = count === 1 ? 'Training (1 Pemain)' : `${count} Player`;

    let nameSectionHtml = '';
    if (count > 1) {
      const inputs = seats
        .map((seatIdx, i) => {
          const suit = SEAT_SUITS[seatIdx];
          const suitCls = suit.isRed ? 'is-red' : 'is-black';
          const val = escapeHtml(state.savedNames[seatIdx] || `Player ${i + 1}`);
          return (
            `<label class="name-field">` +
              `<span class="name-suit ${suitCls}">${suit.symbol}</span>` +
              `<input class="name-input" type="text" maxlength="12" data-seat="${seatIdx}" value="${val}" placeholder="Player ${i + 1}" />` +
            `</label>`
          );
        })
        .join('');

      nameSectionHtml =
        `<div class="name-section">` +
          `<div class="name-section-label">Nama Pemain (Opsional)</div>` +
          `<div class="name-grid">${inputs}</div>` +
        `</div>`;
    }

    const inner =
      `<span class="modal-tag">${modeTitle}</span>` +
      `<div class="modal-title">Pilih Mode Aturan</div>` +
      `<div class="modal-divider">♠</div>` +
      `<div class="choice-grid">` +
        `<button class="choice-tile choice-tile--cream" type="button" data-rule="standard">` +
          `<span class="choice-suit" style="color: var(--ink);">24</span>` +
          `<span class="choice-label">Standar</span>` +
          `<span class="choice-desc">Cari kombinasi tepat angka 24</span>` +
        `</button>` +
        `<button class="choice-tile choice-tile--red" type="button" data-rule="compe">` +
          `<span class="choice-suit">1–100</span>` +
          `<span class="choice-label">Compe</span>` +
          `<span class="choice-desc">Target acak 1–100 (pasti ada solusi)</span>` +
        `</button>` +
      `</div>` +
      nameSectionHtml +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-ghost" type="button" data-action="back">← Kembali</button>` +
      `</div>`;

    elModalSetup.innerHTML = wrapCardBox(inner, 'modal-card--wide');

    elModalSetup.querySelector('[data-action="back"]').addEventListener('click', () => {
      Sound.tap();
      openSetupStep1();
    });

    elModalSetup.querySelectorAll('[data-rule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound.tap();
        // Simpan nama yang diketik
        elModalSetup.querySelectorAll('.name-input').forEach((inp) => {
          const seatIdx = Number(inp.dataset.seat);
          const cleaned = inp.value.trim();
          state.savedNames[seatIdx] = cleaned || inp.placeholder;
        });
        state.ruleMode = btn.dataset.rule;
        startNewSession(true);
      });
    });
  }

  // ====== Mulai / Lanjut Game ======
  function startNewSession(resetScores) {
    closeAllModals();
    const seats = SEAT_LAYOUT[state.playerCount];

    if (resetScores || state.players.length !== state.playerCount) {
      state.players = seats.map((seatIdx, i) => {
        const suit = SEAT_SUITS[seatIdx];
        return {
          seatIndex: seatIdx,
          name: state.savedNames[seatIdx] || `Player ${i + 1}`,
          score: 0,
          suitSymbol: suit.symbol,
          isRed: suit.isRed
        };
      });
      state.trainingSolved = 0;
    }

    state.round = 1;
    deckManager.reset();
    startRound();
  }

  function startRound(opts) {
    const isReroll = opts && opts.isReroll;
    stopTimer();
    clearTimeout(resultTimer);
    closeAllModals();

    const hand = deckManager.dealSolvableHand(state.ruleMode);
    state.target = hand.target;
    state.solution = hand.solution;
    state.initialCards = hand.cards.map((c) => GE.cloneCard(c));
    state.slots = hand.cards.map((c) => GE.cloneCard(c));
    state.history = [];
    state.roundStatus = 'idle';
    state.buzzOrder = [];
    state.lastPlayerIdx = null;
    state.targetPlayerIdx = null;
    state.timeLeft = ANSWER_SECONDS;
    state.lastTickSec = ANSWER_SECONDS;
    state.phase = isTraining() ? 'training' : 'buzzing';

    Sound.deal();
    renderBoard({ animateDeal: true });

    if (isReroll) {
      showToast('Kartu baru dibagikan!', 1200);
    } else if (state.round === state.totalRounds) {
      showToast('Ronde Terakhir! Poin penalti ×2!', 2000);
    }
  }

  // ====== Timer 30 Detik (Answering) ======
  function startTimer() {
    stopTimer();
    state.timeLeft = ANSWER_SECONDS;
    state.lastTickSec = ANSWER_SECONDS;
    const endTime = Date.now() + ANSWER_SECONDS * 1000;
    updateTimerUI();

    countdownId = setInterval(() => {
      const rem = Math.max(0, (endTime - Date.now()) / 1000);
      state.timeLeft = rem;
      const ceilSec = Math.ceil(rem);
      if (ceilSec < state.lastTickSec) {
        state.lastTickSec = ceilSec;
        if (ceilSec > 0 && ceilSec <= 5) Sound.tick();
      }
      updateTimerUI();

      if (rem <= 0) {
        stopTimer();
        finishMultiplayerRound(false, 'Waktu habis!');
      }
    }, 100);
  }

  function stopTimer() {
    if (countdownId) {
      clearInterval(countdownId);
      countdownId = null;
    }
  }

  function updateTimerUI() {
    const show = state.phase === 'answering';
    elTimerWrap.classList.toggle('hidden', !show);
    if (!show) return;

    const pct = Math.max(0, Math.min(100, (state.timeLeft / ANSWER_SECONDS) * 100));
    elTimerBar.style.width = `${pct}%`;
    elTimerBar.classList.remove('is-warn', 'is-danger');
    if (state.timeLeft <= 5) {
      elTimerBar.classList.add('is-danger');
    } else if (state.timeLeft <= 10) {
      elTimerBar.classList.add('is-warn');
    }
    elTimerText.textContent = `${Math.ceil(state.timeLeft)}s`;
  }

  // ====== Render Papan & Pemain ======
  function buildCardElement(card, slotIdx, animateDeal) {
    const el = document.createElement('div');
    el.className = 'card';
    if (cardsLocked()) el.classList.add('is-locked');
    el.dataset.slot = String(slotIdx);

    if (animateDeal) {
      el.classList.add('is-deal-in');
      el.style.animationDelay = `${slotIdx * 65}ms`;
    }

    if (card.isCombined) {
      el.classList.add('is-combined');
      const valEl = document.createElement('div');
      valEl.className = 'card-merged-val';
      const rawLen = (card.den === 1 ? String(card.num) : `${card.num}/${card.den}`).length;
      if (card.den !== 1) {
        valEl.classList.add('is-small');
      } else if (rawLen >= 4) {
        valEl.classList.add('is-tiny');
      } else if (rawLen >= 3) {
        valEl.classList.add('is-small');
      }
      valEl.innerHTML = createFractionHTML(card.num, card.den);

      const subEl = document.createElement('div');
      subEl.className = 'card-subexpr';
      subEl.textContent = card.expr;

      el.appendChild(valEl);
      el.appendChild(subEl);
    } else {
      el.classList.add(card.isRed ? 'card--red' : 'card--black');
      if (card.isAce && card.aceValue === 11) {
        el.classList.add('is-ace-eleven');
      }

      const fallbackFace = () => {
        el.innerHTML =
          `<span class="card-corner top">${card.rank}<br>${card.suitSymbol}</span>` +
          `<span class="card-center">${card.suitSymbol}</span>` +
          `<span class="card-corner bottom">${card.rank}<br>${card.suitSymbol}</span>`;
        if (card.isAce) appendAceBadge(el, card);
      };

      const img = document.createElement('img');
      img.src = card.imagePath;
      img.alt = `${card.rank} ${card.suit}`;
      img.draggable = false;
      img.onerror = fallbackFace;
      el.appendChild(img);

      if (card.isAce) appendAceBadge(el, card);
    }

    el.addEventListener('pointerdown', (e) => onCardPointerDown(e, slotIdx, el));
    return el;
  }

  function appendAceBadge(el, card) {
    const badge = document.createElement('span');
    badge.className = 'card-ace-badge';
    badge.textContent = `= ${card.aceValue}`;
    el.appendChild(badge);
  }

  function renderBoard(opts) {
    const animateDeal = opts && opts.animateDeal;
    const modeLabel = state.ruleMode === 'compe' ? 'Compe' : 'Standar';

    if (isTraining()) {
      elRoundLabel.textContent = `Training • ${modeLabel} • ${state.round}/${state.totalRounds}`;
    } else {
      elRoundLabel.textContent = `${modeLabel} • Ronde ${state.round}/${state.totalRounds}`;
    }

    elDoubleBadge.classList.toggle('hidden', state.round !== state.totalRounds);
    elTargetValue.textContent = String(state.target);

    const activeCards = state.slots.filter(Boolean);
    elSlots.forEach((slotEl, idx) => {
      const card = state.slots[idx];
      slotEl.innerHTML = '';
      slotEl.classList.remove('is-empty', 'is-win', 'is-wrong');

      if (!card) {
        slotEl.classList.add('is-empty');
        return;
      }

      slotEl.appendChild(buildCardElement(card, idx, animateDeal));

      if (activeCards.length === 1) {
        if (state.roundStatus === 'win') slotEl.classList.add('is-win');
        if (state.roundStatus === 'wrong') slotEl.classList.add('is-wrong');
      }
    });

    renderPlayerZones();
    updateExprBanner(activeCards);
    updateTimerUI();
    updateControls();
  }

  function renderPlayerZones() {
    elZones.forEach((zoneEl) => {
      const seatIdx = Number(zoneEl.dataset.player);
      const pIdx = findPlayerIdxBySeat(seatIdx);

      if (isTraining() || pIdx === -1) {
        zoneEl.classList.add('hidden');
        return;
      }

      zoneEl.classList.remove('hidden');
      const player = state.players[pIdx];
      const pad = zoneEl.querySelector('.player-pad');
      const nameEl = zoneEl.querySelector('.player-name');
      const scoreEl = zoneEl.querySelector('.player-score');
      const orderEl = zoneEl.querySelector('.player-order');

      nameEl.textContent = player.name;
      scoreEl.textContent = `${player.score} pt`;

      pad.classList.remove('is-buzzed', 'is-last', 'is-selectable', 'is-targeted');
      orderEl.classList.add('hidden');
      orderEl.classList.remove('is-last-badge');

      const buzzPos = state.buzzOrder.indexOf(pIdx);
      if (buzzPos !== -1) {
        pad.classList.add('is-buzzed');
        orderEl.textContent = String(buzzPos + 1);
        orderEl.classList.remove('hidden');
      }

      if (state.lastPlayerIdx === pIdx) {
        pad.classList.add('is-last');
        orderEl.textContent = '!';
        orderEl.classList.add('is-last-badge');
        orderEl.classList.remove('hidden');
      }

      if (state.phase === 'picking' && buzzPos !== -1) {
        pad.classList.add('is-selectable');
      }

      if (state.phase === 'answering' && state.targetPlayerIdx === pIdx) {
        pad.classList.add('is-targeted');
      }
    });
  }

  function updateExprBanner(activeCards) {
    elExprDisplay.classList.remove('hidden', 'is-hint', 'is-ok', 'is-bad');

    if (state.phase === 'setup') {
      elExprDisplay.textContent = 'Pilih mode permainan';
      elExprDisplay.classList.add('is-hint');
      return;
    }

    if (state.phase === 'buzzing') {
      const rem = state.players.length - 1 - state.buzzOrder.length;
      elExprDisplay.textContent =
        rem > 0
          ? `Fase Rebutan • Tekan tombol sudut! (${state.buzzOrder.length}/${state.players.length - 1})`
          : 'Menentukan pemain terakhir...';
      elExprDisplay.classList.add('is-hint');
      return;
    }

    if (state.phase === 'picking') {
      const lastP = state.players[state.lastPlayerIdx];
      elExprDisplay.textContent = `${lastP.name} — tap pemain yang ditunjuk!`;
      elExprDisplay.classList.add('is-bad');
      return;
    }

    const combined = activeCards.filter((c) => c.isCombined);
    const prefix =
      state.phase === 'answering' && state.targetPlayerIdx !== null
        ? `[${state.players[state.targetPlayerIdx].name}] `
        : '';

    if (activeCards.length === 1) {
      const only = activeCards[0];
      elExprDisplay.textContent = `${prefix}${only.expr} = ${GE.fracToString(only)}`;
      elExprDisplay.classList.add(state.roundStatus === 'win' ? 'is-ok' : 'is-bad');
      return;
    }

    if (combined.length === 0) {
      const hasAce = activeCards.some((c) => c.isAce);
      elExprDisplay.textContent = hasAce
        ? `${prefix}Seret kartu untuk gabung • Tap As: 1/11`
        : `${prefix}Seret kartu ke kartu lain untuk menghitung`;
      elExprDisplay.classList.add('is-hint');
      return;
    }

    const chain = combined.map((c) => `${c.expr} = ${GE.fracToString(c)}`).join('  |  ');
    elExprDisplay.textContent = `${prefix}${chain}`;
  }

  function hasAceToggled() {
    return state.slots.some((c) => c && c.isAce && c.aceValue === 11);
  }

  function updateControls() {
    const training = isTraining();
    const activePlay = state.phase === 'training' || state.phase === 'answering';
    const canUndo = activePlay && state.history.length > 0;
    const canReset = activePlay && (state.history.length > 0 || hasAceToggled());

    elBtnReroll.classList.toggle('hidden', !training || state.phase === 'setup');
    elBtnUndoBar.classList.toggle('hidden', !training || state.phase === 'setup');
    elBtnSolution.classList.toggle('hidden', !training || state.phase === 'setup');
    elBtnGiveup.classList.toggle('hidden', state.phase !== 'answering');

    elDeckPile.classList.toggle('is-clickable', training && state.phase === 'training');
    elDeckTapTag.classList.toggle('hidden', !(training && state.phase === 'training'));

    elBtnUndoBar.disabled = !canUndo;
    elBtnReset.disabled = !canReset;
    elUndoBtns.forEach((btn) => {
      btn.disabled = !canUndo;
    });
    elBtnMute.textContent = Sound.isMuted() ? '🔇' : '🔊';
  }

  // ====== Interaksi Buzzer & Tunjuk Pemain ======
  elZones.forEach((zoneEl) => {
    const pad = zoneEl.querySelector('.player-pad');
    const seatIdx = Number(zoneEl.dataset.player);

    pad.addEventListener('click', () => {
      const pIdx = findPlayerIdxBySeat(seatIdx);
      if (pIdx === -1) return;

      if (state.phase === 'buzzing') {
        handleBuzz(pIdx);
      } else if (state.phase === 'picking') {
        handlePickPlayer(pIdx);
      }
    });
  });

  function handleBuzz(pIdx) {
    if (state.buzzOrder.indexOf(pIdx) !== -1) return;

    state.buzzOrder.push(pIdx);
    Sound.buzz(state.buzzOrder.length);

    if (state.buzzOrder.length === state.players.length - 1) {
      // Cari 1 pemain terakhir yang belum menekan
      for (let i = 0; i < state.players.length; i += 1) {
        if (state.buzzOrder.indexOf(i) === -1) {
          state.lastPlayerIdx = i;
          break;
        }
      }
      state.phase = 'picking';
      const lastP = state.players[state.lastPlayerIdx];
      showToast(`${lastP.name} terakhir — tunjuk 1 pemain!`, 2200);
    }

    renderBoard();
  }

  function handlePickPlayer(pIdx) {
    if (state.buzzOrder.indexOf(pIdx) === -1) {
      showToast('Pilih pemain yang sudah menekan tombol!', 1500);
      return;
    }

    state.targetPlayerIdx = pIdx;
    state.phase = 'answering';
    Sound.tap();
    showToast(`${state.players[pIdx].name} menjawab! (${ANSWER_SECONDS} detik)`, 1800);
    renderBoard();
    startTimer();
  }

  // ====== Drag & Drop (Pointer Events) ======
  function onCardPointerDown(e, fromSlot, cardEl) {
    if (e.button !== undefined && e.button !== 0) return;

    if (cardsLocked()) {
      if (state.phase === 'buzzing') {
        showToast('Tekan tombol sudut dulu untuk mulai!', 1400);
      } else if (state.phase === 'picking') {
        showToast('Pemain terakhir harus menunjuk dulu!', 1400);
      }
      return;
    }

    const card = state.slots[fromSlot];
    if (!card) return;

    e.preventDefault();
    const rect = cardEl.getBoundingClientRect();

    dragState = {
      pointerId: e.pointerId,
      fromSlot: fromSlot,
      cardEl: cardEl,
      startX: e.clientX,
      startY: e.clientY,
      origRect: rect,
      moved: false,
      hoverSlot: null
    };

    try {
      cardEl.setPointerCapture(e.pointerId);
    } catch (_) {}

    window.addEventListener('pointermove', onCardPointerMove);
    window.addEventListener('pointerup', onCardPointerUp);
    window.addEventListener('pointercancel', onCardPointerUp);
  }

  function onCardPointerMove(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const dist = Math.hypot(dx, dy);

    if (!dragState.moved && dist > 10) {
      dragState.moved = true;
      const origRect = dragState.origRect;
      const cardEl = dragState.cardEl;
      cardEl.classList.add('is-dragging');
      cardEl.style.position = 'fixed';
      cardEl.style.left = `${origRect.left}px`;
      cardEl.style.top = `${origRect.top}px`;
      cardEl.style.width = `${origRect.width}px`;
      cardEl.style.height = `${origRect.height}px`;
      cardEl.style.margin = '0';
      cardEl.style.pointerEvents = 'none';
      cardEl.style.transition = 'none';
    }

    if (!dragState.moved) return;

    dragState.cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.07)`;

    const elUnder = document.elementFromPoint(e.clientX, e.clientY);
    const slotEl = elUnder ? elUnder.closest('.card-slot') : null;
    const targetIdx = slotEl ? Number(slotEl.dataset.slot) : null;
    const isValid =
      targetIdx !== null &&
      targetIdx !== dragState.fromSlot &&
      state.slots[targetIdx] !== null;

    if (dragState.hoverSlot !== (isValid ? targetIdx : null)) {
      clearDropHighlights();
      dragState.hoverSlot = isValid ? targetIdx : null;
      if (isValid) {
        const targetCard = elSlots[targetIdx].querySelector('.card');
        if (targetCard) targetCard.classList.add('is-drop-target');
      }
    }
  }

  function onCardPointerUp(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    window.removeEventListener('pointermove', onCardPointerMove);
    window.removeEventListener('pointerup', onCardPointerUp);
    window.removeEventListener('pointercancel', onCardPointerUp);

    const ds = dragState;
    dragState = null;

    clearDropHighlights();

    ds.cardEl.classList.remove('is-dragging');
    ds.cardEl.style.position = '';
    ds.cardEl.style.left = '';
    ds.cardEl.style.top = '';
    ds.cardEl.style.width = '';
    ds.cardEl.style.height = '';
    ds.cardEl.style.margin = '';
    ds.cardEl.style.pointerEvents = '';
    ds.cardEl.style.transition = '';
    ds.cardEl.style.transform = '';

    if (cardsLocked()) return;

    if (!ds.moved) {
      const tapped = state.slots[ds.fromSlot];
      if (tapped && tapped.isAce && !tapped.isCombined) {
        const updated = GE.toggleAceCard(tapped);
        state.slots[ds.fromSlot] = updated;
        Sound.aceToggle(updated.aceValue);
        showToast(`As diubah jadi ${updated.aceValue}`, 1100);
        renderBoard();
      }
      return;
    }

    if (ds.hoverSlot !== null) {
      Sound.tap();
      openOperatorModal(ds.fromSlot, ds.hoverSlot);
    }
  }

  function clearDropHighlights() {
    document.querySelectorAll('.card.is-drop-target').forEach((c) => {
      c.classList.remove('is-drop-target');
    });
  }

  // ====== Modal Operator (+ − × ÷) ======
  function openOperatorModal(fromIdx, toIdx) {
    const a = state.slots[fromIdx];
    const b = state.slots[toIdx];
    if (!a || !b) return;

    const ops = ['+', '-', '*', '/'];
    const buttonsHTML = ops
      .map((op) => {
        const res = GE.calcFrac(a, b, op);
        const disabled = res === null ? 'disabled' : '';
        const preview = res === null ? '—' : `= ${GE.fracToString(res)}`;
        return (
          `<button class="op-btn" type="button" data-op="${op}" ${disabled}>` +
            `<span class="op-sym">${GE.OP_SYMBOLS[op]}</span>` +
            `<span class="op-res">${preview}</span>` +
          `</button>`
        );
      })
      .join('');

    const inner =
      `<span class="modal-tag">Operasi Hitung</span>` +
      `<div class="modal-title">Gabungkan Kartu</div>` +
      `<div class="op-preview">` +
        `<span>${createFractionHTML(a.num, a.den)}</span>` +
        `<span class="op-qmark">?</span>` +
        `<span>${createFractionHTML(b.num, b.den)}</span>` +
      `</div>` +
      `<div class="op-grid">${buttonsHTML}</div>` +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-ghost" type="button" data-action="cancel">Batal</button>` +
      `</div>`;

    elModalOp.innerHTML = wrapCardBox(inner);
    elModalOp.classList.remove('hidden');

    elModalOp.querySelectorAll('.op-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = btn.dataset.op;
        closeOperatorModal();
        executeCombine(fromIdx, toIdx, op);
      });
    });

    elModalOp.querySelector('[data-action="cancel"]').addEventListener('click', () => {
      Sound.tap();
      closeOperatorModal();
    });
  }

  function closeOperatorModal() {
    elModalOp.classList.add('hidden');
    elModalOp.innerHTML = '';
  }

  elModalOp.addEventListener('click', (e) => {
    if (e.target === elModalOp && elModalOp.querySelector('.op-grid')) {
      Sound.tap();
      closeOperatorModal();
    }
  });

  // ====== Gabung, Undo, Reset ======
  function executeCombine(fromIdx, toIdx, op) {
    if (cardsLocked()) return;
    const a = state.slots[fromIdx];
    const b = state.slots[toIdx];
    const merged = GE.combineCards(a, b, op);
    if (!merged) {
      Sound.wrong();
      showToast('Tidak bisa dibagi 0!');
      return;
    }

    state.history.push(state.slots.map((c) => (c ? GE.cloneCard(c) : null)));
    state.slots[fromIdx] = null;
    state.slots[toIdx] = merged;
    Sound.merge();

    const remaining = state.slots.filter(Boolean);
    if (remaining.length === 1) {
      const only = remaining[0];
      const isMatch = GE.isFracEqualTarget(only, state.target);
      state.roundStatus = isMatch ? 'win' : 'wrong';
      renderBoard();

      if (isTraining()) {
        clearTimeout(resultTimer);
        resultTimer = setTimeout(() => {
          if (isMatch) {
            Sound.win();
            state.trainingSolved += 1;
            openTrainingResultModal(true, only);
          } else {
            Sound.wrong();
            openTrainingResultModal(false, only);
          }
        }, 320);
      } else {
        // Multiplayer
        if (isMatch) {
          stopTimer();
          clearTimeout(resultTimer);
          resultTimer = setTimeout(() => {
            finishMultiplayerRound(true, `${only.expr} = ${GE.fracToString(only)}`);
          }, 340);
        } else {
          Sound.wrong();
          showToast(`Hasil ${GE.fracToString(only)} belum pas — coba Undo/Ulangi!`, 1900);
        }
      }
      return;
    }

    state.roundStatus = 'idle';
    renderBoard();
  }

  function undoStep() {
    if (cardsLocked() || state.history.length === 0) return;
    clearTimeout(resultTimer);
    state.slots = state.history.pop();
    state.roundStatus = 'idle';
    Sound.undo();
    renderBoard();
  }

  function resetCards() {
    if (cardsLocked()) return;
    clearTimeout(resultTimer);
    state.slots = state.initialCards.map((c) => GE.cloneCard(c));
    state.history = [];
    state.roundStatus = 'idle';
    Sound.undo();
    renderBoard();
  }

  // ====== Modal Hasil Training & Intip Jawaban ======
  function openTrainingResultModal(isMatch, finalCard) {
    const exprLine = `${finalCard.expr} = ${GE.fracToString(finalCard)}`;
    const isLastRound = state.round === state.totalRounds;
    const tagCls = isMatch ? 'modal-tag--green' : 'modal-tag--red';
    const tagText = isMatch ? (isLastRound ? 'Berhasil • Ronde 8' : 'Target Tercapai') : 'Belum Pas';
    const title = isMatch ? 'Mantap!' : 'Coba Lagi';
    const sub = isMatch
      ? 'Kombinasi kamu tepat sasaran.'
      : `Hasil kamu ${GE.fracToString(finalCard)}, targetnya ${state.target}.`;

    const actionsHtml = isMatch
      ? `<button class="btn-pill btn-ghost" type="button" data-action="reroll">↻ Acak Lagi</button>` +
        `<button class="btn-pill btn-primary" type="button" data-action="next">${isLastRound ? 'Ringkasan →' : 'Ronde Berikutnya →'}</button>`
      : `<button class="btn-pill btn-dark" type="button" data-action="undo">↩ Undo</button>` +
        `<button class="btn-pill btn-ghost" type="button" data-action="retry">Ulangi</button>` +
        `<button class="btn-pill btn-gold" type="button" data-action="hint">💡 Intip</button>`;

    const inner =
      `<span class="modal-tag ${tagCls}">${tagText}</span>` +
      `<div class="modal-title">${title}</div>` +
      `<div class="solution-box">${escapeHtml(exprLine)}</div>` +
      `<div class="modal-sub">${sub}</div>` +
      `<div class="modal-actions">${actionsHtml}</div>`;

    elModalOp.innerHTML = wrapCardBox(inner);
    elModalOp.classList.remove('hidden');

    const bind = (sel, fn) => {
      const el = elModalOp.querySelector(sel);
      if (el) el.addEventListener('click', fn);
    };

    bind('[data-action="undo"]', () => {
      closeOperatorModal();
      undoStep();
    });
    bind('[data-action="retry"]', () => {
      closeOperatorModal();
      resetCards();
    });
    bind('[data-action="hint"]', () => {
      closeOperatorModal();
      openSolutionModal();
    });
    bind('[data-action="reroll"]', () => {
      closeOperatorModal();
      startRound({ isReroll: true });
    });
    bind('[data-action="next"]', () => {
      closeOperatorModal();
      advanceRound();
    });
  }

  function openSolutionModal() {
    if (!isTraining() || !state.solution) return;
    Sound.tap();

    const aceNote = state.solution.usesEleven
      ? `<div class="solution-note">Catatan As: ${state.solution.aceNotes.map((n) => `${n.label} = ${n.value}`).join(', ')}</div>`
      : '';

    const inner =
      `<span class="modal-tag">Contoh Jawaban • Training</span>` +
      `<div class="modal-title">Target ${state.target}</div>` +
      `<div class="modal-divider">♦</div>` +
      `<div class="solution-box">${escapeHtml(state.solution.text)}${aceNote}</div>` +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-ghost" type="button" data-action="close">Tutup</button>` +
        `<button class="btn-pill btn-gold" type="button" data-action="reroll">↻ Kartu Baru</button>` +
      `</div>`;

    elModalOp.innerHTML = wrapCardBox(inner);
    elModalOp.classList.remove('hidden');

    elModalOp.querySelector('[data-action="close"]').addEventListener('click', () => {
      Sound.tap();
      closeOperatorModal();
    });
    elModalOp.querySelector('[data-action="reroll"]').addEventListener('click', () => {
      closeOperatorModal();
      startRound({ isReroll: true });
    });
  }

  // ====== Selesai Ronde Multiplayer & Perhitungan Poin ======
  function finishMultiplayerRound(succeeded, detailText) {
    stopTimer();
    clearTimeout(resultTimer);
    closeOperatorModal();
    state.phase = 'roundEnd';

    const n = state.players.length;
    const isDouble = state.round === state.totalRounds;
    const mult = isDouble ? 2 : 1;
    const deltas = state.players.map(() => 0);
    const roles = state.players.map(() => '');

    if (succeeded) {
      Sound.win();
      state.buzzOrder.forEach((pIdx, buzzPos) => {
        deltas[pIdx] = buzzPos * mult;
        roles[pIdx] = pIdx === state.targetPlayerIdx ? `Urutan #${buzzPos + 1} • Berhasil` : `Urutan #${buzzPos + 1}`;
      });
      deltas[state.lastPlayerIdx] = (n - 1) * mult;
      roles[state.lastPlayerIdx] = 'Terakhir (Penunjuk)';
    } else {
      Sound.wrong();
      state.buzzOrder.forEach((pIdx, buzzPos) => {
        if (pIdx === state.targetPlayerIdx) {
          deltas[pIdx] = (n - 1) * mult;
          roles[pIdx] = `Ditunjuk • Gagal`;
        } else {
          deltas[pIdx] = buzzPos * mult;
          roles[pIdx] = `Urutan #${buzzPos + 1}`;
        }
      });
      deltas[state.lastPlayerIdx] = (n >= 3 ? 1 : 0) * mult;
      roles[state.lastPlayerIdx] = 'Penunjuk';
    }

    state.players.forEach((p, idx) => {
      p.score += deltas[idx];
    });
    renderBoard();

    const targetName = state.players[state.targetPlayerIdx].name;
    const tagCls = succeeded ? 'modal-tag--green' : 'modal-tag--red';
    const tagText = isDouble ? `Ronde ${state.round}/${state.totalRounds} • Poin ×2` : `Ronde ${state.round}/${state.totalRounds}`;
    const title = succeeded ? `${targetName} Berhasil!` : `${targetName} Gagal`;
    const subBox = succeeded
      ? `<div class="solution-box">${escapeHtml(detailText)}</div>`
      : `<div class="modal-sub">${escapeHtml(detailText)}</div>`;

    const rowsHtml = state.players
      .map((p, idx) => {
        const d = deltas[idx];
        const dCls = d === 0 ? 'is-zero' : d >= (n - 1) * mult ? 'is-bad' : '';
        const suitColor = p.isRed ? 'color: var(--red);' : 'color: var(--ink);';
        return (
          `<div class="rank-row">` +
            `<div class="rank-left">` +
              `<span class="rank-num" style="background:#fff9ec;border:1.5px solid rgba(46,50,56,.25);${suitColor}">${p.suitSymbol}</span>` +
              `<div class="rank-name-wrap">` +
                `<span class="rank-name">${escapeHtml(p.name)}</span>` +
                `<span class="rank-role">${escapeHtml(roles[idx])}</span>` +
              `</div>` +
            `</div>` +
            `<div class="rank-right">` +
              `<span class="rank-delta ${dCls}">+${d} pt</span>` +
              `<span class="rank-score">${p.score}</span>` +
            `</div>` +
          `</div>`
        );
      })
      .join('');

    const nextLabel = state.round === state.totalRounds ? 'Lihat Skor Akhir →' : `Ronde ${state.round + 1} →`;
    const inner =
      `<span class="modal-tag ${tagCls}">${tagText}</span>` +
      `<div class="modal-title">${escapeHtml(title)}</div>` +
      subBox +
      `<div class="rank-list">${rowsHtml}</div>` +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-primary" type="button" data-action="next">${nextLabel}</button>` +
      `</div>`;

    elModalEnd.innerHTML = wrapCardBox(inner, 'modal-card--wide');
    elModalEnd.classList.remove('hidden');

    elModalEnd.querySelector('[data-action="next"]').addEventListener('click', () => {
      Sound.tap();
      closeAllModals();
      advanceRound();
    });
  }

  function advanceRound() {
    if (state.round >= state.totalRounds) {
      openEndgameModal();
      return;
    }
    state.round += 1;
    startRound();
  }

  // ====== Pop-up Akhir Game (Setelah 8 Ronde) ======
  function openEndgameModal() {
    stopTimer();
    closeAllModals();
    state.phase = 'gameEnd';
    Sound.win();

    if (isTraining()) {
      const inner =
        `<span class="modal-tag modal-tag--green">Selesai • ${state.totalRounds} Ronde</span>` +
        `<div class="modal-title">Latihan Beres!</div>` +
        `<div class="modal-divider">♦</div>` +
        `<div class="solution-box">${state.trainingSolved} / ${state.totalRounds} Terpecahkan</div>` +
        `<div class="modal-actions">` +
          `<button class="btn-pill btn-gold" type="button" data-action="continue">Lanjut (Simpan Hitungan)</button>` +
          `<button class="btn-pill btn-dark" type="button" data-action="reset">Reset dari 0</button>` +
        `</div>` +
        `<div class="modal-actions">` +
          `<button class="btn-pill btn-ghost" type="button" data-action="menu">Ganti Mode</button>` +
        `</div>`;

      elModalEnd.innerHTML = wrapCardBox(inner);
      elModalEnd.classList.remove('hidden');

      elModalEnd.querySelector('[data-action="continue"]').addEventListener('click', () => {
        Sound.tap();
        startNewSession(false);
      });
      elModalEnd.querySelector('[data-action="reset"]').addEventListener('click', () => {
        Sound.tap();
        state.trainingSolved = 0;
        startNewSession(true);
      });
      elModalEnd.querySelector('[data-action="menu"]').addEventListener('click', () => {
        Sound.tap();
        openSetupStep1();
      });
      return;
    }

    const sorted = state.players.slice().sort((a, b) => a.score - b.score);
    const minScore = sorted[0].score;
    const maxScore = sorted[sorted.length - 1].score;
    const allTie = minScore === maxScore;

    const rowsHtml = sorted
      .map((p, idx) => {
        const isWin = !allTie && p.score === minScore;
        const isLose = !allTie && p.score === maxScore;
        const rowCls = isWin ? 'is-winner' : isLose ? 'is-loser' : '';
        let badge = '';
        if (allTie) badge = '<span class="status-badge status-badge--win">Seri</span>';
        else if (isWin) badge = '<span class="status-badge status-badge--win">Juara</span>';
        else if (isLose) badge = '<span class="status-badge status-badge--lose">Kalah</span>';

        return (
          `<div class="rank-row ${rowCls}">` +
            `<div class="rank-left">` +
              `<span class="rank-num">${idx + 1}</span>` +
              `<div class="rank-name-wrap">` +
                `<span class="rank-name">${p.suitSymbol} ${escapeHtml(p.name)}</span>` +
                `<span class="rank-role">${isLose ? 'Poin terbanyak' : isWin ? 'Poin paling sedikit' : 'Aman'}</span>` +
              `</div>` +
            `</div>` +
            `<div class="rank-right">` +
              badge +
              `<span class="rank-score">${p.score} pt</span>` +
            `</div>` +
          `</div>`
        );
      })
      .join('');

    const inner =
      `<span class="modal-tag">Game Selesai • 8 Ronde</span>` +
      `<div class="modal-title">Skor Akhir</div>` +
      `<div class="modal-divider">♠</div>` +
      `<div class="rank-list">${rowsHtml}</div>` +
      `<div class="modal-sub">Poin paling sedikit menang — poin terbanyak kalah.</div>` +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-gold" type="button" data-action="continue">Lanjut (Simpan Poin)</button>` +
        `<button class="btn-pill btn-danger" type="button" data-action="reset">Reset Game (Poin 0)</button>` +
      `</div>` +
      `<div class="modal-actions">` +
        `<button class="btn-pill btn-ghost" type="button" data-action="menu">Ganti Mode / Pemain</button>` +
      `</div>`;

    elModalEnd.innerHTML = wrapCardBox(inner, 'modal-card--wide');
    elModalEnd.classList.remove('hidden');

    elModalEnd.querySelector('[data-action="continue"]').addEventListener('click', () => {
      Sound.tap();
      startNewSession(false);
    });
    elModalEnd.querySelector('[data-action="reset"]').addEventListener('click', () => {
      Sound.tap();
      startNewSession(true);
    });
    elModalEnd.querySelector('[data-action="menu"]').addEventListener('click', () => {
      Sound.tap();
      openSetupStep1();
    });
  }

  // ====== Menu Jeda (Tombol ☰) ======
  function openPauseMenu() {
    Sound.tap();
    const wasAnswering = state.phase === 'answering';
    if (wasAnswering) stopTimer();

    const inner =
      `<span class="modal-tag">Menu Permainan</span>` +
      `<div class="modal-title">${isTraining() ? 'Training' : `${state.playerCount} Player`} • ${state.ruleMode === 'compe' ? 'Compe' : 'Standar'}</div>` +
      `<div class="modal-divider">♣</div>` +
      `<div class="modal-stack">` +
        `<button class="btn-pill btn-primary" type="button" data-action="resume">Lanjut Main</button>` +
        `<button class="btn-pill btn-gold" type="button" data-action="reroll">↻ Acak Ulang Kartu Ronde Ini</button>` +
        `<button class="btn-pill btn-dark" type="button" data-action="restart">Reset Game (Poin 0)</button>` +
        `<button class="btn-pill btn-ghost" type="button" data-action="setup">Ganti Mode / Pemain</button>` +
      `</div>`;

    elModalOp.innerHTML = wrapCardBox(inner);
    elModalOp.classList.remove('hidden');

    const resumeTimerIfNeeded = () => {
      if (wasAnswering && state.phase === 'answering') {
        const remaining = state.timeLeft;
        const endTime = Date.now() + remaining * 1000;
        countdownId = setInterval(() => {
          const rem = Math.max(0, (endTime - Date.now()) / 1000);
          state.timeLeft = rem;
          const ceilSec = Math.ceil(rem);
          if (ceilSec < state.lastTickSec) {
            state.lastTickSec = ceilSec;
            if (ceilSec > 0 && ceilSec <= 5) Sound.tick();
          }
          updateTimerUI();
          if (rem <= 0) {
            stopTimer();
            finishMultiplayerRound(false, 'Waktu habis!');
          }
        }, 100);
      }
    };

    elModalOp.querySelector('[data-action="resume"]').addEventListener('click', () => {
      Sound.tap();
      closeOperatorModal();
      resumeTimerIfNeeded();
    });
    elModalOp.querySelector('[data-action="reroll"]').addEventListener('click', () => {
      closeOperatorModal();
      startRound({ isReroll: true });
    });
    elModalOp.querySelector('[data-action="restart"]').addEventListener('click', () => {
      Sound.tap();
      closeOperatorModal();
      startNewSession(true);
    });
    elModalOp.querySelector('[data-action="setup"]').addEventListener('click', () => {
      Sound.tap();
      openSetupStep1();
    });
  }

  // ====== Event Listener Kontrol ======
  elBtnReset.addEventListener('click', () => {
    resetCards();
    showToast('Kartu direset', 1000);
  });

  elBtnUndoBar.addEventListener('click', undoStep);

  elUndoBtns.forEach((btn) => {
    btn.addEventListener('click', undoStep);
  });

  elBtnReroll.addEventListener('click', () => {
    if (isTraining()) startRound({ isReroll: true });
  });

  elDeckPile.addEventListener('click', () => {
    if (isTraining() && state.phase === 'training') {
      startRound({ isReroll: true });
    }
  });

  elBtnSolution.addEventListener('click', openSolutionModal);

  elBtnGiveup.addEventListener('click', () => {
    if (state.phase === 'answering') {
      finishMultiplayerRound(false, `${state.players[state.targetPlayerIdx].name} menyerah.`);
    }
  });

  elBtnMute.addEventListener('click', () => {
    const isMuted = Sound.toggleMute();
    updateControls();
    showToast(isMuted ? 'Suara dimatikan' : 'Suara aktif', 1000);
  });

  elBtnMenu.addEventListener('click', openPauseMenu);

  // ====== Init ======
  renderDeckBack();
  renderBoard();
  openSetupStep1();
})();
