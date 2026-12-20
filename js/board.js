// The board draws a game state and turns pointer and keyboard input into
// moves. It holds no game rules: it asks the handlers whether cards can lift
// or drop, and reports moves back.
//
// Every card is an absolutely positioned element that lives for the whole
// deal. A render only changes each card's `translate`, so a CSS transition
// animates every move, undo, and automatic move with no animation code here.
//
// Each pile also has a transparent focus button laid over it. The buttons
// take keyboard focus and draw focus, hint, and drop-target outlines above
// the cards, and `pointer-events: none` lets the pointer reach the cards
// underneath.

import { SUIT_SYMBOL, RANK_LABEL, rank, suit, isRed, cardName } from './cards.js';
import { flightPath, launchOrder } from './celebrate.js';

const CARD_RATIO = 1.4; // height / width
const PITCH = 1.14; // column spacing, in card widths
const DRAG_THRESHOLD = 4; // px of movement before a press becomes a drag
// How long a card takes to reach its pile, unless a render asks for longer.
// CSS reads it from --fly-ms.
export const FLY_MS = 180;
const LAND_MS = 80; // a moving card stays above the others this long after it lands
// Two clicks on the same card this close together make a double-click. The
// board detects double-clicks itself, from clicks that don't move a card:
// the browser's dblclick event also counts a drag as a click, so a drag soon
// after a click on the same card fired a double-click on the card's new pile
// and sent it back.
const DOUBLE_CLICK_MS = 450;
// On a touch screen, the face-up cards in a fanned pile sit at least this far
// apart, so a fingertip can pick one from the middle of a run. On a tablet
// held upright, a quarter of a card's height is under 20 px.
const TOUCH_FAN_PX = 32;
// The card's corner index is a fifth of its width. On cards narrower than
// SMALL_CARD_PX, as on a phone, a fifth is under 12 px, so the index is
// SMALL_INDEX_PX instead and the face is simplified: see .small-cards in CSS.
const SMALL_CARD_PX = 60;
const SMALL_INDEX_PX = 18;
const coarsePointer = matchMedia('(pointer: coarse)');
// When a deal is won, the cards leave over this long, but at most this far
// apart, so 52 or 104 cards take about the same time to go.
const LAUNCH_SPREAD_MS = 1300;
const MAX_LAUNCH_GAP_MS = 60;

export class Board {
  #root;
  #h; // handlers
  #game = null;
  #state = null;
  #cards = new Map(); // id -> element
  #slots = []; // pile -> placeholder element
  #focus = []; // pile -> focus button
  #where = new Map(); // id -> { pile, index }
  #m = null; // metrics from #measure
  #narrow = null; // pile -> spec in the game's narrow layout, if it has one
  #specs = []; // pile -> spec in the layout in use
  #extents = []; // pile -> { x, y, w, h, topX, topY }
  #selection = null; // { pile, index }
  #press = null;
  #lastClick = null; // { pile, index, time } of the last click that didn't drag
  #hintTimer = 0;
  #flights = []; // the cards' animations off the table after a win

