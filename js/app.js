// js/app.js — Controlador de juego, render diferencial cero-alloc/cero-DOM y flujo 1v1 / 2v2 / Red
const game = new GameStateManager();
window.game = game;
window.modoJuego = 'singleplayer';
window.isAwaitingStateSync = false;
window.isWinnerAlertShowing = false;
window.isAnimatingDeal = false;
window.isResolvingTrick = false;
window.florResuelta = false;
window.syncTimeout = null;

const TURN_TIME = 25;
let lastJugadorPts = 0, lastOponentePts = 0, turnTimerInterval = null, autoRepartirInterval = null;
const botDelay = () => new Promise(r => setTimeout(r, 1200 + Math.random() * 1000));
const playAudio = (k) => { if (window.audio && typeof window.audio.play === 'function') window.audio.play(k); };
const $ = (id) => document.getElementById(id);
const setDisp = (id, d) => { const e = $(id); if (e) e.style.display = d; };
const esRed = () => window.modoJuego === 'multiplayer';
const miManoIni = () => (game.manoInicialJugador && game.manoInicialJugador.length) ? game.manoInicialJugador : game.manoJugador;
const TOQUE_LABEL = { envido: 'Envido', real_envido: 'Real Envido', falta_envido: 'Falta Envido' };

// Caché DOM + estado previo primitivo (0 asignaciones y 0 escrituras DOM en frames estables)
let _dom = null, _syncLocked = null, _repHidden = false;
const _pr = {
    n: 0, ayu: -1, hLen: -1, h0: null, h1: null, h2: null, p0: false, p1: false, p2: false,
    o1: -1, o2: -1, o3: -1, m0: null, m1: null, m2: null, m3: null, mAyu: -1,
    dN: 0, dMano: -1, dMu: null, dAyu: -1,
    iniLen: -1, ini0: null, ini1: null, ini2: null, calc: { puntos: 0, tieneFlor: false, tipo: '-' },
    pJ: -1, pO: -1, lim: -1, nmJ: '', nmO: '',
    tMi: null, tHLen: -1, tEnv: null, tFlor: null, tEst: '', tCant: '',
    bLen: -1, b0: '', b1: '', b2: '',
    aIni: null, aFin: null, aTer: null, nMi: null, nModo: '', nNom: ''
};
function resetRenderCache() {
    _pr.hLen = -1; _pr.mAyu = -1; _pr.dMano = -1; _pr.iniLen = -1; _pr.pJ = -1;
    _pr.nmJ = ''; _pr.tHLen = -1; _pr.bLen = -1; _pr.aIni = null; _pr.nMi = null;
}
function getDOM() {
    if (_dom) return _dom;
    _dom = {
        table: document.querySelector('.table'), deckArea: document.querySelector('.deck-area'),
        plyHand: $('player-hand'), oppHand: $('opponent-hand'), partnerHand: $('partner-hand'),
        rivalL: $('rival-left-hand'), rivalR: $('rival-right-hand'),
        play2p: $('play-area'), play4p: $('play-area-4p'), mesaOpp: $('mesa-oponente'), mesaPly: $('mesa-jugador'),
        slots4p: [0, 1, 2, 3].map(s => $('slot-seat-' + s)), bazas: [1, 2, 3].map(i => $('baza-' + i)),
        envPts: $('envido-pts'), florPts: $('flor-pts'), lblJ: $('label-malas-buenas-jugador'), lblO: $('label-malas-buenas-oponente'),
        btnFlor: $('btn-flor'), btnEnv: $('btn-envido'), btnTruco: $('btn-truco'), btnRep: $('btn-repartir'),
        scJ: $('mini-score-yo'), scO: $('mini-score-rival'), nmJ: $('mini-name-yo'), nmO: $('mini-name-rival'),
        actions: $('actions-panel'), inicio: $('pantalla-inicio')
    };
    return _dom;
}

(function cargarConfig() {
    try {
        const raw = typeof localStorage !== 'undefined' && localStorage.getItem('truco_user_config');
        if (!raw) return;
        const c = JSON.parse(raw);
        if (c.nombreJugador) game.config.nombreJugador = c.nombreJugador;
        if (c.nombreOponente) game.config.nombreOponente = c.nombreOponente;
        if (c.limitePuntos) game.config.limitePuntos = c.limitePuntos;
        if (c.sonido !== undefined) window.audio?.setMuted?.(!c.sonido);
        if (c.vibracion !== undefined) game.config.vibration = !!c.vibracion;
        if (c.mostrarAyuda !== undefined) game.config.mostrarAyuda = !!c.mostrarAyuda;
    } catch (_) {}
})();

window.ocultarBotonRepartir = function () {
    clearInterval(autoRepartirInterval); autoRepartirInterval = null;
    clearTimeout(window._finDeRondaTimeout); window._finDeRondaTimeout = null;
    const btn = _dom ? _dom.btnRep : $('btn-repartir');
    if (btn && btn.style.display !== 'none') btn.style.display = 'none';
    _repHidden = true;
};

window.resetTimer = function () {
    clearInterval(turnTimerInterval); turnTimerInterval = null;
    const c = $('turn-timer-container'), b = $('turn-timer-bar'), s = $('turn-timer-seconds');
    if (c && c.style.display !== 'none') c.style.display = 'none';
    if (b) b.style.width = '100%';
    if (s && s.style.display !== 'none') { s.style.display = 'none'; s.innerText = `${TURN_TIME}s`; s.style.color = 'rgba(255,255,255,.7)'; }
};

window.startTurnTimer = function (syncStart) {
    window.resetTimer();
    if (!esRed() || game.turnoSeat !== 0 || game.rondaTerminada || !game.partidoIniciado) return;
    let left = Math.max(0, TURN_TIME - Math.floor((Date.now() - (syncStart || Date.now())) / 1000));
    const c = $('turn-timer-container'), b = $('turn-timer-bar'), s = $('turn-timer-seconds');
    if (c) c.style.display = 'block';
    if (s) { s.style.display = 'block'; s.innerText = `${left}s`; s.style.color = left <= 5 ? 'rgba(231,76,60,.95)' : 'rgba(255,255,255,.7)'; }
    if (b) { b.style.transition = 'none'; b.style.width = `${(left / TURN_TIME) * 100}%`; if (left > 0) setTimeout(() => { b.style.transition = `width ${left}s linear`; b.style.width = '0%'; }, 50); }
    turnTimerInterval = setInterval(() => {
        left--;
        if (s) { s.innerText = `${Math.max(0, left)}s`; s.style.color = left <= 5 ? 'rgba(231,76,60,.95)' : 'rgba(255,255,255,.7)'; }
        if (left <= 0) {
            window.resetTimer();
            const mc = $('modal-custom');
            if ((!mc || mc.style.display !== 'block') && game.manoJugador.length) {
                logJugada('⏳ Tiempo agotado. Carta al azar.', 'sistema');
                jugarUI(Math.floor(Math.random() * game.manoJugador.length)).catch(() => {});
            }
        }
    }, 1000);
};

window.mostrarMarcadorTemporal = function () {
    const m = $('mini-marcador'); if (!m || m.dataset.manual === 'true') return;
    m.classList.add('show-score');
    clearTimeout(window.marcadorTimeout);
    window.marcadorTimeout = setTimeout(() => { if (m.dataset.manual !== 'true') m.classList.remove('show-score'); }, 4500);
};

