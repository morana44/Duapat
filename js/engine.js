/* =========================================================
   Kartu 24 — Game Engine (Deck, Pecahan Eksak & Solver)
   Versi bersih tanpa sintaks spread (...)
   ========================================================= */
(() => {
  'use strict';

  // Kalau nanti ganti ke 'cards/' atau '.webp', TETAP pakai tanda kutip '...'
  const CONFIG = {
    assetPath: 'assets/cards/',
    assetExt: '.png',
    backFile: 'back.png',
    standardTarget: 24,
    compeMin: 1,
    compeMax: 100,
    maxDealAttempts: 200
  };

  const SUITS = [
    { id: 'spade', symbol: '♠', isRed: false },
    { id: 'heart', symbol: '♥', isRed: true },
    { id: 'diamond', symbol: '♦', isRed: true },
    { id: 'club', symbol: '♣', isRed: false }
  ];

  const RANKS = [
    { rank: 'A', baseValue: 1, isAce: true },
    { rank: '2', baseValue: 2, isAce: false },
    { rank: '3', baseValue: 3, isAce: false },
    { rank: '4', baseValue: 4, isAce: false },
    { rank: '5', baseValue: 5, isAce: false },
    { rank: '6', baseValue: 6, isAce: false },
    { rank: '7', baseValue: 7, isAce: false },
    { rank: '8', baseValue: 8, isAce: false },
    { rank: '9', baseValue: 9, isAce: false },
    { rank: '10', baseValue: 10, isAce: false },
    { rank: 'J', baseValue: 10, isAce: false },
    { rank: 'Q', baseValue: 10, isAce: false },
    { rank: 'K', baseValue: 10, isAce: false }
  ];

  const OP_SYMBOLS = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const OP_PREC = { '+': 1, '-': 1, '*': 2, '/': 2 };

  let instanceCounter = 0;

  function gcd(a, b) {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x || 1;
  }

  function makeFrac(num, den) {
    if (den === 0) return null;
    if (num === 0) return { num: 0, den: 1 };
    if (den < 0) {
      num = -num;
      den = -den;
    }
    const g = gcd(num, den);
    return { num: num / g, den: den / g };
  }

  function calcFrac(a, b, op) {
    switch (op) {
      case '+':
        return makeFrac(a.num * b.den + b.num * a.den, a.den * b.den);
      case '-':
        return makeFrac(a.num * b.den - b.num * a.den, a.den * b.den);
      case '*':
        return makeFrac(a.num * b.num, a.den * b.den);
      case '/':
        if (b.num === 0) return null;
        return makeFrac(a.num * b.den, a.den * b.num);
      default:
        return null;
    }
  }

  function fracToString(frac) {
    if (!frac) return '';
    return frac.den === 1 ? String(frac.num) : `${frac.num}/${frac.den}`;
  }

  function isFracEqualTarget(frac, target) {
    return Boolean(frac && frac.den === 1 && frac.num === target);
  }

  function formatExpr(left, right, op) {
    const p = OP_PREC[op];
    const sym = OP_SYMBOLS[op];
    const leftStr = left.prec < p ? `(${left.expr})` : left.expr;
    const needRightParen =
      right.prec < p ||
      (right.prec === p && (op === '-' || op === '/' || (op === '*' && right.op === '/')));
    const rightStr = needRightParen ? `(${right.expr})` : right.expr;
    return `${leftStr} ${sym} ${rightStr}`;
  }

  function getCardImagePath(rank, suitId) {
    return `${CONFIG.assetPath}${rank}_${suitId}${CONFIG.assetExt}`;
  }

  function getDeckBackPath() {
    return `${CONFIG.assetPath}${CONFIG.backFile}`;
  }

  function buildFullDeck() {
    const cards = [];
    for (let si = 0; si < SUITS.length; si += 1) {
      const s = SUITS[si];
      for (let ri = 0; ri < RANKS.length; ri += 1) {
        const r = RANKS[ri];
        instanceCounter += 1;
        cards.push({
          id: `c${instanceCounter}`,
          rank: r.rank,
          suit: s.id,
          suitSymbol: s.symbol,
          isRed: s.isRed,
          baseValue: r.baseValue,
          isAce: r.isAce,
          aceValue: 1,
          imagePath: getCardImagePath(r.rank, s.id),
          isCombined: false,
          num: r.baseValue,
          den: 1,
          expr: String(r.baseValue),
          prec: 3,
          op: null,
          sources: [`${r.rank}${s.symbol}`]
        });
      }
    }
    return cards;
  }

  function cloneCard(card) {
    return Object.assign({}, card, {
      sources: card.sources.slice()
    });
  }

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function toggleAceCard(card) {
    if (!card || !card.isAce || card.isCombined) return card;
    const nextVal = card.aceValue === 1 ? 11 : 1;
    return Object.assign({}, card, {
      aceValue: nextVal,
      num: nextVal,
      den: 1,
      expr: String(nextVal),
      sources: card.sources.slice()
    });
  }

  function combineCards(a, b, op) {
    if (!a || !b || !OP_SYMBOLS[op]) return null;
    const frac = calcFrac(a, b, op);
    if (!frac) return null;

    instanceCounter += 1;
    const stepText = `${fracToString(a)} ${OP_SYMBOLS[op]} ${fracToString(b)} = ${fracToString(frac)}`;

    return {
      id: `m${instanceCounter}`,
      rank: '',
      suit: 'merged',
      suitSymbol: '',
      isRed: false,
      baseValue: null,
      isAce: false,
      aceValue: null,
      imagePath: '',
      isCombined: true,
      num: frac.num,
      den: frac.den,
      expr: formatExpr(a, b, op),
      prec: OP_PREC[op],
      op: op,
      sources: a.sources.concat(b.sources),
      stepText: stepText
    };
  }

  function getAceCombos(cards) {
    const aceIndices = [];
    cards.forEach((c, idx) => {
      if (c.isAce) aceIndices.push(idx);
    });

    const combos = [];
    const total = 1 << aceIndices.length;

    for (let mask = 0; mask < total; mask += 1) {
      const values = cards.map((c) => c.baseValue);
      const aceNotes = [];

      aceIndices.forEach((cardIdx, bit) => {
        const chosen = (mask & (1 << bit)) ? 11 : 1;
        values[cardIdx] = chosen;
        aceNotes.push({
          label: `${cards[cardIdx].rank}${cards[cardIdx].suitSymbol}`,
          value: chosen
        });
      });

      combos.push({ values: values, aceNotes: aceNotes });
    }
    return combos;
  }

  function searchSolution(items, target) {
    const n = items.length;
    if (n === 1) {
      return isFracEqualTarget(items[0], target) ? items[0] : null;
    }

    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const a = items[i];
        const b = items[j];
        const rest = [];
        for (let k = 0; k < n; k += 1) {
          if (k !== i && k !== j) rest.push(items[k]);
        }

        const same = a.num === b.num && a.den === b.den;
        const trials = [
          [a, b, '+'],
          [a, b, '*'],
          [a, b, '-']
        ];
        if (!same) trials.push([b, a, '-']);
        if (b.num !== 0) trials.push([a, b, '/']);
        if (!same && a.num !== 0) trials.push([b, a, '/']);

        for (let t = 0; t < trials.length; t += 1) {
          const left = trials[t][0];
          const right = trials[t][1];
          const op = trials[t][2];
          const frac = calcFrac(left, right, op);
          if (!frac) continue;
          const merged = {
            num: frac.num,
            den: frac.den,
            expr: formatExpr(left, right, op),
            prec: OP_PREC[op],
            op: op
          };
          rest.push(merged);
          const found = searchSolution(rest, target);
          rest.pop();
          if (found) return found;
        }
      }
    }
    return null;
  }

  function findSolution(cards, target) {
    const combos = getAceCombos(cards);
    for (let i = 0; i < combos.length; i += 1) {
      const combo = combos[i];
      const items = combo.values.map((v) => ({
        num: v,
        den: 1,
        expr: String(v),
        prec: 3,
        op: null
      }));
      const solved = searchSolution(items, target);
      if (solved) {
        const usesEleven = combo.aceNotes.some((n) => n.value === 11);
        return {
          target: target,
          expr: solved.expr,
          text: `${solved.expr} = ${target}`,
          aceNotes: combo.aceNotes,
          usesEleven: usesEleven
        };
      }
    }
    return null;
  }

  function exploreReachable(items, foundFlags, minVal, maxVal) {
    const n = items.length;
    if (n === 1) {
      const only = items[0];
      if (only.den === 1 && only.num >= minVal && only.num <= maxVal) {
        foundFlags[only.num] = 1;
      }
      return;
    }

    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const a = items[i];
        const b = items[j];
        const rest = [];
        for (let k = 0; k < n; k += 1) {
          if (k !== i && k !== j) rest.push(items[k]);
        }

        const same = a.num === b.num && a.den === b.den;
        const trials = [
          [a, b, '+'],
          [a, b, '*'],
          [a, b, '-']
        ];
        if (!same) trials.push([b, a, '-']);
        if (b.num !== 0) trials.push([a, b, '/']);
        if (!same && a.num !== 0) trials.push([b, a, '/']);

        for (let t = 0; t < trials.length; t += 1) {
          const left = trials[t][0];
          const right = trials[t][1];
          const op = trials[t][2];
          const frac = calcFrac(left, right, op);
          if (!frac) continue;
          rest.push(frac);
          exploreReachable(rest, foundFlags, minVal, maxVal);
          rest.pop();
        }
      }
    }
  }

  function getReachableTargets(cards, minVal, maxVal) {
    const lo = minVal !== undefined ? minVal : CONFIG.compeMin;
    const hi = maxVal !== undefined ? maxVal : CONFIG.compeMax;
    const flags = new Uint8Array(hi + 1);
    const combos = getAceCombos(cards);

    for (let i = 0; i < combos.length; i += 1) {
      const items = combos[i].values.map((v) => ({ num: v, den: 1 }));
      exploreReachable(items, flags, lo, hi);
    }

    const targets = [];
    for (let t = lo; t <= hi; t += 1) {
      if (flags[t] === 1) targets.push(t);
    }
    return targets;
  }

  class DeckManager {
    constructor() {
      this.deck = [];
      this.reset();
    }

    reset() {
      this.deck = shuffleInPlace(buildFullDeck());
    }

    remaining() {
      return this.deck.length;
    }

    dealSolvableHand(mode) {
      const gameMode = mode || 'standard';

      for (let attempt = 0; attempt < CONFIG.maxDealAttempts; attempt += 1) {
        if (this.deck.length < 4 || (attempt > 0 && attempt % 40 === 0)) {
          this.reset();
        }

        const candidate = this.deck.slice(0, 4);

        if (gameMode === 'compe') {
          const reachable = getReachableTargets(candidate);
          if (reachable.length > 0) {
            const target = reachable[Math.floor(Math.random() * reachable.length)];
            const solution = findSolution(candidate, target);
            if (solution) {
              this.deck.splice(0, 4);
              return {
                cards: candidate.map(cloneCard),
                target: target,
                solution: solution,
                mode: 'compe'
              };
            }
          }
        } else {
          const target = CONFIG.standardTarget;
          const solution = findSolution(candidate, target);
          if (solution) {
            this.deck.splice(0, 4);
            return {
              cards: candidate.map(cloneCard),
              target: target,
              solution: solution,
              mode: 'standard'
            };
          }
        }

        shuffleInPlace(this.deck);
      }

      const fallbackVals = [8, 3, 8, 3];
      const fallbackCards = fallbackVals.map((v, idx) => {
        instanceCounter += 1;
        return {
          id: `fb${instanceCounter}`,
          rank: String(v),
          suit: SUITS[idx].id,
          suitSymbol: SUITS[idx].symbol,
          isRed: SUITS[idx].isRed,
          baseValue: v,
          isAce: false,
          aceValue: 1,
          imagePath: getCardImagePath(String(v), SUITS[idx].id),
          isCombined: false,
          num: v,
          den: 1,
          expr: String(v),
          prec: 3,
          op: null,
          sources: [`${v}${SUITS[idx].symbol}`]
        };
      });
      const target = CONFIG.standardTarget;
      return {
        cards: fallbackCards,
        target: target,
        solution: findSolution(fallbackCards, target),
        mode: gameMode
      };
    }
  }

  window.GameEngine = {
    CONFIG: CONFIG,
    OP_SYMBOLS: OP_SYMBOLS,
    DeckManager: DeckManager,
    getDeckBackPath: getDeckBackPath,
    getCardImagePath: getCardImagePath,
    cloneCard: cloneCard,
    makeFrac: makeFrac,
    calcFrac: calcFrac,
    fracToString: fracToString,
    isFracEqualTarget: isFracEqualTarget,
    toggleAceCard: toggleAceCard,
    combineCards: combineCards,
    findSolution: findSolution,
    getReachableTargets: getReachableTargets
  };
})();
