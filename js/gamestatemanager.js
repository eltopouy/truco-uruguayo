// js/gamestatemanager.js — Motor lógico universal de Truco Uruguayo (1v1 y 2v2)
const PALOS = ['Espada', 'Basto', 'Oro', 'Copa'];
const VALORES = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
const PIEZAS_BASE = [2, 4, 5, 11, 10];
const PALO_ID = { Espada: 0, Basto: 1, Oro: 2, Copa: 3 };
const VAL_IDX = new Int8Array([-1, 0, 1, 2, 3, 4, 5, 6, -1, -1, 7, 8, 9]);
const PIEZA_SLOT = new Int8Array([-1, -1, 0, -1, 1, 2, -1, -1, -1, -1, 4, 3, -1]);
const PIEZA_ENV = [30, 29, 28, 27, 27];
const PODER_ESTANDAR = {
    Espada_1: 20, Basto_1: 19, Espada_7: 18, Oro_7: 17,
    VAL_3: 16, VAL_2: 15, As_Falso: 14, VAL_12: 13, VAL_11: 12,
    VAL_10: 11, Siete_Falso: 10, VAL_6: 9, VAL_5: 8, VAL_4: 7
};
const PIEZA_NAMES = { 11: '¡El Perico! 🦜', 10: '¡La Perica! 💃', 12: '¡El Alcahuete! 👑', 2: 'El Dos de la Muestra ⭐', 4: 'El Cuatro de la Muestra ⭐', 5: 'El Cinco de la Muestra ⭐' };
const MATA_NAMES = { Espada_1: 'El Macho (As de Espadas) 🗡️', Basto_1: 'El Bastillo (As de Bastos) 🪵', Espada_7: 'Siete Bravo (7 Espada) 🗡️', Oro_7: 'Siete Bello (7 Oro) 🟡' };
const FIG_NAMES = { 12: 'Rey (Negra 🖤)', 11: 'Caballo (Negra 🖤)', 10: 'Sota (Negra 🖤)', 1: 'As Falso' };
const CARD_VAL_NAMES = { 1: 'As', 2: 'Dos', 3: 'Tres', 4: 'Cuatro', 5: 'Cinco', 6: 'Seis', 7: 'Siete', 10: 'Sota', 11: 'Caballo', 12: 'Rey' };
const CARD_PALO_NAMES = { Espada: 'Espadas', Basto: 'Bastos', Copa: 'Copas', Oro: 'Oros' };
const TIPO_STRINGS = ['-', 'Flor Común', 'Envido Común', 'Solo (Sin Mismo Palo)', 'Flor con Pieza(s)', 'Envido con Pieza'];

class Carta {
    constructor(valor, palo) {
        this.valor = valor;
        this.palo = palo;
        this.esPieza = false;
        this.poder = 0;
        this.puntosEnvido = valor >= 10 ? 0 : valor;
        this.oculto = false;
        const pid = PALO_ID[palo], vi = (valor >= 0 && valor <= 12) ? VAL_IDX[valor] : -1;
        this._paloId = pid !== undefined ? pid : -1;
        this._id = (this._paloId >= 0 && vi >= 0) ? (this._paloId * 10 + vi) : -1;
        this._bits = this._paloId >= 0 ? ((this._paloId << 6) | this.puntosEnvido) : -1;
    }
    toString() { return `${this.valor} de ${this.palo}`; }
    getNombreCriollo(paloMuestra, piezasActivas) {
        if (!paloMuestra || !piezasActivas) return this.toString();
        if (this.palo === paloMuestra && piezasActivas.indexOf(this.valor) !== -1 && PIEZA_NAMES[this.valor]) return PIEZA_NAMES[this.valor];
        return MATA_NAMES[`${this.palo}_${this.valor}`] || `${FIG_NAMES[this.valor] || this.valor} de ${this.palo}`;
    }
    static getImageUrl(c) {
        return (c && CARD_VAL_NAMES[c.valor] && CARD_PALO_NAMES[c.palo])
            ? `assets/cards_tatu/${CARD_VAL_NAMES[c.valor]}_de_${CARD_PALO_NAMES[c.palo]}.png`
            : 'assets/cards_tatu/carta_reverso.png';
    }
}

// LUTs precalculadas: 24 configuraciones de muestra x 40 cartas + tabla congelada de Envido/Flor
const STD_POW = new Uint8Array(40);
const CFG_PIEZAS = [], CFG_PIEZAS_JSON = [], POOL_BY_CFG = [], HIDDEN_ARR_JSON = [], RES_TABLE = [], NUM_STR = [];
const MUESTRA_TO_CFG = new Uint8Array(40);
const EVAL_RES = {
    j_: Object.freeze({ ganadorMesa: 'jugador', ganadorRonda: null }),
    jj: Object.freeze({ ganadorMesa: 'jugador', ganadorRonda: 'jugador' }),
    o_: Object.freeze({ ganadorMesa: 'oponente', ganadorRonda: null }),
    oo: Object.freeze({ ganadorMesa: 'oponente', ganadorRonda: 'oponente' }),
    e_: Object.freeze({ ganadorMesa: 'empate', ganadorRonda: null }),
    ej: Object.freeze({ ganadorMesa: 'empate', ganadorRonda: 'jugador' }),
    eo: Object.freeze({ ganadorMesa: 'empate', ganadorRonda: 'oponente' })
};

(function initTables() {
    const basePow = [14, 15, 16, 7, 8, 9, 10, 11, 12, 13];
    for (let p = 0; p < 4; p++) {
        for (let vi = 0; vi < 10; vi++) {
            const id = p * 10 + vi, v = VALORES[vi];
            STD_POW[id] = (v === 1 && p === 0) ? 20 : (v === 1 && p === 1) ? 19 : (v === 7 && p === 0) ? 18 : (v === 7 && p === 2) ? 17 : basePow[vi];
            const alc = PIEZA_SLOT[v];
            MUESTRA_TO_CFG[id] = p * 6 + (alc >= 0 ? alc : 5);
        }
    }
    for (let mp = 0; mp < 4; mp++) {
        for (let alc = 0; alc < 6; alc++) {
            const piezas = PIEZAS_BASE.slice();
            if (alc < 5) piezas[alc] = 12;
            CFG_PIEZAS.push(piezas);
            CFG_PIEZAS_JSON.push(JSON.stringify(piezas));
            const pool = [];
            for (let id = 0; id < 40; id++) {
                const c = new Carta(VALORES[id % 10], PALOS[(id / 10) | 0]);
                c.poder = STD_POW[id];
                pool.push(c);
            }
            for (let slot = 0; slot < 5; slot++) {
                const c = pool[mp * 10 + VAL_IDX[piezas[slot]]];
                c.esPieza = true; c.poder = 100 - slot; c.puntosEnvido = PIEZA_ENV[slot];
            }
            for (let id = 0; id < 40; id++) {
                const c = pool[id];
                c._bits = (c.esPieza ? 1024 : 0) | (c._paloId << 6) | c.puntosEnvido;
                c._json = `{"valor":${c.valor},"palo":"${c.palo}","esPieza":${c.esPieza},"poder":${c.poder},"puntosEnvido":${c.puntosEnvido}}`;
            }
            POOL_BY_CFG.push(pool);
        }
    }
    for (let k = 0; k <= 40; k++) HIDDEN_ARR_JSON.push('[' + Array(k).fill('{"oculto":true}').join(',') + ']');
    for (let i = 0; i <= 64; i++) NUM_STR.push(String(i));
    for (let i = 0; i < 768; i++) RES_TABLE.push(Object.freeze({ tieneFlor: (i & 64) !== 0, puntos: i & 63, tipo: TIPO_STRINGS[i >>> 7] || '-' }));
})();