window.toggleMarcadorGlobal = function () {
    const m = $('mini-marcador'); if (!m) return;
    const on = m.dataset.manual !== 'true';
    m.dataset.manual = String(on); m.classList.toggle('show-score', on);
    setDisp('ayudante-puntos', on ? 'flex' : 'none');
};
window.toggleScoreModal = () => window.toggleMarcadorGlobal();

window.updateSyncUIState = function () {
    const locked = Boolean(window.isAwaitingStateSync && esRed());
    if (locked === _syncLocked) return;
    _syncLocked = locked;
    getDOM().table?.classList.toggle('sync-locked', locked);
};

function logJugada(texto, tipo = 'sistema') {
    const feed = $('game-feed');
    if (feed) {
        const msg = document.createElement('div');
        msg.className = `feed-msg ${tipo}`; msg.innerText = texto;
        feed.prepend(msg);
        setTimeout(() => { msg.style.opacity = '0'; msg.style.transform = 'translateX(-20px)'; setTimeout(() => msg.remove(), 500); }, 8000);
    }
    if (window.ChatManager?.registrarEventoMano && !(typeof texto === 'string' && texto.startsWith('💬 '))) {
        const cat = /FLOR|Flor|Envido|TRUCO|Truco|RETRUCO|VALE|QUIERO|No quiero|mazo/.test(texto) ? 'canto'
            : /baza|Baza|⚔️|⚖️/.test(texto) ? 'baza' : /Muestra|muestra|mezclas|reparta/.test(texto) ? 'muestra'
            : /partido|revancha|ganó|ganaste/.test(texto) ? 'ronda' : 'carta';
        const tit = { carta: 'Carta', canto: 'Canto / Grito', baza: 'Baza', muestra: 'Mesa', ronda: 'Mesa' }[cat];
        window.ChatManager.registrarEventoMano({ tipo: cat, autor: tipo === 'propio' ? 'Tú' : tipo === 'rival' ? 'Rival' : 'Mesa', titulo: tit, detalle: texto, tiempo: Date.now() });
    }
}
window.logJugada = logJugada;
window.agregarLogChat = (autor, texto, mio) => logJugada(`💬 ${mio ? 'Tú' : (autor || 'Rival')}: ${texto}`, mio ? 'propio' : 'rival');

async function resolverChoqueFlores(pts0, n0, cnt0, pts1, n1, cnt1, canChoose) {
    const gana0 = pts0 > pts1 || (pts0 === pts1 && game.manoDelPartido === 'jugador');
    if (canChoose && window.UI?.options) {
        const resp = await window.UI.options(
            `🌸 ¡CHOQUE DE FLORES!<br>Tu equipo: ${pts0} (${n0}) · Rivales: ${pts1} (${n1})`,
            [{ label: '¡CONTRA FLOR AL RESTO!', value: 'contra', danger: true }, { label: 'Con Flor me achico (ambos +3)', value: 'achico', neutral: true }],
            '🌸 Choque de Flores'
        );
        if (resp === 'contra') {
            const p = game.calcPuntosFalta();
            window.shakeCards?.();
            if (gana0) { game.puntosPartido.jugador += p; await window.UI.alert(`🗣️ ¡CONTRA FLOR AL RESTO! (${pts0} vs ${pts1})<br>¡Ganó tu equipo! (+${p} pts) 🌸`); }
            else { game.puntosPartido.oponente += p; await window.UI.alert(`🗣️ ¡CONTRA FLOR AL RESTO! (${pts0} vs ${pts1})<br>¡Ganaron los rivales! (+${p} pts) 🤖`); }
            return;
        }
    }
    await window.UI?.alert?.(`🌸 Choque de Flores (${pts0} vs ${pts1}). Ambos bandos cobran 3 pts por Flor.`);
    game.puntosPartido.jugador += cnt0 * 3; game.puntosPartido.oponente += cnt1 * 3;
}

async function resolverFlorSingleplayer() {
    if (esRed() || game.envidoCantado || window.florResuelta) return;
    if (!game.players || game.players.length < 2 || !game.players.every(p => p.hand?.length === 3)) return;
    const flores = game.players.map((p, idx) => {
        const c = game.calcularPuntosEnvidoFlor(p.initialHand?.length === 3 ? p.initialHand : p.hand);
        return { seat: idx, team: p.team, name: p.name, tieneFlor: c.tieneFlor, puntos: c.puntos };
    }).filter(f => f.tieneFlor);
    if (!flores.length) return;

    window.florResuelta = true; game.envidoCantado = true; playAudio('flor');
    const f0 = flores.filter(f => f.team === 0), f1 = flores.filter(f => f.team === 1);
    if (f0.length && !f1.length) {
        const pts = f0.length * 3, nom = f0.map(f => f.name).join(' y ');
        logJugada(`🌸 ${nom}: ¡FLOR! (+${pts} pts)`, 'propio'); game.puntosPartido.jugador += pts;
        await window.UI?.alert?.(`🌸 ¡FLOR en tu equipo (${nom})! (+${pts} pts)`);
    } else if (f1.length && !f0.length) {
        const pts = f1.length * 3, nom = f1.map(f => f.name).join(' y ');
        logJugada(`🤖 ${nom}: ¡FLOR! (+${pts} pts)`, 'rival'); game.puntosPartido.oponente += pts;
        await window.UI?.alert?.(`🤖 ${nom} tienen FLOR (+${pts} pts).`);
    } else {
        logJugada('🌸 ¡CHOQUE DE FLORES!', 'sistema');
        const m0 = f0.reduce((a, b) => b.puntos > a.puntos ? b : a, f0[0]);
        const m1 = f1.reduce((a, b) => b.puntos > a.puntos ? b : a, f1[0]);
        await resolverChoqueFlores(m0.puntos, m0.name, f0.length, m1.puntos, m1.name, f1.length, f0.some(f => f.seat === 0));
    }
    if (await verificarLimitesPartido()) return;
    game.fase = 'truco'; renderJuego();
}

