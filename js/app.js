// js/app.js — Controlador principal, render diferencial por regiones y flujo 1v1 / 2v2 / Red

const game = new GameStateManager();
window.game = game;
window.modoJuego = 'singleplayer';
window.isAwaitingStateSync = false;
window.isWinnerAlertShowing = false;
window.isAnimatingDeal = false;
window.isResolvingTrick = false;
window.isResolvingCanto = false;
window.florResuelta = false;
window.syncTimeout = null;

const TURN_TIME = 25;
let lastJugadorPts = 0;
let lastOponentePts = 0;
let turnTimerInterval = null;
let autoRepartirInterval = null;

const botDelay = () => new Promise(r => setTimeout(r, 1200 + Math.random() * 1000));
const playAudio = (k) => { if (window.audio && typeof window.audio.play === 'function') window.audio.play(k); };
const $ = (id) => document.getElementById(id);
const setDisp = (id, d) => { const e = $(id); if (e) e.style.display = d; };
const esRed = () => window.modoJuego === 'multiplayer';
const miManoIni = () => (game.manoInicialJugador && game.manoInicialJugador.length) ? game.manoInicialJugador : game.manoJugador;
const TOQUE_LABEL = { envido: 'Envido', real_envido: 'Real Envido', falta_envido: 'Falta Envido' };
const waitingAlert = (msg) => window.UI?.autoAlert ? window.UI.autoAlert(msg, 2800) : window.UI.alert(msg);

// Caché DOM y estado previo por regiones para evitar reflows innecesarios en frames estables
let _dom = null;
let _syncLocked = null;
let _repHidden = false;
let _isDraggingCard = false;
let _isPinching = false;

const _prevRender = {
    numPlayers: 0, ayuda: -1, deckStyle: '', backStyle: '',
    plyLen: -1, ply0: null, ply1: null, ply2: null, p0Pieza: false, p1Pieza: false, p2Pieza: false,
    oppLen1: -1, oppLen2: -1, oppLen3: -1,
    mesa0: null, mesa1: null, mesa2: null, mesa3: null, mesaAyuda: -1, mesaDeckStyle: '',
    deckN: 0, deckMano: -1, deckMuestra: null, deckAyuda: -1, deckCss: '',
    iniLen: -1, ini0: null, ini1: null, ini2: null, iniMuestra: null, iniPiezas: null, iniConFlor: null,
    calc: { puntos: 0, tieneFlor: false, tipo: '-' },
    ptsJ: -1, ptsO: -1, limite: -1, nameJ: '', nameO: '',
    btnMiTurno: null, btnHandLen: -1, btnEnvCant: null, btnFlor: null,
    btnTrucoEst: '', btnTrucoCant: '', btnRondaTerm: null, btnPartFin: null,
    bazasLen: -1, baza0: '', baza1: '', baza2: '',
    actIniciado: null, actFinalizado: null, actTerminada: null,
    actMiTurno: null, actModo: '', actOppName: '',
    betInic: null, betFin: null, betEst: '', betVal: 0, betTurnC: '', betEnv: null,
    sbN: 0, sbInic: null, sbTurno: -1, sbMano: -1, sbTerm: null, sbFin: null, sbNames: ''
};

function resetRenderCache() {
    _prevRender.numPlayers = 0;
    _prevRender.deckStyle = '';
    _prevRender.backStyle = '';
    _prevRender.plyLen = -1;
    _prevRender.oppLen1 = -1;
    _prevRender.mesaAyuda = -1;
    _prevRender.deckMano = -1;
    _prevRender.iniLen = -1;
    _prevRender.ptsJ = -1;
    _prevRender.nameJ = '';
    _prevRender.btnHandLen = -1;
    _prevRender.bazasLen = -1;
    _prevRender.actIniciado = null;
    _prevRender.actMiTurno = null;
    _prevRender.betInic = null;
    _prevRender.sbN = 0;
    _prevRender.sbInic = null;
}
window.resetRenderCache = resetRenderCache;

function getDOM() {
    if (_dom) return _dom;
    _dom = {
        table: document.querySelector('.table'),
        deckArea: document.querySelector('.deck-area'),
        plyHand: $('player-hand'),
        oppHand: $('opponent-hand'),
        partnerHand: $('partner-hand'),
        rivalL: $('rival-left-hand'),
        rivalR: $('rival-right-hand'),
        play2p: $('play-area'),
        play4p: $('play-area-4p'),
        mesaOpp: $('mesa-oponente'),
        mesaPly: $('mesa-jugador'),
        slots4p: [0, 1, 2, 3].map(s => $('slot-seat-' + s)),
        bazas: [1, 2, 3].map(i => $('baza-' + i)),
        envPts: $('envido-pts'),
        florPts: $('flor-pts'),
        lblJ: $('label-malas-buenas-jugador'),
        lblO: $('label-malas-buenas-oponente'),
        btnFlor: $('btn-flor'),
        btnEnv: $('btn-envido'),
        btnTruco: $('btn-truco'),
        btnMazo: $('btn-mazo'),
        btnRep: $('btn-repartir'),
        scJ: $('mini-score-yo'),
        scO: $('mini-score-rival'),
        nmJ: $('mini-name-yo'),
        nmO: $('mini-name-rival'),
        actions: $('actions-panel'),
        inicio: $('pantalla-inicio'),
        zoomStage: $('table-zoom-stage'),
        btnResetZoom: $('btn-reset-zoom'),
        betPill: $('bet-pill'),
        seatBadges: [0, 1, 2, 3].map(s => $('seat-badge-' + s))
    };
    return _dom;
}

function aplicarPreferenciasVisuales() {
    if (typeof Carta !== 'undefined') {
        Carta.activeDeck = game.config.deckStyle || 'tatu';
        Carta.activeBack = game.config.backStyle || 'tatu';
        if (typeof Carta.getBackImageUrl === 'function') {
            document.documentElement?.style?.setProperty?.('--card-back-url', `url('../${Carta.getBackImageUrl(Carta.activeBack)}')`);
        }
    }
    const tbl = getDOM().table || document.querySelector?.('.table');
    if (tbl?.dataset) tbl.dataset.felt = game.config.feltTheme || 'verde';
}
window.aplicarPreferenciasVisuales = aplicarPreferenciasVisuales;

(function cargarConfig() {
    try {
        const raw = typeof localStorage !== 'undefined' && localStorage.getItem('truco_user_config');
        if (!raw) { aplicarPreferenciasVisuales(); return; }
        const c = JSON.parse(raw);
        if (c.nombreJugador) game.config.nombreJugador = c.nombreJugador;
        if (c.nombreOponente) game.config.nombreOponente = c.nombreOponente;
        if ([15, 30, 40].includes(Number(c.limitePuntos))) game.config.limitePuntos = Number(c.limitePuntos);
        if (c.sonido !== undefined) window.audio?.setMuted?.(!c.sonido);
        if (c.volumen !== undefined) window.audio?.setVolume?.(c.volumen);
        if (c.musica !== undefined) window.audio?.setMusicEnabled?.(!!c.musica);
        if (c.vibracion !== undefined) game.config.vibration = !!c.vibracion;
        if (c.mostrarAyuda !== undefined) game.config.mostrarAyuda = !!c.mostrarAyuda;
        if (c.conFlor !== undefined) game.config.conFlor = c.conFlor !== false;
        if (['facil', 'media', 'dificil'].includes(c.dificultadIA)) game.config.dificultadIA = c.dificultadIA;
        if (['tatu', 'clasica'].includes(c.deckStyle)) game.config.deckStyle = c.deckStyle;
        if (['tatu', 'azul', 'rojo'].includes(c.backStyle)) game.config.backStyle = c.backStyle;
        if (['verde', 'azul', 'borgona', 'madera'].includes(c.feltTheme)) game.config.feltTheme = c.feltTheme;
        if (c.pinMarcador) {
            const m = $('mini-marcador');
            if (m) { m.dataset.manual = 'true'; m.classList.add('show-score'); }
            setDisp('ayudante-puntos', 'flex');
        }
    } catch (_) {}
    aplicarPreferenciasVisuales();
})();

window.ocultarBotonRepartir = function () {
    clearInterval(autoRepartirInterval);
    autoRepartirInterval = null;
    clearTimeout(window._finDeRondaTimeout);
    window._finDeRondaTimeout = null;
    const btn = _dom ? _dom.btnRep : $('btn-repartir');
    if (btn && btn.style.display !== 'none') btn.style.display = 'none';
    _repHidden = true;
};

window.resetTimer = function () {
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
    const c = $('turn-timer-container'), b = $('turn-timer-bar'), s = $('turn-timer-seconds');
    if (c && c.style.display !== 'none') c.style.display = 'none';
    if (b) b.style.width = '100%';
    if (s && s.style.display !== 'none') {
        s.style.display = 'none';
        s.innerText = `${TURN_TIME}s`;
        s.style.color = 'rgba(255,255,255,.7)';
    }
};

window.startTurnTimer = function (syncStart) {
    window.resetTimer();
    if (!esRed() || game.turnoSeat !== 0 || game.rondaTerminada || game.partidoFinalizado || !game.partidoIniciado) return;
    const serverNow = Date.now() + (window.serverTimeOffset || 0);
    let left = Math.max(0, TURN_TIME - Math.floor((serverNow - (syncStart || serverNow)) / 1000));
    const c = $('turn-timer-container'), b = $('turn-timer-bar'), s = $('turn-timer-seconds');
    if (c) c.style.display = 'block';
    if (s) {
        s.style.display = 'block';
        s.innerText = `${left}s`;
        s.style.color = left <= 5 ? 'rgba(231,76,60,.95)' : 'rgba(255,255,255,.7)';
    }
    if (b) {
        b.style.transition = 'none';
        b.style.width = `${(left / TURN_TIME) * 100}%`;
        if (left > 0) {
            setTimeout(() => {
                b.style.transition = `width ${left}s linear`;
                b.style.width = '0%';
            }, 50);
        }
    }
    turnTimerInterval = setInterval(() => {
        left--;
        if (s) {
            s.innerText = `${Math.max(0, left)}s`;
            s.style.color = left <= 5 ? 'rgba(231,76,60,.95)' : 'rgba(255,255,255,.7)';
        }
        if (left <= 0) {
            const mc = $('modal-custom');
            const blocked = window.isAwaitingStateSync || window.isAnimatingDeal || window.isResolvingTrick || (mc && mc.style.display === 'block');
            if (blocked) { left = 1; return; }
            window.resetTimer();
            if (game.manoJugador.length && game.turnoSeat === 0 && !game.rondaTerminada) {
                logJugada('⏳ Tiempo agotado. Carta al azar.', 'sistema');
                jugarUI(Math.floor(Math.random() * game.manoJugador.length)).catch(() => {});
            }
        }
    }, 1000);
};

window.mostrarMarcadorTemporal = function () {
    const m = $('mini-marcador');
    if (!m || m.dataset.manual === 'true') return;
    m.classList.add('show-score');
    clearTimeout(window.marcadorTimeout);
    window.marcadorTimeout = setTimeout(() => {
        if (m.dataset.manual !== 'true') m.classList.remove('show-score');
    }, 4500);
};

function drawFosforoGroupSVG(count) {
    const segs = [
        '<line x1="6" y1="28" x2="6" y2="6" stroke="#f6e58d" stroke-width="3" stroke-linecap="round"/><circle cx="6" cy="5.5" r="2.4" fill="#e74c3c"/>',
        '<line x1="8" y1="6" x2="28" y2="6" stroke="#f6e58d" stroke-width="3" stroke-linecap="round"/><circle cx="28.5" cy="6" r="2.4" fill="#e74c3c"/>',
        '<line x1="28" y1="8" x2="28" y2="28" stroke="#f6e58d" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="28.5" r="2.4" fill="#e74c3c"/>',
        '<line x1="26" y1="28" x2="6" y2="28" stroke="#f6e58d" stroke-width="3" stroke-linecap="round"/><circle cx="5.5" cy="28" r="2.4" fill="#e74c3c"/>',
        '<line x1="7" y1="27" x2="27" y2="7" stroke="#f6e58d" stroke-width="2.6" stroke-linecap="round"/><circle cx="27.2" cy="6.8" r="2.2" fill="#e74c3c"/>'
    ];
    return `<svg class="fosforo-svg" width="34" height="34" viewBox="0 0 34 34" aria-label="${count} puntos">${segs.slice(0, count).join('')}</svg>`;
}