const packCard = (c) => c ? { valor: c.valor, palo: c.palo, esPieza: !!c.esPieza, poder: c.poder || 0, puntosEnvido: c.puntosEnvido || 0 } : null;
const cardJSON = (c) => !c ? 'null' : c.oculto ? '{"oculto":true}' : (c._json || `{"valor":${c.valor},"palo":"${c.palo}","esPieza":${!!c.esPieza},"poder":${c.poder || 0},"puntosEnvido":${c.puntosEnvido || 0}}`);
const arrCardsJSON = (a) => {
    if (!a || !a.length) return '[]';
    const n = a.length;
    if (n === 3) return '[' + (a[0]._json || cardJSON(a[0])) + ',' + (a[1]._json || cardJSON(a[1])) + ',' + (a[2]._json || cardJSON(a[2])) + ']';
    if (n === 2) return '[' + (a[0]._json || cardJSON(a[0])) + ',' + (a[1]._json || cardJSON(a[1])) + ']';
    if (n === 1) return '[' + (a[0]._json || cardJSON(a[0])) + ']';
    return '[' + a.map(cardJSON).join(',') + ']';
};
const fastStr = (s) => {
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 34 || c === 92 || c < 32) return JSON.stringify(s); }
    return '"' + s + '"';
};
const bazasJSON = (rb) => !rb.length ? '[]' : rb.length === 1 ? '["' + rb[0] + '"]' : rb.length === 2 ? '["' + rb[0] + '","' + rb[1] + '"]' : '["' + rb[0] + '","' + rb[1] + '","' + rb[2] + '"]';
function unpackCard(c) {
    if (!c) return null;
    if (c.oculto) { const h = new Carta(0, 'Reverso'); h.oculto = true; return h; }
    const card = new Carta(c.valor, c.palo);
    card.esPieza = !!c.esPieza; card.poder = c.poder || 0;
    card.puntosEnvido = c.puntosEnvido !== undefined ? c.puntosEnvido : (c.valor >= 10 ? 0 : c.valor);
    card._bits = card._paloId >= 0 ? ((card.esPieza ? 1024 : 0) | (card._paloId << 6) | card.puntosEnvido) : -1;
    return card;
}

class GameStateManager {
    constructor(numJugadores = 2) {
        this.numJugadores = numJugadores === 4 ? 4 : 2;
        this._rng = ((Math.random() * 0x7FFFFFFE) | 1) | 0;
        this._deckIdx = new Uint8Array(40);
        for (let i = 0; i < 40; i++) this._deckIdx[i] = i;
        this._mazoLen = 0; this._mazoDirty = false; this._mazoCache = []; this._cfg = -1;
        this.idRonda = 0; this.muestra = null; this.paloMuestra = null;
        this.config = { limitePuntos: 30, nombreJugador: 'TÚ', nombreOponente: 'RIVAL', mostrarAyuda: false };
        this.players = [];
        this.configurarJugadores(this.numJugadores);
        this.mesa = { jugador: null, oponente: null };
        this.mesaSlots = this.numJugadores === 4 ? [null, null, null, null] : [null, null];
        this.manosGanadas = { jugador: 0, oponente: 0, empates: 0 };
        this.registroBazas = [];
        this.turnoSeat = 0; this.manoSeat = 0; this.bazaStarterSeat = 0;
        this.rondaTerminada = false; this.partidoIniciado = false; this.partidoFinalizado = false;
        this.puntosPartido = { jugador: 0, oponente: 0 };
        this.fase = 'cantos'; this.envidoCantado = false;
        this.apuestaTruco = { valor: 1, estado: 'nada', turnoCantar: 'ambos' };
        this.piezasBase = PIEZAS_BASE.slice(); this.piezasActivas = [];
        this.memoriaRival = { puntosEnvido: null, tieneFlor: false, piezaProbable: null, cartasJugadasRival: [] };
        this.perfilRival = { frecuenciaTruco: 0, bluffsDetectados: 0, agresividad: 0.5, totalCantos: 0 };
        this.memoriaPalos = { Espada: 0, Basto: 0, Oro: 0, Copa: 0 };
        this._memDirty = false; this._bazaDirty = false; this._wirePrefixRonda = -1; this._wirePrefix = '';
    }

    get mazo() {
        if (this._mazoDirty) {
            const len = this._mazoLen, idx = this._deckIdx, pool = POOL_BY_CFG[this._cfg >= 0 ? this._cfg : 5], out = [];
            for (let i = 0; i < len; i++) out.push(pool[idx[i]]);
            this._mazoCache = out; this._mazoDirty = false;
        }
        return this._mazoCache;
    }
    set mazo(a) { this._mazoCache = a || []; this._mazoLen = this._mazoCache.length; this._mazoDirty = false; }
    get manoJugador() { return this.players[0] ? this.players[0].hand : []; }
    set manoJugador(a) { if (this.players[0]) this.players[0].hand = a || []; }
    get manoOponente() { return this.players[1] ? this.players[1].hand : []; }
    set manoOponente(a) { if (this.players[1]) this.players[1].hand = a || []; }
    get manoInicialJugador() { return this.players[0] ? this.players[0].initialHand : []; }
    set manoInicialJugador(a) { if (this.players[0]) this.players[0].initialHand = a || []; }
    get manoInicialOponente() { return this.players[1] ? this.players[1].initialHand : []; }
    set manoInicialOponente(a) { if (this.players[1]) this.players[1].initialHand = a || []; }
    get turno() { return this.turnoSeat === 0 ? 'jugador' : 'oponente'; }
    set turno(v) { this.turnoSeat = typeof v === 'number' ? v % this.numJugadores : ((v === 'jugador' || v === 0) ? 0 : 1); }
    get manoDelPartido() { const t = this.players && this.players[this.manoSeat] ? this.players[this.manoSeat].team : (this.manoSeat & 1); return t === 0 ? 'jugador' : 'oponente'; }
    set manoDelPartido(v) { this.manoSeat = typeof v === 'number' ? v % this.numJugadores : ((v === 'jugador' || v === 0) ? 0 : 1); }