async function resolverToqueEnvido(chain, iniciador) {
    const falta = game.calcPuntosFalta();
    const tus = game.calcularMejorEnvidoEquipo(0).puntos, mis = game.calcularMejorEnvidoEquipo(1).puntos;
    let turno = iniciador === 'jugador' ? 'oponente' : 'jugador';
    const mostrar = async (pts, lbl) => {
        window.shakeCards?.(); game.recordarPuntosRival(tus, false); game.analizarBluff(tus, iniciador === 'jugador');
        const gana = tus > mis || (tus === mis && game.manoDelPartido === 'jugador');
        if (gana) { game.puntosPartido.jugador += pts; logJugada(`¡Ganaste el ${lbl} (${tus} vs ${mis})! (+${pts} pts)`, 'propio'); await window.UI.alert(`¡Ganaste el ${lbl}! (${tus} vs ${mis}) (+${pts} Pts)`); }
        else { game.puntosPartido.oponente += pts; logJugada(`Perdiste el ${lbl} (${tus} vs ${mis}). (+${pts} pts IA)`, 'rival'); await window.UI.alert(`Perdiste el ${lbl} (${tus} vs ${mis}) (+${pts} Pts IA)`); }
    };

    while (true) {
        const last = chain[chain.length - 1], lbl = TOQUE_LABEL[last] || 'Envido';
        const pAcc = GameStateManager.calcularPuntosEnvidoCadena(chain, true, falta);
        const pRej = GameStateManager.calcularPuntosEnvidoCadena(chain, false, falta);
        if (turno === 'oponente') {
            const dec = game.decidirEnvido(last, mis, game.puntosPartido.jugador - game.puntosPartido.oponente);
            await botDelay();
            if (dec === 'no') { playAudio('no_quiero'); game.puntosPartido.jugador += pRej; logJugada(`🤖 Rival: No quiso (+${pRej} pts)`, 'propio'); await window.UI.alert(`🤖 Rival: No quiero. (+${pRej} Pts)`); return; }
            if ((dec === 'real' || dec === 'falta') && last !== 'falta_envido') {
                const nxt = (last === 'real_envido' || dec === 'falta') ? 'falta_envido' : 'real_envido';
                chain.push(nxt); playAudio(nxt); logJugada(`🤖 Rival: ¡${TOQUE_LABEL[nxt].toUpperCase()}!`, 'rival');
                turno = 'jugador'; continue;
            }
            playAudio('quiero'); await window.UI.alert(`🤖 Rival: ¡QUIERO con ${mis}!`);
            await mostrar(pAcc, lbl); return;
        }
        const opts = [{ label: `¡Quiero! (${pAcc} pts)`, value: 'quiero', success: true, primary: true }, { label: `No quiero (+${pRej} pts IA)`, value: 'no_quiero', neutral: true }];
        if (last === 'envido') opts.push({ label: '¡Real Envido! (5 pts)', value: 'real_envido' }, { label: `¡Falta Envido! (${falta} pts)`, value: 'falta_envido', danger: true });
        else if (last === 'real_envido') opts.push({ label: `¡Falta Envido! (${falta} pts)`, value: 'falta_envido', danger: true });
        const resp = await window.UI.options(`🤖 IA: ¡${lbl}!<br>Tus puntos: ${tus}`, opts, lbl);
        if (resp === 'quiero') { playAudio('quiero'); await mostrar(pAcc, lbl); return; }
        if (resp === 'real_envido' || resp === 'falta_envido') {
            chain.push(resp); playAudio(resp); logJugada(`🗣️ ¡${TOQUE_LABEL[resp].toUpperCase()}!`, 'propio');
            await window.UI.alert(`🗣️ Tú: ¡${TOQUE_LABEL[resp].toUpperCase()}!`); turno = 'oponente'; continue;
        }
        playAudio('no_quiero'); game.puntosPartido.oponente += pRej; logJugada(`No quisiste el ${lbl} (+${pRej} pts IA)`, 'propio');
        await window.UI.alert(`No quisiste el ${lbl}. (+${pRej} Pts IA)`); return;
    }
}

window.iniciarSolo = function (num = 2) {
    try {
        window.ocultarBotonRepartir();
        if (typeof borrarSesionLocal === 'function') borrarSesionLocal();
        setDisp('pantalla-inicio', 'none'); window.modoJuego = 'singleplayer';
        game.partidoIniciado = false; game.configurarJugadores(num); game.iniciarRonda(); resetRenderCache();
        setDisp('actions-panel', window.innerWidth <= 768 ? 'flex' : 'block');
        const ct = $('btn-chat-toggle'); if (ct) { ct.style.display = 'inline-flex'; ct.classList.remove('hidden'); }
        window.ChatManager?.habilitarChat?.(true, null);
        logJugada(num === 4 ? '👥 ¡Partida en Parejas (2 vs 2)!' : '🧉 ¡Suerte en el paño, gurí!', 'sistema');
        window.animarReparto();
    } catch (err) { console.error(err); window.isAnimatingDeal = false; renderJuego(); }
};

function crearCartaDOM(carta, bocaAbajo = false, isMuestra = false) {
    const div = document.createElement('div');
    div.className = 'card pixel-card' + (bocaAbajo ? ' card-facedown' : '') + (isMuestra ? ' card-muestra' : '');
    if (!bocaAbajo && carta) {
        div.style.cssText = `background-image:url("${Carta.getImageUrl(carta)}");background-size:100% 100%;background-position:center;background-color:transparent`;
        if (carta.esPieza && game.config?.mostrarAyuda) {
            div.classList.add('pieza-glowing');
            const tag = document.createElement('div'); tag.className = 'pieza-label-pixel'; tag.innerText = 'PIEZA';
            div.appendChild(tag);
        }
    }
    return div;
}

function aplicarClasesMazo(el) {
    const d = (game.manoSeat + game.numJugadores - 1) % game.numJugadores;
    el.className = `deck-area deck-seat-${d}${game.numJugadores === 4 ? ' deck-4p' : ''}${d === 0 ? ' deck-mi-derecha' : (d === 2 || (game.numJugadores === 2 && d === 1)) ? ' deck-su-derecha' : ''}`;
}

window.animarReparto = async function () {
    window.ocultarBotonRepartir(); if (window.isAnimatingDeal) return;
    window.isAnimatingDeal = true;
    const d = getDOM();
    try {
        [d.oppHand, d.plyHand, d.partnerHand, d.rivalL, d.rivalR].forEach(e => { if (e) e.innerHTML = ''; });
        if (d.deckArea) { d.deckArea.innerHTML = ''; aplicarClasesMazo(d.deckArea); const mv = document.createElement('div'); mv.className = 'card pixel-card card-deck'; d.deckArea.appendChild(mv); }
        const is4 = game.numJugadores === 4;
        [d.partnerHand, d.rivalL, d.rivalR, d.play4p].forEach(e => { if (e) e.style.display = is4 ? 'flex' : 'none'; });
        [d.oppHand, d.play2p].forEach(e => { if (e) e.style.display = is4 ? 'none' : 'flex'; });

        if (is4) {
            const hosts = [d.plyHand, d.rivalR, d.partnerHand, d.rivalL];
            for (let r = 0; r < 3; r++) for (let s = 0; s < 4; s++) {
                const seat = (game.manoSeat + s) & 3, c = game.players[seat]?.hand[r], host = hosts[seat];
                playAudio('card-deal');
                if (c && host) { const cd = crearCartaDOM(c, seat !== 0); cd.classList.add('animate-deal', `fan-3-${r}`); if (seat === 0) cd.addEventListener('click', () => jugarUI(r)); host.appendChild(cd); }
                await new Promise(res => setTimeout(res, 120));
            }
        } else {
            for (let i = 0; i < 3; i++) {
                playAudio('card-deal');
                const c0 = game.manoJugador[i], c1 = game.manoOponente[i];
                if (c0 && d.plyHand) { const cd = crearCartaDOM(c0, false); cd.classList.add('animate-deal', `fan-3-${i}`); cd.addEventListener('click', () => jugarUI(i)); d.plyHand.appendChild(cd); }
                if (c1 && d.oppHand) { const co = crearCartaDOM(c1, true); co.classList.add('animate-deal', `fan-3-${i}`); d.oppHand.appendChild(co); }
                await new Promise(res => setTimeout(res, 200));
            }
        }
        if (game.muestra && d.deckArea) { playAudio('card-play'); const m = crearCartaDOM(game.muestra, false, true); m.classList.add('appearing'); d.deckArea.insertBefore(m, d.deckArea.firstChild); }
    } catch (e) { console.error(e); }
    finally { window.ocultarBotonRepartir(); window.isAnimatingDeal = false; resetRenderCache(); renderJuego(); }
    if (!esRed()) { try { await resolverFlorSingleplayer(); if (game.turnoSeat !== 0 && !game.rondaTerminada) setTimeout(() => jugarBot(), 600); } catch (e) { console.error(e); } }
};

