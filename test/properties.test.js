/**
 * Property-Based Test Suite — Truco Uruguayo
 * Every historical bug fixed in git history + every newly fixed bug & discovered invariant counterexample
 * converted into a generative property test with deterministic PRNG & shrinking.
 * Run: node test/properties.test.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Carta, GameStateManager, PALOS, VALORES, PODER_ESTANDAR } = require('../js/gamestatemanager');
const SoundManager = require('../js/soundmanager');
const { StatsManager, ACHIEVEMENTS } = require('../js/statsmanager');

// ---------------------------------------------------------------------------
// Minimal Zero-Dependency Property-Based Testing Engine (with Shrinking)
// ---------------------------------------------------------------------------
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const gen = {
    int: (min, max) => (rng) => min + Math.floor(rng() * (max - min + 1)),
    bool: () => (rng) => rng() < 0.5,
    oneOf: (arr) => (rng) => arr[Math.floor(rng() * arr.length)],
    card: () => (rng) => new Carta(VALORES[Math.floor(rng() * 10)], PALOS[Math.floor(rng() * 4)]),
    distinctDeal: (count) => (rng) => {
        const deck = [];
        for (let p = 0; p < 4; p++) for (let v = 0; v < 10; v++) deck.push(new Carta(VALORES[v], PALOS[p]));
        for (let i = 39; i >= 40 - count; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
        }
        return deck.slice(40 - count);
    },
    string: (alphabet, minLen, maxLen) => (rng) => {
        const len = minLen + Math.floor(rng() * (maxLen - minLen + 1));
        let s = '';
        for (let i = 0; i < len; i++) s += alphabet[Math.floor(rng() * alphabet.length)];
        return s;
    },
    xssString: () => {
        const frags = [
            '<script>alert(1)</script>', '<scr<script></script>ipt>alert(1)</script>',
            '<img/onerror=alert(1) src=x>', '<img src=x onerror="alert(1)">',
            '<img src="x"onerror=alert(1)>', '<img src=\'x\'onload=alert(1)>',
            '<svg/onload=alert(1)>', '<iframe src="evil"></iframe>',
            '<object data="x"></object>', '<embed src="javascript:alert(1)">',
            '<details open ontoggle=alert(1)>', '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
            '<a href="javascript:alert(1)">x</a>', '<a href="   JaVaScRiPt:alert(1)">x</a>',
            '<a href="&#106;avascript:alert(1)">x</a>', '<a href="java&#x09;script:alert(1)">x</a>',
            '<b onclick=evil()>ok</b>', '<div\tonmouseover=x>hi</div>',
            '<b>Texto seguro</b>', '<br>', 'Hola & "amigos" \'charrúas\''
        ];
        return (rng) => {
            const n = 1 + Math.floor(rng() * 4);
            let out = '';
            for (let i = 0; i < n; i++) out += frags[Math.floor(rng() * frags.length)];
            return out;
        };
    }
};

function shrinkValue(val, pred) {
    if (typeof val === 'number' && Number.isFinite(val)) {
        let cur = val;
        for (let step = 0; step < 30; step++) {
            const cand = cur > 0 ? Math.floor(cur / 2) : Math.ceil(cur / 2);
            if (cand === cur) break;
            if (!safeCheck(pred, cand)) cur = cand;
            else break;
        }
        return cur;
    }
    if (typeof val === 'string' && val.length > 1) {
        let cur = val;
        for (let i = 0; i < 40 && cur.length > 1; i++) {
            const half = cur.slice(0, Math.floor(cur.length / 2));
            const other = cur.slice(Math.floor(cur.length / 2));
            if (!safeCheck(pred, half)) cur = half;
            else if (!safeCheck(pred, other)) cur = other;
            else break;
        }
        return cur;
    }
    return val;
}

function safeCheck(pred, input) {
    try { return pred(input) !== false; } catch (_) { return false; }
}

// ---------------------------------------------------------------------------
// Deterministic DOM & Timer Sandbox Builders for Browser Modules
// ---------------------------------------------------------------------------
function makeFakeTimers() {
    let now = 1000000;
    let nextId = 1;
    const tasks = new Map();
    return {
        get now() { return now; },
        set now(v) { now = v; },
        setTimeout(fn, ms = 0) {
            const id = nextId++;
            tasks.set(id, { id, fn, at: now + Math.max(0, ms), interval: null });
            return id;
        },
        clearTimeout(id) { tasks.delete(id); },
        setInterval(fn, ms = 1000) {
            const id = nextId++;
            tasks.set(id, { id, fn, at: now + Math.max(1, ms), interval: Math.max(1, ms) });
            return id;
        },
        clearInterval(id) { tasks.delete(id); },
        advanceBy(ms) {
            const target = now + ms;
            let guard = 0;
            while (guard++ < 500) {
                let earliest = null;
                for (const t of tasks.values()) {
                    if (t.at <= target && (!earliest || t.at < earliest.at)) earliest = t;
                }
                if (!earliest) break;
                now = earliest.at;
                if (earliest.interval) earliest.at = now + earliest.interval;
                else tasks.delete(earliest.id);
                earliest.fn();
            }
            now = target;
        },
        pendingCount() { return tasks.size; }
    };
}

function makeFakeElement(id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = {};
    const children = [];
    const el = {
        id,
        style: {},
        dataset: {},
        innerText: '',
        innerHTML: '',
        children,
        value: '',
        checked: false,
        disabled: false,
        offsetWidth: 100,
        listeners,
        classList: {
            add: (...cs) => cs.forEach(c => classes.add(c)),
            remove: (...cs) => cs.forEach(c => classes.delete(c)),
            toggle: (c, force) => {
                const on = force === undefined ? !classes.has(c) : Boolean(force);
                if (on) classes.add(c); else classes.delete(c);
                return on;
            },
            contains: (c) => classes.has(c)
        },
        set className(v) {
            classes.clear();
            String(v || '').split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
        },
        get className() { return Array.from(classes).join(' '); },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => attrs.get(k) || null,
        appendChild: (c) => { children.push(c); return c; },
        append: (...cs) => children.push(...cs),
        prepend: (c) => { children.unshift(c); return c; },
        insertBefore: (c) => { children.unshift(c); return c; },
        remove: () => {},
        contains: () => false,
        addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
        click: () => { (listeners.click || []).forEach(fn => fn({ preventDefault() {}, stopPropagation() {} })); }
    };
    return el;
}

function loadUIManager(withTimers = false) {
    const src = fs.readFileSync(path.join(__dirname, '../js/uimanager.js'), 'utf8');
    const timers = withTimers ? makeFakeTimers() : null;
    const els = new Map();
    const ensureEl = (id) => { if (!els.has(id)) els.set(id, makeFakeElement(id)); return els.get(id); };
    const sb = {
        document: {
            body: { classList: makeFakeElement('body').classList },
            getElementById: (id) => withTimers ? ensureEl(id) : null,
            querySelector: (sel) => withTimers && sel === '.table' ? ensureEl('game-table') : null,
            createElement: () => makeFakeElement()
        },
        setTimeout: timers ? timers.setTimeout : setTimeout,
        clearTimeout: timers ? timers.clearTimeout : clearTimeout,
        Carta
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(src, sb);
    return { sb, timers, els, ensureEl };
}

function loadAppAndNetworkSandbox() {
    const statsSrc = fs.readFileSync(path.join(__dirname, '../js/statsmanager.js'), 'utf8');
    const uiSrc = fs.readFileSync(path.join(__dirname, '../js/uimanager.js'), 'utf8');
    const fbSrc = fs.readFileSync(path.join(__dirname, '../js/firebasemanager.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
    const timers = makeFakeTimers();
    const els = new Map();
    const docListeners = {};
    const winListeners = {};
    const ensureEl = (id) => { if (!els.has(id)) els.set(id, makeFakeElement(id)); return els.get(id); };
    // Pre-seed required IDs used at top-level or renderJuego
    [
        'game-table', 'player-hand', 'opponent-hand', 'partner-hand', 'rival-left-hand', 'rival-right-hand',
        'play-area', 'play-area-4p', 'mesa-oponente', 'mesa-jugador',
        'slot-seat-0', 'slot-seat-1', 'slot-seat-2', 'slot-seat-3',
        'baza-1', 'baza-2', 'baza-3',
        'envido-pts', 'flor-pts', 'label-malas-buenas-jugador', 'label-malas-buenas-oponente',
        'btn-flor', 'btn-envido', 'btn-truco', 'btn-mazo', 'btn-repartir',
        'mini-score-yo', 'mini-score-rival', 'mini-name-yo', 'mini-name-rival', 'mini-marcador',
        'actions-panel', 'pantalla-inicio', 'ayudante-puntos', 'game-feed',
        'modal-custom', 'overlay-custom', 'modal-title', 'modal-message', 'modal-buttons', 'modal-drag-handle',
        'overlay-sync', 'overlay-reconnecting', 'btn-chat-toggle', 'ping-container', 'ping-text', 'ping-dot',
        'turn-timer-container', 'turn-timer-bar', 'turn-timer-seconds',
        'btn-senas', 'btn-ver-reglamento', 'btn-ver-jerarquia', 'contenedor-menu-hamburguesa',
        'menu-hamburguesa-dropdown', 'btn-menu-abandonar', 'modal-config', 'config-name-yo',
        'config-name-rival', 'config-limite', 'config-sound', 'config-vibrate', 'config-ayudas',
        'table-zoom-stage', 'btn-reset-zoom',
        'bet-pill', 'seat-badge-0', 'seat-badge-1', 'seat-badge-2', 'seat-badge-3',
        'last-trick-popover', 'card-inspect-tip', 'achievement-toast',
        'modal-marcador', 'overlay-marcador', 'fosforos-jugador', 'fosforos-oponente',
        'fosforos-name-yo', 'fosforos-name-rival', 'fosforos-pts-yo', 'fosforos-pts-rival',
        'marcador-info-ronda', 'marcador-pin-toggle', 'btn-cerrar-marcador',
        'modal-stats', 'overlay-stats', 'stats-body', 'btn-cerrar-stats',
        'modal-atajos', 'overlay-atajos', 'btn-cerrar-atajos',
        'config-dificultad', 'config-con-flor', 'config-deck', 'config-back', 'config-felt',
        'config-volume', 'config-volume-val', 'config-music'
    ].forEach(ensureEl);
    const deckEl = makeFakeElement('deck-area');
    ensureEl('pantalla-inicio').style.display = 'none';

    const store = new Map();
    const sb = {
        console: { log() {}, warn() {}, error() {} },
        Date: class extends Date {
            static now() { return timers.now; }
        },
        Math, Number, String, Boolean, Array, Object, Set, Map, RegExp, JSON, Promise, Error,
        parseInt, parseFloat, isNaN, isFinite,
        Carta, GameStateManager, PALOS, VALORES, PODER_ESTANDAR,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        navigator: { vibrate() {}, clipboard: { writeText: () => Promise.resolve() } },
        location: { href: 'http://localhost/', hash: '', reloads: 0, reload() { this.reloads++; } },
        URL,
        localStorage: {
            getItem: (k) => store.has(k) ? store.get(k) : null,
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        document: {
            documentElement: { style: { setProperty() {} } },
            body: { dataset: {}, classList: makeFakeElement('body').classList },
            getElementById: (id) => ensureEl(id),
            querySelector: (sel) => sel === '.table' ? ensureEl('game-table') : sel === '.deck-area' ? deckEl : null,
            querySelectorAll: () => [],
            createElement: () => makeFakeElement(),
            addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); }
        },
        addEventListener: (ev, fn) => { (winListeners[ev] = winListeners[ev] || []).push(fn); },
        innerWidth: 1024
    };
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(statsSrc + '\n' + uiSrc + '\n' + fbSrc + '\n' + appSrc, sb);
    return { sb, timers, els, store, docListeners, winListeners };
}

let passed = 0, failed = 0, totalChecks = 0;

function property(id, title, generator, predicate, trials = 300, seed = 20261130) {
    const rng = mulberry32(seed + id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 0));
    try {
        for (let i = 0; i < trials; i++) {
            totalChecks++;
            const sample = generator(rng);
            const ok = predicate(sample);
            if (ok === false) {
                const minimal = shrinkValue(sample, predicate);
                throw new Error(`Counterexample on trial #${i + 1}: ${JSON.stringify(minimal)}`);
            }
        }
        passed++;
        console.log(`  ✅ [${id}] ${title} (${trials} trials)`);
    } catch (err) {
        failed++;
        console.error(`  ❌ [${id}] ${title}`);
        console.error(`     ${err.message}`);
    }
}

console.log('\n================================================================');
console.log('🧪 PROPERTY-BASED TEST SUITE — EVERY FIXED BUG & INVARIANT');
console.log('================================================================\n');

// P1: Deck, Piezas & Alcahuete
property('P1-ALCAHUETE', 'Carta envido default, Alcahuete substitution & strict hierarchy across all deals',
    gen.distinctDeal(13),
    (cards) => {
        const g = new GameStateManager(4);
        const muestra = cards[0];
        for (const c of cards) {
            const expectedRaw = c.valor >= 10 ? 0 : c.valor;
            if (c.puntosEnvido !== expectedRaw) return false;
        }
        g.muestra = muestra;
        g.definirPiezas();
        g.actualizarMatrizDePoder(...cards);
        if (muestra.esPieza !== false) return false;
        for (const c of cards) {
            if (c.esPieza) {
                if (c.palo !== muestra.palo) return false;
                if (c.poder < 96 || c.poder > 100) return false;
                if (c.puntosEnvido < 27 || c.puntosEnvido > 30) return false;
            } else {
                const isMata = (c.valor === 1 && (c.palo === 'Espada' || c.palo === 'Basto')) ||
                               (c.valor === 7 && (c.palo === 'Espada' || c.palo === 'Oro'));
                if (isMata && (c.poder < 17 || c.poder > 20)) return false;
                if (!isMata && (c.poder < 7 || c.poder > 16)) return false;
            }
        }
        return true;
    }, 600);

// P2: Envido & Flor Calculation, Permutation Invariance, Bounds & Null Safety
property('P2-ENVIDO-FLOR', 'Envido/Flor permutation invariance, exact Uruguayan oracle, bounds & null safety',
    (rng) => ({ deal: gen.distinctDeal(4)(rng), nullIdx: gen.int(-1, 2)(rng) }),
    ({ deal, nullIdx }) => {
        const g = new GameStateManager(2);
        const [muestra, c0, c1, c2] = deal;
        g.muestra = muestra;
        g.definirPiezas();
        g.actualizarMatrizDePoder(muestra, c0, c1, c2);

        const perms = [
            [c0, c1, c2], [c0, c2, c1], [c1, c0, c2],
            [c1, c2, c0], [c2, c0, c1], [c2, c1, c0]
        ];
        const base = g.calcularPuntosEnvidoFlor(perms[0]);
        for (let i = 1; i < 6; i++) {
            const p = g.calcularPuntosEnvidoFlor(perms[i]);
            if (p.tieneFlor !== base.tieneFlor || p.puntos !== base.puntos) return false;
        }
        if (base.tieneFlor && (base.puntos < 20 || base.puntos > 47)) return false;
        if (!base.tieneFlor && (base.puntos < 0 || base.puntos > 37)) return false;

        g.recordarPuntosRival(base.puntos, base.tieneFlor);
        if ('piezaDeducida' in g.memoriaRival) return false;

        const withNull = [c0, c1, c2];
        if (nullIdx >= 0) withNull[nullIdx] = null;
        const safeRes = g.calcularPuntosEnvidoFlor(withNull);
        if (!Number.isFinite(safeRes.puntos) || safeRes.puntos < 0) return false;
        const allNull = g.calcularPuntosEnvidoFlor([null]);
        if (!Number.isFinite(allNull.puntos) || allNull.puntos !== 0) return false;
        return true;
    }, 600);

// P3: Falta Envido, Real Envido Chains & AI Envido Monotonicity
property('P3-ENVIDO-CHAINS', 'Falta Envido >= 1, Envido/Real/Falta chain payouts & AI Envido monotonicity',
    (rng) => ({
        j: gen.int(0, 50)(rng),
        o: gen.int(0, 50)(rng),
        lim: gen.oneOf([30, 40])(rng),
        p1: gen.int(0, 37)(rng),
        p2: gen.int(0, 37)(rng),
        dif: gen.int(-20, 25)(rng),
        tipo: gen.oneOf(['envido', 'real_envido', 'falta_envido'])(rng)
    }),
    ({ j, o, lim, p1, p2, dif, tipo }) => {
        const g = new GameStateManager(2);
        g.config.limitePuntos = lim;
        g.puntosPartido = { jugador: j, oponente: o };
        const falta = g.calcPuntosFalta();
        const expectedFalta = Math.max(1, lim - Math.max(j, o));
        if (falta !== expectedFalta || falta < 1) return false;

        const chains = [
            [['envido'], 2, 1],
            [['real_envido'], 3, 1],
            [['falta_envido'], falta, 1],
            [['envido', 'real_envido'], 5, 2],
            [['envido', 'falta_envido'], falta, 2],
            [['real_envido', 'falta_envido'], falta, 3],
            [['envido', 'real_envido', 'falta_envido'], falta, 5]
        ];
        for (const [ch, acc, rej] of chains) {
            if (GameStateManager.calcularPuntosEnvidoCadena(ch, true, falta) !== acc) return false;
            if (GameStateManager.calcularPuntosEnvidoCadena(ch, false, falta) !== rej) return false;
        }

        const rank = { no: 0, si: 1, real: 2 };
        const lo = Math.min(p1, p2), hi = Math.max(p1, p2);
        if (rank[g.decidirEnvido(tipo, lo, dif)] > rank[g.decidirEnvido(tipo, hi, dif)]) return false;
        return true;
    }, 500);

// P4: Parda Rules, bazaStarterSeat, Teammate Tie & Full Round Termination
property('P4-PARDA-TRICKS', 'Parda starter preservation, 2v2 teammate-tie order & round termination oracle',
    (rng) => ({
        numPlayers: gen.oneOf([2, 4])(rng),
        rounds: gen.int(1, 5)(rng)
    }),
    ({ numPlayers, rounds }) => {
        const g = new GameStateManager(numPlayers);
        for (let r = 0; r < rounds; r++) {
            g.iniciarRonda();
            const expectedMano = r % numPlayers;
            if (g.manoSeat !== expectedMano) return false;
            let bazas = 0;
            while (!g.rondaTerminada) {
                const starter = g.bazaStarterSeat;
                if (g.turnoSeat !== starter) return false;
                const played = [];
                for (let step = 0; step < numPlayers; step++) {
                    const seat = (starter + step) % numPlayers;
                    if (g.turnoSeat !== seat) return false;
                    const c = g.jugarCarta(seat, 0);
                    if (!c) return false;
                    played.push({ seat, team: g.players[seat].team, poder: c.poder });
                }
                const res = g.evaluarMesa();
                if (!res) return false;
                bazas++;
                let max0 = -1, firstSeat0 = -1, max1 = -1, firstSeat1 = -1;
                for (const p of played) {
                    if (p.team === 0 && p.poder > max0) { max0 = p.poder; firstSeat0 = p.seat; }
                    if (p.team === 1 && p.poder > max1) { max1 = p.poder; firstSeat1 = p.seat; }
                }
                if (max0 > max1) {
                    if (res.ganadorMesa !== 'jugador' || g.turnoSeat !== firstSeat0 || g.bazaStarterSeat !== firstSeat0) return false;
                } else if (max1 > max0) {
                    if (res.ganadorMesa !== 'oponente' || g.turnoSeat !== firstSeat1 || g.bazaStarterSeat !== firstSeat1) return false;
                } else {
                    if (res.ganadorMesa !== 'empate' || g.turnoSeat !== starter || g.bazaStarterSeat !== starter) return false;
                }
                for (let s = 0; s < numPlayers; s++) {
                    if (g.players[s].hand.length + bazas !== 3) return false;
                }
                if (bazas > 3) return false;
            }
            if (bazas < 2 || bazas > 3) return false;
            g.mesaSlots[0] = new Carta(1, 'Espada');
            g.mesaSlots[1] = new Carta(4, 'Copa');
            if (g.evaluarMesa() !== null) return false;
        }
        return true;
    }, 500);

// P5: 4P Team Mano, Dealer Rotation, Match Reset & 2v2 Team Envido/Flor Separation
property('P5-TEAM-4P', '4P manoDelPartido team mapping, dealer rotation, rematch reset & team Flor/Envido',
    (rng) => ({
        numPlayers: gen.oneOf([2, 4])(rng),
        deal: gen.distinctDeal(13)(rng),
        forceZero: gen.bool()(rng)
    }),
    ({ numPlayers, deal, forceZero }) => {
        const g = new GameStateManager(numPlayers);
        const seenDealers = new Set();
        for (let r = 0; r < numPlayers; r++) {
            g.iniciarRonda();
            if (g.manoSeat !== r) return false;
            const expectedTeam = g.players[r].team === 0 ? 'jugador' : 'oponente';
            if (g.manoDelPartido !== expectedTeam) return false;
            seenDealers.add((g.manoSeat + numPlayers - 1) % numPlayers);
        }
        if (seenDealers.size !== numPlayers) return false;

        g.partidoIniciado = false;
        g.iniciarRonda();
        if (g.manoSeat !== 0) return false;

        g.muestra = forceZero ? new Carta(7, 'Oro') : deal[0];
        g.definirPiezas();
        for (let s = 0; s < numPlayers; s++) {
            const h = forceZero
                ? [new Carta(10, 'Espada'), new Carta(11, 'Basto'), new Carta(12, 'Copa')]
                : deal.slice(1 + s * 3, 4 + s * 3);
            g.players[s].hand = h;
            g.players[s].initialHand = [...h];
            g.actualizarMatrizDePoder(...h);
        }
        for (const team of [0, 1]) {
            const res = g.calcularMejorEnvidoEquipo(team);
            if (!res.jugador || res.mejorSeat === null || res.jugador.team !== team) return false;
            const chosenCalc = g.calcularPuntosEnvidoFlor(res.jugador.initialHand);
            if (res.tieneFlor && !chosenCalc.tieneFlor) return false;
            if (res.puntos !== chosenCalc.puntos) return false;
        }
        return true;
    }, 400);

// P6: Multiplayer Anti-Cheat Sanitization & Guest Perspective Involution
property('P6-NET-ANTICHEAT-INVERSION', 'Host anti-cheat hides all Host/deck cards & Guest inversion is consistent involution',
    (rng) => ({
        plays: gen.int(0, 2)(rng),
        jPts: gen.int(0, 29)(rng),
        oPts: gen.int(0, 29)(rng),
        trucoEstado: gen.oneOf(['nada', 'truco', 'retruco', 'vale4'])(rng),
        turnoCantar: gen.oneOf(['ambos', 'jugador', 'oponente'])(rng),
        hostName: gen.oneOf(['Andrés', 'Mateo', 'Host1'])(rng),
        guestName: gen.oneOf(['Sofía', 'Lucas', 'Invitado'])(rng)
    }),
    ({ plays, jPts, oPts, trucoEstado, turnoCantar, hostName, guestName }) => {
        const g = new GameStateManager(2);
        g.config.nombreJugador = hostName;
        g.config.nombreOponente = guestName;
        g.iniciarRonda();
        g.puntosPartido = { jugador: jPts, oponente: oPts };
        g.apuestaTruco = { valor: 2, estado: trucoEstado, turnoCantar };
        for (let i = 0; i < plays; i++) {
            if (!g.rondaTerminada && g.mesaSlots[g.turnoSeat] === null) g.jugarCarta(g.turnoSeat, 0);
        }

        const wire = g.exportarParaInvitado({ timerStartTime: 12345, lastSeq: 9 });
        const wireStr = JSON.stringify(wire);
        if (wire.lastSeq !== 9) return false;

        for (const arr of [wire.manoJugador, wire.manoInicialJugador, wire.players[0].hand, wire.players[0].initialHand, wire.mazo]) {
            if (!Array.isArray(arr)) return false;
            for (const c of arr) {
                if (!c || c.oculto !== true || 'valor' in c || 'palo' in c) return false;
            }
        }
        if (wire.mazo.length !== g.mazo.length) return false;

        const guest = GameStateManager.aislarManoParaInvitado(JSON.parse(wireStr));
        if ((guest.turno === 'jugador') !== (guest.turnoSeat === 0)) return false;
        if ((guest.manoDelPartido === 'jugador') !== (guest.manoSeat === 0)) return false;
        if (guest.puntosPartido.jugador !== oPts || guest.puntosPartido.oponente !== jPts) return false;
        if (guest.config.nombreJugador !== guestName || guest.config.nombreOponente !== hostName) return false;
        if (guest.players[0].hand.length !== g.manoOponente.length) return false;
        if (guest.players[1].hand.length !== g.manoJugador.length) return false;
        if (guest.players[1].hand.some(c => !c.oculto)) return false;
        if (guest.bazaStarterSeat !== (g.bazaStarterSeat === 0 ? 1 : 0)) return false;

        const back = GameStateManager.aislarManoParaInvitado(guest);
        if (back.turnoSeat !== wire.turnoSeat || back.turno !== wire.turno) return false;
        if (back.manoSeat !== wire.manoSeat || back.manoDelPartido !== wire.manoDelPartido) return false;
        if (back.bazaStarterSeat !== wire.bazaStarterSeat) return false;
        if (back.puntosPartido.jugador !== jPts || back.puntosPartido.oponente !== oPts) return false;
        if (back.apuestaTruco.turnoCantar !== turnoCantar) return false;
        if (back.config.nombreJugador !== hostName || back.config.nombreOponente !== guestName) return false;

        const newMano = g.manoSeat === 0 ? 1 : 0;
        const newMu = g.mazo[0];
        g.manoSeat = newMano;
        g.muestra = newMu;
        const wire2 = JSON.parse(g.serializarParaInvitado());
        if (wire2.manoSeat !== newMano) return false;
        if (wire2.manoDelPartido !== ((newMano & 1) === 0 ? 'jugador' : 'oponente')) return false;
        if (wire2.muestra.valor !== newMu.valor || wire2.muestra.palo !== newMu.palo) return false;
        return true;
    }, 400);

// P7: Room Code Validation, Sequence Monotonicity & NaN Safety
property('P7-ROOM-SEQ', 'Room code rejects Firebase-illegal chars & sequence guard is NaN-safe and monotonic',
    (rng) => ({
        rawCode: gen.string('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.#$[]/ -_!a', 0, 16)(rng),
        seq: gen.oneOf([undefined, null, NaN, -5, 0, 1, 2, 5, 10, '3'])(rng),
        expected: gen.oneOf([undefined, null, NaN, 0, 1, 2, 5])(rng)
    }),
    ({ rawCode, seq, expected }) => {
        const clean = rawCode.trim().toUpperCase();
        const valid = GameStateManager.validarCodigoSala(rawCode);
        const oracleValid = /^[A-Z0-9]{1,12}$/.test(clean);
        if (valid !== oracleValid) return false;
        if (valid && /[.#$\[\]\/]/.test(clean)) return false;

        const res = GameStateManager.filtrarSecuencia(seq, expected);
        if (!Number.isFinite(res.nextExpected) || res.nextExpected < 0) return false;
        const s = (typeof seq === 'number' && Number.isFinite(seq)) ? seq : 0;
        const e = (typeof expected === 'number' && Number.isFinite(expected) && expected > 0) ? expected : 0;
        if (s > 0 && s <= e && res.accept !== false) return false;
        if (s > e && (res.accept !== true || res.nextExpected !== s)) return false;
        return true;
    }, 500);

// P8: XSS Sanitization Idempotence (incl. unspaced quotes & numeric entity obfuscation)
const { sb: uiSandbox } = loadUIManager(false);
property('P8-XSS-MODALS', 'escapeHTML/sanitizeHTML defeat all XSS vectors (incl. unspaced quotes & entity URLs) idempotently',
    gen.xssString(),
    (payload) => {
        const esc = uiSandbox.window.escapeHTML(payload);
        if (/[<>"']/.test(esc)) return false;

        const san1 = uiSandbox.window.sanitizeHTML(payload);
        const san2 = uiSandbox.window.sanitizeHTML(san1);
        if (san1 !== san2) return false;
        if (/<(script|iframe|object|embed|svg|details|meta)\b/i.test(san1)) return false;
        if (/[\s\/"']on[a-z]+\s*=/i.test(san1)) return false;
        if (/(?:javascript|vbscript)\s*:/i.test(san1)) return false;
        if (/&#x?0*(?:106|6a);?avascript/i.test(san1)) return false;
        return true;
    }, 500);

// P8b: Modal preemption always resolves old modal with ITS OWN safe default
(async () => {
    try {
        const { sb } = loadUIManager(false);
        sb.window.UI.modal = { style: {}, classList: { remove() {}, add() {} }, offsetWidth: 0 };
        sb.window.UI.overlay = { style: {} };
        sb.window.UI.title = { style: {}, innerText: '' };
        sb.window.UI.message = { style: {}, innerHTML: '' };
        sb.window.UI.buttonsContainer = { style: {}, innerHTML: '', appendChild() {} };
        for (let i = 0; i < 50; i++) {
            totalChecks++;
            const pConfirm = sb.window.UI.confirm('¿Te achicás al mazo?', () => {});
            const pOpts = sb.window.UI.options('Toque', [
                { label: 'Envido', value: 'envido' },
                { label: 'Cancelar', value: 'cancel', neutral: true }
            ]);
            const pAlert = sb.window.UI.alert('Fin');
            const [r1, r2] = await Promise.all([pConfirm, pOpts]);
            sb.window.UI._cleanupPending();
            const r3 = await pAlert;
            assert.strictEqual(r1, false, `Preempted confirm resolved to ${JSON.stringify(r1)}`);
            assert.strictEqual(r2, 'cancel', `Preempted options resolved to ${JSON.stringify(r2)}`);
            assert.strictEqual(r3, undefined);
        }
        passed++;
        console.log('  ✅ [P8b-MODAL-PREEMPT] Preempted modal resolves with its own safe default & handles fn title (50 trials)');
    } catch (err) {
        failed++;
        console.error('  ❌ [P8b-MODAL-PREEMPT]', err.message);
    }

    // P9: AI Optimal Card Selection, Truco Escalation / Vale 4 Non-Fold, Team-Aware 2v2 Bot & Mazo Penalty
    property('P9-AI-TRUCO-MAZO', 'obtenerMejorRespuesta optimality, Vale 4 never folds monster hand, Truco fold payout & Mazo rule',
        (rng) => ({
            deal: gen.distinctDeal(4)(rng),
            poderRival: gen.int(0, 105)(rng),
            poder1: gen.int(0, 250)(rng),
            poder2: gen.int(0, 250)(rng),
            mentiroso: gen.bool()(rng),
            rapidez: gen.oneOf([0, 10])(rng),
            sigNivel: gen.oneOf(['truco', 'retruco', 'vale4'])(rng),
            handLen: gen.int(1, 3)(rng),
            envCantado: gen.bool()(rng),
            apuestaVal: gen.int(1, 4)(rng)
        }),
        ({ deal, poderRival, poder1, poder2, mentiroso, rapidez, sigNivel, handLen, envCantado, apuestaVal }) => {
            const g = new GameStateManager(2);
            g.muestra = deal[0]; g.definirPiezas();
            const hand = deal.slice(1);
            g.actualizarMatrizDePoder(...hand);

            const pick = g.obtenerMejorRespuesta(hand, poderRival);
            if (!hand.includes(pick)) return false;
            const winners = hand.filter(c => c.poder > poderRival);
            if (winners.length > 0) {
                const minWin = Math.min(...winners.map(c => c.poder));
                if (pick.poder !== minWin) return false;
            } else {
                const minAll = Math.min(...hand.map(c => c.poder));
                if (pick.poder !== minAll) return false;
            }

            const rank = { no: 0, si: 1, voto: 2 };
            const lo = Math.min(poder1, poder2), hi = Math.max(poder1, poder2);
            const dLo = g.decidirTruco(lo, mentiroso, rapidez);
            const dHi = g.decidirTruco(hi, mentiroso, rapidez);
            if (rank[dLo] > rank[dHi]) return false;

            const actionHi = GameStateManager.resolverRespuestaTruco(dHi, sigNivel);
            const actionLo = GameStateManager.resolverRespuestaTruco(dLo, sigNivel);
            if (sigNivel === 'vale4' && actionHi === 'voto') return false;
            if (actionLo !== 'no' && actionHi === 'no') return false;

            const castigo = GameStateManager.calcularCastigoMazo(handLen, envCantado, apuestaVal);
            const expectedCastigo = Math.max(apuestaVal, (!envCantado && handLen === 3) ? 2 : 1);
            if (castigo !== expectedCastigo) return false;
            return true;
        }, 600);

    // P10: Snapshot Fidelity, Immutability, Move Index/Seat Validation & Card Conservation
    property('P10-SNAPSHOT-GUARDS', 'Snapshot round-trip preserves mazo/deep state, jugarCarta rejects invalid moves & repartir guard',
        (rng) => ({
            numPlayers: gen.oneOf([2, 4])(rng),
            badIdx: gen.oneOf([-1, -99, NaN, 3, 99, 1.5, null, undefined, '0'])(rng),
            badSeat: gen.oneOf([-1, 5, 'hacker', null, undefined, NaN])(rng),
            pInit: gen.bool()(rng),
            pFin: gen.bool()(rng),
            rTerm: gen.bool()(rng)
        }),
        ({ numPlayers, badIdx, badSeat, pInit, pFin, rTerm }) => {
            const g = new GameStateManager(numPlayers);
            g.iniciarRonda();
            if (g.jugarCarta(0, badIdx) !== false) return false;
            if (g.jugarCarta(badSeat, 0) !== false) return false;
            if (g.jugarCarta(1, 0) !== false) return false;

            for (let s = 0; s < numPlayers; s++) {
                if (!g.jugarCarta(s, 0)) return false;
            }
            if (g.jugarCarta(0, 0) !== false) return false;

            const inHands = g.players.reduce((acc, p) => acc + p.hand.length, 0);
            const inMesa = g.mesaSlots.filter(Boolean).length;
            if (inHands + inMesa + g.mazo.length + 1 !== 40) return false;

            g.memoriaRival.cartasJugadasRival.push('1E');
            const snap = g.exportarEstado();
            g.memoriaRival.cartasJugadasRival.push('7E');
            const g2 = new GameStateManager(numPlayers);
            g2.importarEstado(snap);
            if (g2.mazo.length !== g.mazo.length) return false;
            if (g2.bazaStarterSeat !== g.bazaStarterSeat) return false;
            if (g2.memoriaRival.cartasJugadasRival.length !== 1) return false;
            if (g2.muestra.puntosEnvido !== g.muestra.puntosEnvido) return false;

            g2.partidoIniciado = pInit; g2.partidoFinalizado = pFin; g2.rondaTerminada = rTerm;
            const show = GameStateManager.debeMostrarRepartir(g2);
            if (show !== (pInit && !pFin && rTerm)) return false;
            return true;
        }, 400);

    // P11: SoundManager Resilience & Audio Key Integrity
    property('P11-SOUND', 'SoundManager handles all voice keys (incl. no_quiero), mute persistence & never invokes TTS on chat-message',
        gen.oneOf([
            'truco', 'retruco', 'vale_4', 'envido', 'real_envido', 'falta_envido',
            'flor', 'contra_flor', 'contra_flor_al_resto', 'con_flor_me_achico',
            'quiero', 'no_quiero', 'son_buenas', 'mazo',
            'card-play', 'card-deal', 'win-baza', 'loss', 'chat-message', 'unknown_key'
        ]),
        (key) => {
            const sm = new SoundManager();
            let ttsCalled = false;
            sm.reproduceVoz = () => { ttsCalled = true; };
            sm.setMuted(false);
            sm.play(key);
            if (key === 'chat-message' && ttsCalled) return false;
            if (key === 'no_quiero' && sm.soundUrls && !String(sm.soundUrls[key]).includes('no_quiero.mp3')) return false;
            sm.setMuted(true);
            sm.play(key);
            return sm.muted === true;
        }, 200);

    // P12: Team-Aware 2v2 Bot Selection
    property('P12-BOT-2V2', '2v2 Bot card selection respects own team lead & urgency symmetrically across seats 1, 2, 3',
        (rng) => ({
            deal: gen.distinctDeal(13)(rng),
            seat: gen.oneOf([1, 2, 3])(rng),
            baza1Winner: gen.oneOf(['jugador', 'oponente', 'empate'])(rng)
        }),
        ({ deal, seat, baza1Winner }) => {
            const g = new GameStateManager(4);
            g.muestra = deal[0]; g.definirPiezas();
            for (let s = 0; s < 4; s++) {
                g.players[s].hand = deal.slice(1 + s * 3, 4 + s * 3);
                g.actualizarMatrizDePoder(...g.players[s].hand);
            }
            g.registroBazas = [baza1Winner];
            g.manosGanadas = {
                jugador: baza1Winner === 'jugador' ? 1 : 0,
                oponente: baza1Winner === 'oponente' ? 1 : 0,
                empates: baza1Winner === 'empate' ? 1 : 0
            };
            g.mesaSlots = [null, null, null, null];
            const card = g.elegirCartaBot(seat);
            const hand = g.players[seat].hand;
            if (!hand.includes(card)) return false;
            const myTeam = g.players[seat].team;
            const lostBaza1 = (myTeam === 0 && baza1Winner === 'oponente') || (myTeam === 1 && baza1Winner === 'jugador');
            const maxP = Math.max(...hand.map(c => c.poder));
            const minP = Math.min(...hand.map(c => c.poder));
            if ((baza1Winner === 'empate' || lostBaza1) && card.poder !== maxP) return false;
            if (!(baza1Winner === 'empate' || lostBaza1) && card.poder !== minP) return false;
            return true;
        }, 400);

    // -----------------------------------------------------------------------
    // NEW PROPERTIES FOR ALL NEWLY DISCOVERED BUGS & VIOLATED INVARIANTS
    // -----------------------------------------------------------------------

    // P13: Unconditional Round Reset (even 0-card exits) + LUT Non-Aliasing + 2v2 Teammate Mata Synergy
    property('P13-ROUND-RESET-LUT-SYNERGY', 'iniciarRonda resets 0-card exits, POOL_BY_CFG never aliases across games & 2v2 never beats winning partner',
        (rng) => ({
            numPlayers: gen.oneOf([2, 4])(rng),
            exitMode: gen.oneOf(['fold_0_cards', 'envido_0_cards', 'mazo_0_cards', 'trick_played'])(rng),
            deal: gen.distinctDeal(13)(rng),
            botSeat: gen.oneOf([1, 2, 3])(rng),
            lastToPlay: gen.bool()(rng)
        }),
        ({ numPlayers, exitMode, deal, botSeat, lastToPlay }) => {
            const g1 = new GameStateManager(numPlayers);
            const g2 = new GameStateManager(numPlayers);
            g1.iniciarRonda();
            g2.iniciarRonda();

            // Capture g2 card attributes and verify mutating g1 under alien muestra does NOT leak into g2
            const snapG2 = g2.players.map(p => p.hand.map(c => ({ v: c.valor, p: c.palo, pow: c.poder, pz: c.esPieza, env: c.puntosEnvido })));
            g1.muestra = deal[0];
            g1.definirPiezas();
            g1.actualizarMatrizDePoder(...g1.players[0].hand, ...g1.players[1].hand);
            for (let s = 0; s < numPlayers; s++) {
                for (let i = 0; i < 3; i++) {
                    const c = g2.players[s].hand[i];
                    const ref = snapG2[s][i];
                    if (c.poder !== ref.pow || c.esPieza !== ref.pz || c.puntosEnvido !== ref.env) return false;
                }
            }

            if (exitMode === 'fold_0_cards') {
                g1.apuestaTruco = { valor: 3, estado: 'retruco', turnoCantar: 'oponente' };
                g1.rondaTerminada = true;
            } else if (exitMode === 'envido_0_cards') {
                g1.envidoCantado = true;
                g1.fase = 'truco';
                g1.rondaTerminada = true;
            } else if (exitMode === 'mazo_0_cards') {
                g1.rondaTerminada = true;
            } else {
                g1.jugarCarta(g1.turnoSeat, 0);
                g1.rondaTerminada = true;
            }

            g1.iniciarRonda();
            if (g1.rondaTerminada !== false || g1.envidoCantado !== false || g1.fase !== 'cantos') return false;
            if (g1.apuestaTruco.valor !== 1 || g1.apuestaTruco.estado !== 'nada' || g1.apuestaTruco.turnoCantar !== 'ambos') return false;
            if (g1.mesaSlots.some(x => x !== null) || g1.registroBazas.length !== 0) return false;

            // 2v2 Teammate synergy: when partner holds highest card as Mata (>=17) OR all opponents already played, bot discards lowest!
            const g4 = new GameStateManager(4);
            g4.muestra = new Carta(6, 'Copa');
            g4.definirPiezas();
            const mateSeat = (botSeat + 2) & 3;
            const oppA = (botSeat + 1) & 3;
            const oppB = (botSeat + 3) & 3;
            g4.players[botSeat].hand = [new Carta(1, 'Espada'), new Carta(4, 'Basto'), new Carta(5, 'Copa')];
            g4.actualizarMatrizDePoder(...g4.players[botSeat].hand);
            if (lastToPlay) {
                g4.mesaSlots[mateSeat] = new Carta(3, 'Oro'); // 16
                g4.mesaSlots[oppA] = new Carta(4, 'Copa');    // 7
                g4.mesaSlots[oppB] = new Carta(5, 'Oro');     // 8
            } else {
                g4.mesaSlots[mateSeat] = new Carta(7, 'Oro'); // Mata = 17!
                g4.mesaSlots[oppA] = new Carta(4, 'Copa');    // 7
            }
            g4.actualizarMatrizDePoder(...g4.mesaSlots.filter(Boolean));
            const chosen = g4.elegirCartaBot(botSeat);
            if (!chosen || chosen.poder !== 7) return false; // Must discard 4 de Basto (power 7), NOT waste 1 de Espada!
            return true;
        }, 500);

    // P14: Wire Serializer Cache Completeness, Bounds Safety & Hidden Card Envido Guard
    property('P14-WIRE-CACHE-COMPLETENESS', 'serializarParaInvitado tracks full initialHand/bounds/extra & hidden cards never forge Flor',
        (rng) => ({
            deal: gen.distinctDeal(7)(rng),
            ptsJ: gen.oneOf([-2, 0, 15, 40, 72])(rng),
            ptsO: gen.oneOf([0, 29, 65])(rng),
            lastSeq: gen.int(1, 50)(rng),
            hidCount: gen.int(1, 3)(rng)
        }),
        ({ deal, ptsJ, ptsO, lastSeq, hidCount }) => {
            const g = new GameStateManager(2);
            g.iniciarRonda();
            g.serializarParaInvitado(); // Warm prefix cache!

            // Mutate initialHand[1..2] WITHOUT bumping idRonda + set out-of-range scores + update cards under alien muestra
            const guestNewIni = deal.slice(0, 3);
            g.muestra = deal[6];
            g.definirPiezas();
            g.actualizarMatrizDePoder(...guestNewIni);
            g.players[1].initialHand = guestNewIni;
            g.players[1].hand = [guestNewIni[0], guestNewIni[1]];
            g.puntosPartido = { jugador: ptsJ, oponente: ptsO };

            const parsed = JSON.parse(g.serializarParaInvitado({ timerStartTime: 5555, lastSeq }));
            if (parsed.lastSeq !== lastSeq || parsed.timerStartTime !== 5555) return false;
            if (parsed.puntosPartido.jugador !== ptsJ || parsed.puntosPartido.oponente !== ptsO) return false;
            for (let i = 0; i < 3; i++) {
                if (parsed.manoInicialOponente[i].valor !== guestNewIni[i].valor ||
                    parsed.manoInicialOponente[i].palo !== guestNewIni[i].palo ||
                    parsed.manoInicialOponente[i].esPieza !== guestNewIni[i].esPieza) return false;
            }

            // Hidden cards ('Reverso') never produce tieneFlor or non-zero points
            const hidHand = [];
            for (let i = 0; i < hidCount; i++) {
                const c = new Carta(0, 'Reverso');
                c.oculto = true;
                hidHand.push(c);
            }
            const evalHid = g.calcularPuntosEnvidoFlor(hidHand);
            if (evalHid.tieneFlor !== false || evalHid.puntos !== 0) return false;
            return true;
        }, 400);

    // P15: Modal Escape & autoAlert Token Liveness + Non-Darkening In-Round Overlay
    (async () => {
        try {
            const rng = mulberry32(20261210);
            const { sb, timers } = loadUIManager(true);
            sb.game = new GameStateManager(2);
            sb.game.partidoIniciado = true;
            sb.game.partidoFinalizado = false;

            for (let i = 0; i < 120; i++) {
                totalChecks++;
                const kind = i % 4;
                let p;
                if (kind === 0) p = sb.window.UI.confirm('¿Truco?', 'Truco');
                else if (kind === 1) p = sb.window.UI.options('Envido', [{ label: 'Quiero', value: '1', primary: true }, { label: 'No quiero', value: '2', neutral: true }], 'Envido');
                else if (kind === 2) p = sb.window.UI.autoAlert('Rival aceptó', 2800);
                else p = sb.window.UI.alert('Esperando...', 'Atención');

                // Non-darkening invariant for in-match gameplay modals!
                assert.strictEqual(sb.window.UI.overlay.style.background, 'transparent', 'In-match modal must NOT darken screen');
                assert.strictEqual(sb.window.UI.overlay.style.backdropFilter, 'none', 'In-match modal must NOT blur screen');

                const act = Math.floor(rng() * 3);
                if (act === 0) {
                    // Simulate pressing Escape! Must immediately resolve Promise (NEVER deadlock!)
                    sb.window.UI._hide();
                    const res = await p;
                    if (kind === 0) assert.strictEqual(res, false);
                    else if (kind === 1) assert.strictEqual(res, '2');
                    else assert.strictEqual(res, undefined);
                    assert.strictEqual(sb.window.UI.modal.style.display, 'none');
                } else if (act === 1 && kind === 2) {
                    // AutoAlert closes within 2800ms AND if a second modal opens before 2800ms, old timer does NOT close the new one!
                    timers.advanceBy(1000);
                    const p2 = sb.window.UI.confirm('Nuevo modal', 'Truco');
                    const rOld = await p;
                    assert.strictEqual(rOld, undefined);
                    timers.advanceBy(2000); // Past original 2800ms
                    assert.strictEqual(sb.window.UI.modal.style.display, 'block', 'Stale autoAlert timer closed newer modal!');
                    sb.window.UI._hide();
                    assert.strictEqual(await p2, false);
                } else {
                    timers.advanceBy(26000);
                    await p;
                    assert.strictEqual(sb.window.UI.modal.style.display, 'none');
                }
            }
            passed++;
            console.log('  ✅ [P15-MODAL-ESCAPE-AUTOALERT] Escape resolves Promises immediately, autoAlert token-safe & non-darkening (120 trials)');
        } catch (err) {
            failed++;
            console.error('  ❌ [P15-MODAL-ESCAPE-AUTOALERT]', err.message);
        }

        // P16: Sync Overlay Termination, CSS Non-Darkening, Clock-Skew Immunity & Write-Failure Resilience
        (async () => {
            try {
                const rng = mulberry32(20261211);
                const cssSrc = fs.readFileSync(path.join(__dirname, '../css/style.css'), 'utf8');
                const syncLockedRule = (cssSrc.match(/\.sync-locked[\s\S]*?\}/) || [''])[0];
                assert(!/opacity\s*:|grayscale|blur\s*\(/i.test(syncLockedRule), '.sync-locked CSS must NEVER darken or blur the board');

                const { sb, timers, els } = loadAppAndNetworkSandbox();
                // Mock Firebase db inside VM
                const pushedActions = [];
                let failNextWrite = false;
                sb.__pushed = pushedActions;
                vm.runInContext(`
                    miRol = 'creador';
                    window.miRol = 'creador';
                    codigoSalaActual = 'TEST99';
                    window.codigoSalaActual = 'TEST99';
                    window.modoJuego = 'multiplayer';
                    db = {
                        ref: (p) => ({
                            update: () => window.__failWrite ? Promise.reject(new Error('net')) : Promise.resolve(),
                            push: () => ({
                                set: (val) => {
                                    window.__pushed.push({ path: p, val });
                                    return window.__failWrite ? Promise.reject(new Error('net')) : Promise.resolve();
                                }
                            }),
                            on: () => {},
                            off: () => {},
                            once: () => Promise.resolve({ exists: () => false }),
                            child: () => db.ref(p),
                            onDisconnect: () => ({ remove() {}, set() {}, cancel() {} })
                        })
                    };
                `, sb);

                for (let i = 0; i < 200; i++) {
                    totalChecks++;
                    failNextWrite = rng() < 0.3;
                    sb.__failWrite = failNextWrite;
                    sb.window.game.configurarJugadores(2);
                    sb.window.game.iniciarRonda();
                    const curRound = sb.window.game.idRonda;

                    const op = i % 4;
                    if (op === 0) {
                        // Host plays card (or fails write) -> overlay & sync-locked MUST both clear!
                        await sb.window.sincronizarEstadoMotor();
                    } else if (op === 1) {
                        // Host sends human canto -> overlay hides on ACK, sync lock clears via timeout or incoming reply
                        await sb.window.enviarAccionFirebase('canto', { tipo: 'truco', sigValor: 2, sigNivel: 'truco', canto: 'Truco' }).catch(() => {});
                        assert.strictEqual(els.get('overlay-sync').style.display, 'none', 'overlay-sync stuck after canto push ACK/err');
                        timers.advanceBy(5000);
                    } else if (op === 2) {
                        // Guest-style asignarEstadoDesdeRed while isAnimatingDeal === true MUST still remove .sync-locked!
                        sb.window.isAwaitingStateSync = true;
                        sb.window.updateSyncUIState();
                        assert.strictEqual(els.get('game-table').classList.contains('sync-locked'), true);
                        sb.window.isAnimatingDeal = true;
                        sb.window.desbloquearSyncLocal(false);
                        assert.strictEqual(sb.window.isAwaitingStateSync, false);
                        assert.strictEqual(els.get('game-table').classList.contains('sync-locked'), false, '.sync-locked stayed stuck during isAnimatingDeal');
                        assert.strictEqual(els.get('overlay-sync').style.display, 'none');
                        sb.window.isAnimatingDeal = false;
                    } else {
                        // StartSyncTimeout firing during isAnimatingDeal MUST clear .sync-locked and overlay!
                        sb.window.isAwaitingStateSync = true;
                        sb.window.updateSyncUIState();
                        sb.window.toggleSyncOverlay(true);
                        sb.window.startSyncTimeout(2000);
                        sb.window.isAnimatingDeal = true;
                        timers.advanceBy(2100);
                        assert.strictEqual(sb.window.isAwaitingStateSync, false);
                        assert.strictEqual(els.get('overlay-sync').style.display, 'none');
                        assert.strictEqual(els.get('game-table').classList.contains('sync-locked'), false, 'startSyncTimeout left .sync-locked stuck');
                        sb.window.isAnimatingDeal = false;
                    }

                    // Stale round action from curRound - 1 must be ignored by procesarAccionRed
                    sb.window.expectedRivalSeq = 0;
                    const beforeLen = sb.window.game.manoOponente.length;
                    await vm.runInContext(`procesarAccionRed({ val: () => ({ tipo: 'jugar_carta', sender: 'invitado', seq: 1, data: { index: 0, roundId: ${curRound - 1} } }) })`, sb);
                    assert.strictEqual(sb.window.game.manoOponente.length, beforeLen, 'Stale round action leaked into next round!');

                    assert.strictEqual(els.get('overlay-sync').style.display, 'none');
                    assert.strictEqual(els.get('game-table').classList.contains('sync-locked'), false);
                }
                passed++;
                console.log('  ✅ [P16-SYNC-OVERLAY-LIVENESS] Sync overlay & lock always terminate (incl. errors/animations), non-darkening CSS & stale-round filter (200 trials)');
            } catch (err) {
                failed++;
                console.error('  ❌ [P16-SYNC-OVERLAY-LIVENESS]', err.message);
            }

            // P17: Heartbeat Silent-Disconnect Liveness, Rematch Preemption & Abandonment Cleanup
            property('P17-HEARTBEAT-REMATCH-ABANDON', 'Heartbeat detects silent drop at 8s/45s & abandon clears session before reload',
                (rng) => ({
                    lastSeen: gen.int(100000, 500000)(rng),
                    elapsed: gen.int(0, 90000)(rng)
                }),
                ({ lastSeen, elapsed }) => {
                    const { sb } = loadAppAndNetworkSandbox();
                    const res = sb.window.FirebaseManager._evaluateRivalPresence(lastSeen, lastSeen + elapsed);
                    if (res.diff !== elapsed) return false;
                    if (res.reconnecting !== (elapsed > 8000)) return false;
                    if (res.triggerAbandon !== (elapsed > 45000)) return false;

                    // Test salirAlMenu clears session and sync lock cleanly
                    sb.localStorage.setItem('truco_room_code', 'ABC123');
                    sb.localStorage.setItem('truco_role', 'invitado');
                    sb.window.isAwaitingStateSync = true;
                    sb.window.salirAlMenu();
                    if (sb.localStorage.getItem('truco_room_code') !== null) return false;
                    if (sb.localStorage.getItem('truco_role') !== null) return false;
                    if (sb.window.isAwaitingStateSync !== false) return false;
                    return true;
                }, 300);

            // P18: renderJuego Differential Cache Equivalence & Action Guards
            property('P18-RENDER-CACHE-EQUIVALENCE', 'Incremental renderJuego matches full resetRenderCache DOM & respects round/finish guards',
                (rng) => ({
                    deal: gen.distinctDeal(10)(rng),
                    rTerm: gen.bool()(rng),
                    pFin: gen.bool()(rng),
                    envCant: gen.bool()(rng),
                    trucoEst: gen.oneOf(['nada', 'truco', 'retruco', 'vale4'])(rng),
                    turnoC: gen.oneOf(['ambos', 'jugador', 'oponente'])(rng),
                    turnoS: gen.oneOf([0, 1])(rng)
                }),
                ({ deal, rTerm, pFin, envCant, trucoEst, turnoC, turnoS }) => {
                    const { sb, els } = loadAppAndNetworkSandbox();
                    sb.window.game.configurarJugadores(2);
                    sb.window.game.iniciarRonda();
                    sb.window.renderJuego();

                    // Mutate muestra WITHOUT replacing initialHand array references (tests cache invalidation!)
                    sb.window.game.muestra = deal[0];
                    sb.window.game.definirPiezas();
                    sb.window.game.actualizarMatrizDePoder(...sb.window.game.players[0].hand);
                    sb.window.game.rondaTerminada = rTerm;
                    sb.window.game.partidoFinalizado = pFin;
                    sb.window.game.envidoCantado = envCant;
                    sb.window.game.apuestaTruco = { valor: 2, estado: trucoEst, turnoCantar: turnoC };
                    sb.window.game.turnoSeat = turnoS;
                    sb.window.renderJuego();

                    const incSnap = {
                        envTxt: els.get('envido-pts').innerText,
                        florTxt: els.get('flor-pts').innerText,
                        florDisp: els.get('btn-flor').style.display,
                        envDisp: els.get('btn-envido').style.display,
                        trucoPtr: els.get('btn-truco').style.pointerEvents,
                        trucoTxt: els.get('btn-truco').innerText,
                        mazoPtr: els.get('btn-mazo').style.pointerEvents
                    };

                    sb.window.resetRenderCache();
                    sb.window.renderJuego();

                    const fullSnap = {
                        envTxt: els.get('envido-pts').innerText,
                        florTxt: els.get('flor-pts').innerText,
                        florDisp: els.get('btn-flor').style.display,
                        envDisp: els.get('btn-envido').style.display,
                        trucoPtr: els.get('btn-truco').style.pointerEvents,
                        trucoTxt: els.get('btn-truco').innerText,
                        mazoPtr: els.get('btn-mazo').style.pointerEvents
                    };

                    if (JSON.stringify(incSnap) !== JSON.stringify(fullSnap)) return false;
                    if ((rTerm || pFin) && (incSnap.florDisp !== 'none' || incSnap.envDisp !== 'none')) return false;
                    if ((rTerm || pFin) && (incSnap.trucoPtr !== 'none' || incSnap.mazoPtr !== 'none')) return false;
                    return true;
                }, 300);

            // P19: TableZoom bounds, viewport coverage, centering & reset invariants
            property('P19-TABLE-ZOOM-INVARIANT', 'TableZoom keeps zoom in [0.65, 2.4], centers <1x, covers viewport >1x & resets cleanly',
                (rng) => ({
                    vw: gen.int(320, 1920)(rng),
                    vh: gen.int(480, 1200)(rng),
                    steps: Array.from({ length: 6 }, () => ({
                        factor: 0.65 + rng() * 0.9,
                        cx: rng(),
                        cy: rng(),
                        dx: gen.int(-300, 300)(rng),
                        dy: gen.int(-300, 300)(rng)
                    }))
                }),
                ({ vw, vh, steps }) => {
                    const { sb, els } = loadAppAndNetworkSandbox();
                    sb.innerWidth = vw;
                    sb.innerHeight = vh;
                    const tz = sb.window.TableZoom;
                    for (const st of steps) {
                        const prev = tz.getState();
                        const next = tz.zoomAt(st.factor, st.cx * vw, st.cy * vh, false);
                        if (next.zoom < tz.MIN_ZOOM - 1e-9 || next.zoom > tz.MAX_ZOOM + 1e-9) return false;
                        if (Math.abs(next.zoom - 1) < 1e-6) {
                            if (next.panX !== 0 || next.panY !== 0) return false;
                        } else if (next.zoom < 1) {
                            const expX = (vw * (1 - next.zoom)) / 2;
                            const expY = (vh * (1 - next.zoom)) / 2;
                            if (Math.abs(next.panX - expX) > 1e-6 || Math.abs(next.panY - expY) > 1e-6) return false;
                        } else {
                            if (next.panX > 1e-6 || next.panX < vw * (1 - next.zoom) - 1e-6) return false;
                            if (next.panY > 1e-6 || next.panY < vh * (1 - next.zoom) - 1e-6) return false;
                        }
                        const panned = tz.panBy(st.dx, st.dy);
                        if (panned.zoom > 1) {
                            if (panned.panX > 1e-6 || panned.panX < vw * (1 - panned.zoom) - 1e-6) return false;
                            if (panned.panY > 1e-6 || panned.panY < vh * (1 - panned.zoom) - 1e-6) return false;
                        } else if (panned.zoom === 1 && (panned.panX !== 0 || panned.panY !== 0)) {
                            return false;
                        }
                        void prev;
                    }
                    const reset = tz.reset();
                    if (reset.zoom !== 1 || reset.panX !== 0 || reset.panY !== 0) return false;
                    if (els.get('btn-reset-zoom').style.display !== 'none') return false;
                    if (els.get('table-zoom-stage').style.transform !== '') return false;
                    return true;
                }, 400);

            // P20: ultimaBaza snapshot, Envido-Envido chains, conFlor wire sync & multi-difficulty AI monotonicity
            property('P20-LAST-TRICK-AND-RULES', 'ultimaBaza snapshot/reset, Envido-Envido chains, conFlor wire sync & 3-tier AI monotonicity',
                (rng) => ({
                    numPlayers: gen.oneOf([2, 4])(rng),
                    conFlor: gen.bool()(rng),
                    dif: gen.oneOf(['facil', 'media', 'dificil'])(rng),
                    ptsA: gen.int(0, 35)(rng),
                    ptsB: gen.int(0, 35)(rng),
                    powA: gen.int(7, 100)(rng),
                    powB: gen.int(7, 100)(rng),
                    tipo: gen.oneOf(['envido', 'real_envido', 'falta_envido'])(rng)
                }),
                ({ numPlayers, conFlor, dif, ptsA, ptsB, powA, powB, tipo }) => {
                    const g = new GameStateManager(numPlayers);
                    g.config.conFlor = conFlor;
                    g.config.dificultadIA = dif;
                    g.iniciarRonda();
                    if (g.ultimaBaza !== null) return false;

                    for (let k = 0; k < numPlayers; k++) {
                        if (!g.jugarCarta(g.turnoSeat, 0)) return false;
                    }
                    const res = g.evaluarMesa();
                    if (!res || !g.ultimaBaza || g.ultimaBaza.cartas.length !== numPlayers || g.ultimaBaza.numero !== 1) return false;

                    const snap = g.exportarEstado();
                    const g2 = new GameStateManager(numPlayers);
                    g2.importarEstado(snap);
                    if (!g2.ultimaBaza || g2.ultimaBaza.cartas.length !== numPlayers) return false;
                    if (g2.config.conFlor !== conFlor || g2.config.dificultadIA !== dif) return false;

                    g.iniciarRonda();
                    if (g.ultimaBaza !== null) return false;

                    if (GameStateManager.calcularPuntosEnvidoCadena(['envido', 'envido'], true, 15) !== 4) return false;
                    if (GameStateManager.calcularPuntosEnvidoCadena(['envido', 'envido'], false, 15) !== 2) return false;
                    if (GameStateManager.calcularPuntosEnvidoCadena(['envido', 'envido', 'real_envido'], true, 15) !== 7) return false;
                    if (GameStateManager.calcularPuntosEnvidoCadena(['envido', 'envido', 'real_envido'], false, 15) !== 4) return false;

                    if (numPlayers === 2) {
                        const wire = JSON.parse(g.serializarParaInvitado());
                        if (wire.config.conFlor !== conFlor) return false;
                        const guest = GameStateManager.aislarManoParaInvitado(wire);
                        if (guest.config.conFlor !== conFlor) return false;
                    }

                    const eRank = { no: 0, si: 1, real: 2, falta: 3 };
                    const loE = Math.min(ptsA, ptsB), hiE = Math.max(ptsA, ptsB);
                    if (eRank[g.decidirEnvido(tipo, hiE, 0, dif)] < eRank[g.decidirEnvido(tipo, loE, 0, dif)]) return false;

                    const tRank = { no: 0, si: 1, voto: 2 };
                    const loP = Math.min(powA, powB), hiP = Math.max(powA, powB);
                    if (tRank[g.decidirTruco(hiP, false, 0, dif)] < tRank[g.decidirTruco(loP, false, 0, dif)]) return false;
                    if (GameStateManager.resolverRespuestaTruco(g.decidirTruco(200, false, 0, dif), 'vale4') === 'voto') return false;
                    return true;
                }, 400);

            // P21: Dual Deck Disk Integrity, StatsManager Invariants & 100% Offline Audio
            property('P21-DECK-STATS-AUDIO', 'All deck/back URLs resolve on disk, StatsManager invariants hold & SoundManager is offline',
                (rng) => ({
                    card: gen.card()(rng),
                    deck: gen.oneOf(['tatu', 'clasica'])(rng),
                    back: gen.oneOf(['tatu', 'azul', 'rojo'])(rng),
                    vol: rng() * 1.6 - 0.3,
                    sfx: gen.oneOf(['card-play', 'card-deal', 'win-baza', 'loss', 'chat-message', 'achievement'])(rng),
                    events: Array.from({ length: 8 }, () => ({
                        mode: gen.oneOf(['1v1', '2v2', 'online'])(rng),
                        won: gen.bool()(rng),
                        env: gen.int(1, 40)(rng),
                        kind: gen.oneOf(['match', 'flor', 'envido_win', 'truco_win', 'vale4_win', 'alcahuete_trick'])(rng)
                    }))
                }),
                ({ card, deck, back, vol, sfx, events }) => {
                    const imgRel = Carta.getImageUrl(card, deck);
                    const backRel = Carta.getBackImageUrl(back);
                    if (!fs.existsSync(path.join(__dirname, '..', imgRel))) return false;
                    if (!fs.existsSync(path.join(__dirname, '..', backRel))) return false;

                    const st = new StatsManager();
                    st.reset();
                    for (const ev of events) {
                        if (ev.kind === 'match') st.recordMatch({ mode: ev.mode, won: ev.won });
                        else st.recordEvent(ev.kind, ev.env);
                    }
                    const s = st.getStats();
                    if (s.wins > s.played || s.losses !== (s.played - s.wins)) return false;
                    if (s.bestStreak < s.currentStreak) return false;
                    if (new Set(s.achievements).size !== s.achievements.length) return false;
                    if (s.achievements.length > ACHIEVEMENTS.length) return false;
                    const wr = st.getWinRate();
                    if (wr < 0 || wr > 100) return false;
                    const cleared = st.reset();
                    if (cleared.played !== 0 || cleared.wins !== 0 || cleared.achievements.length !== 0) return false;

                    const sm = new SoundManager();
                    let tts = false;
                    sm.reproduceVoz = () => { tts = true; };
                    sm.setVolume(vol);
                    if (sm.volume < 0 || sm.volume > 1) return false;
                    sm.setMuted(false);
                    sm.play(sfx);
                    if (tts) return false;
                    for (const url of Object.values(sm.soundUrls)) {
                        if (/^https?:\/\//.test(url)) return false;
                    }
                    return true;
                }, 300);

            // P22: Safe non-overlapping modal positioning above player hand & viewport drag clamping
            property('P22-MODAL-NO-CARD-OVERLAP-DRAG', 'UI.computeSafePosition keeps dialogs clear of player cards & clampDragPosition bounds within viewport',
                (rng) => ({
                    vw: gen.int(320, 1920)(rng),
                    vh: gen.int(568, 1200)(rng),
                    modalW: gen.int(220, 420)(rng),
                    modalH: gen.int(90, 260)(rng),
                    handRatio: 0.58 + rng() * 0.2,
                    rawLeft: gen.int(-5000, 5000)(rng),
                    rawTop: gen.int(-5000, 5000)(rng)
                }),
                ({ vw, vh, modalW, modalH, handRatio, rawLeft, rawTop }) => {
                    const { sb } = loadAppAndNetworkSandbox();
                    const UI = sb.window.UI;
                    const handTop = Math.round(vh * handRatio);
                    const safeTop = vw <= 768 ? 50 : 60;
                    const pos = UI.computeSafePosition({ vw, vh, modalW, modalH, handTop, safeTop, margin: 8, gap: 12 });
                    const effW = Math.min(modalW, vw - 16);
                    const effH = Math.min(modalH, pos.maxHeight);
                    if (pos.left < 8 || pos.top < 8) return false;
                    if (pos.left + effW > vw - 8) return false;
                    if (pos.top + effH > handTop - 12) return false;

                    const clamped = UI.clampDragPosition({ left: rawLeft, top: rawTop, vw, vh, modalW: effW, modalH: effH, margin: 8 });
                    if (clamped.left < 8 || clamped.top < 8) return false;
                    if (effW <= vw - 16 && clamped.left + effW > vw - 8) return false;
                    if (effH <= vh - 16 && clamped.top + effH > vh - 8) return false;
                    return true;
                }, 400);

            console.log('\n================================================================');
            console.log(`🏁 PROPERTY RESULTS: ${passed}/${passed + failed} properties passed (${totalChecks.toLocaleString()} generated checks).`);
            console.log('================================================================\n');
            if (failed > 0) process.exit(1);
        })();
    })();
})();