    configurarJugadores(num = 2) {
        this.numJugadores = num === 4 ? 4 : 2;
        this.mesaSlots = this.numJugadores === 4 ? [null, null, null, null] : [null, null];
        const names = this.numJugadores === 4
            ? [this.config.nombreJugador || 'TÚ', 'Rival Derecha', 'Compañero', 'Rival Izquierda']
            : [this.config.nombreJugador || 'TÚ', this.config.nombreOponente || 'RIVAL'];
        this.players = names.map((name, s) => ({ id: 'p' + s, seat: s, team: s & 1, name, hand: [], initialHand: [], isBot: s > 0 }));
    }

    crearMazo() { for (let i = 0; i < 40; i++) this._deckIdx[i] = i; this._mazoLen = 40; this._mazoDirty = true; }
    mezclarMazo() {
        const idx = this._deckIdx; let x = this._rng;
        for (let i = this._mazoLen - 1; i > 0; i--) {
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            const j = ((x & 0xFFFF) * (i + 1)) >>> 16, t = idx[i]; idx[i] = idx[j]; idx[j] = t;
        }
        this._rng = x || 1; this._mazoDirty = true;
    }

    iniciarRonda() {
        const n = this.numJugadores, idx = this._deckIdx, players = this.players;
        this.idRonda++;
        let mano = 0;
        if (this.partidoIniciado) { mano = this.manoSeat + 1; if (mano >= n) mano = 0; this.manoSeat = mano; }
        else { this.partidoIniciado = true; this.partidoFinalizado = false; this.manoSeat = 0; }

        let x = this._rng, j, mId;
        if (n === 2) {
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            j = ((x & 0xFFFF) * 40) >>> 16; const v0 = idx[j]; idx[j] = idx[39]; idx[39] = v0;
            j = ((x >>> 16) * 39) >>> 16; const v1 = idx[j]; idx[j] = idx[38]; idx[38] = v1;
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            j = ((x & 0xFFFF) * 38) >>> 16; const v2 = idx[j]; idx[j] = idx[37]; idx[37] = v2;
            j = ((x >>> 16) * 37) >>> 16; const v3 = idx[j]; idx[j] = idx[36]; idx[36] = v3;
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            j = ((x & 0xFFFF) * 36) >>> 16; const v4 = idx[j]; idx[j] = idx[35]; idx[35] = v4;
            j = ((x >>> 16) * 35) >>> 16; const v5 = idx[j]; idx[j] = idx[34]; idx[34] = v5;
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            j = ((x & 0xFFFF) * 34) >>> 16; mId = idx[j]; idx[j] = idx[33]; idx[33] = mId;
            this._mazoLen = 33;
            const cfg = MUESTRA_TO_CFG[mId], pool = POOL_BY_CFG[cfg], mu = pool[mId];
            this._cfg = cfg; this.muestra = mu; this.paloMuestra = mu.palo; this.piezasActivas = CFG_PIEZAS[cfg];
            const pA = players[mano], pB = players[1 - mano];
            const hA = pA.hand, iA = pA.initialHand, hB = pB.hand, iB = pB.initialHand;
            const c0 = pool[v0], c1 = pool[v1], c2 = pool[v2], c3 = pool[v3], c4 = pool[v4], c5 = pool[v5];
            if (hA.length === 3) { hA[0] = c0; hA[1] = c2; hA[2] = c4; } else { while (hA.length) hA.pop(); hA.push(c0, c2, c4); }
            if (hB.length === 3) { hB[0] = c1; hB[1] = c3; hB[2] = c5; } else { while (hB.length) hB.pop(); hB.push(c1, c3, c5); }
            iA[0] = c0; iA[1] = c2; iA[2] = c4; iB[0] = c1; iB[1] = c3; iB[2] = c5;
        } else {
            for (let i = 39; i >= 28; i -= 2) {
                x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
                j = ((x & 0xFFFF) * (i + 1)) >>> 16; let t = idx[i]; idx[i] = idx[j]; idx[j] = t;
                j = ((x >>> 16) * i) >>> 16; t = idx[i - 1]; idx[i - 1] = idx[j]; idx[j] = t;
            }
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            j = ((x & 0xFFFF) * 28) >>> 16; mId = idx[j]; idx[j] = idx[27]; idx[27] = mId;
            this._mazoLen = 27;
            const cfg = MUESTRA_TO_CFG[mId], pool = POOL_BY_CFG[cfg], mu = pool[mId];
            this._cfg = cfg; this.muestra = mu; this.paloMuestra = mu.palo; this.piezasActivas = CFG_PIEZAS[cfg];
            for (let s = 0; s < 4; s++) {
                const p = players[(mano + s) & 3], h = p.hand, ih = p.initialHand;
                const a = pool[idx[39 - s]], b = pool[idx[35 - s]], c = pool[idx[31 - s]];
                if (h.length === 3) { h[0] = a; h[1] = b; h[2] = c; } else { while (h.length) h.pop(); h.push(a, b, c); }
                ih[0] = a; ih[1] = b; ih[2] = c;
            }
        }
        this._rng = x || 1; this._mazoDirty = true;
        this.turnoSeat = mano; this.bazaStarterSeat = mano;

        if (this._bazaDirty) {
            const sl = this.mesaSlots, rb = this.registroBazas;
            sl[0] = null; sl[1] = null; if (n === 4) { sl[2] = null; sl[3] = null; }
            this.mesa.jugador = null; this.mesa.oponente = null;
            this.manosGanadas.jugador = 0; this.manosGanadas.oponente = 0; this.manosGanadas.empates = 0;
            while (rb.length) rb.pop();
            this.rondaTerminada = false; this.fase = 'cantos'; this.envidoCantado = false;
            this.apuestaTruco.valor = 1; this.apuestaTruco.estado = 'nada'; this.apuestaTruco.turnoCantar = 'ambos';
            this._bazaDirty = false;
        }
        if (this._memDirty) {
            const mr = this.memoriaRival, mp = this.memoriaPalos;
            mr.puntosEnvido = null; mr.tieneFlor = false; mr.piezaProbable = null;
            if (mr.cartasJugadasRival.length) mr.cartasJugadasRival = [];
            mp.Espada = 0; mp.Basto = 0; mp.Oro = 0; mp.Copa = 0;
            this._memDirty = false;
        }
    }