window.shakeCards = () => document.querySelectorAll('.card').forEach(c => { c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake'); setTimeout(() => c.classList.remove('shake'), 800); });

function habilitarArrastreYJuego(cardDOM, index, myCards, plyHandEl) {
    let sx = 0, sy = 0, drag = false, dragged = false, slot = index, pid = null, centers = [], shift = 0, sibs = [];
    cardDOM.addEventListener('pointerdown', (e) => {
        if ((e.pointerType === 'mouse' && e.button !== 0) || window.isAnimatingDeal) return;
        sx = e.clientX; sy = e.clientY; drag = dragged = false; slot = index; pid = e.pointerId;
        sibs = Array.from(plyHandEl.children).filter(el => el.classList.contains('card'));
        const rects = sibs.map(el => el.getBoundingClientRect());
        centers = rects.map(r => r.left + r.width / 2);
        shift = centers.length > 1 ? Math.max(40, Math.abs(centers[1] - centers[0])) : ((rects[0]?.width || 96) - 12);
        try { cardDOM.setPointerCapture(e.pointerId); } catch (_) {}
    });
    cardDOM.addEventListener('pointermove', (e) => {
        if (pid === null || e.pointerId !== pid) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!drag && Math.hypot(dx, dy) >= 7) { drag = dragged = true; cardDOM.classList.add('is-dragging'); navigator.vibrate?.(10); }
        if (!drag) return;
        cardDOM.style.transform = `translate3d(${dx}px,${dy - 12}px,0) scale(1.1) rotate(${dx * 0.04}deg)`;
        const cx = (centers[index] || 0) + dx; let near = index, best = Infinity;
        centers.forEach((c, i) => { const d = Math.abs(cx - c); if (d < best) { best = d; near = i; } });
        if (near !== slot) {
            slot = near;
            sibs.forEach((s, i) => {
                if (i === index) return;
                s.style.transition = 'transform .2s cubic-bezier(.2,.9,.3,1)';
                s.style.transform = (index < slot && i > index && i <= slot) ? `translateX(-${shift}px)` : (index > slot && i >= slot && i < index) ? `translateX(${shift}px)` : '';
            });
        }
    });
    const end = (e) => {
        if (pid === null || e.pointerId !== pid) return;
        try { cardDOM.releasePointerCapture(e.pointerId); } catch (_) {}
        pid = null; if (!drag) return;
        const dy = e.clientY - sy;
        cardDOM.classList.remove('is-dragging'); cardDOM.style.transform = '';
        sibs.forEach(s => { s.style.transform = ''; s.style.transition = ''; });
        if (slot !== index && slot >= 0 && slot < myCards.length) {
            const [mv] = myCards.splice(index, 1); myCards.splice(slot, 0, mv);
            if (game.players[0]) game.players[0].hand = myCards;
            game.manoJugador = myCards; playAudio('card-play'); renderJuego();
        } else if (dy < -80 && game.turnoSeat === 0 && !game.rondaTerminada && !window.isAwaitingStateSync) jugarUI(index);
        else renderJuego();
        dragged = true; drag = false; setTimeout(() => { dragged = false; }, 350);
    };
    cardDOM.addEventListener('pointerup', end);
    cardDOM.addEventListener('pointercancel', end);
    cardDOM.addEventListener('click', (e) => { if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); return; } jugarUI(index); });
}

function renderBackHand(el, cards) {
    if (!el) return;
    el.style.display = 'flex'; el.innerHTML = '';
    for (let i = 0, n = cards.length; i < n; i++) { const cd = crearCartaDOM(cards[i], true); cd.classList.add(`fan-${n}-${i}`); el.appendChild(cd); }
}