function renderFosforosSVG(puntos, limite = 30) {
    const tot = Math.max(0, Math.floor(Number(puntos) || 0));
    const half = Math.ceil((Number(limite) || 30) / 2);
    const malas = Math.min(tot, half);
    const buenas = Math.max(0, tot - half);
    const renderZone = (n) => {
        if (!n) return '<span style="font-size:.74rem;color:#64748b">—</span>';
        const out = [];
        for (let r = n; r > 0; r -= 5) out.push(drawFosforoGroupSVG(Math.min(5, r)));
        return out.join('');
    };
    return `<div class="fosforo-section-lbl">Malas (${malas}/${half})</div><div class="fosforos-grid">${renderZone(malas)}</div><div class="fosforos-divider"></div><div class="fosforo-section-lbl">Buenas (${buenas}/${half})</div><div class="fosforos-grid">${renderZone(buenas)}</div>`;
}
window.renderFosforosSVG = renderFosforosSVG;

window.togglePinMarcador = function (on) {
    const m = $('mini-marcador');
    if (m) {
        m.dataset.manual = String(!!on);
        m.classList.toggle('show-score', !!on);
    }
    setDisp('ayudante-puntos', on ? 'flex' : 'none');
    try {
        const raw = localStorage.getItem('truco_user_config');
        const cfg = raw ? JSON.parse(raw) : {};
        cfg.pinMarcador = !!on;
        localStorage.setItem('truco_user_config', JSON.stringify(cfg));
    } catch (_) {}
};

window.toggleMarcadorGlobal = function (forceOpen) {
    const modal = $('modal-marcador');
    if (!modal) return;
    const show = typeof forceOpen === 'boolean' ? forceOpen : modal.style.display !== 'block';
    if (show) {
        const lim = game.config?.limitePuntos || 30;
        const nYo = game.config?.nombreJugador || 'TÚ';
        const nRiv = game.config?.nombreOponente || 'RIVAL';
        const mNameYo = $('fosforos-name-yo'); if (mNameYo) mNameYo.innerText = nYo;
        const mNameRiv = $('fosforos-name-rival'); if (mNameRiv) mNameRiv.innerText = nRiv;
        const ptsYo = $('fosforos-pts-yo'); if (ptsYo) ptsYo.innerText = String(game.puntosPartido.jugador);
        const ptsRiv = $('fosforos-pts-rival'); if (ptsRiv) ptsRiv.innerText = String(game.puntosPartido.oponente);
        const fYo = $('fosforos-jugador'); if (fYo) fYo.innerHTML = renderFosforosSVG(game.puntosPartido.jugador, lim);
        const fRiv = $('fosforos-oponente'); if (fRiv) fRiv.innerHTML = renderFosforosSVG(game.puntosPartido.oponente, lim);
        const info = $('marcador-info-ronda');
        if (info) {
            const manoName = game.players[game.manoSeat]?.name || (game.manoSeat === 0 ? nYo : nRiv);
            const betLbl = { nada: 'Sin canto (1 pt)', truco: 'Truco (2 pts)', retruco: 'Retruco (3 pts)', vale4: 'Vale 4 (4 pts)' }[game.apuestaTruco?.estado || 'nada'];
            info.innerText = `A ${lim} pts · ✋ Mano: ${manoName} · ${betLbl}`;
        }
        const pin = $('marcador-pin-toggle');
        if (pin) pin.checked = $('mini-marcador')?.dataset?.manual === 'true';
    }
    setDisp('modal-marcador', show ? 'block' : 'none');
    setDisp('overlay-marcador', show ? 'block' : 'none');
};
window.toggleScoreModal = () => window.toggleMarcadorGlobal();

if (typeof window.updateSyncUIState !== 'function') {
    window.updateSyncUIState = function () {
        const locked = Boolean(window.isAwaitingStateSync && esRed());
        if (locked === _syncLocked) return;
        _syncLocked = locked;
        getDOM().table?.classList.toggle('sync-locked', locked);
    };
}

function logJugada(texto, tipo = 'sistema') {
    const feed = $('game-feed');
    if (feed) {
        const msg = document.createElement('div');
        msg.className = `feed-msg ${tipo}`;
        msg.innerText = texto;
        feed.prepend(msg);
        setTimeout(() => {
            msg.style.opacity = '0';
            msg.style.transform = 'translateX(-20px)';
            setTimeout(() => msg.remove(), 500);
        }, 8000);
    }
    if (window.ChatManager?.registrarEventoMano && !(typeof texto === 'string' && texto.startsWith('💬 '))) {
        const cat = /FLOR|Flor|Envido|TRUCO|Truco|RETRUCO|VALE|QUIERO|No quiero|mazo/.test(texto) ? 'canto'
            : /baza|Baza|⚔️|⚖️/.test(texto) ? 'baza'
            : /Muestra|muestra|mezclas|reparta/.test(texto) ? 'muestra'
            : /partido|revancha|ganó|ganaste/.test(texto) ? 'ronda' : 'carta';
        const tit = { carta: 'Carta', canto: 'Canto / Grito', baza: 'Baza', muestra: 'Mesa', ronda: 'Mesa' }[cat];
        window.ChatManager.registrarEventoMano({
            tipo: cat,
            autor: tipo === 'propio' ? 'Tú' : tipo === 'rival' ? 'Rival' : 'Mesa',
            titulo: tit,
            detalle: texto,
            tiempo: Date.now()
        });
    }
}
window.logJugada = logJugada;
window.agregarLogChat = (autor, texto, mio) => logJugada(`💬 ${mio ? 'Tú' : (autor || 'Rival')}: ${texto}`, mio ? 'propio' : 'rival');

async function resolverChoqueFlores(pts0, n0, cnt0, pts1, n1, cnt1, canChoose) {
    const gana0 = pts0 > pts1 || (pts0 === pts1 && game.manoDelPartido === 'jugador');
    if (canChoose && window.UI?.options) {
        const resp = await window.UI.options(
            `🌸 ¡CHOQUE DE FLORES!<br>Tu equipo: ${pts0} (${n0}) · Rivales: ${pts1} (${n1})`,
            [
                { label: '¡Contra Flor! (6 pts)', value: 'contra_flor' },
                { label: '¡CONTRA FLOR AL RESTO!', value: 'contra', danger: true },
                { label: 'Con Flor me achico (ambos +3)', value: 'achico', neutral: true }
            ],
            '🌸 Choque de Flores'
        );
        if (resp === 'contra_flor' || resp === 'contra') {
            const p = resp === 'contra_flor' ? 6 : game.calcPuntosFalta();
            const label = resp === 'contra_flor' ? '¡CONTRA FLOR!' : '¡CONTRA FLOR AL RESTO!';
            playAudio(resp === 'contra_flor' ? 'contra_flor' : 'contra_flor_al_resto');
            window.shakeCards?.();
            if (gana0) {
                game.puntosPartido.jugador += p;
                await window.UI.alert(`🗣️ ${label} (${pts0} vs ${pts1})<br>¡Ganó tu equipo! (+${p} pts) 🌸`);
            } else {
                game.puntosPartido.oponente += p;
                await window.UI.alert(`🗣️ ${label} (${pts0} vs ${pts1})<br>¡Ganaron los rivales! (+${p} pts) 🤖`);
            }
            return;
        }
        playAudio('con_flor_me_achico');
    }
    await window.UI?.alert?.(`🌸 Choque de Flores (${pts0} vs ${pts1}). Ambos bandos cobran 3 pts por Flor.`);
    game.puntosPartido.jugador += cnt0 * 3;
    game.puntosPartido.oponente += cnt1 * 3;
}

async function resolverFlorSingleplayer() {
    if (esRed() || game.config?.conFlor === false || game.envidoCantado || window.florResuelta || game.rondaTerminada || game.partidoFinalizado) return;
    if (!game.players || game.players.length < 2 || !game.players.every(p => p.hand?.length === 3)) return;
    const flores = game.players.map((p, idx) => {
        const c = game.calcularPuntosEnvidoFlor(p.initialHand?.length === 3 ? p.initialHand : p.hand);
        return { seat: idx, team: p.team, name: p.name, tieneFlor: c.tieneFlor, puntos: c.puntos };
    }).filter(f => f.tieneFlor);
    if (!flores.length) return;

    window.florResuelta = true;
    game.envidoCantado = true;
    playAudio('flor');

    const f0 = flores.filter(f => f.team === 0);
    const f1 = flores.filter(f => f.team === 1);
    if (f0.length && !f1.length) {
        const pts = f0.length * 3, nom = f0.map(f => f.name).join(' y ');
        logJugada(`🌸 ${nom}: ¡FLOR! (+${pts} pts)`, 'propio');
        game.puntosPartido.jugador += pts;
        if (f0.some(f => f.seat === 0)) window.StatsManager?.recordEvent?.('flor');
        await window.UI?.alert?.(`🌸 ¡FLOR en tu equipo (${nom})! (+${pts} pts)`);
    } else if (f1.length && !f0.length) {
        const pts = f1.length * 3, nom = f1.map(f => f.name).join(' y ');
        logJugada(`🤖 ${nom}: ¡FLOR! (+${pts} pts)`, 'rival');
        game.puntosPartido.oponente += pts;
        await window.UI?.alert?.(`🤖 ${nom} tienen FLOR (+${pts} pts).`);
    } else {
        logJugada('🌸 ¡CHOQUE DE FLORES!', 'sistema');
        const m0 = f0.reduce((a, b) => b.puntos > a.puntos ? b : a, f0[0]);
        const m1 = f1.reduce((a, b) => b.puntos > a.puntos ? b : a, f1[0]);
        if (f0.some(f => f.seat === 0)) window.StatsManager?.recordEvent?.('flor');
        await resolverChoqueFlores(m0.puntos, m0.name, f0.length, m1.puntos, m1.name, f1.length, f0.some(f => f.seat === 0));
    }
    if (await verificarLimitesPartido()) return;
    game.fase = 'truco';
    renderJuego();
}

async function resolverToqueEnvido(chain, iniciador) {
    const rid = game.idRonda;
    const falta = game.calcPuntosFalta();
    const tus = game.calcularMejorEnvidoEquipo(0).puntos;
    const mis = game.calcularMejorEnvidoEquipo(1).puntos;
    let turno = iniciador === 'jugador' ? 'oponente' : 'jugador';

    const mostrar = async (pts, lbl) => {
        window.shakeCards?.();
        game.recordarPuntosRival(tus, false);
        game.analizarBluff(tus, iniciador === 'jugador');
        const gana = tus > mis || (tus === mis && game.manoDelPartido === 'jugador');
        if (gana) {
            game.puntosPartido.jugador += pts;
            window.StatsManager?.recordEvent?.('envido_win', tus);
            logJugada(`¡Ganaste el ${lbl} (${tus} vs ${mis})! (+${pts} pts)`, 'propio');
            await window.UI.alert(`¡Ganaste el ${lbl}! (${tus} vs ${mis}) (+${pts} Pts)`);
        } else {
            game.puntosPartido.oponente += pts;
            logJugada(`Perdiste el ${lbl} (${tus} vs ${mis}). (+${pts} pts IA)`, 'rival');
            await window.UI.alert(`Perdiste el ${lbl} (${tus} vs ${mis}) (+${pts} Pts IA)`);
        }
    };

    while (true) {
        if (game.idRonda !== rid || game.rondaTerminada || game.partidoFinalizado) return;
        const last = chain[chain.length - 1];
        const lbl = TOQUE_LABEL[last] || 'Envido';
        const pAcc = GameStateManager.calcularPuntosEnvidoCadena(chain, true, falta);
        const pRej = GameStateManager.calcularPuntosEnvidoCadena(chain, false, falta);

        if (turno === 'oponente') {
            const dec = game.decidirEnvido(last, mis, game.puntosPartido.jugador - game.puntosPartido.oponente);
            await botDelay();
            if (game.idRonda !== rid || game.rondaTerminada || game.partidoFinalizado) return;
            if (dec === 'no') {
                playAudio(pRej > 1 ? 'son_buenas' : 'no_quiero');
                game.puntosPartido.jugador += pRej;
                logJugada(`🤖 Rival: No quiso (+${pRej} pts)`, 'propio');
                await window.UI.alert(`🤖 Rival: No quiero. (+${pRej} Pts)`);
                return;
            }
            if ((dec === 'real' || dec === 'falta') && last !== 'falta_envido') {
                const nxt = (last === 'real_envido' || dec === 'falta') ? 'falta_envido' : 'real_envido';
                chain.push(nxt);
                playAudio(nxt);
                logJugada(`🤖 Rival: ¡${TOQUE_LABEL[nxt].toUpperCase()}!`, 'rival');
                turno = 'jugador';
                continue;
            }
            playAudio('quiero');
            await window.UI.alert(`🤖 Rival: ¡QUIERO con ${mis}!`);
            await mostrar(pAcc, lbl);
            return;
        }

        const opts = [
            { label: `¡Quiero! (${pAcc} pts)`, value: 'quiero', success: true, primary: true },
            { label: `No quiero (+${pRej} pts IA)`, value: 'no_quiero', neutral: true }
        ];
        if (last === 'envido') {
            if (chain.length === 1) opts.push({ label: '¡Envido! (4 pts)', value: 'envido' });
            opts.push({ label: `¡Real Envido! (${chain.length === 1 ? 5 : 7} pts)`, value: 'real_envido' }, { label: `¡Falta Envido! (${falta} pts)`, value: 'falta_envido', danger: true });
        } else if (last === 'real_envido') {
            opts.push({ label: `¡Falta Envido! (${falta} pts)`, value: 'falta_envido', danger: true });
        }

        const resp = await window.UI.options(`🤖 IA: ¡${lbl}!<br>Tus puntos: ${tus}`, opts, lbl);
        if (game.idRonda !== rid || game.rondaTerminada || game.partidoFinalizado) return;
        if (resp === 'quiero') {
            playAudio('quiero');
            await mostrar(pAcc, lbl);
            return;
        }
        if (resp === 'envido' || resp === 'real_envido' || resp === 'falta_envido') {
            chain.push(resp);
            playAudio(resp);
            logJugada(`🗣️ ¡${TOQUE_LABEL[resp].toUpperCase()}!`, 'propio');
            await waitingAlert(`🗣️ Tú: ¡${TOQUE_LABEL[resp].toUpperCase()}!`);
            turno = 'oponente';
            continue;
        }
        playAudio(pRej > 1 ? 'son_buenas' : 'no_quiero');
        game.puntosPartido.oponente += pRej;
        logJugada(`No quisiste el ${lbl} (+${pRej} pts IA)`, 'propio');
        await window.UI.alert(`No quisiste el ${lbl}. (+${pRej} Pts IA)`);
        return;
    }
}