    definirPiezas() {
        const id = this.muestra ? this.muestra._id : -1, cfg = id >= 0 ? MUESTRA_TO_CFG[id] : -1;
        this.paloMuestra = this.muestra ? this.muestra.palo : null;
        this._cfg = cfg;
        this.piezasActivas = (cfg >= 0 ? CFG_PIEZAS[cfg] : PIEZAS_BASE).slice();
    }

    actualizarMatrizDePoder() {
        const len = arguments.length, cfg = this._cfg, pa = this.piezasActivas, paloM = this.paloMuestra;
        const fast = cfg >= 0 && paloM === PALOS[(cfg / 6) | 0] && pa.length === 5 &&
            pa[0] === CFG_PIEZAS[cfg][0] && pa[1] === CFG_PIEZAS[cfg][1] && pa[2] === CFG_PIEZAS[cfg][2] && pa[3] === CFG_PIEZAS[cfg][3] && pa[4] === CFG_PIEZAS[cfg][4];
        if (fast) {
            const pool = POOL_BY_CFG[cfg];
            for (let i = 0; i < len; i++) {
                const c = arguments[i]; if (!c) continue;
                const id = c._id >= 0 ? c._id : (PALO_ID[c.palo] * 10 + VAL_IDX[c.valor]);
                if (id >= 0 && id < 40) { const r = pool[id]; c.esPieza = r.esPieza; c.poder = r.poder; c.puntosEnvido = r.puntosEnvido; c._bits = r._bits; }
            }
            return;
        }
        for (let i = 0; i < len; i++) {
            const c = arguments[i]; if (!c) continue;
            const s = c.palo === paloM ? pa.indexOf(c.valor) : -1;
            c.esPieza = s >= 0;
            c.poder = s >= 0 ? (100 - s) : this.obtenerPoderEstandar(c);
            c.puntosEnvido = s >= 0 ? PIEZA_ENV[s] : (c.valor >= 10 ? 0 : c.valor);
            const pid = c._paloId >= 0 ? c._paloId : PALO_ID[c.palo];
            c._bits = pid !== undefined ? ((c.esPieza ? 1024 : 0) | (pid << 6) | c.puntosEnvido) : -1;
        }
    }

    obtenerPoderEstandar(c) {
        if (!c) return 0;
        if (c._id >= 0) return STD_POW[c._id];
        const pid = PALO_ID[c.palo], vi = (c.valor >= 0 && c.valor <= 12) ? VAL_IDX[c.valor] : -1;
        return (pid !== undefined && vi >= 0) ? STD_POW[pid * 10 + vi] : 0;
    }

    _evalHandFast(mano) {
        if (!mano || !mano.length) return 0;
        if (mano.length === 3) {
            const c0 = mano[0], c1 = mano[1], c2 = mano[2];
            if (c0 && c1 && c2) {
                const b0 = c0._bits, b1 = c1._bits, b2 = c2._bits;
                let np, e0, e1, e2, s0, s1, s2, p0, p1;
                if (b0 >= 0 && b1 >= 0 && b2 >= 0) {
                    np = (b0 + b1 + b2) >>> 10;
                    e0 = b0 & 63; e1 = b1 & 63; e2 = b2 & 63;
                    s0 = b0 & 192; s1 = b1 & 192; s2 = b2 & 192;
                    p0 = b0 & 1024; p1 = b1 & 1024;
                } else {
                    p0 = c0.esPieza ? 1 : 0; p1 = c1.esPieza ? 1 : 0; np = p0 + p1 + (c2.esPieza ? 1 : 0);
                    e0 = c0.puntosEnvido !== undefined ? c0.puntosEnvido : (c0.valor >= 10 ? 0 : c0.valor);
                    e1 = c1.puntosEnvido !== undefined ? c1.puntosEnvido : (c1.valor >= 10 ? 0 : c1.valor);
                    e2 = c2.puntosEnvido !== undefined ? c2.puntosEnvido : (c2.valor >= 10 ? 0 : c2.valor);
                    s0 = PALO_ID[c0.palo]; s1 = PALO_ID[c1.palo]; s2 = PALO_ID[c2.palo];
                }
                if (np === 0) {
                    if (s0 === s1) return s1 === s2 ? (192 | (20 + e0 + e1 + e2)) : (256 | (20 + e0 + e1));
                    if (s0 === s2) return 256 | (20 + e0 + e2);
                    if (s1 === s2) return 256 | (20 + e1 + e2);
                    return 384 | (e0 > e1 ? (e0 > e2 ? e0 : e2) : (e1 > e2 ? e1 : e2));
                }
                if (np === 1) {
                    let ep, a, b, sa, sb;
                    if (p0) { ep = e0; a = e1; b = e2; sa = s1; sb = s2; }
                    else if (p1) { ep = e1; a = e0; b = e2; sa = s0; sb = s2; }
                    else { ep = e2; a = e0; b = e1; sa = s0; sb = s1; }
                    return sa === sb ? (576 | (ep + a + b)) : (640 | (ep + (a > b ? a : b)));
                }
                if (np === 2) {
                    let a, b, c;
                    if (!p0) { c = e0; a = e1; b = e2; } else if (!p1) { c = e1; a = e0; b = e2; } else { c = e2; a = e0; b = e1; }
                    return 576 | ((a >= b ? a + (b - 20) : b + (a - 20)) + c);
                }
                let mx = e0, r1 = e1, r2 = e2;
                if (e1 > mx) { mx = e1; r1 = e0; r2 = e2; }
                if (e2 > mx) { mx = e2; r1 = e0; r2 = e1; }
                return 576 | (mx + (r1 - 20) + (r2 - 20));
            }
        }
        let np = 0, nc = 0, maxP = 0, sumRest = 0, sumC = 0, maxC = 0, c0 = null, c1 = null;
        for (let i = 0; i < mano.length; i++) {
            const c = mano[i]; if (!c) continue;
            const e = c.puntosEnvido !== undefined ? c.puntosEnvido : (c.valor >= 10 ? 0 : c.valor);
            if (c.esPieza) { np++; if (e > maxP) { if (maxP) sumRest += maxP % 10; maxP = e; } else sumRest += e % 10; }
            else { if (nc === 0) c0 = c; else if (nc === 1) c1 = c; nc++; sumC += e; if (e > maxC) maxC = e; }
        }
        if (!(np + nc)) return 0;
        if (np > 0) return (np >= 2 || (nc >= 2 && c0.palo === c1.palo)) ? (576 | (maxP + sumRest + sumC)) : (640 | (maxP + maxC));
        return (nc === 2 && c0.palo === c1.palo) ? (256 | (20 + sumC)) : (384 | maxC);
    }