function renderJuego() {
    window.renderJuego = renderJuego;
    if (window.isAnimatingDeal) return;
    const d = getDOM(), pr = _pr;

    const locked = Boolean(window.isAwaitingStateSync && esRed());
    if (locked !== _syncLocked) { _syncLocked = locked; d.table?.classList.toggle('sync-locked', locked); }
    if (!GameStateManager.debeMostrarRepartir(game) && !_repHidden) window.ocultarBotonRepartir();

    const n = game.numJugadores, ayu = game.config.mostrarAyuda ? 1 : 0, ps = game.players;
    const my = ps[0]?.hand || game.manoJugador || [], hLen = my.length;
    const h0 = my[0] || null, h1 = my[1] || null, h2 = my[2] || null;
    const p0 = !!(h0 && h0.esPieza), p1 = !!(h1 && h1.esPieza), p2 = !!(h2 && h2.esPieza);
    const o1 = (ps[1]?.hand || game.manoOponente || []).length;
    const o2 = n === 4 ? (ps[2]?.hand?.length || 0) : 0, o3 = n === 4 ? (ps[3]?.hand?.length || 0) : 0;

    if (pr.n !== n || pr.ayu !== ayu || pr.hLen !== hLen || pr.h0 !== h0 || pr.h1 !== h1 || pr.h2 !== h2 ||
        pr.p0 !== p0 || pr.p1 !== p1 || pr.p2 !== p2 || pr.o1 !== o1 || pr.o2 !== o2 || pr.o3 !== o3) {
        pr.n = n; pr.ayu = ayu; pr.hLen = hLen; pr.h0 = h0; pr.h1 = h1; pr.h2 = h2;
        pr.p0 = p0; pr.p1 = p1; pr.p2 = p2; pr.o1 = o1; pr.o2 = o2; pr.o3 = o3;
        if (n === 4) {
            if (d.oppHand) d.oppHand.style.display = 'none';
            if (d.play2p) d.play2p.style.display = 'none';
            if (d.play4p) d.play4p.style.display = 'flex';
            renderBackHand(d.partnerHand, ps[2]?.hand || []); renderBackHand(d.rivalR, ps[1]?.hand || []); renderBackHand(d.rivalL, ps[3]?.hand || []);
        } else {
            if (d.partnerHand) d.partnerHand.style.display = 'none';
            if (d.rivalL) d.rivalL.style.display = 'none';
            if (d.rivalR) d.rivalR.style.display = 'none';
            if (d.play4p) d.play4p.style.display = 'none';
            if (d.play2p) d.play2p.style.display = 'flex';
            renderBackHand(d.oppHand, ps[1]?.hand || game.manoOponente || []);
        }
        if (d.plyHand) {
            d.plyHand.innerHTML = '';
            for (let i = 0; i < hLen; i++) { const cd = crearCartaDOM(my[i], false); cd.classList.add(`fan-${hLen}-${i}`); cd.dataset.index = i; habilitarArrastreYJuego(cd, i, my, d.plyHand); d.plyHand.appendChild(cd); }
        }
    }

    const sl = game.mesaSlots, m0 = sl[0] || game.mesa?.jugador || null, m1 = sl[1] || game.mesa?.oponente || null;
    const m2 = n === 4 ? (sl[2] || null) : null, m3 = n === 4 ? (sl[3] || null) : null;
    if (pr.mAyu !== ayu || pr.m0 !== m0 || pr.m1 !== m1 || pr.m2 !== m2 || pr.m3 !== m3) {
        pr.mAyu = ayu; pr.m0 = m0; pr.m1 = m1; pr.m2 = m2; pr.m3 = m3;
        if (n === 4) { for (let s = 0; s < 4; s++) { const el = d.slots4p[s]; if (el) { el.innerHTML = ''; if (sl[s]) el.appendChild(crearCartaDOM(sl[s])); } } }
        else { if (d.mesaOpp) { d.mesaOpp.innerHTML = ''; if (m1) d.mesaOpp.appendChild(crearCartaDOM(m1)); } if (d.mesaPly) { d.mesaPly.innerHTML = ''; if (m0) d.mesaPly.appendChild(crearCartaDOM(m0)); } }
    }

    const mu = game.muestra;
    if ((pr.dN !== n || pr.dMano !== game.manoSeat || pr.dMu !== mu || pr.dAyu !== ayu) && d.deckArea) {
        pr.dN = n; pr.dMano = game.manoSeat; pr.dMu = mu; pr.dAyu = ayu;
        d.deckArea.innerHTML = ''; aplicarClasesMazo(d.deckArea);
        if (mu) d.deckArea.appendChild(crearCartaDOM(mu, false, true));
        const mazo = crearCartaDOM(null, true); mazo.classList.remove('card-facedown'); mazo.classList.add('card-deck'); d.deckArea.appendChild(mazo);
    }

    const ini = miManoIni(), iLen = ini.length, i0 = ini[0] || null, i1 = ini[1] || null, i2 = ini[2] || null;
    if (pr.iniLen !== iLen || pr.ini0 !== i0 || pr.ini1 !== i1 || pr.ini2 !== i2) {
        pr.iniLen = iLen; pr.ini0 = i0; pr.ini1 = i1; pr.ini2 = i2;
        pr.calc = game.calcularPuntosEnvidoFlor(ini);
        if (d.envPts) d.envPts.innerText = `${pr.calc.puntos} pts (${pr.calc.tipo})`;
        if (d.florPts) d.florPts.innerText = pr.calc.tieneFlor ? 'Sí (Obligatorio)' : 'No';
    }
    const calc = pr.calc;

    const ptsJ = game.puntosPartido.jugador, ptsO = game.puntosPartido.oponente, lim = game.config.limitePuntos;
    if (pr.pJ !== ptsJ || pr.pO !== ptsO || pr.lim !== lim) {
        pr.pJ = ptsJ; pr.pO = ptsO; pr.lim = lim;
        if (d.lblJ) d.lblJ.innerText = ptsJ < lim / 2 ? 'MALAS' : 'BUENAS';
        if (d.lblO) d.lblO.innerText = ptsO < lim / 2 ? 'MALAS' : 'BUENAS';
        if (d.scJ) d.scJ.innerText = ptsJ;
        if (d.scO) d.scO.innerText = ptsO;
        if ((ptsJ >= lim || ptsO >= lim) && !game.partidoFinalizado) setTimeout(verificarLimitesPartido, 300);
        if (ptsJ !== lastJugadorPts || ptsO !== lastOponentePts) { lastJugadorPts = ptsJ; lastOponentePts = ptsO; if (game.partidoIniciado) window.mostrarMarcadorTemporal(); }
    }

    if (pr.nmJ !== game.config.nombreJugador || pr.nmO !== game.config.nombreOponente) {
        pr.nmJ = game.config.nombreJugador; pr.nmO = game.config.nombreOponente;
        if (d.nmJ) d.nmJ.innerText = pr.nmJ;
        if (d.nmO) d.nmO.innerText = pr.nmO;
    }

    const esMi = game.turnoSeat === 0, ap = game.apuestaTruco;
    if (pr.tMi !== esMi || pr.tHLen !== hLen || pr.tEnv !== game.envidoCantado || pr.tFlor !== calc.tieneFlor || pr.tEst !== ap.estado || pr.tCant !== ap.turnoCantar) {
        pr.tMi = esMi; pr.tHLen = hLen; pr.tEnv = game.envidoCantado; pr.tFlor = calc.tieneFlor; pr.tEst = ap.estado; pr.tCant = ap.turnoCantar;
        if (d.btnFlor && d.btnEnv) {
            if (hLen === 3 && !game.envidoCantado) {
                d.btnFlor.style.display = calc.tieneFlor ? 'block' : 'none';
                d.btnEnv.style.display = calc.tieneFlor ? 'none' : 'block';
                d.btnFlor.style.opacity = esMi ? '1' : '0.7';
                d.btnEnv.style.opacity = esMi ? '1' : '0.5';
                d.btnEnv.style.filter = esMi ? 'none' : 'grayscale(80%)';
            } else { d.btnFlor.style.display = d.btnEnv.style.display = 'none'; }
        }
        if (d.btnTruco) {
            const bloq = !esMi || ap.turnoCantar === 'oponente' || ap.estado === 'vale4';
            d.btnTruco.style.opacity = bloq ? '0.4' : '1';
            d.btnTruco.style.filter = bloq ? 'grayscale(100%)' : 'none';
            d.btnTruco.style.pointerEvents = bloq ? 'none' : 'auto';
            const lbl = { nada: '¡TRUCO!', truco: '¡RETRUCO!', retruco: '¡VALE 4!' }[ap.estado];
            if (lbl) d.btnTruco.innerText = lbl;
        }
    }

    const rb = game.registroBazas, bLen = rb.length;
    if (pr.bLen !== bLen || pr.b0 !== rb[0] || pr.b1 !== rb[1] || pr.b2 !== rb[2]) {
        pr.bLen = bLen; pr.b0 = rb[0]; pr.b1 = rb[1]; pr.b2 = rb[2];
        for (let i = 0; i < 3; i++) { const b = rb[i]; if (d.bazas[i]) d.bazas[i].className = 'baza-slot' + (b === 'jugador' ? ' baza-p' : b === 'oponente' ? ' baza-o' : b === 'empate' ? ' baza-e' : ''); }
    }

    if (pr.aIni !== game.partidoIniciado || pr.aFin !== game.partidoFinalizado || pr.aTer !== game.rondaTerminada ||
        pr.nMi !== esMi || pr.nModo !== window.modoJuego || pr.nNom !== game.config.nombreOponente) {
        pr.aIni = game.partidoIniciado; pr.aFin = game.partidoFinalizado; pr.aTer = game.rondaTerminada;
        pr.nMi = esMi; pr.nModo = window.modoJuego; pr.nNom = game.config.nombreOponente;
        const isIni = Boolean(d.inicio && d.inicio.style.display !== 'none');
        if (d.actions) d.actions.style.display = (isIni || !game.partidoIniciado) ? 'none' : (window.innerWidth <= 768 ? 'flex' : 'block');
        if (game.partidoIniciado && !game.partidoFinalizado && !game.rondaTerminada && esRed()) {
            window.resetTimer();
            if (esMi) { window.startTurnTimer(window.lastServerData?.timerStartTime || Date.now()); if (typeof removerEstadoRival === 'function') removerEstadoRival(); }
            else if (typeof mostrarEstadoRival === 'function') mostrarEstadoRival(`${(game.config.nombreOponente && game.config.nombreOponente !== 'RIVAL') ? game.config.nombreOponente : 'Rival'} está pensando...`);
        } else { window.resetTimer(); if (typeof removerEstadoRival === 'function') removerEstadoRival(); }
    }
}

window.startSyncTimeout = function (ms = 4000) {
    clearTimeout(window.syncTimeout);
    window.syncTimeout = setTimeout(() => { if (!window.isAwaitingStateSync) return; window.isAwaitingStateSync = false; toggleSyncOverlay?.(false); renderJuego(); }, ms);
};