window.iniciarSolo = function (num = 2) {
    try {
        window.ocultarBotonRepartir();
        window.toggleLastTrickPopover?.(false);
        if (typeof borrarSesionLocal === 'function') borrarSesionLocal();
        setDisp('pantalla-inicio', 'none');
        window.modoJuego = 'singleplayer';
        window.isAwaitingStateSync = false;
        window.isResolvingCanto = false;
        window.isResolvingTrick = false;
        window.isWinnerAlertShowing = false;
        window.updateSyncUIState?.();
        game.partidoIniciado = false;
        window.TableZoom?.reset?.();
        aplicarPreferenciasVisuales();
        game.configurarJugadores(num);
        game.iniciarRonda();
        resetRenderCache();
        setDisp('actions-panel', window.innerWidth <= 768 ? 'flex' : 'block');
        const ct = $('btn-chat-toggle');
        if (ct) { ct.style.display = 'inline-flex'; ct.classList.remove('hidden'); }
        window.ChatManager?.habilitarChat?.(true, null);
        logJugada(num === 4 ? '👥 ¡Partida en Parejas (2 vs 2)!' : '🧉 ¡Suerte en el paño, gurí!', 'sistema');
        window.animarReparto();
    } catch (err) {
        console.error(err);
        window.isAnimatingDeal = false;
        renderJuego();
    }
};

let _inspectTimer = null;
function hideCardInspect() {
    clearTimeout(_inspectTimer);
    _inspectTimer = null;
    const tip = $('card-inspect-tip');
    if (tip) { tip.style.display = 'none'; tip.classList.add('hidden'); }
}

function showCardInspect(carta) {
    const tip = $('card-inspect-tip');
    if (!tip || !carta || carta.oculto) return;
    const nom = typeof carta.getNombreCriollo === 'function'
        ? carta.getNombreCriollo(game.paloMuestra, game.piezasActivas)
        : `${carta.valor} de ${carta.palo}`;
    const cat = GameStateManager.getCardCategory(carta);
    const esc = window.escapeHTML || String;
    tip.innerHTML = `<strong>${esc(nom)}</strong> · ${esc(cat)} · Envido: <b style="color:var(--gold)">${Number(carta.puntosEnvido) || 0}</b>`;
    tip.classList.remove('hidden');
    tip.style.display = 'block';
    clearTimeout(_inspectTimer);
    _inspectTimer = setTimeout(hideCardInspect, 2400);
}

function crearCartaDOM(carta, bocaAbajo = false, isMuestra = false) {
    const div = document.createElement('div');
    div.className = 'card pixel-card' + (bocaAbajo ? ' card-facedown' : '') + (isMuestra ? ' card-muestra' : '');
    if (!bocaAbajo && carta) {
        div.style.cssText = `background-image:url("${Carta.getImageUrl(carta)}");background-size:100% 100%;background-position:center;background-color:transparent`;
        if (carta.esPieza && game.config?.mostrarAyuda) {
            div.classList.add('pieza-glowing');
            const tag = document.createElement('div');
            tag.className = 'pieza-label-pixel';
            tag.innerText = 'PIEZA';
            div.appendChild(tag);
        }
        div.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            showCardInspect(carta);
        });
        let pressTimer = null, px = 0, py = 0;
        div.addEventListener('pointerdown', (e) => {
            px = e.clientX; py = e.clientY;
            clearTimeout(pressTimer);
            pressTimer = setTimeout(() => { if (!_isDraggingCard && !_isPinching) showCardInspect(carta); }, 450);
        });
        div.addEventListener('pointermove', (e) => {
            if (pressTimer && Math.hypot(e.clientX - px, e.clientY - py) >= 7) { clearTimeout(pressTimer); pressTimer = null; }
        });
        const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
        div.addEventListener('pointerup', cancelPress);
        div.addEventListener('pointercancel', cancelPress);
    }
    return div;
}

function aplicarClasesMazo(el) {
    const d = (game.manoSeat + game.numJugadores - 1) % game.numJugadores;
    el.className = `deck-area deck-seat-${d}${game.numJugadores === 4 ? ' deck-4p' : ''}${d === 0 ? ' deck-mi-derecha' : (d === 2 || (game.numJugadores === 2 && d === 1)) ? ' deck-su-derecha' : ''}`;
}

window.animarReparto = async function () {
    window.ocultarBotonRepartir();
    window.toggleLastTrickPopover?.(false);
    hideCardInspect();
    if (window.isAnimatingDeal) return;
    window.isAnimatingDeal = true;
    const d = getDOM();
    try {
        [d.oppHand, d.plyHand, d.partnerHand, d.rivalL, d.rivalR].forEach(e => { if (e) e.innerHTML = ''; });
        if (d.deckArea) {
            d.deckArea.innerHTML = '';
            aplicarClasesMazo(d.deckArea);
            const mv = document.createElement('div');
            mv.className = 'card pixel-card card-deck';
            d.deckArea.appendChild(mv);
        }
        const is4 = game.numJugadores === 4;
        [d.partnerHand, d.rivalL, d.rivalR, d.play4p].forEach(e => { if (e) e.style.display = is4 ? 'flex' : 'none'; });
        [d.oppHand, d.play2p].forEach(e => { if (e) e.style.display = is4 ? 'none' : 'flex'; });

        if (is4) {
            const hosts = [d.plyHand, d.rivalR, d.partnerHand, d.rivalL];
            for (let r = 0; r < 3; r++) {
                for (let s = 0; s < 4; s++) {
                    const seat = (game.manoSeat + s) & 3;
                    const c = game.players[seat]?.hand[r];
                    const host = hosts[seat];
                    playAudio('card-deal');
                    if (c && host) {
                        const cd = crearCartaDOM(c, seat !== 0);
                        cd.classList.add('animate-deal', `fan-3-${r}`);
                        if (seat === 0) cd.addEventListener('click', () => jugarUI(r));
                        host.appendChild(cd);
                    }
                    await new Promise(res => setTimeout(res, 120));
                }
            }
        } else {
            for (let i = 0; i < 3; i++) {
                playAudio('card-deal');
                const c0 = game.manoJugador[i], c1 = game.manoOponente[i];
                if (c0 && d.plyHand) {
                    const cd = crearCartaDOM(c0, false);
                    cd.classList.add('animate-deal', `fan-3-${i}`);
                    cd.addEventListener('click', () => jugarUI(i));
                    d.plyHand.appendChild(cd);
                }
                if (c1 && d.oppHand) {
                    const co = crearCartaDOM(c1, true);
                    co.classList.add('animate-deal', `fan-3-${i}`);
                    d.oppHand.appendChild(co);
                }
                await new Promise(res => setTimeout(res, 200));
            }
        }
        if (game.muestra && d.deckArea) {
            playAudio('card-play');
            const m = crearCartaDOM(game.muestra, false, true);
            m.classList.add('appearing');
            d.deckArea.insertBefore(m, d.deckArea.firstChild);
        }
    } catch (e) {
        console.error(e);
    } finally {
        window.ocultarBotonRepartir();
        window.isAnimatingDeal = false;
        resetRenderCache();
        _prevRender.deckN = game.numJugadores;
        _prevRender.deckMano = game.manoSeat;
        _prevRender.deckMuestra = game.muestra;
        _prevRender.deckAyuda = game.config.mostrarAyuda ? 1 : 0;
        renderJuego();
    }
    if (!esRed()) {
        try {
            await resolverFlorSingleplayer();
            if (game.turnoSeat !== 0 && !game.rondaTerminada && !game.partidoFinalizado) {
                setTimeout(() => jugarBot(), 600);
            }
        } catch (e) {
            console.error(e);
        }
    }
};

window.shakeCards = () => document.querySelectorAll('.card').forEach(c => {
    c.classList.remove('shake');
    void c.offsetWidth;
    c.classList.add('shake');
    setTimeout(() => c.classList.remove('shake'), 800);
});

function habilitarArrastreYJuego(cardDOM, index, myCards, plyHandEl) {
    let sx = 0, sy = 0, drag = false, dragged = false, slot = index, pid = null, centers = [], shift = 0, sibs = [];

    cardDOM.addEventListener('pointerdown', (e) => {
        if ((e.pointerType === 'mouse' && e.button !== 0) || window.isAnimatingDeal || _isPinching) return;
        sx = e.clientX; sy = e.clientY;
        drag = dragged = false;
        slot = index;
        pid = e.pointerId;
        const z = window.TableZoom ? window.TableZoom.getState().zoom : 1;
        sibs = Array.from(plyHandEl.children).filter(el => el.classList.contains('card'));
        const rects = sibs.map(el => el.getBoundingClientRect());
        centers = rects.map(r => r.left + r.width / 2);
        shift = (centers.length > 1 ? Math.max(40 * z, Math.abs(centers[1] - centers[0])) : ((rects[0]?.width || 96 * z) - 12 * z)) / z;
        try { cardDOM.setPointerCapture(e.pointerId); } catch (_) {}
    });

    cardDOM.addEventListener('pointermove', (e) => {
        if (pid === null || e.pointerId !== pid) return;
        if (_isPinching) {
            pid = null; drag = false; _isDraggingCard = false;
            cardDOM.classList.remove('is-dragging'); cardDOM.style.transform = '';
            sibs.forEach(s => { s.style.transform = ''; s.style.transition = ''; });
            return;
        }
        const z = window.TableZoom ? window.TableZoom.getState().zoom : 1;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!drag && Math.hypot(dx, dy) >= 7) {
            drag = dragged = true;
            _isDraggingCard = true;
            hideCardInspect();
            cardDOM.classList.add('is-dragging');
            navigator.vibrate?.(10);
        }
        if (!drag) return;
        cardDOM.style.transform = `translate3d(${dx / z}px,${(dy / z) - 12}px,0) scale(1.1) rotate(${(dx / z) * 0.04}deg)`;
        const cx = (centers[index] || 0) + dx;
        let near = index, best = Infinity;
        centers.forEach((c, i) => {
            const dist = Math.abs(cx - c);
            if (dist < best) { best = dist; near = i; }
        });
        if (near !== slot) {
            slot = near;
            sibs.forEach((s, i) => {
                if (i === index) return;
                s.style.transition = 'transform .2s cubic-bezier(.2,.9,.3,1)';
                s.style.transform = (index < slot && i > index && i <= slot)
                    ? `translateX(-${shift}px)`
                    : (index > slot && i >= slot && i < index) ? `translateX(${shift}px)` : '';
            });
        }
    });

    const end = (e) => {
        if (pid === null || e.pointerId !== pid) return;
        try { cardDOM.releasePointerCapture(e.pointerId); } catch (_) {}
        pid = null;
        if (!drag) return;
        const dy = e.clientY - sy;
        _isDraggingCard = false;
        cardDOM.classList.remove('is-dragging');
        cardDOM.style.transform = '';
        sibs.forEach(s => { s.style.transform = ''; s.style.transition = ''; });
        if (slot !== index && slot >= 0 && slot < myCards.length) {
            const [mv] = myCards.splice(index, 1);
            myCards.splice(slot, 0, mv);
            if (game.players[0]) game.players[0].hand = myCards;
            game.manoJugador = myCards;
            playAudio('card-play');
            renderJuego();
        } else if (dy < -80 && game.turnoSeat === 0 && !game.rondaTerminada && !window.isAwaitingStateSync) {
            jugarUI(index);
        } else {
            renderJuego();
        }
        dragged = true;
        drag = false;
        setTimeout(() => { dragged = false; }, 350);
    };

    cardDOM.addEventListener('pointerup', end);
    cardDOM.addEventListener('pointercancel', end);
    cardDOM.addEventListener('click', (e) => {
        if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); return; }
        jugarUI(index);
    });
}