    calcularPuntosEnvidoFlor(mano) { return RES_TABLE[this._evalHandFast(mano)]; }

    calcularMejorEnvidoEquipo(team = 0) {
        const ps = this.players;
        if (!Array.isArray(ps)) return { puntos: 0, mejorPuntaje: 0, jugador: null, mejorSeat: null, tieneFlor: false, tipo: '-' };
        let bEP = -1, bEPl = null, bEPk = 0, bFP = -1, bFPl = null, bFPk = 0;
        for (let i = 0; i < ps.length; i++) {
            const p = ps[i]; if (!p || p.team !== team) continue;
            const pk = this._evalHandFast((p.initialHand && p.initialHand.length) ? p.initialHand : p.hand), pts = pk & 63;
            if (pk & 64) { if (pts > bFP) { bFP = pts; bFPl = p; bFPk = pk; } }
            else if (pts > bEP) { bEP = pts; bEPl = p; bEPk = pk; }
        }
        const fl = bFPl !== null, pl = fl ? bFPl : bEPl, pk = fl ? bFPk : bEPk, pts = pl ? (pk & 63) : 0;
        return { puntos: pts, mejorPuntaje: pts, jugador: pl, mejorSeat: pl ? pl.seat : null, tieneFlor: fl, tipo: TIPO_STRINGS[pk >>> 7] || '-' };
    }

    calcPuntosFalta() {
        const d = this.config.limitePuntos - Math.max(this.puntosPartido.jugador, this.puntosPartido.oponente);
        return d > 0 ? d : 1;
    }

    jugarCarta(quien, idx) {
        if (this.rondaTerminada) return false;
        const seat = typeof quien === 'number' ? (((quien | 0) === quien && quien >= 0 && quien < this.numJugadores) ? quien : -1)
            : quien === 'jugador' ? 0 : quien === 'oponente' ? 1 : -1;
        if (seat < 0 || this.turnoSeat !== seat || this.mesaSlots[seat] !== null) return false;
        const p = this.players[seat];
        if (!p || !p.hand || typeof idx !== 'number' || (idx | 0) !== idx || idx < 0 || idx >= p.hand.length) return false;
        if (this.fase === 'cantos') this.fase = 'truco';
        this._bazaDirty = true;

        const h = p.hand, c = h[idx], last = h.length - 1;
        if (idx === 0) { if (last >= 1) h[0] = h[1]; if (last === 2) h[1] = h[2]; }
        else if (idx === 1 && last === 2) h[1] = h[2];
        else if (idx < last) { for (let i = idx; i < last; i++) h[i] = h[i + 1]; }
        h.pop();
        this.mesaSlots[seat] = c;

        if (seat === 0) {
            this.mesa.jugador = c;
            if (c) { const id = c._paloId; if (id === 0) this.memoriaPalos.Espada++; else if (id === 1) this.memoriaPalos.Basto++; else if (id === 2) this.memoriaPalos.Oro++; else if (id === 3) this.memoriaPalos.Copa++; this._memDirty = true; }
        } else if (seat === 1) this.mesa.oponente = c;
        this.turnoSeat = (seat + 1) < this.numJugadores ? (seat + 1) : 0;
        return c;
    }

    evaluarMesa() {
        if (this.rondaTerminada) return null;
        const sl = this.mesaSlots, n = this.numJugadores;
        if (this.mesa) { if (this.mesa.jugador && !sl[0]) sl[0] = this.mesa.jugador; if (this.mesa.oponente && !sl[1]) sl[1] = this.mesa.oponente; }
        const starter = (typeof this.bazaStarterSeat === 'number' && this.bazaStarterSeat >= 0 && this.bazaStarterSeat < n) ? this.bazaStarterSeat : this.manoSeat;
        let max0 = -1, seat0 = -1, max1 = -1, seat1 = -1;
        if (n === 2) {
            const c0 = sl[0], c1 = sl[1]; if (!c0 || !c1) return null;
            max0 = c0.poder; seat0 = 0; max1 = c1.poder; seat1 = 1; sl[0] = null; sl[1] = null;
        } else {
            if (!sl[0] || !sl[1] || !sl[2] || !sl[3]) return null;
            for (let k = 0; k < 4; k++) {
                const s = (starter + k) & 3, c = sl[s];
                if ((s & 1) === 0) { if (c.poder > max0) { max0 = c.poder; seat0 = s; } }
                else { if (c.poder > max1) { max1 = c.poder; seat1 = s; } }
                sl[s] = null;
            }
        }
        this.mesa.jugador = null; this.mesa.oponente = null; this._bazaDirty = true;

        let ganador;
        if (max0 > max1) { ganador = 'jugador'; this.manosGanadas.jugador++; this.turnoSeat = this.bazaStarterSeat = seat0; }
        else if (max1 > max0) { ganador = 'oponente'; this.manosGanadas.oponente++; this.turnoSeat = this.bazaStarterSeat = seat1; }
        else { ganador = 'empate'; this.manosGanadas.empates++; this.turnoSeat = this.bazaStarterSeat = starter; }
        this.registroBazas.push(ganador);

        const gJ = this.manosGanadas.jugador, gO = this.manosGanadas.oponente, emp = this.manosGanadas.empates;
        if (gJ >= 2) { this.rondaTerminada = true; return EVAL_RES.jj; }
        if (gO >= 2) { this.rondaTerminada = true; return EVAL_RES.oo; }
        if (emp >= 1) {
            const first = this.registroBazas[0];
            if (first === 'empate') {
                if (gJ === 1) { this.rondaTerminada = true; return EVAL_RES.jj; }
                if (gO === 1) { this.rondaTerminada = true; return EVAL_RES.oo; }
                if (emp === 3) { this.rondaTerminada = true; return (this.manoSeat & 1) === 0 ? EVAL_RES.ej : EVAL_RES.eo; }
            } else { this.rondaTerminada = true; return first === 'jugador' ? EVAL_RES.ej : EVAL_RES.eo; }
        }
        return ganador === 'jugador' ? EVAL_RES.j_ : ganador === 'oponente' ? EVAL_RES.o_ : EVAL_RES.e_;
    }

    evaluarPoderMano(mano) {
        if (!mano) return 0;
        let t = 0;
        for (let i = 0; i < mano.length; i++) { const c = mano[i]; if (c) t += c.esPieza ? (c.poder << 1) : c.poder; }
        return t;
    }