  constructor(root, handlers) {
    this.#root = root;
    this.#h = handlers;
    root.addEventListener('pointerdown', (e) => this.#onPointerDown(e));
    // Movement and release are heard on the window, so the drag doesn't
    // depend on pointer capture. A first version cancelled the drag when the
    // card lost capture, and some drags over a valid, highlighted pile then
    // snapped back on release. Capture still routes events here while the
    // pointer is outside the window.
    window.addEventListener('pointermove', (e) => this.#onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.#onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this.#onPointerCancel(e));
    root.addEventListener('click', (e) => this.#onFocusButtonClick(e));
    root.addEventListener('keydown', (e) => this.#onKeyDown(e));
    new ResizeObserver(() => {
      if (this.#state) this.render(this.#state, { instant: true });
    }).observe(root);
  }

  // Build the elements for a new deal.
  setGame(game, state) {
    this.#game = game;
    this.#selection = null;
    this.#press = null;
    this.#cancelFlights();
    this.#cards.clear();
    this.#where.clear();
    // A render writes the extents of this game's piles only. Entries left
    // from a game with more piles made the drop search ask the rules about
    // piles that don't exist, which threw on every drag.
    this.#extents = [];
    const { narrow } = game.layout;
    this.#narrow = narrow ? game.layout.piles.map((spec, p) => ({ ...spec, ...narrow.piles[p] })) : null;
    const slots = game.layout.piles.map((spec, p) => {
      const el = document.createElement('div');
      el.className = `slot ${spec.kind}`;
      el.dataset.pile = p;
      return el;
    });
    const focus = game.layout.piles.map((_, p) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pile-focus';
      el.dataset.pile = p;
      return el;
    });
    // One element per card in the deal. A game's cards aren't always whole
    // decks, so the deal says which ids exist.
    const cards = [];
    for (const id of state.piles.flatMap((p) => p.cards)) {
      const el = makeCard(id);
      this.#cards.set(id, el);
      cards.push(el);
    }
    this.#slots = slots;
    this.#focus = focus;
    const count = document.createElement('span');
    count.className = 'stock-count';
    count.setAttribute('aria-hidden', 'true');
    this.#root.replaceChildren(...slots, ...cards, ...focus, count);
    this.render(state, { instant: true });
  }

  get selection() {
    return this.#selection;
  }

  clearSelection() {
    this.#selection = null;
    this.#paintSelection();
  }

  // Position every card for `state`. With `instant`, nothing animates: used
  // for a new deal and for window resizes. `flyMs` sets how long the cards
  // take to move; a card already moving keeps the time it started with.
  render(state, { instant = false, flyMs = FLY_MS } = {}) {
    this.#state = state;
    this.#m = this.#measure();
    if (instant) this.#root.classList.add('instant');
    this.#root.style.setProperty('--fly-ms', `${flyMs}ms`);
    const flying = [];
    state.piles.forEach((pile, p) => {
      const spec = this.#specs[p];
      const pos = this.#pilePositions(pile, spec, p);
      pile.cards.forEach((id, index) => {
        const el = this.#cards.get(id);
        const prev = this.#where.get(id);
        const flies = prev && prev.pile !== p && !instant;
        if (flies) flying.push(id);
        this.#where.set(id, { pile: p, index });
        el.dataset.pile = p;
        el.dataset.index = index;
        el.classList.toggle('down', index < pile.down);
        el.style.translate = `${pos[index].x}px ${pos[index].y}px`;
        // A moving card travels above the others, then settles into its pile.
        el.style.zIndex = flies ? 500 + index : index + 1;
      });
      const slot = this.#slots[p];
      slot.style.translate = `${this.#m.x(spec.x)}px ${this.#m.top(spec)}px`;
      this.#paintMark(slot, state, p, spec);
      const e = this.#extents[p];
      const btn = this.#focus[p];
      btn.style.translate = `${e.x}px ${e.y}px`;
      btn.style.width = `${e.w}px`;
      btn.style.height = `${e.h}px`;
      btn.setAttribute('aria-label', this.#describe(p));
    });
    if (flying.length > 0) {
      setTimeout(() => {
        for (const id of flying) {
          const el = this.#cards.get(id);
          if (!el.classList.contains('dragging')) el.style.zIndex = this.#where.get(id).index + 1;
        }
      }, flyMs + LAND_MS);
    }
    this.#paintStockCount(state);
    // Drop a selection that no longer fits the state, for example after undo.
    const sel = this.#selection;
    if (sel && !this.#h.canLift(sel.pile, sel.index)) this.#selection = null;
    this.#paintSelection();
    if (instant) {
      this.#root.getBoundingClientRect(); // apply positions before re-enabling transitions
      this.#root.classList.remove('instant');
    }
  }

  // Outline the cards to move and the pile to move them to.
  showHint(move) {
    this.#clearHint();
    const from = this.#state.piles[move.from].cards.slice(move.index);
    for (const id of from) this.#cards.get(id).classList.add('hinted');
    this.#focus[move.to].classList.add('hint-to');
    this.#hintTimer = setTimeout(() => this.#clearHint(), 1800);
  }

  showPileHint(p) {
    this.#clearHint();
    this.#focus[p].classList.add('hint-to');
    this.#hintTimer = setTimeout(() => this.#clearHint(), 1800);
  }

  #clearHint() {
    clearTimeout(this.#hintTimer);
    for (const el of this.#root.querySelectorAll('.hinted')) el.classList.remove('hinted');
    for (const el of this.#focus) el.classList.remove('hint-to');
  }

  // ----- Winning ---------------------------------------------------------------

  // Throw every card off the table, one at a time from the top of each pile,
  // and resolve when the last one has gone. A tap or a key press ends every
  // flight at once. The cards stay off the table until landCards().
  async flyAway() {
    const order = launchOrder(this.#state.piles.map((p) => p.cards)).map((id) => this.#cards.get(id));
    const bounds = { W: this.#m.W, H: this.#m.H, h: this.#m.h };
    const gap = Math.min(MAX_LAUNCH_GAP_MS, LAUNCH_SPREAD_MS / Math.max(1, order.length));
    this.#flights = order.map((el, i) => {
      const { keyframes, duration } = flightPath(parseTranslate(el), bounds);
      // Each card stays above the ones still waiting to leave.
      el.style.zIndex = 1000 + order.length - i;
      return el.animate(keyframes, { duration, delay: i * gap, fill: 'forwards' });
    });
    // Listen while the cards fly. The key or tap also does whatever it would
    // have done, such as N for a new deal.
    const listening = new AbortController();
    const skip = () => {
      for (const f of this.#flights) f.finish();
    };
    window.addEventListener('keydown', skip, { capture: true, signal: listening.signal });
    window.addEventListener('pointerdown', skip, { capture: true, signal: listening.signal });
    // A new deal cancels the flights, which rejects their promises.
    await Promise.allSettled(this.#flights.map((f) => f.finished));
    listening.abort();
  }

  // Put the cards back on their piles after flyAway().
  landCards() {
    this.#cancelFlights();
    if (this.#state) this.render(this.#state, { instant: true });
  }

  #cancelFlights() {
    for (const f of this.#flights) f.cancel();
    this.#flights = [];
  }

  // ----- Layout ---------------------------------------------------------------

  // Choose the layout and size the cards. A game with a narrow layout uses it
  // when it gives larger cards than the game's own, as on a phone held
  // upright.
  #measure() {
    const W = this.#root.clientWidth;
    const H = this.#root.clientHeight;
    let layout = this.#game.layout;
    let fit = cardWidth(layout, W, H);
    this.#specs = layout.piles;
    const narrowFit = layout.narrow ? cardWidth(layout.narrow, W, H) : 0;
    if (narrowFit > fit) {
      layout = layout.narrow;
      fit = narrowFit;
      this.#specs = this.#narrow;
    }
    const { width: cols, rows, bands = 0 } = layout;
    const w = Math.floor(Math.max(36, fit));
    const h = Math.round(w * CARD_RATIO);
    const pitch = w * PITCH;
    const left = (W - (cols - 1) * pitch - w) / 2;
    const pad = Math.round(w * 0.2);
    // At least 22 px, so the count under a stock clears the row below on
    // small cards.
    const rowGap = Math.max(h * 0.2, 22);
    // Bands share the height below the fixed rows equally.
    const bandsTop = pad + rows * (h + rowGap);
    const bandH = bands > 0 ? (H - bandsTop) / bands : 0;
    const bandTop = (b) => bandsTop + b * bandH;
    const small = w < SMALL_CARD_PX;
    const index = small ? SMALL_INDEX_PX : Math.round(w * 0.2);
    this.#root.style.setProperty('--card-w', `${w}px`);
    this.#root.style.setProperty('--index-size', `${index}px`);
    this.#root.classList.toggle('small-cards', small);
    return {
      w, h, pitch, pad, W, H, index,
      x: (col) => Math.round(left + col * pitch),
      // Where a pile's first card sits.
      top: (spec) => Math.round(spec.band === undefined ? pad + spec.y * (h + rowGap) : bandTop(spec.band)),
      // How far down a fanned pile may reach: the band below, or the bottom
      // of the board.
      bottom: (spec) =>
        spec.band === undefined || spec.band === bands - 1 ? H - pad : Math.round(bandTop(spec.band + 1) - rowGap),
    };
  }

  #pilePositions(pile, spec, p) {
    const m = this.#m;
    const x0 = m.x(spec.x);
    const y0 = m.top(spec);
    const n = pile.cards.length;
    const pos = [];
    if (spec.fan === 'down') {
      const down = pile.down;
      const upGaps = Math.max(0, n - down - 1);
      let downStep = m.h * 0.1;
      // Far enough apart to show each card's index in full.
      let upStep = Math.max(m.h * 0.24, coarsePointer.matches ? TOUCH_FAN_PX : 0, m.index + 4);
      const room = Math.max(0, m.bottom(spec) - y0 - m.h);
      if (down * downStep + upGaps * upStep > room) {
        // Squeeze the face-down cards first, to a sliver each: nobody picks
        // one. A sliver is the least they get unless the pile can't fit even
        // then.
        if (down > 0) {
          const spare = (room - upGaps * upStep) / down;
          downStep = Math.min(downStep, Math.max(m.h * 0.04, spare), room / down);
        }
        // Then squeeze the face-up cards into what is left.
        const left = Math.max(0, room - down * downStep);
        if (upGaps > 0) upStep = Math.min(upStep, left / upGaps);
      }
      let y = y0;
      for (let i = 0; i < n; i++) {
        pos.push({ x: x0, y: Math.round(y) });
        y += i < pile.down ? downStep : upStep;
      }
      this.#extents[p] = { x: x0, y: y0, w: m.w, h: (pos.at(-1)?.y ?? y0) - y0 + m.h, topX: x0, topY: pos.at(-1)?.y ?? y0 };
    } else if (spec.fan === 'right') {
      const step = m.w * 0.36; // wide enough to show a "10" index
      const room = (spec.span - 1) * m.pitch;
      // `show` limits the spread to the top cards, such as the last three
      // dealt from a stock that deals three.
      const shown = Math.min(n, spec.show ?? Infinity, 1 + Math.floor(room / step));
      for (let i = 0; i < n; i++) {
        const k = Math.max(0, i - (n - shown));
        pos.push({ x: Math.round(x0 + k * step), y: y0 });
      }
      const topX = pos.at(-1)?.x ?? x0;
      this.#extents[p] = { x: x0, y: y0, w: topX - x0 + m.w, h: m.h, topX, topY: y0 };
    } else {
      for (let i = 0; i < n; i++) pos.push({ x: x0, y: y0 });
      this.#extents[p] = { x: x0, y: y0, w: m.w, h: m.h, topX: x0, topY: y0 };
    }
    return pos;
  }

  // The mark on an empty pile: the game's own, if it has one, then the
  // layout's suit. An empty stock that can be turned back over from the waste
  // shows an arrow.
  #paintMark(slot, state, p, spec) {
    const game = this.#game;
    let mark = game.slotMark?.(state, p);
    if (p === game.stock) mark = game.stockMove(state) ? '↻' : undefined;
    else if (mark === undefined && spec.mark !== undefined) mark = SUIT_SYMBOL[spec.mark];
    if (mark === undefined) delete slot.dataset.mark;
    else slot.dataset.mark = mark;
  }

  // The number of cards in the stock and, if redeals are limited, how many
  // are left.
  #paintStockCount(state) {
    const count = this.#root.querySelector('.stock-count');
    const { stock: p, redeals } = this.#game;
    if (p === null) {
      count.hidden = true;
      return;
    }
    const e = this.#extents[p];
    count.hidden = false;
    const n = state.piles[p].cards.length;
    const left = redeals - (state.redeals ?? 0);
    count.textContent = redeals > 0 && redeals < Infinity ? `${n} · ${left} ${left === 1 ? 'redeal' : 'redeals'}` : n;
    count.style.translate = `${e.x}px ${e.y + e.h + 4}px`;
    count.style.width = `${e.w}px`;
  }

  // ----- Selection and accessible names -----------------------------------------

  #select(pile, index) {
    this.#selection = { pile, index };
    this.#paintSelection();
    const cards = this.#state.piles[pile].cards.slice(index);
    const what = cards.length === 1 ? cardName(cards[0]) : `${cards.length} cards, ${cardName(cards[0])} to ${cardName(cards.at(-1))}`;
    this.#h.announce(`Selected ${what}.`);
  }

  #paintSelection() {
    for (const el of this.#root.querySelectorAll('.card.selected')) el.classList.remove('selected');
    const sel = this.#selection;
    if (!sel) return;
    for (const id of this.#state.piles[sel.pile].cards.slice(sel.index)) {
      this.#cards.get(id).classList.add('selected');
    }
  }

  #describe(p) {
    const name = this.#game.pileName(p);
    const pile = this.#state.piles[p];
    const n = pile.cards.length;
    if (n === 0) return `${name}, empty${p === this.#game.stock ? this.#redealsText() : ''}`;
    if (p === this.#game.stock) return `${name}, ${n} cards${this.#redealsText()}`;
    const kind = this.#game.layout.piles[p].kind;
    if (kind === 'foundation' || kind === 'waste') return `${name}, ${n} cards, top ${cardName(pile.cards.at(-1))}`;
    const up = pile.cards.slice(pile.down).map(cardName).join(', ');
    return pile.down > 0 ? `${name}, ${pile.down} face down, then ${up}` : `${name}: ${up}`;
  }

  #redealsText() {
    const { redeals } = this.#game;
    if (!(redeals > 0) || redeals === Infinity) return '';
    const left = redeals - (this.#state.redeals ?? 0);
    return `, ${left === 0 ? 'no' : left} ${left === 1 ? 'redeal' : 'redeals'} left`;
  }

  // ----- Pointer input ----------------------------------------------------------

  #hit(target) {
    const card = target.closest('.card');
    if (card) return { pile: Number(card.dataset.pile), index: Number(card.dataset.index), el: card };
    const slot = target.closest('.slot');
    if (slot) return { pile: Number(slot.dataset.pile), index: -1, el: slot };
    return null;
  }

  #onPointerDown(e) {
    if (e.button !== 0 || this.#h.busy()) return;
    // A drag whose release never arrived: put its cards back first.
    if (this.#press?.dragging) this.#cancelDrag('its release never arrived');
    const hit = this.#hit(e.target);
    if (!hit) {
      this.clearSelection();
      return;
    }
    const liftable = hit.index >= 0 && hit.pile !== this.#game.stock && this.#h.canLift(hit.pile, hit.index);
    const ids = liftable ? this.#state.piles[hit.pile].cards.slice(hit.index) : [];
    this.#press = {
      ...hit, liftable, pointerId: e.pointerId, x: e.clientX, y: e.clientY, dragging: false, target: null,
      els: ids.map((id) => this.#cards.get(id)),
      starts: ids.map((id) => parseTranslate(this.#cards.get(id))),
    };
    hit.el.setPointerCapture(e.pointerId);
  }

  #onPointerMove(e) {
    const press = this.#press;
    if (!press || e.pointerId !== press.pointerId) return;
    // No button held: the release happened somewhere the page didn't hear
    // it. Finish a drag as a release here; forget a press that never moved,
    // rather than treat it as a click.
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      if (press.dragging) this.#onPointerUp(e);
      else this.#press = null;
      return;
    }
    if (!press.liftable) return;
    this.#follow(press, e);
  }

  // Move the lifted cards with the pointer and highlight the drop target.
  #follow(press, e) {
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (!press.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      press.dragging = true;
      this.#clearHint();
      this.clearSelection();
      press.els.forEach((el, i) => {
        el.classList.add('dragging');
        el.style.zIndex = 1000 + i;
      });
    }
    press.els.forEach((el, i) => {
      el.style.translate = `${press.starts[i].x + dx}px ${press.starts[i].y + dy}px`;
    });
    const target = this.#dropTarget(press.starts[0].x + dx, press.starts[0].y + dy, press);
    if (target !== press.target) {
      if (press.target !== null) this.#focus[press.target].classList.remove('drop-ok');
      if (target !== null) this.#focus[target].classList.add('drop-ok');
      press.target = target;
    }
  }

  #onPointerUp(e) {
    const press = this.#press;
    if (!press || e.pointerId !== press.pointerId) return;
    if (press.dragging) {
      // Judge the drop where the pointer was released. If that finds no
      // pile, use the pile that was highlighted: it is what the player saw.
      const highlighted = press.target;
      this.#follow(press, e);
      const to = press.target ?? highlighted;
      this.#press = null;
      this.#lastClick = null;
      this.#endDrag(press);
      if (to !== null) {
        this.#h.onMove({ from: press.pile, index: press.index, to });
      } else {
        this.render(this.#state);
      }
      return;
    }
    this.#press = null;
    const last = this.#lastClick;
    const isDouble = last !== null && last.pile === press.pile && last.index === press.index &&
      e.timeStamp - last.time < DOUBLE_CLICK_MS;
    if (isDouble && press.index >= 0 && press.pile !== this.#game.stock) {
      this.#lastClick = null;
      this.clearSelection();
      this.#h.onAutoMove(press.pile, press.index);
      return;
    }
    this.#lastClick = { pile: press.pile, index: press.index, time: e.timeStamp };
    this.#tap(press.pile, press.index);
  }

  // The browser took the pointer away, for example for a system gesture.
  #onPointerCancel(e) {
    if (this.#press?.pointerId === e.pointerId) this.#cancelDrag('the browser sent pointercancel');
  }

  // Put the cards back. The console note is there to diagnose drags that
  // fail for reasons the page can't see.
  #cancelDrag(why) {
    const press = this.#press;
    this.#press = null;
    if (!press?.dragging) return;
    console.warn(`Drag cancelled: ${why}.`);
    this.#endDrag(press);
    this.render(this.#state);
  }

  #endDrag(press) {
    for (const el of press.els) el.classList.remove('dragging');
    if (press.target !== null) this.#focus[press.target].classList.remove('drop-ok');
  }

  // The pile the dragged cards overlap most, among piles that accept them.
  #dropTarget(x, y, press) {
    const { w, h } = this.#m;
    let best = null;
    let bestArea = 0;
    this.#extents.forEach((e, p) => {
      if (p === press.pile || !this.#h.canDrop(press.pile, press.index, p)) return;
      const ox = Math.min(x + w, e.topX + w) - Math.max(x, e.topX);
      const oy = Math.min(y + h, e.topY + h) - Math.max(y, e.topY);
      const area = ox > 0 && oy > 0 ? ox * oy : 0;
      if (area > bestArea) {
        best = p;
        bestArea = area;
      }
    });
    return best;
  }

  // A click without a drag: select, move the selection, or deal.
  #tap(pile, index) {
    if (pile === this.#game.stock) {
      this.clearSelection();
      this.#h.onStock();
      return;
    }
    const sel = this.#selection;
    if (sel) {
      if (sel.pile === pile) {
        this.clearSelection();
        return;
      }
      if (this.#h.canDrop(sel.pile, sel.index, pile)) {
        this.clearSelection();
        this.#h.onMove({ from: sel.pile, index: sel.index, to: pile });
        return;
      }
    }
    if (index >= 0 && this.#h.canLift(pile, index)) {
      this.#select(pile, index);
      return;
    }
    if (sel) this.#h.announce("Those cards can't go there.");
    this.clearSelection();
  }

  // ----- Keyboard input ---------------------------------------------------------

  // Enter or Space on a pile. With nothing selected, select the top card;
  // again on the same pile, take one more card from under the selection.
  // With a selection, move it here.
  #onFocusButtonClick(e) {
    const btn = e.target.closest('.pile-focus');
    if (!btn || this.#h.busy()) return;
    const pile = Number(btn.dataset.pile);
    const cards = this.#state.piles[pile].cards;
    if (pile === this.#game.stock) {
      this.clearSelection();
      this.#h.onStock();
      return;
    }
    const sel = this.#selection;
    if (sel && sel.pile !== pile) {
      if (this.#h.canDrop(sel.pile, sel.index, pile)) {
        this.clearSelection();
        this.#h.onMove({ from: sel.pile, index: sel.index, to: pile });
      } else {
        this.#h.announce("Those cards can't go there.");
      }
      return;
    }
    if (sel) {
      if (this.#h.canLift(pile, sel.index - 1)) this.#select(pile, sel.index - 1);
      else this.clearSelection();
      return;
    }
    if (cards.length > 0 && this.#h.canLift(pile, cards.length - 1)) this.#select(pile, cards.length - 1);
    else this.#h.announce('Nothing to pick up here.');
  }

  #onKeyDown(e) {
    const btn = e.target.closest('.pile-focus');
    if (!btn) return;
    const pile = Number(btn.dataset.pile);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const n = this.#focus.length;
      this.#focus[(pile + (e.key === 'ArrowRight' ? 1 : n - 1)) % n].focus();
    } else if (e.key === 'Escape' && this.#selection) {
      e.preventDefault();
      this.clearSelection();
      this.#h.announce('Selection cleared.');
    } else if (e.key === 'a' && !e.metaKey && !e.ctrlKey) {
      // The keyboard double-click: move the selection, or the top card, to
      // the best place for it.
      e.preventDefault();
      const sel = this.#selection;
      const index = sel?.pile === pile ? sel.index : this.#state.piles[pile].cards.length - 1;
      this.clearSelection();
      if (index >= 0) this.#h.onAutoMove(pile, index);
    }
  }
}

function makeCard(id) {
  const el = document.createElement('div');
  el.className = `card ${isRed(id) ? 'red' : 'black'}`;
  el.setAttribute('aria-hidden', 'true');
  const r = RANK_LABEL[rank(id)];
  const s = SUIT_SYMBOL[suit(id)];
  const face = document.createElement('div');
  face.className = 'face';
  const index = document.createElement('span');
  index.className = 'index';
  index.textContent = `${r}${s}`;
  const center = document.createElement('span');
  center.className = rank(id) > 10 ? 'center court' : 'center';
  center.textContent = rank(id) > 10 ? r : s;
  const foot = index.cloneNode(true);
  foot.className = 'index foot';
  face.append(index, center, foot);
  el.append(face);
  return el;
}

// The card width that fits `layout` in a W × H board, before rounding and
// limits. Each fixed row needs a card and a gap. The last row, or each band
// when there are bands, needs room for a pile about three cards tall.
function cardWidth({ width: cols, rows, bands = 0 }, W, H) {
  const byWidth = W / (cols * PITCH + 0.4);
  const fixed = bands > 0 ? rows : rows - 1;
  const byHeight = H / (CARD_RATIO * (fixed * 1.2 + Math.max(bands, 1) * 3.2));
  return Math.min(byWidth, byHeight, 150);
}

function parseTranslate(el) {
  const [x, y] = el.style.translate.split(' ').map(parseFloat);
  return { x: x || 0, y: y || 0 };
}