function renderBackHand(el, cards) {
    if (!el) return;
    el.style.display = 'flex';
    el.innerHTML = '';
    for (let i = 0, n = cards.length; i < n; i++) {
        const cd = crearCartaDOM(cards[i], true);
        cd.classList.add(`fan-${n}-${i}`);
        el.appendChild(cd);
    }
}

/**
 * Sincroniza la UI con GameStateManager actualizando únicamente las regiones cuyo estado primitivo cambió.
 */
function renderJuego() {
    window.renderJuego = renderJuego;
    window.updateSyncUIState?.();
    if (window.isAnimatingDeal) return;

    const d = getDOM();
    const pr = _prevRender;
    if (!GameStateManager.debeMostrarRepartir(game) && !_repHidden) window.ocultarBotonRepartir();

    const n = game.numJugadores;
    const ayu = game.config.mostrarAyuda ? 1 : 0;
    const conFlor = game.config.conFlor !== false;
    const deckStyle = typeof Carta !== 'undefined' ? (Carta.activeDeck || 'tatu') : 'tatu';
    const backStyle = typeof Carta !== 'undefined' ? (Carta.activeBack || 'tatu') : 'tatu';
    const ps = game.players;
    const my = ps[0]?.hand || game.manoJugador || [];
    const hLen = my.length;
    const h0 = my[0] || null, h1 = my[1] || null, h2 = my[2] || null;
    const p0 = !!(h0 && h0.esPieza), p1 = !!(h1 && h1.esPieza), p2 = !!(h2 && h2.esPieza);
    const o1 = (ps[1]?.hand || game.manoOponente || []).length;
    const o2 = n === 4 ? (ps[2]?.hand?.length || 0) : 0;
    const o3 = n === 4 ? (ps[3]?.hand?.length || 0) : 0;

    // 1. Manos de oponentes y layout 2P/4P
    if (pr.numPlayers !== n || pr.backStyle !== backStyle || pr.oppLen1 !== o1 || pr.oppLen2 !== o2 || pr.oppLen3 !== o3) {
        pr.numPlayers = n;
        pr.backStyle = backStyle;
        pr.oppLen1 = o1;
        pr.oppLen2 = o2;
        pr.oppLen3 = o3;
        if (n === 4) {
            if (d.oppHand) d.oppHand.style.display = 'none';
            if (d.play2p) d.play2p.style.display = 'none';
            if (d.play4p) d.play4p.style.display = 'flex';
            renderBackHand(d.partnerHand, ps[2]?.hand || []);
            renderBackHand(d.rivalR, ps[1]?.hand || []);
            renderBackHand(d.rivalL, ps[3]?.hand || []);
        } else {
            if (d.partnerHand) d.partnerHand.style.display = 'none';
            if (d.rivalL) d.rivalL.style.display = 'none';
            if (d.rivalR) d.rivalR.style.display = 'none';
            if (d.play4p) d.play4p.style.display = 'none';
            if (d.play2p) d.play2p.style.display = 'flex';
            renderBackHand(d.oppHand, ps[1]?.hand || game.manoOponente || []);
        }
    }

    // 2. Mano del jugador (preserva arrastre activo si el rival juega en red)
    if (!_isDraggingCard && (pr.ayuda !== ayu || pr.deckStyle !== deckStyle || pr.plyLen !== hLen || pr.ply0 !== h0 || pr.ply1 !== h1 || pr.ply2 !== h2 ||
        pr.p0Pieza !== p0 || pr.p1Pieza !== p1 || pr.p2Pieza !== p2)) {
        pr.ayuda = ayu;
        pr.deckStyle = deckStyle;
        pr.plyLen = hLen;
        pr.ply0 = h0; pr.ply1 = h1; pr.ply2 = h2;
        pr.p0Pieza = p0; pr.p1Pieza = p1; pr.p2Pieza = p2;
        if (d.plyHand) {
            d.plyHand.innerHTML = '';
            for (let i = 0; i < hLen; i++) {
                const cd = crearCartaDOM(my[i], false);
                cd.classList.add(`fan-${hLen}-${i}`);
                cd.dataset.index = i;
                habilitarArrastreYJuego(cd, i, my, d.plyHand);
                d.plyHand.appendChild(cd);
            }
        }
    }

    // 3. Cartas jugadas en mesa
    const sl = game.mesaSlots;
    const m0 = sl[0] || game.mesa?.jugador || null;
    const m1 = sl[1] || game.mesa?.oponente || null;
    const m2 = n === 4 ? (sl[2] || null) : null;
    const m3 = n === 4 ? (sl[3] || null) : null;
    if (pr.mesaAyuda !== ayu || pr.mesaDeckStyle !== deckStyle || pr.mesa0 !== m0 || pr.mesa1 !== m1 || pr.mesa2 !== m2 || pr.mesa3 !== m3) {
        pr.mesaAyuda = ayu;
        pr.mesaDeckStyle = deckStyle;
        pr.mesa0 = m0; pr.mesa1 = m1; pr.mesa2 = m2; pr.mesa3 = m3;
        if (n === 4) {
            for (let s = 0; s < 4; s++) {
                const el = d.slots4p[s];
                if (el) {
                    el.innerHTML = '';
                    if (sl[s]) { const cd = crearCartaDOM(sl[s]); cd.classList.add('card-played-enter'); el.appendChild(cd); }
                }
            }
        } else {
            if (d.mesaOpp) { d.mesaOpp.innerHTML = ''; if (m1) { const cd = crearCartaDOM(m1); cd.classList.add('card-played-enter'); d.mesaOpp.appendChild(cd); } }
            if (d.mesaPly) { d.mesaPly.innerHTML = ''; if (m0) { const cd = crearCartaDOM(m0); cd.classList.add('card-played-enter'); d.mesaPly.appendChild(cd); } }
        }
    }

    // 4. Mazo y Muestra
    const mu = game.muestra;
    const deckKey = deckStyle + '|' + backStyle;
    if ((pr.deckN !== n || pr.deckMano !== game.manoSeat || pr.deckMuestra !== mu || pr.deckAyuda !== ayu || pr.deckCss !== deckKey) && d.deckArea) {
        pr.deckN = n; pr.deckMano = game.manoSeat; pr.deckMuestra = mu; pr.deckAyuda = ayu; pr.deckCss = deckKey;
        d.deckArea.innerHTML = '';
        aplicarClasesMazo(d.deckArea);
        if (mu) d.deckArea.appendChild(crearCartaDOM(mu, false, true));
        const mazo = crearCartaDOM(null, true);
        mazo.classList.remove('card-facedown');
        mazo.classList.add('card-deck');
        d.deckArea.appendChild(mazo);
    }

    // 5. Ayudante de puntos (se recalcula también si cambia muestra, piezasActivas o conFlor)
    const ini = miManoIni();
    const iLen = ini.length, i0 = ini[0] || null, i1 = ini[1] || null, i2 = ini[2] || null;
    if (pr.iniLen !== iLen || pr.ini0 !== i0 || pr.ini1 !== i1 || pr.ini2 !== i2 ||
        pr.iniMuestra !== mu || pr.iniPiezas !== game.piezasActivas || pr.iniConFlor !== conFlor) {
        pr.iniLen = iLen; pr.ini0 = i0; pr.ini1 = i1; pr.ini2 = i2;
        pr.iniMuestra = mu; pr.iniPiezas = game.piezasActivas; pr.iniConFlor = conFlor;
        pr.calc = game.calcularPuntosEnvidoFlor(ini);
        if (d.envPts) d.envPts.innerText = `${pr.calc.puntos} pts (${pr.calc.tipo})`;
        if (d.florPts) d.florPts.innerText = conFlor ? (pr.calc.tieneFlor ? 'Sí (Obligatorio)' : 'No') : 'Desactivada';
    }
    const calc = pr.calc;
    const effectiveFlor = conFlor && calc.tieneFlor;

    // 6. Marcador
    const ptsJ = game.puntosPartido.jugador, ptsO = game.puntosPartido.oponente, lim = game.config.limitePuntos;
    if (pr.ptsJ !== ptsJ || pr.ptsO !== ptsO || pr.limite !== lim) {
        pr.ptsJ = ptsJ; pr.ptsO = ptsO; pr.limite = lim;
        if (d.lblJ) d.lblJ.innerText = ptsJ < lim / 2 ? 'MALAS' : 'BUENAS';
        if (d.lblO) d.lblO.innerText = ptsO < lim / 2 ? 'MALAS' : 'BUENAS';
        if (d.scJ) d.scJ.innerText = ptsJ;
        if (d.scO) d.scO.innerText = ptsO;
        if ((ptsJ >= lim || ptsO >= lim) && !game.partidoFinalizado) setTimeout(verificarLimitesPartido, 300);
        if (ptsJ !== lastJugadorPts || ptsO !== lastOponentePts) {
            lastJugadorPts = ptsJ; lastOponentePts = ptsO;
            if (game.partidoIniciado) window.mostrarMarcadorTemporal();
        }
    }

    if (pr.nameJ !== game.config.nombreJugador || pr.nameO !== game.config.nombreOponente) {
        pr.nameJ = game.config.nombreJugador;
        pr.nameO = game.config.nombreOponente;
        if (d.nmJ) d.nmJ.innerText = pr.nameJ;
        if (d.nmO) d.nmO.innerText = pr.nameO;
    }

    // 7. Botones de cantos / acciones
    const esMi = game.turnoSeat === 0;
    const ap = game.apuestaTruco;
    const roundBlocked = Boolean(game.rondaTerminada || game.partidoFinalizado);
    if (pr.btnMiTurno !== esMi || pr.btnHandLen !== hLen || pr.btnEnvCant !== game.envidoCantado ||
        pr.btnFlor !== effectiveFlor || pr.btnTrucoEst !== ap.estado || pr.btnTrucoCant !== ap.turnoCantar ||
        pr.btnRondaTerm !== game.rondaTerminada || pr.btnPartFin !== game.partidoFinalizado) {
        pr.btnMiTurno = esMi; pr.btnHandLen = hLen; pr.btnEnvCant = game.envidoCantado;
        pr.btnFlor = effectiveFlor; pr.btnTrucoEst = ap.estado; pr.btnTrucoCant = ap.turnoCantar;
        pr.btnRondaTerm = game.rondaTerminada; pr.btnPartFin = game.partidoFinalizado;

        if (d.btnFlor && d.btnEnv) {
            if (!roundBlocked && hLen === 3 && !game.envidoCantado) {
                d.btnFlor.style.display = effectiveFlor ? 'block' : 'none';
                d.btnEnv.style.display = effectiveFlor ? 'none' : 'block';
                d.btnFlor.style.opacity = esMi ? '1' : '0.7';
                d.btnEnv.style.opacity = esMi ? '1' : '0.5';
                d.btnEnv.style.filter = esMi ? 'none' : 'grayscale(80%)';
            } else {
                d.btnFlor.style.display = d.btnEnv.style.display = 'none';
            }
        }
        if (d.btnTruco) {
            const bloq = roundBlocked || !esMi || ap.turnoCantar === 'oponente' || ap.estado === 'vale4';
            d.btnTruco.style.opacity = bloq ? '0.4' : '1';
            d.btnTruco.style.filter = bloq ? 'grayscale(100%)' : 'none';
            d.btnTruco.style.pointerEvents = bloq ? 'none' : 'auto';
            const lbl = { nada: '¡TRUCO!', truco: '¡RETRUCO!', retruco: '¡VALE 4!' }[ap.estado];
            if (lbl) d.btnTruco.innerText = lbl;
        }
        if (d.btnMazo) {
            d.btnMazo.style.opacity = roundBlocked ? '0.4' : '1';
            d.btnMazo.style.pointerEvents = roundBlocked ? 'none' : 'auto';
        }
    }

    // 8. Indicador de bazas
    const rb = game.registroBazas, bLen = rb.length;
    if (pr.bazasLen !== bLen || pr.baza0 !== rb[0] || pr.baza1 !== rb[1] || pr.baza2 !== rb[2]) {
        pr.bazasLen = bLen; pr.baza0 = rb[0]; pr.baza1 = rb[1]; pr.baza2 = rb[2];
        for (let i = 0; i < 3; i++) {
            const b = rb[i];
            if (d.bazas[i]) {
                d.bazas[i].className = 'baza-slot' + (b === 'jugador' ? ' baza-p' : b === 'oponente' ? ' baza-o' : b === 'empate' ? ' baza-e' : '');
            }
        }
    }

    // 9. Estado de turno en red y visibilidad del panel
    if (pr.actIniciado !== game.partidoIniciado || pr.actFinalizado !== game.partidoFinalizado ||
        pr.actTerminada !== game.rondaTerminada || pr.actMiTurno !== esMi ||
        pr.actModo !== window.modoJuego || pr.actOppName !== game.config.nombreOponente) {
        pr.actIniciado = game.partidoIniciado; pr.actFinalizado = game.partidoFinalizado;
        pr.actTerminada = game.rondaTerminada; pr.actMiTurno = esMi;
        pr.actModo = window.modoJuego; pr.actOppName = game.config.nombreOponente;

        const isIni = Boolean(d.inicio && d.inicio.style.display !== 'none');
        if (d.actions) {
            d.actions.style.display = (isIni || !game.partidoIniciado)
                ? 'none'
                : (window.innerWidth <= 768 ? 'flex' : 'block');
        }
        if (game.partidoIniciado && !game.partidoFinalizado && !game.rondaTerminada && esRed()) {
            window.resetTimer();
            if (esMi) {
                window.startTurnTimer(window.lastServerData?.timerStartTime || (Date.now() + (window.serverTimeOffset || 0)));
                if (typeof removerEstadoRival === 'function') removerEstadoRival();
            } else if (typeof mostrarEstadoRival === 'function') {
                const oppLabel = (game.config.nombreOponente && game.config.nombreOponente !== 'RIVAL')
                    ? game.config.nombreOponente : 'Rival';
                mostrarEstadoRival(`${oppLabel} está pensando...`);
            }
        } else {
            window.resetTimer();
            if (typeof removerEstadoRival === 'function') removerEstadoRival();
        }
    }

    // 10. Píldora de apuesta activa
    if (d.betPill && (pr.betInic !== game.partidoIniciado || pr.betFin !== game.partidoFinalizado ||
        pr.betEst !== ap.estado || pr.betVal !== ap.valor || pr.betTurnC !== ap.turnoCantar || pr.betEnv !== game.envidoCantado)) {
        pr.betInic = game.partidoIniciado; pr.betFin = game.partidoFinalizado;
        pr.betEst = ap.estado; pr.betVal = ap.valor; pr.betTurnC = ap.turnoCantar; pr.betEnv = game.envidoCantado;
        const showBet = Boolean(game.partidoIniciado && !game.partidoFinalizado);
        d.betPill.classList?.toggle?.('hidden', !showBet);
        d.betPill.style.display = showBet ? 'block' : 'none';
        if (showBet) {
            const lblMap = { nada: 'Mano', truco: 'TRUCO', retruco: 'RETRUCO', vale4: 'VALE 4' };
            const owner = ap.estado !== 'nada' && ap.turnoCantar !== 'ambos' ? (ap.turnoCantar === 'jugador' ? ' · tuyo' : ' · rival') : '';
            d.betPill.innerText = `${lblMap[ap.estado] || 'Mano'} · ${ap.valor} pt${ap.valor > 1 ? 's' : ''}${owner}`;
        }
    }

    // 11. Placas de asientos, turno activo e insignia MANO
    const sbNamesKey = ps.slice(0, n).map(p => p?.name || '').join('|');
    if (pr.sbN !== n || pr.sbInic !== game.partidoIniciado || pr.sbTurno !== game.turnoSeat ||
        pr.sbMano !== game.manoSeat || pr.sbTerm !== game.rondaTerminada || pr.sbFin !== game.partidoFinalizado || pr.sbNames !== sbNamesKey) {
        pr.sbN = n; pr.sbInic = game.partidoIniciado; pr.sbTurno = game.turnoSeat;
        pr.sbMano = game.manoSeat; pr.sbTerm = game.rondaTerminada; pr.sbFin = game.partidoFinalizado; pr.sbNames = sbNamesKey;
        const posCls = n === 4
            ? ['seat-badge-south', 'seat-badge-east-pos', 'seat-badge-north-4p', 'seat-badge-west']
            : ['seat-badge-south', 'seat-badge-north', 'seat-badge-north-4p', 'seat-badge-west'];
        for (let s = 0; s < 4; s++) {
            const el = d.seatBadges?.[s];
            if (!el) continue;
            const visible = Boolean(game.partidoIniciado && s < n);
            el.style.display = visible ? 'inline-flex' : 'none';
            if (!visible) continue;
            const pName = ps[s]?.name || (s === 0 ? (game.config.nombreJugador || 'TÚ') : (game.config.nombreOponente || 'RIVAL'));
            const isMano = s === game.manoSeat;
            const isTurn = !game.rondaTerminada && !game.partidoFinalizado && s === game.turnoSeat;
            el.className = `seat-badge ${posCls[s]}${isTurn ? ' is-turn' : ''}${isMano ? ' is-mano' : ''}`;
            el.innerText = `${isTurn ? '▶ ' : ''}${pName}${isMano ? ' · ✋ MANO' : ''}`;
        }
    }
}