    obtenerMejorRespuesta(mano, poderRival) {
        if (!mano) return undefined;
        if (mano.length === 3) {
            const c0 = mano[0], c1 = mano[1], c2 = mano[2];
            if (c0 && c1 && c2) {
                const p0 = c0.poder, p1 = c1.poder, p2 = c2.poder;
                let bw = p0 > poderRival ? c0 : null, bwp = p0 > poderRival ? p0 : 999, mn = c0, mnp = p0;
                if (p1 > poderRival && p1 < bwp) { bwp = p1; bw = c1; }
                if (p1 < mnp) { mnp = p1; mn = c1; }
                if (p2 > poderRival && p2 < bwp) bw = c2;
                if (p2 < mnp) mn = c2;
                return bw || mn;
            }
        }
        let bw = null, bwp = 1e9, mn = null, mnp = 1e9;
        for (let i = 0; i < mano.length; i++) {
            const c = mano[i]; if (!c) continue;
            if (c.poder > poderRival && c.poder < bwp) { bwp = c.poder; bw = c; }
            if (c.poder < mnp) { mnp = c.poder; mn = c; }
        }
        return bw || mn || undefined;
    }

    elegirCartaBot(seat) {
        const bot = this.players[seat];
        if (!bot || !bot.hand || !bot.hand.length) return null;
        const h = bot.hand, myTeam = bot.team;
        let hiP = -1, hiS = -1;
        for (let s = 0; s < this.numJugadores; s++) { const c = this.mesaSlots[s]; if (c && c.poder > hiP) { hiP = c.poder; hiS = s; } }
        if (hiS >= 0 && hiS !== seat && this.players[hiS].team === myTeam && hiP >= 18) return this.obtenerMejorRespuesta(h, 999);
        if (hiP >= 0) return this.obtenerMejorRespuesta(h, hiP);
        const myW = myTeam === 0 ? this.manosGanadas.jugador : this.manosGanadas.oponente;
        const opW = myTeam === 0 ? this.manosGanadas.oponente : this.manosGanadas.jugador;
        const asegurar = this.registroBazas[0] === 'empate' || (opW === 1 && myW === 0);
        let ch = h[0];
        for (let i = 1; i < h.length; i++) if (asegurar ? h[i].poder > ch.poder : h[i].poder < ch.poder) ch = h[i];
        return ch;
    }

    recordarPuntosRival(pts, tieneFlor) {
        this._memDirty = true; this.memoriaRival.puntosEnvido = pts; this.memoriaRival.tieneFlor = tieneFlor;
        this.memoriaRival.piezaProbable = pts === 30 ? 2 : pts === 29 ? 4 : pts === 28 ? 5 : pts === 27 ? 11 : pts > 30 ? 'fuerte' : null;
    }
    registrarAccionRival(tipo, data) {
        if (tipo === 'canto') { this.perfilRival.totalCantos++; if (data === 'truco') this.perfilRival.frecuenciaTruco++; }
        else if (tipo === 'carta' && data && data.palo) { this._memDirty = true; this.memoriaPalos[data.palo]++; }
    }
    analizarBluff(pts, cantado) { if (cantado && pts < 20) { this.perfilRival.bluffsDetectados++; this.perfilRival.agresividad += 0.1; } }
    decidirEnvido(tipo, pts, dif = 0) {
        const kami = dif > 10;
        if (tipo === 'falta_envido') return (pts >= 30 || (kami && pts >= 24)) ? 'si' : 'no';
        if (tipo === 'real_envido') return pts >= 32 ? 'real' : ((pts >= 28 || (kami && pts >= 24)) ? 'si' : 'no');
        return pts >= 30 ? 'real' : ((pts >= 25 || (kami && pts >= 20)) ? 'si' : 'no');
    }
    decidirTruco(poder, mentiroso = false, sospecha = 0) { return poder > 80 ? 'voto' : (poder > ((mentiroso ? 10 : 25) - sospecha) ? 'si' : 'no'); }

    static resolverRespuestaTruco(dec, sig) { return dec === 'voto' ? (sig === 'vale4' ? 'si' : 'voto') : (dec === 'si' ? 'si' : 'no'); }
    static calcularCastigoMazo(handLen, envidoCantado, apuestaVal = 1) { return Math.max(apuestaVal, (!envidoCantado && handLen === 3) ? 2 : 1); }
    static calcularPuntosEnvidoCadena(chain, aceptado, falta = 15) {
        if (!Array.isArray(chain) || !chain.length) return 0;
        const val = { envido: 2, real_envido: 3 };
        let prev = 0; for (let i = 0; i < chain.length - 1; i++) prev += (val[chain[i]] || 0);
        const last = chain[chain.length - 1];
        return !aceptado ? (prev || 1) : (last === 'falta_envido' ? falta : prev + (val[last] || 0));
    }
    static validarCodigoSala(code) { return typeof code === 'string' && /^[A-Z0-9]{1,12}$/.test(code.trim().toUpperCase()); }
    static filtrarSecuencia(seq, exp) {
        const s = Number.isFinite(seq) ? seq : 0, e = (Number.isFinite(exp) && exp > 0) ? exp : 0;
        return (s > 0 && s <= e) ? { accept: false, nextExpected: e, jumped: false } : { accept: true, nextExpected: s > e ? s : e, jumped: s > e + 1 };
    }
    static debeMostrarRepartir(g) { return Boolean(g && g.partidoIniciado && !g.partidoFinalizado && g.rondaTerminada); }

    exportarEstado() {
        const out = {
            muestra: packCard(this.muestra), piezasActivas: this.piezasActivas.slice(), mazo: this.mazo.map(packCard),
            puntosPartido: { ...this.puntosPartido }, apuestaTruco: { ...this.apuestaTruco },
            manosGanadas: { ...this.manosGanadas }, registroBazas: this.registroBazas.slice(),
            config: { ...this.config }, mesaSlots: this.mesaSlots.map(packCard),
            players: this.players.slice(0, this.numJugadores).map(p => ({ ...p, hand: p.hand.map(packCard), initialHand: p.initialHand.map(packCard) })),
            perfilRival: { ...this.perfilRival },
            memoriaRival: { ...this.memoriaRival, cartasJugadasRival: this.memoriaRival.cartasJugadasRival.slice() },
            memoriaPalos: { ...this.memoriaPalos }
        };
        for (const k of ['idRonda', 'numJugadores', 'paloMuestra', 'manoSeat', 'turnoSeat', 'bazaStarterSeat', 'fase', 'envidoCantado', 'rondaTerminada', 'partidoIniciado', 'partidoFinalizado']) out[k] = this[k];
        return out;
    }