async function jugarUI(idx) {
    if (game.turnoSeat !== 0 || game.rondaTerminada || window.isAwaitingStateSync || window.isAnimatingDeal || window.isResolvingTrick) return;
    window.lastPlayerPlayTime = Date.now();
    const c = game.players[0]?.hand[idx]; if (!c) return;
    const nom = typeof c.getNombreCriollo === 'function' ? c.getNombreCriollo(game.paloMuestra, game.piezasActivas) : `${c.valor} de ${c.palo}`;
    if (!game.jugarCarta(0, idx)) { logJugada('⚠️ No podés jugar esa carta ahora.', 'sistema'); return; }
    logJugada(`🃏 Jugaste ${nom}`, 'propio'); playAudio('card-play');
    if (esRed()) {
        window.isAwaitingStateSync = true; window.startSyncTimeout();
        enviarAccionFirebase('jugar_carta', { index: idx, carta: { valor: c.valor, palo: c.palo } });
        sincronizarEstadoMotor({ timerStartTime: Date.now() });
    }
    renderJuego();
    if (game.mesaSlots.filter(Boolean).length === game.numJugadores) {
        await verificarResolucionMesa(); if (esRed()) sincronizarEstadoMotor({ timerStartTime: Date.now() });
    } else if (!esRed() && game.turnoSeat !== 0) setTimeout(() => jugarBot(), 600);
}

async function verificarLimitesPartido() {
    if (game.partidoFinalizado || window.isWinnerAlertShowing) return true;
    const lim = game.config.limitePuntos, jL = game.puntosPartido.jugador >= lim, oL = game.puntosPartido.oponente >= lim;
    if (!jL && !oL) return false;
    window.ocultarBotonRepartir(); window.isWinnerAlertShowing = true; game.partidoFinalizado = true;
    const win = (jL && !oL) ? 'jugador' : (oL && !jL) ? 'oponente' : game.manoDelPartido;
    await window.UI.alert(win === 'jugador' ? `🎉 ¡GANASTE ${game.puntosPartido.jugador} a ${game.puntosPartido.oponente}! 🧉` : `💀 ¡PERDISTE ${game.puntosPartido.oponente} a ${game.puntosPartido.jugador}! 🤖`, '🏆 FIN DEL PARTIDO 🏆');
    window.resetTimer(); window.isWinnerAlertShowing = false;
    if (esRed()) {
        window.finalizarSalaFirebase();
        if (await window.UI.confirm('¿Pedir revancha al rival?', 'Revancha')) {
            window.ocultarBotonRepartir(); window.esperandoRespuestaRevancha = true; enviarAccionFirebase('pedir_revancha');
            await window.UI.alert('Esperando respuesta del rival...');
        } else { enviarAccionFirebase('respuesta_revancha', { aceptada: false }); setTimeout(() => location.reload(), 500); }
    } else if (await window.UI.confirm('¿Jugar revancha contra la IA?')) {
        window.ocultarBotonRepartir(); game.puntosPartido = { jugador: 0, oponente: 0 }; game.partidoFinalizado = game.partidoIniciado = false;
        window.iniciarSolo(game.numJugadores || 2);
    } else location.reload();
    return true;
}

async function jugarBot() {
    const rid = game.idRonda, seat = game.turnoSeat, bot = game.players[seat];
    if (!bot || !bot.isBot || !bot.hand?.length || game.rondaTerminada) return;
    await botDelay();
    if (game.rondaTerminada || game.idRonda !== rid || game.turnoSeat !== seat || !bot.hand.length) return;
    const hand = bot.hand, poder = game.evaluarPoderMano(hand);
    if (bot.team === 1) {
        const eIA = game.calcularMejorEnvidoEquipo(1), eJG = game.calcularMejorEnvidoEquipo(0);
        if (hand.length === 3 && !game.envidoCantado && !eIA.tieneFlor && !eJG.tieneFlor && eIA.puntos >= 27 && Math.random() >= 0.1) {
            game.envidoCantado = true;
            const dif = game.puntosPartido.oponente - game.puntosPartido.jugador;
            const tipo = (eIA.puntos >= 33 && Math.random() < 0.4) ? 'real_envido' : (eIA.puntos >= 34 && dif < -5 && Math.random() < 0.5) ? 'falta_envido' : 'envido';
            playAudio(tipo); logJugada(`🤖 Rival: ¡${TOQUE_LABEL[tipo].toUpperCase()}!`, 'rival');
            await resolverToqueEnvido([tipo], 'oponente');
            if (await verificarLimitesPartido()) return;
            game.fase = 'truco'; renderJuego();
            if (game.rondaTerminada || game.idRonda !== rid) return;
        }
        if ((game.apuestaTruco.turnoCantar === 'ambos' || game.apuestaTruco.turnoCantar === 'oponente') && (poder > 45 || Math.random() < 0.15) && game.apuestaTruco.estado === 'nada' && Math.random() < 0.6) {
            playAudio('truco');
            if (await window.UI.confirm('🤖 IA: ¡TRUCO!<br>¿Aceptás?')) {
                game.apuestaTruco = { valor: 2, estado: 'truco', turnoCantar: 'jugador' }; logJugada('🗣️ Aceptaste el Truco', 'propio');
            } else {
                game.puntosPartido.oponente += 1; game.rondaTerminada = true; logJugada('🏳️ Al mazo en el Truco', 'propio');
                await window.UI.alert('Te achicaste (+1 Pt IA)'); renderJuego(); await window.manejarFinDeRondaUI(); return;
            }
        }
    }
    const elegida = game.elegirCartaBot(seat), jug = elegida ? game.jugarCarta(seat, hand.indexOf(elegida)) : false;
    if (jug) logJugada(`${seat === 2 ? '🤝' : '🤖'} ${bot.name} juega ${jug.getNombreCriollo(game.paloMuestra, game.piezasActivas)}`, seat === 2 ? 'propio' : 'rival');
    renderJuego();
    if (game.mesaSlots.filter(Boolean).length === game.numJugadores) await verificarResolucionMesa();
    else if (!game.rondaTerminada && game.turnoSeat !== 0) setTimeout(() => jugarBot(), 600);
}

async function verificarResolucionMesa() {
    if (game.mesaSlots.filter(Boolean).length < game.numJugadores || window.isResolvingTrick) return;
    window.isResolvingTrick = true;
    try {
        await new Promise(r => setTimeout(r, 800));
        let maxP = -1, winC = null, winS = -1;
        for (let s = 0; s < game.numJugadores; s++) { const c = game.mesaSlots[s]; if (c && c.poder > maxP) { maxP = c.poder; winC = c; winS = s; } }
        const nomW = winC ? winC.getNombreCriollo(game.paloMuestra, game.piezasActivas) : '', plyW = game.players[winS]?.name || (winS === 0 ? 'TÚ' : 'Rival');
        const res = game.evaluarMesa(); renderJuego();
        if (res?.ganadorRonda) {
            const pts = game.apuestaTruco.valor;
            if (res.ganadorRonda === 'jugador') { game.puntosPartido.jugador += pts; playAudio('win-baza'); }
            else { game.puntosPartido.oponente += pts; playAudio('loss'); }
            if (esRed()) window.sincronizarEstadoMotor?.({ timerStartTime: Date.now() });
            if (await verificarLimitesPartido()) return;
            renderJuego(); logJugada(res.ganadorRonda === 'jugador' ? `🔔 ¡Mano nuestra! 🏆 (+${pts} Pts)` : `🔔 Mano para el rival 💀 (+${pts} Pts)`, 'sistema');
            await window.manejarFinDeRondaUI();
        } else if (res) {
            if (res.ganadorMesa !== 'empate' && winC) logJugada(`⚔️ ${plyW} gana baza con ${nomW}`, res.ganadorMesa === 'jugador' ? 'propio' : 'rival');
            else if (res.ganadorMesa === 'empate') logJugada('⚖️ ¡Baza parda!', 'sistema');
            if (!esRed() && game.turnoSeat !== 0 && !game.rondaTerminada) setTimeout(() => jugarBot(), 600);
            else if (game.turnoSeat === 0 && !game.rondaTerminada) window.vibrateAction(100);
        }
    } finally { window.isResolvingTrick = false; }
}