window.startSyncTimeout = function (ms = 4000) {
    clearTimeout(window.syncTimeout);
    window.syncTimeout = setTimeout(() => {
        if (!window.isAwaitingStateSync) return;
        window.desbloquearSyncLocal ? window.desbloquearSyncLocal() : (() => {
            window.isAwaitingStateSync = false;
            window.toggleSyncOverlay?.(false);
            window.updateSyncUIState?.();
            renderJuego();
        })();
    }, ms);
};

async function jugarUI(idx) {
    if (game.turnoSeat !== 0 || game.rondaTerminada || game.partidoFinalizado ||
        window.isAwaitingStateSync || window.isAnimatingDeal || window.isResolvingTrick || window.isResolvingCanto) return;

    window.lastPlayerPlayTime = Date.now();
    const c = game.players[0]?.hand[idx];
    if (!c) return;
    const nom = typeof c.getNombreCriollo === 'function'
        ? c.getNombreCriollo(game.paloMuestra, game.piezasActivas)
        : `${c.valor} de ${c.palo}`;
    const rid = game.idRonda;

    if (!game.jugarCarta(0, idx)) {
        logJugada('⚠️ No podés jugar esa carta ahora.', 'sistema');
        return;
    }
    logJugada(`🃏 Jugaste ${nom}`, 'propio');
    playAudio('card-play');

    if (esRed()) {
        enviarAccionFirebase('jugar_carta', { index: idx, carta: { valor: c.valor, palo: c.palo }, roundId: rid });
        if (typeof miRol !== 'undefined' && miRol === 'creador') {
            sincronizarEstadoMotor({ timerStartTime: Date.now() + (window.serverTimeOffset || 0) });
        }
    }
    renderJuego();

    if (game.mesaSlots.filter(Boolean).length === game.numJugadores) {
        await verificarResolucionMesa();
        if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') {
            sincronizarEstadoMotor({ timerStartTime: Date.now() + (window.serverTimeOffset || 0) });
        }
    } else if (!esRed() && game.turnoSeat !== 0 && !game.rondaTerminada && !game.partidoFinalizado) {
        setTimeout(() => jugarBot(), 600);
    }
}

async function verificarLimitesPartido() {
    if (game.partidoFinalizado || window.isWinnerAlertShowing) return true;
    const lim = game.config.limitePuntos;
    const jL = game.puntosPartido.jugador >= lim;
    const oL = game.puntosPartido.oponente >= lim;
    if (!jL && !oL) return false;

    window.ocultarBotonRepartir();
    window.isWinnerAlertShowing = true;
    game.partidoFinalizado = true;
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') {
        window.sincronizarEstadoMotor?.();
    }

    const win = (jL && !oL) ? 'jugador' : (oL && !jL) ? 'oponente' : game.manoDelPartido;
    const matchMode = esRed() ? 'online' : (game.numJugadores === 4 ? '2v2' : '1v1');
    const comeback = win === 'jugador' && (game.puntosPartido.oponente >= Math.ceil(lim * 0.75));
    window.StatsManager?.recordMatch?.({ mode: matchMode, won: win === 'jugador', comeback });
    let seriesTxt = '';
    if (esRed()) {
        window.onlineSeriesScore = window.onlineSeriesScore || { yo: 0, rival: 0 };
        if (win === 'jugador') window.onlineSeriesScore.yo++;
        else window.onlineSeriesScore.rival++;
        seriesTxt = `<br><small style="color:var(--gold)">Serie en sala: ${window.onlineSeriesScore.yo} - ${window.onlineSeriesScore.rival}</small>`;
    }
    await window.UI.alert(
        (win === 'jugador'
            ? `🎉 ¡GANASTE ${game.puntosPartido.jugador} a ${game.puntosPartido.oponente}! 🧉`
            : `💀 ¡PERDISTE ${game.puntosPartido.oponente} a ${game.puntosPartido.jugador}! 🤖`) + seriesTxt,
        '🏆 FIN DEL PARTIDO 🏆'
    );
    window.resetTimer();
    window.isWinnerAlertShowing = false;

    if (window._rematchPreempted || window.esperandoRespuestaRevancha) return true;

    if (esRed()) {
        window.finalizarSalaFirebase();
        const pedir = await window.UI.confirm('¿Pedir revancha al rival?', 'Revancha');
        if (window._rematchPreempted || window.esperandoRespuestaRevancha) return true;
        if (pedir) {
            window.ocultarBotonRepartir();
            window.esperandoRespuestaRevancha = true;
            enviarAccionFirebase('pedir_revancha');
            await window.UI.alert('Esperando respuesta del rival...', 'Revancha');
        } else {
            await Promise.race([
                enviarAccionFirebase('respuesta_revancha', { aceptada: false }),
                new Promise(r => setTimeout(r, 600))
            ]);
            window.borrarSesionLocal?.();
            location.reload();
        }
    } else if (await window.UI.confirm('¿Jugar revancha contra la IA?', 'Revancha')) {
        window.ocultarBotonRepartir();
        game.puntosPartido = { jugador: 0, oponente: 0 };
        game.partidoFinalizado = game.partidoIniciado = false;
        window.iniciarSolo(game.numJugadores || 2);
    } else {
        location.reload();
    }
    return true;
}