    importarEstado(s) {
        if (!s) return;
        this.idRonda = s.idRonda || 0; this.numJugadores = s.numJugadores === 4 ? 4 : 2;
        this.paloMuestra = s.paloMuestra || null; this.muestra = unpackCard(s.muestra);
        this.piezasActivas = Array.isArray(s.piezasActivas) ? s.piezasActivas.slice() : [];
        this._cfg = (this.muestra && this.muestra._id >= 0) ? MUESTRA_TO_CFG[this.muestra._id] : -1;
        if (Array.isArray(s.mazo)) { this._mazoCache = s.mazo.map(unpackCard); this._mazoLen = this._mazoCache.length; this._mazoDirty = false; }
        this.manoSeat = s.manoSeat ?? 0; this.turnoSeat = s.turnoSeat ?? 0; this.bazaStarterSeat = s.bazaStarterSeat ?? this.manoSeat;
        this.fase = s.fase || 'cantos'; this.envidoCantado = !!s.envidoCantado;
        this.rondaTerminada = !!s.rondaTerminada; this.partidoIniciado = !!s.partidoIniciado; this.partidoFinalizado = !!s.partidoFinalizado;
        this.puntosPartido = { jugador: s.puntosPartido?.jugador || 0, oponente: s.puntosPartido?.oponente || 0 };
        this.apuestaTruco = s.apuestaTruco ? { ...s.apuestaTruco } : { valor: 1, estado: 'nada', turnoCantar: 'ambos' };
        this.manosGanadas = s.manosGanadas ? { ...s.manosGanadas } : { jugador: 0, oponente: 0, empates: 0 };
        this.registroBazas = Array.isArray(s.registroBazas) ? s.registroBazas.slice() : [];
        this.config = s.config ? { ...s.config } : { limitePuntos: 30, nombreJugador: 'TÚ', nombreOponente: 'RIVAL', mostrarAyuda: false };
        this.mesaSlots = Array(this.numJugadores).fill(null);
        if (Array.isArray(s.mesaSlots)) for (let i = 0; i < Math.min(s.mesaSlots.length, this.numJugadores); i++) this.mesaSlots[i] = unpackCard(s.mesaSlots[i]);
        this.mesa = { jugador: this.mesaSlots[0] || null, oponente: this.mesaSlots[1] || null };
        if (Array.isArray(s.players)) this.players = s.players.map(p => ({ ...p, hand: (p.hand || []).map(unpackCard), initialHand: (p.initialHand || []).map(unpackCard) }));
        if (s.perfilRival) this.perfilRival = { ...s.perfilRival };
        if (s.memoriaRival) this.memoriaRival = { ...s.memoriaRival, cartasJugadasRival: (s.memoriaRival.cartasJugadasRival || []).slice() };
        if (s.memoriaPalos) this.memoriaPalos = { ...s.memoriaPalos };
    }