$('btn-envido').addEventListener('click', async () => {
    if (game.manoJugador.length !== 3 || game.envidoCantado || window.isAwaitingStateSync) return;
    if (game.calcularPuntosEnvidoFlor(miManoIni()).tieneFlor) { await window.UI.alert('🌸 ¡Tenés Flor! Anula el Envido.', 'Flor Obligatoria'); return; }
    if (game.turnoSeat !== 0) { window.UI.alert('Esperá tu turno para cantar Envido.', 'Aguardá tu turno'); return; }
    const falta = game.calcPuntosFalta();
    const opt = await window.UI.options('Elegí tu toque:', [
        { label: 'Envido (2 pts)', value: 'envido', primary: true },
        { label: 'Real Envido (3 pts)', value: 'real_envido' },
        { label: `Falta Envido (${falta} pts)`, value: 'falta_envido', danger: true },
        { label: 'Cancelar', value: 'cancel', neutral: true }
    ], 'Toques (Envido)');
    if (!TOQUE_LABEL[opt]) return;
    playAudio(opt);
    if (esRed()) {
        window.isAwaitingStateSync = true; window.startSyncTimeout(); game.envidoCantado = true;
        enviarAccionFirebase('canto', { tipo: opt, pts: game.calcularPuntosEnvidoFlor(miManoIni()).puntos, valor_pts: opt === 'real_envido' ? 3 : opt === 'falta_envido' ? falta : 2 });
        await window.UI.alert(`🗣️ Tú: ¡${TOQUE_LABEL[opt].toUpperCase()}!<br>(Esperando...)`); renderJuego(); return;
    }
    if (game.calcularMejorEnvidoEquipo(1).tieneFlor) { await window.UI.alert('🛑 El rival tiene Flor.'); game.envidoCantado = true; game.fase = 'truco'; renderJuego(); return; }
    game.envidoCantado = true; await resolverToqueEnvido([opt], 'jugador');
    if (await verificarLimitesPartido()) return;
    game.fase = 'truco'; renderJuego();
});

$('btn-flor').addEventListener('click', async () => {
    if (game.manoJugador.length !== 3 || game.envidoCantado || window.isAwaitingStateSync || window.florResuelta) return;
    playAudio('flor');
    if (esRed()) {
        window.isAwaitingStateSync = true; window.startSyncTimeout(); game.envidoCantado = true;
        enviarAccionFirebase('accion', { tipo: 'canta_flor', pts: game.calcularPuntosEnvidoFlor(miManoIni()).puntos });
        await window.UI.alert('🗣️ Tú: ¡Flor!<br>(Esperando...)'); game.fase = 'truco'; renderJuego(); return;
    }
    window.florResuelta = true; game.envidoCantado = true;
    const e0 = game.calcularMejorEnvidoEquipo(0), e1 = game.calcularMejorEnvidoEquipo(1);
    if (e1.tieneFlor) { await botDelay(); await resolverChoqueFlores(e0.puntos, game.config.nombreJugador, 1, e1.puntos, game.config.nombreOponente, 1, true); }
    else { game.puntosPartido.jugador += 3; await window.UI.alert('🗣️ Tú: ¡Flor! (+3 pts).'); }
    if (await verificarLimitesPartido()) return;
    game.fase = 'truco'; renderJuego();
});

const _origIniciar = game.iniciarRonda.bind(game);
game.iniciarRonda = function (...a) { window.florResuelta = false; const r = _origIniciar(...a); window.ChatManager?.reiniciarHistorialMano?.(game.muestra); return r; };

$('btn-truco').addEventListener('click', async () => {
    if (game.apuestaTruco.turnoCantar === 'oponente' || window.isAwaitingStateSync) { if (!window.isAwaitingStateSync) await window.UI.alert('El rival tiene el control del Truco.'); return; }
    const step = { nada: ['Truco', 2, 'truco'], truco: ['Retruco', 3, 'retruco'], retruco: ['Vale Cuatro', 4, 'vale4'] }[game.apuestaTruco.estado];
    if (!step) { await window.UI.alert('No hay más que Vale 4.'); return; }
    const [canto, sigVal, sigNiv] = step; playAudio(sigNiv === 'vale4' ? 'vale_4' : sigNiv);
    if (esRed()) {
        window.isAwaitingStateSync = true; window.startSyncTimeout();
        enviarAccionFirebase('canto', { tipo: 'truco', nivel: game.apuestaTruco.estado, sigValor: sigVal, sigNivel: sigNiv, canto });
        await window.UI.alert(`🗣️ Tú: ¡${canto}!<br>(Esperando...)`); game.apuestaTruco.turnoCantar = 'oponente'; game.fase = 'truco'; renderJuego(); return;
    }
    game.registrarAccionRival('canto', 'truco');
    if (game.manoOponente.length === 3 && !game.envidoCantado && game.calcularMejorEnvidoEquipo(1).tieneFlor) {
        game.puntosPartido.oponente += 3; game.envidoCantado = true; game.fase = 'truco';
        await window.UI.alert(`🤖 Rival: ¡Tengo FLOR! (+3 pts IA). Ahora responde a tu ${canto}...`);
        if (await verificarLimitesPartido()) return; renderJuego();
    }
    const sosp = (window.lastPlayerPlayTime && (Date.now() - window.lastPlayerPlayTime < 1500)) ? 10 : 0;
    const acc = GameStateManager.resolverRespuestaTruco(game.decidirTruco(game.evaluarPoderMano(game.manoOponente), game.perfilRival.bluffsDetectados > 1, sosp), sigNiv);
    await botDelay();
    if (acc === 'voto') {
        const nC = sigNiv === 'truco' ? 'RETRUCO' : 'VALE 4', nV = sigNiv === 'truco' ? 3 : 4, nT = sigNiv === 'truco' ? 'retruco' : 'vale4';
        playAudio(nT === 'vale4' ? 'vale_4' : nT);
        if (await window.UI.confirm(`🤖 IA: ¡${nC}! (${nV} pts)<br>¿Querés?`)) {
            window.shakeCards(); game.apuestaTruco = { valor: nV, estado: nT, turnoCantar: 'jugador' }; game.fase = 'truco'; renderJuego();
        } else { game.puntosPartido.oponente += (nV - 1); game.rondaTerminada = true; renderJuego(); await window.manejarFinDeRondaUI(); }
    } else if (acc === 'si') {
        window.shakeCards(); playAudio('quiero'); await window.UI.alert(`🤖 Rival: ¡QUIERO!`);
        game.apuestaTruco = { valor: sigVal, estado: sigNiv, turnoCantar: 'oponente' }; game.fase = 'truco'; renderJuego();
    } else {
        playAudio('no_quiero'); game.puntosPartido.jugador += game.apuestaTruco.valor; game.rondaTerminada = true;
        await window.UI.alert('🤖 Rival: Son buenas, me voy al mazo.'); renderJuego(); await window.manejarFinDeRondaUI();
    }
});