async function jugarBot() {
    const rid = game.idRonda, seat = game.turnoSeat, bot = game.players[seat];
    if (!bot || !bot.isBot || !bot.hand?.length || game.rondaTerminada || game.partidoFinalizado) return;
    await botDelay();
    if (game.rondaTerminada || game.partidoFinalizado || game.idRonda !== rid || game.turnoSeat !== seat || !bot.hand.length) return;

    const hand = bot.hand, poder = game.evaluarPoderMano(hand);
    const difIA = game.config?.dificultadIA || 'media';
    const conFlor = game.config?.conFlor !== false;
    if (bot.team === 1) {
        const eIA = game.calcularMejorEnvidoEquipo(1), eJG = game.calcularMejorEnvidoEquipo(0);
        if (hand.length === 3 && !game.envidoCantado && !(conFlor && (eIA.tieneFlor || eJG.tieneFlor)) &&
            eIA.puntos >= (difIA === 'facil' ? 29 : 27) && Math.random() >= (difIA === 'facil' ? 0.25 : 0.1)) {
            game.envidoCantado = true;
            window.isResolvingCanto = true;
            try {
                const dif = game.puntosPartido.oponente - game.puntosPartido.jugador;
                const tipo = (eIA.puntos >= 33 && Math.random() < 0.4)
                    ? 'real_envido'
                    : (eIA.puntos >= 34 && dif < -5 && Math.random() < 0.5) ? 'falta_envido' : 'envido';
                playAudio(tipo);
                logJugada(`🤖 Rival: ¡${TOQUE_LABEL[tipo].toUpperCase()}!`, 'rival');
                await resolverToqueEnvido([tipo], 'oponente');
                if (await verificarLimitesPartido()) return;
                game.fase = 'truco';
                renderJuego();
            } finally {
                window.isResolvingCanto = false;
            }
            if (game.rondaTerminada || game.partidoFinalizado || game.idRonda !== rid || game.turnoSeat !== seat) return;
        }

        const apEst = game.apuestaTruco.estado;
        const canBotRaise = (game.apuestaTruco.turnoCantar === 'ambos' || game.apuestaTruco.turnoCantar === 'oponente');
        const wantsTruco = apEst === 'nada' && (poder > (difIA === 'facil' ? 58 : 45) || (difIA !== 'facil' && Math.random() < 0.15)) && Math.random() < 0.6;
        const wantsRetruco = difIA !== 'facil' && apEst === 'truco' && poder > 110 && Math.random() < (difIA === 'dificil' ? 0.65 : 0.35);
        const wantsVale4 = difIA !== 'facil' && apEst === 'retruco' && poder > 155 && Math.random() < (difIA === 'dificil' ? 0.6 : 0.3);
        if (canBotRaise && (wantsTruco || wantsRetruco || wantsVale4)) {
            const nxt = apEst === 'nada' ? ['TRUCO', 2, 'truco'] : apEst === 'truco' ? ['RETRUCO', 3, 'retruco'] : ['VALE 4', 4, 'vale4'];
            window.isResolvingCanto = true;
            try {
                playAudio(nxt[2] === 'vale4' ? 'vale_4' : nxt[2]);
                if (await window.UI.confirm(`🤖 IA: ¡${nxt[0]}! (${nxt[1]} pts)<br>¿Aceptás?`)) {
                    if (game.idRonda !== rid || game.rondaTerminada) return;
                    if (nxt[1] > 2) window.shakeCards?.();
                    game.apuestaTruco = { valor: nxt[1], estado: nxt[2], turnoCantar: 'jugador' };
                    game.fase = 'truco';
                    logJugada(`🗣️ Aceptaste el ${nxt[0]}`, 'propio');
                    renderJuego();
                } else {
                    if (game.idRonda !== rid || game.rondaTerminada) return;
                    playAudio('no_quiero');
                    const losePts = Math.max(1, nxt[1] - 1);
                    game.puntosPartido.oponente += losePts;
                    game.rondaTerminada = true;
                    logJugada(`🏳️ Al mazo en el ${nxt[0]}`, 'propio');
                    await window.UI.alert(`Te achicaste (+${losePts} Pt${losePts > 1 ? 's' : ''} IA)`);
                    renderJuego();
                    await window.manejarFinDeRondaUI();
                    return;
                }
            } finally {
                window.isResolvingCanto = false;
            }
        }
    }

    if (game.rondaTerminada || game.partidoFinalizado || game.idRonda !== rid || game.turnoSeat !== seat) return;
    const elegida = game.elegirCartaBot(seat);
    const jug = elegida ? game.jugarCarta(seat, hand.indexOf(elegida)) : false;
    if (jug) {
        logJugada(`${seat === 2 ? '🤝' : '🤖'} ${bot.name} juega ${jug.getNombreCriollo(game.paloMuestra, game.piezasActivas)}`, seat === 2 ? 'propio' : 'rival');
    }
    renderJuego();

    if (game.mesaSlots.filter(Boolean).length === game.numJugadores) {
        await verificarResolucionMesa();
    } else if (!game.rondaTerminada && !game.partidoFinalizado && game.turnoSeat !== 0) {
        setTimeout(() => jugarBot(), 600);
    }
}

async function verificarResolucionMesa() {
    if (game.mesaSlots.filter(Boolean).length < game.numJugadores || window.isResolvingTrick) return;
    window.isResolvingTrick = true;
    const rid = game.idRonda;
    try {
        const d = getDOM();
        let mT0 = -1, mT1 = -1;
        for (let s = 0; s < game.numJugadores; s++) {
            const c = game.mesaSlots[s];
            if (!c) continue;
            if ((s & 1) === 0 && c.poder > mT0) mT0 = c.poder;
            if ((s & 1) === 1 && c.poder > mT1) mT1 = c.poder;
        }
        const hiPow = Math.max(mT0, mT1);
        const isTie = mT0 === mT1 && hiPow >= 0;
        const slotDOM = (s) => game.numJugadores === 4 ? d.slots4p?.[s] : (s === 0 ? d.mesaPly : d.mesaOpp);
        for (let s = 0; s < game.numJugadores; s++) {
            const c = game.mesaSlots[s];
            const cardEl = slotDOM(s)?.querySelector?.('.card');
            if (c && cardEl) {
                if (isTie) cardEl.classList.add('card-trick-tie');
                else if (c.poder === hiPow) cardEl.classList.add('card-trick-win');
            }
        }

        await new Promise(r => setTimeout(r, 800));
        if (game.idRonda !== rid || game.rondaTerminada) return;
        let maxP = -1, winC = null, winS = -1;
        for (let s = 0; s < game.numJugadores; s++) {
            const c = game.mesaSlots[s];
            if (c && c.poder > maxP) { maxP = c.poder; winC = c; winS = s; }
        }
        const nomW = winC ? winC.getNombreCriollo(game.paloMuestra, game.piezasActivas) : '';
        const plyW = game.players[winS]?.name || (winS === 0 ? 'TÚ' : 'Rival');
        if (!isTie && winS === 0 && winC?.esPieza && winC.valor === 12) {
            window.StatsManager?.recordEvent?.('alcahuete_trick');
        }
        const res = game.evaluarMesa();
        renderJuego();

        if (res?.ganadorRonda) {
            const pts = game.apuestaTruco.valor;
            if (res.ganadorRonda === 'jugador') {
                game.puntosPartido.jugador += pts;
                playAudio('win-baza');
                window.StatsManager?.recordEvent?.('truco_win');
                if (game.apuestaTruco?.estado === 'vale4') window.StatsManager?.recordEvent?.('vale4_win');
            } else {
                game.puntosPartido.oponente += pts;
                playAudio('loss');
            }
            if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') {
                window.sincronizarEstadoMotor?.({ timerStartTime: Date.now() + (window.serverTimeOffset || 0) });
            }
            if (await verificarLimitesPartido()) return;
            renderJuego();
            logJugada(res.ganadorRonda === 'jugador' ? `🔔 ¡Mano nuestra! 🏆 (+${pts} Pts)` : `🔔 Mano para el rival 💀 (+${pts} Pts)`, 'sistema');
            await window.manejarFinDeRondaUI();
        } else if (res) {
            if (res.ganadorMesa !== 'empate' && winC) {
                logJugada(`⚔️ ${plyW} gana baza con ${nomW}`, res.ganadorMesa === 'jugador' ? 'propio' : 'rival');
            } else if (res.ganadorMesa === 'empate') {
                logJugada('⚖️ ¡Baza parda!', 'sistema');
            }
            if (!esRed() && game.turnoSeat !== 0 && !game.rondaTerminada && !game.partidoFinalizado) {
                setTimeout(() => jugarBot(), 600);
            } else if (game.turnoSeat === 0 && !game.rondaTerminada && !game.partidoFinalizado) {
                window.vibrateAction(100);
            }
        }
    } finally {
        window.isResolvingTrick = false;
    }
}

const canCantoAction = () => game.partidoIniciado && !game.partidoFinalizado && !game.rondaTerminada &&
    !window.isAnimatingDeal && !window.isResolvingTrick && !window.isResolvingCanto && !(esRed() && window.isAwaitingStateSync);

$('btn-envido').addEventListener('click', async () => {
    if (!canCantoAction() || game.manoJugador.length !== 3 || game.envidoCantado) return;
    const conFlor = game.config?.conFlor !== false;
    if (conFlor && game.calcularPuntosEnvidoFlor(miManoIni()).tieneFlor) {
        await window.UI.alert('🌸 ¡Tenés Flor! Anula el Envido.', 'Flor Obligatoria');
        return;
    }
    if (game.turnoSeat !== 0) {
        await window.UI.alert('Esperá tu turno para cantar Envido.', 'Aguardá tu turno');
        return;
    }
    const rid = game.idRonda;
    const falta = game.calcPuntosFalta();
    const opt = await window.UI.options('Elegí tu toque:', [
        { label: 'Envido (2 pts)', value: 'envido', primary: true },
        { label: 'Real Envido (3 pts)', value: 'real_envido' },
        { label: `Falta Envido (${falta} pts)`, value: 'falta_envido', danger: true },
        { label: 'Cancelar', value: 'cancel', neutral: true }
    ], 'Toques (Envido)');
    if (!TOQUE_LABEL[opt] || game.idRonda !== rid || game.rondaTerminada || game.envidoCantado) return;

    playAudio(opt);
    game.envidoCantado = true;
    if (esRed()) {
        enviarAccionFirebase('canto', {
            tipo: opt,
            pts: game.calcularPuntosEnvidoFlor(miManoIni()).puntos,
            valor_pts: opt === 'real_envido' ? 3 : opt === 'falta_envido' ? falta : 2,
            roundId: rid
        });
        await waitingAlert(`🗣️ Tú: ¡${TOQUE_LABEL[opt].toUpperCase()}!<br>(Esperando...)`);
        renderJuego();
        return;
    }

    window.isResolvingCanto = true;
    try {
        if (conFlor && game.calcularMejorEnvidoEquipo(1).tieneFlor) {
            await window.UI.alert('🛑 El rival tiene Flor.');
            game.fase = 'truco';
            renderJuego();
            return;
        }
        await resolverToqueEnvido([opt], 'jugador');
        if (await verificarLimitesPartido()) return;
        game.fase = 'truco';
        renderJuego();
    } finally {
        window.isResolvingCanto = false;
    }
});

$('btn-flor').addEventListener('click', async () => {
    if (game.config?.conFlor === false || !canCantoAction() || game.manoJugador.length !== 3 || game.envidoCantado || window.florResuelta) return;
    const rid = game.idRonda;
    playAudio('flor');
    game.envidoCantado = true;
    window.StatsManager?.recordEvent?.('flor');
    if (esRed()) {
        game.fase = 'truco';
        enviarAccionFirebase('accion', { tipo: 'canta_flor', pts: game.calcularPuntosEnvidoFlor(miManoIni()).puntos, roundId: rid });
        await waitingAlert('🗣️ Tú: ¡Flor!<br>(Esperando...)');
        renderJuego();
        return;
    }

    window.isResolvingCanto = true;
    try {
        window.florResuelta = true;
        const e0 = game.calcularMejorEnvidoEquipo(0), e1 = game.calcularMejorEnvidoEquipo(1);
        if (e1.tieneFlor) {
            await botDelay();
            if (game.idRonda !== rid || game.rondaTerminada) return;
            await resolverChoqueFlores(e0.puntos, game.config.nombreJugador, 1, e1.puntos, game.config.nombreOponente, 1, true);
        } else {
            game.puntosPartido.jugador += 3;
            await window.UI.alert('🗣️ Tú: ¡Flor! (+3 pts).');
        }
        if (await verificarLimitesPartido()) return;
        game.fase = 'truco';
        renderJuego();
    } finally {
        window.isResolvingCanto = false;
    }
});

const _origIniciar = game.iniciarRonda.bind(game);
game.iniciarRonda = function (...a) {
    window.florResuelta = false;
    window.isResolvingCanto = false;
    window.toggleLastTrickPopover?.(false);
    hideCardInspect();
    const r = _origIniciar(...a);
    window.ChatManager?.reiniciarHistorialMano?.(game.muestra);
    return r;
};