    serializarParaInvitado(extra) {
        const p0 = this.players[0], p1 = this.players[1], sl = this.mesaSlots, cfg = this.config;
        const h0L = p0 ? p0.hand.length : 0, h1 = p1 ? p1.hand : null, h1L = h1 ? h1.length : 0;
        const h10 = h1L > 0 ? h1[0] : null, h11 = h1L > 1 ? h1[1] : null, h12 = h1L > 2 ? h1[2] : null;
        const s0 = sl[0], s1 = sl[1], p1I0 = p1 ? p1.initialHand[0] : null;
        const mg = this.manosGanadas, pp = this.puntosPartido, ap = this.apuestaTruco, rb = this.registroBazas, rbL = rb.length;
        const pDirty = this._wirePrefixRonda !== this.idRonda || this._wCfg !== this._cfg || this._wMu !== this.muestra || this._wMano !== this.manoSeat || this._wMazoLen !== this._mazoLen || this._wP1I0 !== p1I0 || this._wNJ !== cfg.nombreJugador || this._wNO !== cfg.nombreOponente || this._wLim !== cfg.limitePuntos || this._wAyu !== !!cfg.mostrarAyuda;
        if (pDirty) {
            const p0I = HIDDEN_ARR_JSON[p0 ? p0.initialHand.length : 0], p1I = arrCardsJSON(p1 && p1.initialHand);
            const nj = fastStr(cfg.nombreJugador || 'TÚ'), no = fastStr(cfg.nombreOponente || 'RIVAL');
            const pz = this._cfg >= 0 ? CFG_PIEZAS_JSON[this._cfg] : JSON.stringify(this.piezasActivas);
            this._wirePrefix = `{"idRonda":${this.idRonda},"numJugadores":${this.numJugadores},"paloMuestra":${this.paloMuestra ? '"' + this.paloMuestra + '"' : 'null'},"muestra":${cardJSON(this.muestra)},"piezasActivas":${pz},"mazo":${HIDDEN_ARR_JSON[this._mazoLen]},"manoInicialJugador":${p0I},"manoInicialOponente":${p1I},"manoSeat":${NUM_STR[this.manoSeat]},"manoDelPartido":"${(this.manoSeat & 1) === 0 ? 'jugador' : 'oponente'}","config":{"limitePuntos":${cfg.limitePuntos},"nombreJugador":${nj},"nombreOponente":${no},"mostrarAyuda":${!!cfg.mostrarAyuda}}`;
            this._wireP0Head = `[{"id":"p0","seat":0,"team":0,"name":${nj},"isBot":false,"hand":`;
            this._wireP0Tail = `,"initialHand":${p0I}},{"id":"p1","seat":1,"team":1,"name":${no},"isBot":false,"hand":`;
            this._wireP1Tail = `,"initialHand":${p1I}}]`;
            this._wirePrefixRonda = this.idRonda; this._wCfg = this._cfg; this._wMu = this.muestra; this._wMano = this.manoSeat; this._wMazoLen = this._mazoLen; this._wP1I0 = p1I0;
            this._wNJ = cfg.nombreJugador; this._wNO = cfg.nombreOponente; this._wLim = cfg.limitePuntos; this._wAyu = !!cfg.mostrarAyuda;
            this._wH0L = -1; this._wBody = '';
        }
        const hDirty = pDirty || this._wH0L !== h0L || this._wH1L !== h1L || (h1L <= 3 && (this._wH10 !== h10 || this._wH11 !== h11 || this._wH12 !== h12)) || h1L > 3 || this._wS0 !== s0 || this._wS1 !== s1;
        if (hDirty) {
            const p0H = HIDDEN_ARR_JSON[h0L], p1H = arrCardsJSON(h1);
            const m0 = s0 ? (s0._json || cardJSON(s0)) : 'null', m1 = s1 ? (s1._json || cardJSON(s1)) : 'null';
            this._wireHands = `${this._wirePrefix},"manoJugador":${p0H},"manoOponente":${p1H},"mesa":{"jugador":${m0},"oponente":${m1}},"mesaSlots":[${m0},${m1}],"players":${this._wireP0Head}${p0H}${this._wireP0Tail}${p1H}${this._wireP1Tail}`;
            this._wH0L = h0L; this._wH1L = h1L; this._wH10 = h10; this._wH11 = h11; this._wH12 = h12; this._wS0 = s0; this._wS1 = s1;
            this._wBody = '';
        }
        if (!this._wBody || this._wRbL !== rbL || (rbL > 0 && (this._wRb0 !== rb[0] || (rbL > 1 && (this._wRb1 !== rb[1] || (rbL > 2 && this._wRb2 !== rb[2]))))) ||
            this._wMgJ !== mg.jugador || this._wMgO !== mg.oponente || this._wMgE !== mg.empates || this._wPpJ !== pp.jugador || this._wPpO !== pp.oponente ||
            this._wFase !== this.fase || this._wTurno !== this.turnoSeat || this._wBaza !== this.bazaStarterSeat ||
            this._wEnv !== this.envidoCantado || this._wRon !== this.rondaTerminada || this._wPIn !== this.partidoIniciado || this._wPFin !== this.partidoFinalizado ||
            this._wApV !== ap.valor || this._wApE !== ap.estado || this._wApT !== ap.turnoCantar) {
            const pj = pp.jugador <= 64 ? NUM_STR[pp.jugador] : pp.jugador, po = pp.oponente <= 64 ? NUM_STR[pp.oponente] : pp.oponente;
            this._wBody = `${this._wireHands},"registroBazas":${bazasJSON(rb)},"manosGanadas":{"jugador":${NUM_STR[mg.jugador]},"oponente":${NUM_STR[mg.oponente]},"empates":${NUM_STR[mg.empates]}},"puntosPartido":{"jugador":${pj},"oponente":${po}},"fase":"${this.fase}","turno":"${this.turnoSeat === 0 ? 'jugador' : 'oponente'}","turnoSeat":${NUM_STR[this.turnoSeat]},"bazaStarterSeat":${NUM_STR[this.bazaStarterSeat]},"envidoCantado":${this.envidoCantado},"rondaTerminada":${this.rondaTerminada},"partidoIniciado":${this.partidoIniciado},"partidoFinalizado":${this.partidoFinalizado},"apuestaTruco":{"valor":${NUM_STR[ap.valor]},"estado":"${ap.estado}","turnoCantar":"${ap.turnoCantar}"}`;
            this._wRbL = rbL; this._wRb0 = rb[0]; this._wRb1 = rb[1]; this._wRb2 = rb[2];
            this._wMgJ = mg.jugador; this._wMgO = mg.oponente; this._wMgE = mg.empates; this._wPpJ = pp.jugador; this._wPpO = pp.oponente;
            this._wFase = this.fase; this._wTurno = this.turnoSeat; this._wBaza = this.bazaStarterSeat;
            this._wEnv = this.envidoCantado; this._wRon = this.rondaTerminada; this._wPIn = this.partidoIniciado; this._wPFin = this.partidoFinalizado;
            this._wApV = ap.valor; this._wApE = ap.estado; this._wApT = ap.turnoCantar;
        }
        return extra && extra.timerStartTime ? `${this._wBody},"timerStartTime":${extra.timerStartTime}}` : `${this._wBody}}`;
    }

    exportarParaInvitado(extra) { return JSON.parse(this.serializarParaInvitado(extra)); }

    static aislarManoParaInvitado(g) {
        if (!g) return null;
        const flip = (v) => v === 'jugador' ? 'oponente' : v === 'oponente' ? 'jugador' : v;
        const tSeat = typeof g.turnoSeat === 'number' ? (g.turnoSeat === 0 ? 1 : 0) : (g.turno === 'jugador' ? 1 : 0);
        const mSeat = typeof g.manoSeat === 'number' ? (g.manoSeat === 0 ? 1 : 0) : (g.manoDelPartido === 'jugador' ? 1 : 0);
        const bSeat = typeof g.bazaStarterSeat === 'number' ? (g.bazaStarterSeat === 0 ? 1 : 0) : mSeat;
        const hG = (g.players?.[1]?.hand) || g.manoOponente || [], iG = (g.players?.[1]?.initialHand) || g.manoInicialOponente || [];
        const hH = (g.players?.[0]?.hand) || g.manoJugador || [], iH = (g.players?.[0]?.initialHand) || g.manoInicialJugador || [];
        const m0 = g.mesaSlots ? g.mesaSlots[1] : (g.mesa?.oponente || null), m1 = g.mesaSlots ? g.mesaSlots[0] : (g.mesa?.jugador || null);
        const nYo = g.config?.nombreOponente || 'TÚ', nRiv = g.config?.nombreJugador || 'RIVAL';
        return {
            ...g,
            players: [
                { ...(g.players?.[1]), id: 'p0', seat: 0, team: 0, name: nYo, isBot: false, hand: hG, initialHand: iG },
                { ...(g.players?.[0]), id: 'p1', seat: 1, team: 1, name: nRiv, isBot: false, hand: hH, initialHand: iH }
            ],
            manoJugador: hG, manoOponente: hH, manoInicialJugador: iG, manoInicialOponente: iH,
            mesaSlots: [m0, m1], mesa: { jugador: m0, oponente: m1 },
            puntosPartido: { jugador: g.puntosPartido?.oponente || 0, oponente: g.puntosPartido?.jugador || 0 },
            turnoSeat: tSeat, turno: tSeat === 0 ? 'jugador' : 'oponente',
            manoSeat: mSeat, manoDelPartido: mSeat === 0 ? 'jugador' : 'oponente', bazaStarterSeat: bSeat,
            registroBazas: (g.registroBazas || []).map(flip),
            manosGanadas: { jugador: g.manosGanadas?.oponente || 0, oponente: g.manosGanadas?.jugador || 0, empates: g.manosGanadas?.empates || 0 },
            apuestaTruco: { ...g.apuestaTruco, turnoCantar: flip(g.apuestaTruco?.turnoCantar || 'ambos') },
            config: { ...g.config, nombreJugador: nYo, nombreOponente: nRiv }
        };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Carta, GameStateManager, PALOS, VALORES, PODER_ESTANDAR };