$('btn-mazo').addEventListener('click', async () => {
    if (game.rondaTerminada || !(await window.UI.confirm('¿Te achicás al mazo?'))) return;
    playAudio('mazo'); game.rondaTerminada = true;
    const pts = GameStateManager.calcularCastigoMazo(game.manoJugador.length, game.envidoCantado, game.apuestaTruco.valor);
    game.puntosPartido.oponente += pts;
    if (esRed()) enviarAccionFirebase('accion', { tipo: 'mazo', cost: pts });
    await window.UI.alert(`Al mazo 🏳️. +${pts} Pts pal rival.`);
    if (await verificarLimitesPartido()) return;
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') sincronizarEstadoMotor();
    renderJuego(); await window.manejarFinDeRondaUI();
});

$('btn-repartir').addEventListener('click', () => {
    window.ocultarBotonRepartir();
    const bt = $('btn-truco'); if (bt) bt.innerText = '¡TRUCO!';
    if (!GameStateManager.debeMostrarRepartir(game)) return;
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'invitado') { enviarAccionFirebase('accion', { tipo: 'repartir' }); logJugada('⏳ Mezclando...', 'sistema'); return; }
    game.iniciarRonda(); if (esRed()) sincronizarEstadoMotor(); window.animarReparto();
});

window.toggleMenuHamburguesa = function (force) {
    const dd = $('menu-hamburguesa-dropdown'); if (!dd) return;
    dd.style.display = (typeof force === 'boolean' ? force : dd.style.display !== 'flex') ? 'flex' : 'none';
    setDisp('btn-menu-abandonar', esRed() ? 'flex' : 'none');
};
document.addEventListener('click', e => { if (!$('contenedor-menu-hamburguesa')?.contains(e.target)) window.toggleMenuHamburguesa(false); });

const toggleStaticModal = (k, show) => { setDisp('modal-' + k, show ? 'block' : 'none'); setDisp('overlay-' + k, show ? 'block' : 'none'); };
['senas', 'reglamento', 'jerarquia'].forEach(k => { $('btn-cerrar-' + k)?.addEventListener('click', () => toggleStaticModal(k, false)); $('overlay-' + k)?.addEventListener('click', () => toggleStaticModal(k, false)); });
$('btn-senas').addEventListener('click', () => { window.toggleMenuHamburguesa(false); toggleStaticModal('senas', true); });
$('btn-ver-reglamento').addEventListener('click', () => { toggleStaticModal('senas', false); toggleStaticModal('reglamento', true); });
$('btn-ver-jerarquia').addEventListener('click', () => { toggleStaticModal('senas', false); toggleStaticModal('jerarquia', true); });

window.manejarFinDeRondaUI = async function () {
    if (!GameStateManager.debeMostrarRepartir(game) || await verificarLimitesPartido()) { window.ocultarBotonRepartir(); return; }
    window.ocultarBotonRepartir();
    const btn = $('btn-repartir'); if (!btn) return;
    if (esRed() && game.manoDelPartido !== 'jugador') { if ($('modal-custom')?.style.display !== 'block') logJugada('⏳ Esperando reparto del rival...', 'sistema'); return; }
    let cnt = esRed() ? 5 : 3;
    _repHidden = false; btn.style.display = 'block'; btn.innerText = `🃏 Siguiente Mano (${cnt}s)`;
    autoRepartirInterval = setInterval(() => {
        if (--cnt <= 0) { window.ocultarBotonRepartir(); if (game.rondaTerminada && !game.partidoFinalizado) { if (esRed()) btn.click(); else { game.iniciarRonda(); window.animarReparto(); } } }
        else btn.innerText = `🃏 Siguiente Mano (${cnt}s)`;
    }, 1000);
};

window.guardarConfig = function () {
    const sOn = $('config-sound').checked, vOn = $('config-vibrate').checked, ay = $('config-ayudas');
    game.config.nombreJugador = ($('config-name-yo').value || '').trim().substring(0, 20) || 'TÚ';
    game.config.nombreOponente = ($('config-name-rival').value || '').trim().substring(0, 20) || 'RIVAL';
    game.config.limitePuntos = parseInt($('config-limite').value, 10) === 40 ? 40 : 30;
    game.config.mostrarAyuda = ay ? ay.checked : false; game.config.vibration = vOn;
    window.audio?.setMuted?.(!sOn);
    try { localStorage.setItem('truco_player_name', game.config.nombreJugador); localStorage.setItem('truco_user_config', JSON.stringify({ ...game.config, sonido: sOn, vibracion: vOn })); } catch (_) {}
    setDisp('modal-config', 'none'); setDisp('overlay-custom', 'none');
    if (esRed() && typeof miRol !== 'undefined' && miRol === 'creador') sincronizarEstadoMotor();
    renderJuego();
};

window.vibrateAction = (ms = 50) => { if (game.config.vibration) navigator.vibrate?.(ms); };
window.abrirConfig = function () {
    $('config-name-yo').value = game.config.nombreJugador; $('config-name-rival').value = game.config.nombreOponente;
    $('config-limite').value = game.config.limitePuntos; if (window.audio) $('config-sound').checked = !window.audio.muted;
    $('config-vibrate').checked = !!game.config.vibration; if ($('config-ayudas')) $('config-ayudas').checked = !!game.config.mostrarAyuda;
    setDisp('modal-config', 'block'); setDisp('overlay-custom', 'block');
};

window.abandonarSala = async function () {
    if (!(await window.UI.confirm('¿Abandonar el partido?', 'Cagazo Inminente'))) return;
    window.ocultarBotonRepartir(); window.ChatManager?.habilitarChat(false, null);
    if (esRed()) { if (typeof miRol !== 'undefined' && miRol === 'creador') window.finalizarSalaFirebase(); enviarAccionFirebase('abandonar_sala'); }
    location.reload();
};

window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = (e.key || '').toLowerCase();
    if (e.key === 'Escape') { window.UI?._hide?.(); ['modal-config', 'modal-senas', 'modal-jerarquia', 'modal-reglamento', 'overlay-custom'].forEach(id => setDisp(id, 'none')); return; }
    if (k === 'c' && game.partidoIniciado && window.ChatManager) { e.preventDefault(); window.ChatManager.toggleDrawer(); return; }
    if (!game.partidoIniciado || game.partidoFinalizado || window.isAnimatingDeal || window.isResolvingTrick) return;
    if (k === '1' || k === '2' || k === '3') { e.preventDefault(); jugarUI(Number(k) - 1); }
    else { const map = { t: 'btn-truco', e: 'btn-envido', f: 'btn-flor', m: 'btn-mazo', s: 'btn-senas' }; const b = map[k] && $(map[k]); if (b && b.style.display !== 'none' && b.style.pointerEvents !== 'none' && b.style.opacity !== '0.4' && b.style.opacity !== '0.5') { e.preventDefault(); b.click(); } }
});
window.addEventListener('online', () => logJugada('🌐 Conexión restablecida.', 'sistema'));
window.addEventListener('offline', () => logJugada('📶 Modo sin conexión.', 'sistema'));