$('btn-truco').addEventListener('click', async () => {
    if (game.rondaTerminada || game.partidoFinalizado || !game.partidoIniciado ||
        window.isAnimatingDeal || window.isResolvingTrick || window.isResolvingCanto) return;
    if (game.apuestaTruco.turnoCantar === 'oponente' || (esRed() && window.isAwaitingStateSync)) {
        if (!window.isAwaitingStateSync) await window.UI.alert('El rival tiene el control del Truco.');
        return;
    }
    const step = { nada: ['Truco', 2, 'truco'], truco: ['Retruco', 3, 'retruco'], retruco: ['Vale Cuatro', 4, 'vale4'] }[game.apuestaTruco.estado];
    if (!step) { await window.UI.alert('No hay más que Vale 4.'); return; }
    const [canto, sigVal, sigNiv] = step;
    const rid = game.idRonda;

    playAudio(sigNiv === 'vale4' ? 'vale_4' : sigNiv);
    if (esRed()) {
        game.apuestaTruco.turnoCantar = 'oponente';
        game.fase = 'truco';
        enviarAccionFirebase('canto', { tipo: 'truco', nivel: game.apuestaTruco.estado, sigValor: sigVal, sigNivel: sigNiv, canto, roundId: rid });
        renderJuego();
        await waitingAlert(`🗣️ Tú: ¡${canto}!<br>(Esperando...)`);
        return;
    }

    window.isResolvingCanto = true;
    try {
        game.registrarAccionRival('canto', 'truco');
        if (game.config?.conFlor !== false && game.manoOponente.length === 3 && !game.envidoCantado && game.calcularMejorEnvidoEquipo(1).tieneFlor) {
            game.puntosPartido.oponente += 3;
            game.envidoCantado = true;
            game.fase = 'truco';
            await window.UI.alert(`🤖 Rival: ¡Tengo FLOR! (+3 pts IA). Ahora responde a tu ${canto}...`);
            if (await verificarLimitesPartido()) return;
            renderJuego();
        }
        const sosp = (window.lastPlayerPlayTime && (Date.now() - window.lastPlayerPlayTime < 1500)) ? 10 : 0;
        const acc = GameStateManager.resolverRespuestaTruco(
            game.decidirTruco(game.evaluarPoderMano(game.manoOponente), game.perfilRival.bluffsDetectados > 1, sosp),
            sigNiv
        );
        await botDelay();
        if (game.idRonda !== rid || game.rondaTerminada || game.partidoFinalizado) return;

        if (acc === 'voto') {
            const nC = sigNiv === 'truco' ? 'RETRUCO' : 'VALE 4';
            const nV = sigNiv === 'truco' ? 3 : 4;
            const nT = sigNiv === 'truco' ? 'retruco' : 'vale4';
            playAudio(nT === 'vale4' ? 'vale_4' : nT);
            if (await window.UI.confirm(`🤖 IA: ¡${nC}! (${nV} pts)<br>¿Querés?`)) {
                if (game.idRonda !== rid || game.rondaTerminada) return;
                window.shakeCards();
                game.apuestaTruco = { valor: nV, estado: nT, turnoCantar: 'jugador' };
                game.fase = 'truco';
                renderJuego();
            } else {
                if (game.idRonda !== rid || game.rondaTerminada) return;
                playAudio('no_quiero');
                game.puntosPartido.oponente += (nV - 1);
                game.rondaTerminada = true;
                logJugada(`🏳️ No quisiste el ${nC} (+${nV - 1} pts IA)`, 'propio');
                renderJuego();
                await window.manejarFinDeRondaUI();
            }
        } else if (acc === 'si') {
            window.shakeCards();
            playAudio('quiero');
            await window.UI.alert('🤖 Rival: ¡QUIERO!');
            game.apuestaTruco = { valor: sigVal, estado: sigNiv, turnoCantar: 'oponente' };
            game.fase = 'truco';
            renderJuego();
        } else {
            playAudio('no_quiero');
            game.puntosPartido.jugador += game.apuestaTruco.valor;
            game.rondaTerminada = true;
            await window.UI.alert('🤖 Rival: Son buenas, me voy al mazo.');
            renderJuego();
            await window.manejarFinDeRondaUI();
        }
    } finally {
        window.isResolvingCanto = false;
    }
});

$('btn-mazo').addEventListener('click', async () => {
    if (!game.partidoIniciado || game.partidoFinalizado || game.rondaTerminada ||
        window.isAnimatingDeal || window.isResolvingTrick || window.isResolvingCanto || (esRed() && window.isAwaitingStateSync)) return;
    if (!(await window.UI.confirm('¿Te achicás al mazo?'))) return;
    if (game.rondaTerminada || game.partidoFinalizado) return;

    const rid = game.idRonda;
    playAudio('mazo');
    game.rondaTerminada = true;
    const pts = GameStateManager.calcularCastigoMazo(game.manoJugador.length, game.envidoCantado, game.apuestaTruco.valor);
    game.puntosPartido.oponente += pts;

    if (esRed()) {
        enviarAccionFirebase('accion', { tipo: 'mazo', cost: pts, roundId: rid });
        if (typeof miRol !== 'undefined' && miRol === 'creador') await sincronizarEstadoMotor();
    }
    await waitingAlert(`Al mazo 🏳️. +${pts} Pts pal rival.`);
    if (await verificarLimitesPartido()) return;
    renderJuego();
    if (game.idRonda === rid) await window.manejarFinDeRondaUI();
});

$('btn-repartir').addEventListener('click', () => {
    window.ocultarBotonRepartir();
    const bt = $('btn-truco');
    if (bt) bt.innerText = '¡TRUCO!';
    if (!GameStateManager.debeMostrarRepartir(game)) return;
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'invitado') {
        enviarAccionFirebase('accion', { tipo: 'repartir' });
        logJugada('⏳ Mezclando...', 'sistema');
        return;
    }
    game.iniciarRonda();
    if (esRed()) sincronizarEstadoMotor();
    window.animarReparto();
});

window.toggleMenuHamburguesa = function (force) {
    const dd = $('menu-hamburguesa-dropdown');
    if (!dd) return;
    dd.style.display = (typeof force === 'boolean' ? force : dd.style.display !== 'flex') ? 'flex' : 'none';
    setDisp('btn-menu-abandonar', esRed() ? 'flex' : 'none');
};
document.addEventListener('click', e => {
    if (!$('contenedor-menu-hamburguesa')?.contains(e.target)) window.toggleMenuHamburguesa(false);
});

const toggleStaticModal = (k, show) => {
    setDisp('modal-' + k, show ? 'block' : 'none');
    setDisp('overlay-' + k, show ? 'block' : 'none');
};
['senas', 'reglamento', 'jerarquia', 'marcador', 'stats', 'atajos'].forEach(k => {
    $('btn-cerrar-' + k)?.addEventListener('click', () => toggleStaticModal(k, false));
    $('overlay-' + k)?.addEventListener('click', () => toggleStaticModal(k, false));
});
$('btn-senas').addEventListener('click', () => { window.toggleMenuHamburguesa(false); toggleStaticModal('senas', true); });
$('btn-ver-reglamento').addEventListener('click', () => { toggleStaticModal('senas', false); toggleStaticModal('reglamento', true); });
$('btn-ver-jerarquia').addEventListener('click', () => { toggleStaticModal('senas', false); toggleStaticModal('jerarquia', true); });

window.toggleLastTrickPopover = function (force) {
    const pop = $('last-trick-popover');
    if (!pop) return;
    const show = typeof force === 'boolean' ? force : pop.style.display !== 'block';
    if (!show) { pop.style.display = 'none'; pop.classList.add('hidden'); return; }
    const ub = game.ultimaBaza;
    const esc = window.escapeHTML || String;
    if (!ub || !Array.isArray(ub.cartas) || !ub.cartas.length) {
        pop.innerHTML = '<div style="font-size:.82rem;color:#cbd5e1">Todavía no se completó ninguna baza en esta mano.</div>';
    } else {
        const resLbl = ub.ganadorMesa === 'empate' ? '⚖️ Parda'
            : `🏆 Ganó ${esc(game.players[ub.ganadorSeat]?.name || (ub.ganadorMesa === 'jugador' ? game.config.nombreJugador : game.config.nombreOponente))}`;
        const items = ub.cartas.map(it => {
            const url = Carta.getImageUrl(it.card);
            const winCls = ub.ganadorMesa !== 'empate' && it.seat === ub.ganadorSeat ? ' winner' : '';
            return `<div class="last-trick-item"><div class="mini-card${winCls}" style="background-image:url('${url}')"></div><span>${esc(it.name || '')}</span></div>`;
        }).join('');
        pop.innerHTML = `<div style="font-size:.78rem;color:var(--gold);font-weight:800">Última Baza (#${ub.numero}) · ${resLbl}</div><div class="last-trick-cards">${items}</div>`;
    }
    pop.classList.remove('hidden');
    pop.style.display = 'block';
};

document.addEventListener('click', (e) => {
    const pop = $('last-trick-popover');
    const mb = $('mini-bazas');
    if (pop && pop.style.display === 'block' && !pop.contains(e.target) && !mb?.contains(e.target)) {
        window.toggleLastTrickPopover(false);
    }
});

window.abrirStats = function () {
    const body = $('stats-body');
    if (body && window.StatsManager) {
        const s = window.StatsManager.getStats();
        const wr = window.StatsManager.getWinRate();
        const achs = window.StatsManager.getAchievementsCatalog();
        const esc = window.escapeHTML || String;
        body.innerHTML = `<div class="stats-grid">` +
            `<div class="stat-card"><b>${s.played}</b><span>Partidos</span></div>` +
            `<div class="stat-card"><b>${s.wins} (${wr}%)</b><span>Victorias</span></div>` +
            `<div class="stat-card"><b>${s.bestStreak}</b><span>Mejor Racha</span></div>` +
            `<div class="stat-card"><b>${s.maxEnvido || '-'}</b><span>Mejor Envido</span></div>` +
            `<div class="stat-card"><b>${s.flores}</b><span>Flores</span></div>` +
            `<div class="stat-card"><b>${s.trucosWon}</b><span>Trucos Ganados</span></div>` +
            `</div>` +
            `<div style="font-size:.78rem;color:#94a3b8;margin-bottom:8px">Por modo · 1v1: ${s.byMode['1v1'].w}/${s.byMode['1v1'].p} · 2v2: ${s.byMode['2v2'].w}/${s.byMode['2v2'].p} · Online: ${s.byMode.online.w}/${s.byMode.online.p}</div>` +
            `<div class="ach-grid">${achs.map(a => `<div class="ach-card${a.unlocked ? ' unlocked' : ''}"><div class="ach-icon">${a.icon}</div><div><div class="ach-title">${esc(a.title)}</div><div class="ach-desc">${esc(a.desc)}</div></div></div>`).join('')}</div>`;
    }
    toggleStaticModal('stats', true);
};

window.reiniciarStats = function () {
    window.StatsManager?.reset?.();
    window.abrirStats();
};

window.abrirAtajos = () => toggleStaticModal('atajos', true);

window.manejarFinDeRondaUI = async function () {
    if (!GameStateManager.debeMostrarRepartir(game) || await verificarLimitesPartido()) {
        window.ocultarBotonRepartir();
        return;
    }
    window.ocultarBotonRepartir();
    const btn = $('btn-repartir');
    if (!btn) return;
    if (esRed() && game.manoDelPartido !== 'jugador') {
        if ($('modal-custom')?.style.display !== 'block') logJugada('⏳ Esperando reparto del rival...', 'sistema');
        return;
    }
    let cnt = esRed() ? 5 : 3;
    _repHidden = false;
    btn.style.display = 'block';
    btn.innerText = `🃏 Siguiente Mano (${cnt}s)`;
    autoRepartirInterval = setInterval(() => {
        if (--cnt <= 0) {
            window.ocultarBotonRepartir();
            if (game.rondaTerminada && !game.partidoFinalizado) {
                if (esRed()) btn.click();
                else { game.iniciarRonda(); window.animarReparto(); }
            }
        } else {
            btn.innerText = `🃏 Siguiente Mano (${cnt}s)`;
        }
    }, 1000);
};

window.guardarConfig = function () {
    const sOn = $('config-sound') ? $('config-sound').checked : true;
    const vOn = $('config-vibrate') ? $('config-vibrate').checked : true;
    const ay = $('config-ayudas');
    const prevDeck = game.config.deckStyle;
    const prevBack = game.config.backStyle;

    game.config.nombreJugador = ($('config-name-yo')?.value || '').trim().substring(0, 20) || 'TÚ';
    game.config.nombreOponente = ($('config-name-rival')?.value || '').trim().substring(0, 20) || 'RIVAL';
    const limVal = parseInt($('config-limite')?.value, 10);
    game.config.limitePuntos = [15, 30, 40].includes(limVal) ? limVal : 30;
    game.config.mostrarAyuda = ay ? ay.checked : false;
    game.config.vibration = vOn;
    if ($('config-dificultad')) game.config.dificultadIA = $('config-dificultad').value || 'media';
    if ($('config-con-flor')) game.config.conFlor = $('config-con-flor').checked;
    if ($('config-deck')) game.config.deckStyle = $('config-deck').value || 'tatu';
    if ($('config-back')) game.config.backStyle = $('config-back').value || 'tatu';
    if ($('config-felt')) game.config.feltTheme = $('config-felt').value || 'verde';

    const volRaw = $('config-volume') ? (parseInt($('config-volume').value, 10) / 100) : (window.audio?.volume ?? 0.75);
    const musOn = $('config-music') ? $('config-music').checked : (window.audio?.musicEnabled ?? false);

    window.audio?.setMuted?.(!sOn);
    window.audio?.setVolume?.(volRaw);
    window.audio?.setMusicEnabled?.(musOn);
    aplicarPreferenciasVisuales();

    try {
        localStorage.setItem('truco_player_name', game.config.nombreJugador);
        const prevCfg = JSON.parse(localStorage.getItem('truco_user_config') || '{}');
        localStorage.setItem('truco_user_config', JSON.stringify({
            ...prevCfg,
            ...game.config,
            sonido: sOn,
            vibracion: vOn,
            volumen: window.audio?.volume ?? volRaw,
            musica: musOn
        }));
    } catch (_) {}
    setDisp('modal-config', 'none');
    setDisp('overlay-custom', 'none');
    if (prevDeck !== game.config.deckStyle || prevBack !== game.config.backStyle) resetRenderCache();
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') sincronizarEstadoMotor();
    renderJuego();
};

