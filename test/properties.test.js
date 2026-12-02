/**
 * Property-Based Test Suite — Truco Uruguayo
 * Every historical bug fixed in git history + every discovered invariant counterexample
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
            '<svg/onload=alert(1)>', '<iframe src="evil"></iframe>',
            '<object data="x"></object>', '<embed src="javascript:alert(1)">',
            '<a href="javascript:alert(1)">x</a>', '<a href="   JaVaScRiPt:alert(1)">x</a>',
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

// Load browser-scoped UIManager helpers in isolated sandbox
function loadUIManager() {
    const src = fs.readFileSync(path.join(__dirname, '../js/uimanager.js'), 'utf8');
    const sb = {
        window: {},
        document: {
            body: { classList: { add() {}, remove() {} } },
            getElementById: () => null,
            createElement: () => ({ style: {}, className: '', innerText: '', onclick: null })
        },
        setTimeout, clearTimeout
    };
    vm.runInNewContext(src, sb);
    return sb;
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

// P1: Deck, Piezas & Alcahuete (commits c979fce, 711f44f)
property('P1-ALCAHUETE', 'Carta envido default, Alcahuete substitution & strict hierarchy across all deals',
    gen.distinctDeal(13),
    (cards) => {
        const g = new GameStateManager(4);
        const muestra = cards[0];
        // Fresh Carta envido default before actualizarMatrizDePoder
        for (const c of cards) {
            const expectedRaw = c.valor >= 10 ? 0 : c.valor;
            if (c.puntosEnvido !== expectedRaw) return false;
        }
        g.muestra = muestra;
        g.definirPiezas();
        g.actualizarMatrizDePoder(...cards);
        // Muestra is NEVER a Pieza
        if (muestra.esPieza !== false) return false;
        // Piezas strictly > Matas strictly > Comunes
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

// P2: Envido & Flor Calculation, Permutation Invariance, Bounds, Null Safety & MemoriaRival (commits 62d3271, 69611eb, 711f44f)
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
        // Range invariant
        if (base.tieneFlor && (base.puntos < 20 || base.puntos > 47)) return false;
        if (!base.tieneFlor && (base.puntos < 0 || base.puntos > 37)) return false;

        // memoriaRival uses piezaProbable (never stale piezaDeducida)
        g.recordarPuntosRival(base.puntos, base.tieneFlor);
        if ('piezaDeducida' in g.memoriaRival) return false;

        // Null-element resilience (no TypeError, never -Infinity / NaN)
        const withNull = [c0, c1, c2];
        if (nullIdx >= 0) withNull[nullIdx] = null;
        const safeRes = g.calcularPuntosEnvidoFlor(withNull);
        if (!Number.isFinite(safeRes.puntos) || safeRes.puntos < 0) return false;
        const allNull = g.calcularPuntosEnvidoFlor([null]);
        if (!Number.isFinite(allNull.puntos) || allNull.puntos !== 0) return false;
        return true;
    }, 600);

// P3: Falta Envido, Real Envido Chains & AI Envido Monotonicity (commits 3698dca, 59ee7b9, 34d3f60)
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

        // Exact Uruguayan Envido escalation chains
        if (typeof GameStateManager.calcularPuntosEnvidoCadena === 'function') {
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
        }

        // AI Envido monotonicity in puntos: rank('no') < rank('si') < rank('real')
        const rank = { no: 0, si: 1, real: 2 };
        const lo = Math.min(p1, p2), hi = Math.max(p1, p2);
        if (rank[g.decidirEnvido(tipo, lo, dif)] > rank[g.decidirEnvido(tipo, hi, dif)]) return false;
        return true;
    }, 500);

// P4: Parda Rules, bazaStarterSeat, Teammate Tie & Full Round Termination (commits 5d522fb, d43e3b9, 711f44f)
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
                // Check teammate tie & first-in-trick-order starter rule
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
                // Conservation: hand + mesa(0) + bazas === 3 for every seat
                for (let s = 0; s < numPlayers; s++) {
                    if (g.players[s].hand.length + bazas !== 3) return false;
                }
                if (bazas > 3) return false;
            }
            if (bazas < 2 || bazas > 3) return false;
            // Calling evaluarMesa again after rondaTerminada must be a no-op returning null
            g.mesaSlots[0] = new Carta(1, 'Espada');
            g.mesaSlots[1] = new Carta(4, 'Copa');
            if (g.evaluarMesa() !== null) return false;
        }
        return true;
    }, 500);

// P5: 4P Team Mano, Dealer Rotation, Match Reset & 2v2 Team Envido/Flor Separation (commits 59ee7b9, 8a060bd, c979fce)
property('P5-TEAM-4P', '4P manoDelPartido team mapping, dealer rotation, rematch reset & team Flor/Envido',
    (rng) => ({
        numPlayers: gen.oneOf([2, 4])(rng),
        deal: gen.distinctDeal(13)(rng),
        forceZero: gen.bool()(rng)
    }),
    ({ numPlayers, deal, forceZero }) => {
        const g = new GameStateManager(numPlayers);
        // Verify full cycle rotation + rematch reset
        const seenDealers = new Set();
        for (let r = 0; r < numPlayers; r++) {
            g.iniciarRonda();
            if (g.manoSeat !== r) return false;
            const expectedTeam = g.players[r].team === 0 ? 'jugador' : 'oponente';
            if (g.manoDelPartido !== expectedTeam) return false;
            seenDealers.add((g.manoSeat + numPlayers - 1) % numPlayers);
        }
        if (seenDealers.size !== numPlayers) return false;

        // Rematch reset MUST start back at manoSeat 0
        g.partidoIniciado = false;
        g.iniciarRonda();
        if (g.manoSeat !== 0) return false;

        // Team Envido/Flor separation & zero-point player identification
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

// P6: Multiplayer Anti-Cheat Sanitization & Guest Perspective Involution (commits c6f96cf, 864e2b7, c5973de, 8fb769f, 5d522fb)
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

        const wire = g.exportarParaInvitado({ timerStartTime: 12345 });
        const wireStr = JSON.stringify(wire);

        // 1. Anti-cheat: NO host hand, initialHand, or mazo card leaks valor/palo
        for (const arr of [wire.manoJugador, wire.manoInicialJugador, wire.players[0].hand, wire.players[0].initialHand, wire.mazo]) {
            if (!Array.isArray(arr)) return false;
            for (const c of arr) {
                if (!c || c.oculto !== true || 'valor' in c || 'palo' in c) return false;
            }
        }
        if (wire.mazo.length !== g.mazo.length) return false;

        // 2. Guest inversion consistency
        const guest = GameStateManager.aislarManoParaInvitado(JSON.parse(wireStr));
        if ((guest.turno === 'jugador') !== (guest.turnoSeat === 0)) return false;
        if ((guest.manoDelPartido === 'jugador') !== (guest.manoSeat === 0)) return false;
        if (guest.puntosPartido.jugador !== oPts || guest.puntosPartido.oponente !== jPts) return false;
        if (guest.config.nombreJugador !== guestName || guest.config.nombreOponente !== hostName) return false;
        if (guest.players[0].hand.length !== g.manoOponente.length) return false;
        if (guest.players[1].hand.length !== g.manoJugador.length) return false;
        if (guest.players[1].hand.some(c => !c.oculto)) return false;
        if (guest.bazaStarterSeat !== (g.bazaStarterSeat === 0 ? 1 : 0)) return false;

        // 3. Double inversion is an involution!
        const back = GameStateManager.aislarManoParaInvitado(guest);
        if (back.turnoSeat !== wire.turnoSeat || back.turno !== wire.turno) return false;
        if (back.manoSeat !== wire.manoSeat || back.manoDelPartido !== wire.manoDelPartido) return false;
        if (back.bazaStarterSeat !== wire.bazaStarterSeat) return false;
        if (back.puntosPartido.jugador !== jPts || back.puntosPartido.oponente !== oPts) return false;
        if (back.apuestaTruco.turnoCantar !== turnoCantar) return false;
        if (back.config.nombreJugador !== hostName || back.config.nombreOponente !== guestName) return false;

        // 4. Wire prefix cache invalidates when muestra or manoSeat changes without bumping idRonda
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

// P7: Room Code Validation, Sequence Monotonicity & NaN Safety (commits 711f44f, f972fb5, f00c9c1, d3c4c98)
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

// P8: XSS Sanitization Idempotence & Modal Promise Preemption Safety (commits 711f44f, 59ee7b9, bbb7815)
const uiSandbox = loadUIManager();
property('P8-XSS-MODALS', 'escapeHTML/sanitizeHTML defeat all XSS vectors idempotently & UI._cleanupPending preserves default type',
    gen.xssString(),
    (payload) => {
        const esc = uiSandbox.window.escapeHTML(payload);
        if (/[<>"']/.test(esc)) return false;

        const san1 = uiSandbox.window.sanitizeHTML(payload);
        const san2 = uiSandbox.window.sanitizeHTML(san1);
        if (san1 !== san2) return false; // Idempotence!
        if (/<(script|iframe|object|embed|svg)\b/i.test(san1)) return false;
        if (/[\s\/]on[a-z]+\s*=/i.test(san1)) return false;
        if (/(?:javascript|vbscript)\s*:/i.test(san1)) return false;
        return true;
    }, 400);

// P8b: Modal preemption always resolves old modal with ITS OWN safe default (never incoming modal's default!)
(async () => {
    try {
        const sb = loadUIManager();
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

            // Truco monotonicity & Vale 4 monster-hand bug (CE-11)
            const rank = { no: 0, si: 1, voto: 2 };
            const lo = Math.min(poder1, poder2), hi = Math.max(poder1, poder2);
            const dLo = g.decidirTruco(lo, mentiroso, rapidez);
            const dHi = g.decidirTruco(hi, mentiroso, rapidez);
            if (rank[dLo] > rank[dHi]) return false;

            const actionHi = GameStateManager.resolverRespuestaTruco(dHi, sigNivel);
            const actionLo = GameStateManager.resolverRespuestaTruco(dLo, sigNivel);
            if (sigNivel === 'vale4' && actionHi === 'voto') return false;
            if (actionLo !== 'no' && actionHi === 'no') return false; // Monotonicity at every level including vale4!

            // Mazo penalty: never double-dip Envido if envidoCantado === true
            const castigo = GameStateManager.calcularCastigoMazo(handLen, envCantado, apuestaVal);
            const expectedCastigo = Math.max(apuestaVal, (!envCantado && handLen === 3) ? 2 : 1);
            if (castigo !== expectedCastigo) return false;
            return true;
        }, 600);

    // P10: Snapshot Fidelity, Immutability, Move Index/Seat Validation & Card Conservation (commits b66084b, 5d522fb, 9741b97)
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
            // Reject ALL invalid indices & seats
            if (g.jugarCarta(0, badIdx) !== false) return false;
            if (g.jugarCarta(badSeat, 0) !== false) return false;
            if (g.jugarCarta(1, 0) !== false) return false; // out of turn (turnoSeat === 0)

            // Play valid cards up to full table, then verify overwrite is blocked
            for (let s = 0; s < numPlayers; s++) {
                if (!g.jugarCarta(s, 0)) return false;
            }
            // mesaSlots[0] is occupied -> another play before evaluarMesa MUST fail!
            if (g.jugarCarta(0, 0) !== false) return false;

            // Card conservation across all containers
            const inHands = g.players.reduce((acc, p) => acc + p.hand.length, 0);
            const inMesa = g.mesaSlots.filter(Boolean).length;
            if (inHands + inMesa + g.mazo.length + 1 !== 40) return false;

            // Snapshot fidelity + deep immutability
            g.memoriaRival.cartasJugadasRival.push('1E');
            const snap = g.exportarEstado();
            g.memoriaRival.cartasJugadasRival.push('7E');
            const g2 = new GameStateManager(numPlayers);
            g2.importarEstado(snap);
            if (g2.mazo.length !== g.mazo.length) return false;
            if (g2.bazaStarterSeat !== g.bazaStarterSeat) return false;
            if (g2.memoriaRival.cartasJugadasRival.length !== 1) return false;
            if (g2.muestra.puntosEnvido !== g.muestra.puntosEnvido) return false;

            // Repartir visibility lifecycle guard (commit 9741b97)
            g2.partidoIniciado = pInit; g2.partidoFinalizado = pFin; g2.rondaTerminada = rTerm;
            const show = GameStateManager.debeMostrarRepartir(g2);
            if (show !== (pInit && !pFin && rTerm)) return false;
            return true;
        }, 400);

    // P11: SoundManager Resilience & Audio Key Integrity (commits 0724f48, 784e09c, d3c4c98)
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

    // P12: Team-Aware 2v2 Bot Selection & Pie Envido Rule (commits c985d55, 59ee7b9, d43e3b9)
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
            // Opening baza 2 (empty mesa): must play MAX card when own team lost baza 1 or baza 1 was parda!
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

    console.log('\n================================================================');
    console.log(`🏁 PROPERTY RESULTS: ${passed}/${passed + failed} properties passed (${totalChecks.toLocaleString()} generated checks).`);
    console.log('================================================================\n');
    if (failed > 0) process.exit(1);
})();