window.vibrateAction = (ms = 50) => { if (game.config.vibration) navigator.vibrate?.(ms); };

window.abrirConfig = function () {
    if ($('config-name-yo')) $('config-name-yo').value = game.config.nombreJugador;
    if ($('config-name-rival')) $('config-name-rival').value = game.config.nombreOponente;
    if ($('config-limite')) $('config-limite').value = String(game.config.limitePuntos || 30);
    if ($('config-dificultad')) $('config-dificultad').value = game.config.dificultadIA || 'media';
    if ($('config-con-flor')) $('config-con-flor').checked = game.config.conFlor !== false;
    if ($('config-deck')) $('config-deck').value = game.config.deckStyle || 'tatu';
    if ($('config-back')) $('config-back').value = game.config.backStyle || 'tatu';
    if ($('config-felt')) $('config-felt').value = game.config.feltTheme || 'verde';
    if (window.audio) {
        if ($('config-sound')) $('config-sound').checked = !window.audio.muted;
        if ($('config-music')) $('config-music').checked = !!window.audio.musicEnabled;
        if ($('config-volume')) {
            const pct = Math.round((window.audio.volume ?? 0.75) * 100);
            $('config-volume').value = String(pct);
            const lbl = $('config-volume-val'); if (lbl) lbl.innerText = `${pct}%`;
        }
    }
    if ($('config-vibrate')) $('config-vibrate').checked = !!game.config.vibration;
    if ($('config-ayudas')) $('config-ayudas').checked = !!game.config.mostrarAyuda;
    setDisp('modal-config', 'block');
    setDisp('overlay-custom', 'block');
};

window.abandonarSala = async function () {
    if (!(await window.UI.confirm('¿Abandonar el partido?', 'Cagazo Inminente'))) return;
    window.ocultarBotonRepartir();
    window.ChatManager?.habilitarChat(false, null);
    window.borrarSesionLocal?.();
    if (esRed()) {
        if (typeof miRol !== 'undefined' && miRol === 'creador') window.finalizarSalaFirebase();
        await Promise.race([
            enviarAccionFirebase('abandonar_sala'),
            new Promise(r => setTimeout(r, 600))
        ]);
    }
    location.reload();
};

window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = (e.key || '').toLowerCase();
    if (e.key === 'Escape') {
        window.UI?._hide?.();
        window.toggleLastTrickPopover?.(false);
        hideCardInspect();
        ['modal-config', 'modal-senas', 'modal-jerarquia', 'modal-reglamento', 'modal-marcador', 'modal-stats', 'modal-atajos', 'overlay-custom', 'overlay-marcador', 'overlay-stats', 'overlay-atajos'].forEach(id => setDisp(id, 'none'));
        return;
    }
    if (k === 'c' && game.partidoIniciado && window.ChatManager) {
        e.preventDefault();
        window.ChatManager.toggleDrawer();
        return;
    }
    if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_' || e.key === '0') && game.partidoIniciado && window.TableZoom) {
        const vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
        if (e.key === '0') window.TableZoom.reset();
        else window.TableZoom.zoomAt((e.key === '+' || e.key === '=') ? 1.18 : (1 / 1.18), vw / 2, vh / 2, true);
        return;
    }
    if (!game.partidoIniciado || game.partidoFinalizado || window.isAnimatingDeal || window.isResolvingTrick || window.isResolvingCanto) return;
    if (k === '1' || k === '2' || k === '3') {
        e.preventDefault();
        jugarUI(Number(k) - 1);
    } else {
        const map = { t: 'btn-truco', e: 'btn-envido', f: 'btn-flor', m: 'btn-mazo', s: 'btn-senas' };
        const b = map[k] && $(map[k]);
        if (b && b.style.display !== 'none' && b.style.pointerEvents !== 'none' && b.style.opacity !== '0.4' && b.style.opacity !== '0.5') {
            e.preventDefault();
            b.click();
        }
    }
});

window.addEventListener('online', () => logJugada('🌐 Conexión restablecida.', 'sistema'));
window.addEventListener('offline', () => logJugada('📶 Modo sin conexión.', 'sistema'));

// ---------------------------------------------------------------------------
// Zoom y Paneo del Paño (rueda del mouse y gestos táctiles de pellizco)
// ---------------------------------------------------------------------------
window.TableZoom = (function () {
    const MIN_ZOOM = 0.65;
    const MAX_ZOOM = 2.4;
    const state = { zoom: 1, panX: 0, panY: 0 };

    function clampPan(panX, panY, zoom, vw, vh) {
        const w = vw > 0 ? vw : 1;
        const h = vh > 0 ? vh : 1;
        if (zoom <= 1) {
            return { panX: (w * (1 - zoom)) / 2, panY: (h * (1 - zoom)) / 2 };
        }
        return {
            panX: Math.min(0, Math.max(w * (1 - zoom), panX)),
            panY: Math.min(0, Math.max(h * (1 - zoom), panY))
        };
    }

    function computeZoomStep(cur, factor, cx, cy, vw, vh, snap = true) {
        const safeFactor = (Number.isFinite(factor) && factor > 0) ? factor : 1;
        let nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cur.zoom * safeFactor));
        if (snap && ((cur.zoom < 1 && nextZoom >= 0.97 && nextZoom <= 1.04) ||
            (cur.zoom > 1 && nextZoom <= 1.03 && nextZoom >= 0.96))) {
            nextZoom = 1;
        }
        if (Math.abs(nextZoom - 1) < 0.001) return { zoom: 1, panX: 0, panY: 0 };
        const ratio = nextZoom / cur.zoom;
        const rawX = cx - ratio * (cx - cur.panX);
        const rawY = cy - ratio * (cy - cur.panY);
        const clamped = clampPan(rawX, rawY, nextZoom, vw, vh);
        return { zoom: nextZoom, panX: clamped.panX, panY: clamped.panY };
    }

    function applyTransform() {
        const d = getDOM();
        const stage = d.zoomStage || $('table-zoom-stage');
        const btn = d.btnResetZoom || $('btn-reset-zoom');
        if (stage) {
            stage.style.transform = state.zoom === 1
                ? ''
                : `translate3d(${state.panX.toFixed(1)}px,${state.panY.toFixed(1)}px,0) scale(${state.zoom.toFixed(4)})`;
        }
        if (btn) {
            const zoomed = state.zoom !== 1;
            btn.classList.toggle('hidden', !zoomed);
            btn.style.display = zoomed ? 'inline-flex' : 'none';
            if (zoomed) btn.innerText = `🔍 ${Math.round(state.zoom * 100)}%`;
        }
    }

    function getViewport() {
        const tbl = getDOM().table;
        if (tbl && typeof tbl.getBoundingClientRect === 'function') {
            const r = tbl.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) return { w: r.width, h: r.height };
        }
        return { w: window.innerWidth || 1280, h: window.innerHeight || 800 };
    }

    function zoomAt(factor, cx, cy, snap = true) {
        const { w, h } = getViewport();
        const next = computeZoomStep(state, factor, cx, cy, w, h, snap);
        state.zoom = next.zoom;
        state.panX = next.panX;
        state.panY = next.panY;
        applyTransform();
        return { ...state };
    }

    function panBy(dx, dy) {
        if (state.zoom <= 1) return { ...state };
        const { w, h } = getViewport();
        const clamped = clampPan(state.panX + dx, state.panY + dy, state.zoom, w, h);
        state.panX = clamped.panX;
        state.panY = clamped.panY;
        applyTransform();
        return { ...state };
    }

    function reset() {
        state.zoom = 1;
        state.panX = 0;
        state.panY = 0;
        applyTransform();
        return { ...state };
    }

    function canInteractZoom(target) {
        if (!game.partidoIniciado) return false;
        const ini = $('pantalla-inicio');
        if (ini && ini.style.display !== 'none') return false;
        for (const id of ['modal-custom', 'modal-config', 'modal-senas', 'modal-jerarquia', 'modal-reglamento', 'modal-marcador', 'modal-stats', 'modal-atajos', 'menu-multi', 'overlay-custom', 'overlay-marcador', 'overlay-stats', 'overlay-atajos']) {
            const el = $(id);
            if (el && el.style.display === 'block') return false;
        }
        if (target && typeof target.closest === 'function') {
            if (target.closest('#chat-drawer, #menu-multi, .modal-dialog, #lobby-espera, #pantalla-inicio, #overlay-reconnecting')) {
                return false;
            }
        }
        return true;
    }

    const tableEl = $('game-table');
    const resetBtn = $('btn-reset-zoom');
    resetBtn?.addEventListener('click', reset);

    if (tableEl) {
        tableEl.addEventListener('wheel', (e) => {
            if (!canInteractZoom(e.target)) return;
            const rawY = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY;
            if (!rawY) return;
            e.preventDefault();
            const clampedDelta = Math.max(-250, Math.min(250, rawY));
            const factor = Math.exp(-clampedDelta * 0.0016);
            zoomAt(factor, e.clientX, e.clientY, true);
        }, { passive: false });

        let pinchDist = 0, pinchMidX = 0, pinchMidY = 0;
        let panTouchActive = false, panMouseActive = false, lastPanX = 0, lastPanY = 0;

        tableEl.addEventListener('touchstart', (e) => {
            if (!canInteractZoom(e.target)) return;
            if (e.touches.length === 2) {
                _isPinching = true;
                _isDraggingCard = false;
                panTouchActive = false;
                const [t0, t1] = e.touches;
                pinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
                pinchMidX = (t0.clientX + t1.clientX) / 2;
                pinchMidY = (t0.clientY + t1.clientY) / 2;
            } else if (e.touches.length === 1 && state.zoom > 1.02) {
                const blocked = e.target?.closest?.('.card, button, input, select, #actions-panel, #contenedor-menu-hamburguesa, #btn-chat-toggle');
                if (!blocked) {
                    panTouchActive = true;
                    lastPanX = e.touches[0].clientX;
                    lastPanY = e.touches[0].clientY;
                }
            }
        }, { passive: false });

        tableEl.addEventListener('touchmove', (e) => {
            if (_isPinching && e.touches.length === 2) {
                e.preventDefault();
                const [t0, t1] = e.touches;
                const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || pinchDist;
                const midX = (t0.clientX + t1.clientX) / 2;
                const midY = (t0.clientY + t1.clientY) / 2;
                const factor = dist / pinchDist;
                const { w, h } = getViewport();
                const next = computeZoomStep(state, factor, midX, midY, w, h, false);
                const clamped = clampPan(next.panX + (midX - pinchMidX), next.panY + (midY - pinchMidY), next.zoom, w, h);
                state.zoom = next.zoom;
                state.panX = clamped.panX;
                state.panY = clamped.panY;
                applyTransform();
                pinchDist = dist;
                pinchMidX = midX;
                pinchMidY = midY;
            } else if (panTouchActive && e.touches.length === 1 && state.zoom > 1.02) {
                e.preventDefault();
                const x = e.touches[0].clientX, y = e.touches[0].clientY;
                panBy(x - lastPanX, y - lastPanY);
                lastPanX = x; lastPanY = y;
            }
        }, { passive: false });

        const endTouch = (e) => {
            if (e.touches.length < 2) _isPinching = false;
            if (e.touches.length === 0) panTouchActive = false;
        };
        tableEl.addEventListener('touchend', endTouch);
        tableEl.addEventListener('touchcancel', endTouch);

        tableEl.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || state.zoom <= 1.02 || !canInteractZoom(e.target)) return;
            if (e.target?.closest?.('.card, button, input, select, #actions-panel, #contenedor-menu-hamburguesa, #btn-chat-toggle')) return;
            panMouseActive = true;
            lastPanX = e.clientX;
            lastPanY = e.clientY;
        });
        window.addEventListener('mousemove', (e) => {
            if (!panMouseActive) return;
            panBy(e.clientX - lastPanX, e.clientY - lastPanY);
            lastPanX = e.clientX;
            lastPanY = e.clientY;
        });
        window.addEventListener('mouseup', () => { panMouseActive = false; });

        tableEl.addEventListener('dblclick', (e) => {
            if (state.zoom === 1 || !canInteractZoom(e.target)) return;
            if (e.target?.closest?.('.card, button, input, select, .glass')) return;
            reset();
        });
    }

    window.addEventListener('resize', () => {
        if (state.zoom !== 1) panBy(0, 0);
    });

    return {
        MIN_ZOOM,
        MAX_ZOOM,
        clampPan,
        computeZoomStep,
        zoomAt,
        panBy,
        reset,
        getState: () => ({ ...state })
    };
})();
