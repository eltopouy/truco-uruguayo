// js/firebasemanager.js — Multijugador Realtime, Anti-Cheat wire JSON, Heartbeat y Señalización WebRTC
const firebaseConfig = {
    apiKey: "AIzaSyDm0Je0uB5ejXh5e9ZCApWQBBQgbVyPigI",
    authDomain: "truco-25629.firebaseapp.com",
    databaseURL: "https://truco-25629-default-rtdb.firebaseio.com",
    projectId: "truco-25629",
    storageBucket: "truco-25629.firebasestorage.app",
    messagingSenderId: "828862963964",
    appId: "1:828862963964:web:c505946d1e30420af23779"
};

let db = null, miRol = null, codigoSalaActual = null, serverTimeOffset = 0;
window.myActionSeq = 0; window.expectedRivalSeq = 0; window.esperandoRespuestaRevancha = false;
window.heartbeatInterval = null; window.rivalPresenceSubscription = null; window.modalAbandonoMostrado = false;

if (typeof firebase !== 'undefined' && firebase.initializeApp) {
    try {
        firebase.initializeApp(firebaseConfig);
        db = typeof firebase.database === 'function' ? firebase.database() : null;
        db?.ref('.info/serverTimeOffset').on('value', s => { serverTimeOffset = s.val() || 0; });
    } catch (e) { console.warn('Firebase:', e); }
}

const $id = (id) => document.getElementById(id);
const setElDisp = (id, d) => { const e = $id(id); if (e) e.style.display = d; };
const playSfx = (k) => { if (window.audio && typeof window.audio.play === 'function') window.audio.play(k); };
const isMulti = () => window.modoJuego === 'multiplayer';
const _roomRef = (sub = '') => (db && codigoSalaActual) ? db.ref(`salas/${codigoSalaActual}${sub ? '/' + sub : ''}`) : null;
const _mySeat = () => (miRol === 'invitado' ? 1 : 0);
const _miCalc = () => game.calcularPuntosEnvidoFlor(game.manoInicialJugador?.length ? game.manoInicialJugador : game.manoJugador);
const guardarSesion = (c, r) => { try { localStorage.setItem('truco_room_code', c); localStorage.setItem('truco_role', r); } catch (_) {} };
const borrarSesionLocal = () => { try { localStorage.removeItem('truco_room_code'); localStorage.removeItem('truco_role'); } catch (_) {} };
const aislarManoParaInvitado = (o) => GameStateManager.aislarManoParaInvitado(o);
const ocultarMenusOnline = () => { setElDisp('menu-multi', 'none'); setElDisp('overlay-custom', 'none'); };
const errorConexion = (msg, title = 'Error') => { setElDisp('lobby-espera', 'none'); return window.UI.alert(msg, title).then(() => setElDisp('pantalla-inicio', 'flex')); };
const autoAlert = (msg) => window.UI.alert(msg).finally(() => setTimeout(() => { if (window.UI.modal?.style.display === 'block') window.UI._hide(); }, 3000));

function entrarASalaUI(codigo) {
    setElDisp('lobby-espera', 'none'); setElDisp('pantalla-inicio', 'none');
    const ct = $id('btn-chat-toggle'); if (ct) { ct.style.display = 'inline-flex'; ct.classList.remove('hidden'); }
    window.ChatManager?.habilitarChat?.(true, codigo);
    setElDisp('actions-panel', window.innerWidth <= 768 ? 'flex' : 'block');
}

function enlazarCanalSala(ref, role, code, fromNow) {
    const rival = role === 'creador' ? 'invitado' : 'creador';
    const actNode = ref.child(role === 'creador' ? 'acciones_in' : 'acciones_host');
    (fromNow ? actNode.orderByChild('ts').startAt(Date.now()) : actNode).on('child_added', procesarAccionRed);
    if (role === 'invitado') ref.child('estado_maestro').on('value', s => { if (s.val()) asignarEstadoDesdeRed(s.val()); });
    iniciarHeartbeat(code, role, rival);
}

if (db) {
    try {
        db.ref('salas').orderByChild('estado').equalTo('esperando').on('value', (snap) => {
            const box = $id('lista-salas-publicas'); if (!box) return;
            box.innerHTML = ''; let count = 0; const esc = window.escapeHTML || String;
            snap.exists() && snap.forEach(c => {
                const data = c.val();
                if (data && data.publica && (!data.juego || data.juego === 'truco')) {
                    count++;
                    const item = document.createElement('div'); item.className = 'glass public-room-item';
                    item.onclick = () => unirseSalaFirebase(c.key, true);
                    item.innerHTML = `<div style="text-align:left"><span style="color:var(--gold);font-weight:bold">${esc(c.key)}</span><br><span style="font-size:.7rem;color:#aaa">Host: ${esc(data.creadorName || 'Jugador')}</span></div><button class="btn-action" style="padding:5px 10px;font-size:.7rem">UNIRSE</button>`;
                    box.appendChild(item);
                }
            });
            if (!count) box.innerHTML = '<p style="font-size:.8rem;color:#888;font-style:italic">No hay salas públicas activas...</p>';
        });
    } catch (_) {}
}

window.crearSalaFirebase = async function (isPublica = false) {
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.', 'Error');
    window.modoJuego = 'multiplayer';
    codigoSalaActual = window.codigoSalaActual = Math.random().toString(36).substring(2, 8).toUpperCase();
    miRol = window.miRol = 'creador';
    mostrarLobbyEspera(codigoSalaActual, isPublica);

    const ref = _roomRef(); ref.onDisconnect().remove();
    ref.set({ juego: 'truco', estado: 'esperando', publica: isPublica, timestamp: Date.now(), creadorName: game.config.nombreJugador || 'Jugador', config: { limitePuntos: game.config.limitePuntos || 30 } })
        .then(() => {
            guardarSesion(codigoSalaActual, miRol);
            ref.child('estado').on('value', s => {
                if (s.val() !== 'conectado') return;
                ref.onDisconnect().cancel(); ref.child('estado').onDisconnect().set('jugador_desconectado');
                entrarASalaUI(codigoSalaActual);
                if (miRol === 'creador') { game.configurarJugadores(2); game.iniciarRonda(); window.myActionSeq = window.expectedRivalSeq = 0; sincronizarEstadoMotor(); }
                ref.child('invitadoName').once('value', n => { if (n.val()) { game.config.nombreOponente = n.val(); if (game.players[1]) game.players[1].name = n.val(); renderJuego(); } });
                renderJuego(); logJugada('🎮 ¡Rival Conectado!', 'sistema');
                iniciarHeartbeat(codigoSalaActual, 'creador', 'invitado');
            });
            ref.child('acciones_in').orderByChild('ts').startAt(Date.now()).on('child_added', procesarAccionRed);
        }).catch(err => errorConexion('❌ Error al crear sala: ' + (err.message || 'Red')));
};

window.buscarPartidaRapida = async function () {
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.');
    window.modoJuego = 'multiplayer'; mostrarLobbyEspera('BUSCANDO...', true);
    try {
        db.ref('salas').orderByChild('estado').equalTo('esperando').once('value', snap => {
            let found = null;
            snap?.exists() && snap.forEach(c => { const d = c.val(); if (!found && d?.publica && (!d.juego || d.juego === 'truco')) found = c.key; });
            found ? unirseSalaFirebase(found, true) : crearSalaFirebase(true);
        }, () => crearSalaFirebase(true));
    } catch (_) { crearSalaFirebase(true); }
};

window.unirseSalaFirebase = async function (codigo, isPublica = false) {
    if (!codigo || typeof codigo !== 'string') { await window.UI.alert('Ingresá un código.'); return; }
    codigo = codigo.trim().toUpperCase();
    if (!GameStateManager.validarCodigoSala(codigo)) { await window.UI.alert('❌ Código inválido (solo letras y números, máx 12).'); return; }
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.');
    window.modoJuego = 'multiplayer'; codigoSalaActual = window.codigoSalaActual = codigo; miRol = window.miRol = 'invitado';
    mostrarLobbyEspera('CONECTANDO...', isPublica);

    const ref = _roomRef();
    ref.once('value', async snap => {
        if (!snap.exists()) return errorConexion('❌ Sala inexistente.', 'No encontrada');
        const rd = snap.val();
        if (rd.juego && rd.juego !== 'truco') return errorConexion('❌ Código de otro juego.', 'Incompatible');
        if (rd.estado !== 'esperando') { setElDisp('lobby-espera', 'none'); return isPublica ? buscarPartidaRapida() : errorConexion('❌ Sala ocupada.', 'No disponible'); }
        ref.child('estado').onDisconnect().set('jugador_desconectado');
        ref.update({ estado: 'conectado', invitadoName: game.config.nombreJugador || 'Invitado' }).then(() => {
            if (rd.creadorName) { game.config.nombreOponente = rd.creadorName; if (game.players[1]) game.players[1].name = rd.creadorName; }
            guardarSesion(codigoSalaActual, miRol); entrarASalaUI(codigoSalaActual);
            window.myActionSeq = window.expectedRivalSeq = 0;
            enlazarCanalSala(ref, 'invitado', codigoSalaActual, true);
            if (isPublica) logJugada('Conectado a partida pública.', 'sistema');
        }).catch(err => errorConexion('❌ Error: ' + (err.message || 'Red')));
    }, err => errorConexion('❌ Error: ' + (err.message || 'Red')));
};

function asignarEstadoDesdeRed(dataStr) {
    let raw; try { raw = JSON.parse(dataStr); } catch (_) { window.isAwaitingStateSync = false; return; }
    const data = miRol === 'invitado' ? aislarManoParaInvitado(raw) : raw; if (!data) return;
    window.lastServerData = data;
    if (Number.isFinite(data.lastSeq)) window.expectedRivalSeq = Math.max(window.expectedRivalSeq || 0, data.lastSeq);
    const prevR = game.idRonda || 0, myN = game.config.nombreJugador, oppN = game.config.nombreOponente;
    game.importarEstado(data);
    if (myN && myN !== 'TÚ') game.config.nombreJugador = myN;
    if (oppN && oppN !== 'RIVAL') game.config.nombreOponente = oppN;
    desbloquearSyncLocal(false);

    if (data.idRonda > prevR) { window.ocultarBotonRepartir?.(); window.animarReparto(); }
    else if (!window.isAnimatingDeal) renderJuego();
    if (data.rondaTerminada === false) {
        window.ocultarBotonRepartir?.();
        if (game.manoJugador.length === 3 && !game.mesa.jugador && !game.mesa.oponente && window.UI.modal?.style.display === 'block' && /Esperando|Atención/.test(window.UI.title.innerText)) window.UI._hide();
    }
    clearTimeout(window._finDeRondaTimeout);
    if (game.puntosPartido.jugador >= game.config.limitePuntos || game.puntosPartido.oponente >= game.config.limitePuntos) {
        if (!game.partidoFinalizado && typeof verificarLimitesPartido === 'function') window._finDeRondaTimeout = setTimeout(verificarLimitesPartido, 500);
    } else if (game.rondaTerminada && window.manejarFinDeRondaUI) {
        window._finDeRondaTimeout = setTimeout(() => { window._finDeRondaTimeout = null; if (game.rondaTerminada && !game.partidoFinalizado) window.manejarFinDeRondaUI(); }, 500);
    }
}

window.sincronizarEstadoMotor = function (extra = {}) {
    if (!isMulti() || miRol !== 'creador' || !db) return;
    _roomRef().update({ estado_maestro: game.serializarParaInvitado(extra), lastUpdate: Date.now(), lastSeq: window.myActionSeq }).then(() => desbloquearSyncLocal());
};

window.enviarAccionFirebase = function (tipo, payload = {}) {
    if (!isMulti() || !db) return;
    window.myActionSeq++; window.isAwaitingStateSync = true; window.startSyncTimeout(miRol === 'creador' ? 5000 : 3000);
    if (miRol === 'creador') { window.toggleSyncOverlay?.(true); window.updateSyncUIState?.(); }
    _roomRef(miRol === 'creador' ? 'acciones_host' : 'acciones_in').push().set({ tipo, data: payload, sender: miRol, ts: Date.now(), seq: window.myActionSeq });
};

window.desbloquearSyncLocal = function (render = true) {
    window.isAwaitingStateSync = false; window.toggleSyncOverlay?.(false);
    clearTimeout(window.syncTimeout); window.syncTimeout = null;
    if (render) renderJuego();
};

function aplicarPuntosHost(pYo, pRiv, fin = false) {
    if (miRol === 'creador') {
        if (pYo) game.puntosPartido.jugador += pYo;
        if (pRiv) game.puntosPartido.oponente += pRiv;
        if (fin) game.rondaTerminada = true; else game.fase = 'truco';
        sincronizarEstadoMotor();
    } else if (fin) game.rondaTerminada = true; else game.fase = 'truco';
}

async function procesarAccionRed(snap) {
    const a = snap.val(); if (!a || a.sender === miRol) return;
    const seq = GameStateManager.filtrarSecuencia(a.seq, window.expectedRivalSeq);
    if (!seq.accept) return;
    window.expectedRivalSeq = seq.nextExpected;
    const t = a.tipo, d = a.data || {};

    if (t === 'jugar_carta') {
        window.resetTimer(); let idx = d.index;
        if (d.carta && game.players[1]) { const fi = game.players[1].hand.findIndex(c => c && c.valor === d.carta.valor && c.palo === d.carta.palo); if (fi !== -1) idx = fi; }
        const c = game.jugarCarta('oponente', idx);
        if (c) logJugada(`🌐 Rival juega ${c.getNombreCriollo(game.paloMuestra, game.piezasActivas)}`, 'rival');
        renderJuego();
        if (miRol === 'creador') {
            sincronizarEstadoMotor({ timerStartTime: Date.now() });
            if (game.mesa.jugador && game.mesa.oponente) { await verificarResolucionMesa(); sincronizarEstadoMotor({ timerStartTime: Date.now() }); }
        }
    } else if (t === 'canto') {
        window.resetTimer();
        if (d.tipo === 'truco') { playSfx('truco'); procesarCantoTrucoRed(d); }
        else if (/envido/.test(d.tipo)) { game.envidoCantado = true; playSfx(d.tipo); procesarCantoEnvidoRed(d); }
    } else if (t === 'canto_subida') { playSfx('truco'); window.resetTimer(); procesarCantoSubidaRed(d); }
    else if (t === 'respuesta_canto') { window.resetTimer(); procesarRespuestaCantoRed(d); }
    else if (t === 'accion') {
        if (d.tipo === 'mazo') {
            const pts = (Number.isFinite(d.cost) && d.cost > 0) ? d.cost : 1;
            await window.UI.alert(`🌐 Rival al mazo (+${pts} Pts).`);
            aplicarPuntosHost(pts, 0, true); renderJuego(); await window.manejarFinDeRondaUI();
        } else if (d.tipo === 'canta_flor') { playSfx('flor'); window.resetTimer(); game.envidoCantado = true; procesarCantoFlorRed(d); }
        else if (d.tipo === 'respuesta_flor') { if (d.aceptada) playSfx('flor'); procesarRespuestaFlorRed(d); }
        else if (d.tipo === 'repartir' && miRol === 'creador') { window.ocultarBotonRepartir?.(); game.iniciarRonda(); sincronizarEstadoMotor({ timerStartTime: Date.now() }); window.animarReparto(); }
    } else if (t === 'chat') {
        if (window.ChatManager?.recibirMensajeRemoto) window.ChatManager.recibirMensajeRemoto({ id: `legacy_${a.ts || Date.now()}`, autor: game.config.nombreOponente || 'Rival', asiento: 1 - _mySeat(), rol: a.sender || 'rival', texto: d.msg || '', tipo: 'texto', timestamp: a.ts || Date.now() });
        else { logJugada(`💬 Rival: ${d.msg}`, 'rival'); playSfx('chat-message'); }
    } else if (/abandonar_sala|jugador_desconectado|ganar_por_abandono/.test(t)) {
        detenerHeartbeat();
        await window.UI.alert('🏆 ¡Victoria por abandono!', 'Fin de Partida'); location.reload();
    } else if (t === 'pedir_revancha') {
        if (window.esperandoRespuestaRevancha) { window.esperandoRespuestaRevancha = false; enviarAccionFirebase('respuesta_revancha', { aceptada: true }); reiniciarPartidoLocal(); return; }
        const ok = await window.UI.confirm('El rival pide revancha. ¿Aceptás?');
        enviarAccionFirebase('respuesta_revancha', { aceptada: ok }); if (ok) reiniciarPartidoLocal();
    } else if (t === 'respuesta_revancha') {
        window.esperandoRespuestaRevancha = false;
        await window.UI.alert(d.aceptada ? '¡Revancha aceptada!' : 'Revancha rechazada.');
        if (d.aceptada) reiniciarPartidoLocal();
    }
}

async function procesarCantoEnvidoRed(d) {
    const tipo = d.tipo || 'envido', nom = { envido: '¡Envido!', real_envido: '¡Real Envido!', falta_envido: '¡Falta Envido!' }[tipo] || '¡Envido!';
    const falta = game.calcPuntosFalta(), base = d.valor_pts || (tipo === 'real_envido' ? 3 : tipo === 'falta_envido' ? falta : 2), calc = _miCalc();
    if (calc.tieneFlor) {
        await window.UI.alert(`🌐 Rival cantó ${nom}, pero tenés ¡FLOR! (+3 pts)`, 'Salto de Flor');
        enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'tengo_flor' }); aplicarPuntosHost(3, 0);
    } else {
        const opts = [{ label: 'QUIERO', value: '1', success: true, primary: true }, { label: 'NO QUIERO', value: '2', neutral: true }];
        if (tipo === 'envido') opts.push({ label: 'Real Envido (+3)', value: '4' }, { label: `Falta Envido (${falta})`, value: '5', danger: true });
        else if (tipo === 'real_envido') opts.push({ label: `Falta Envido (${falta})`, value: '5', danger: true });
        const act = await window.UI.options(`Rival: ${nom}<br>Tus puntos: ${calc.puntos}`, opts);
        if (act === '1') { enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero', susPtos: calc.puntos, apuestaFinal: base }); resolverEnvidoRed(calc.puntos, d.pts, base); }
        else if (act === '2') { enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'no_quiero', ptsRival: 1 }); aplicarPuntosHost(0, 1); }
        else enviarAccionFirebase('canto_subida', { tipo: 'envido', canto: act === '4' ? 'Real Envido' : 'Falta Envido', apuestaTotal: act === '4' ? base + 3 : falta, misPtos: calc.puntos, apuestaPrevia: base });
    }
    renderJuego();
}

async function procesarCantoSubidaRed(d) {
    const mis = _miCalc().puntos, loss = d.apuestaPrevia || 2, falta = game.calcPuntosFalta();
    const opts = [{ label: 'QUIERO', value: '1', primary: true, success: true }, { label: `SON BUENAS (-${loss})`, value: '2', neutral: true }];
    if (d.canto === 'Real Envido') opts.push({ label: `Falta Envido (${falta})`, value: '5', danger: true });
    const act = await window.UI.options(`🌐 Rival: ¡${d.canto}! (${d.apuestaTotal} pts)<br>Tus puntos: ${mis}`, opts, 'Subida');
    if (act === '1') { enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero', susPtos: mis, apuestaFinal: d.apuestaTotal }); resolverEnvidoRed(mis, d.misPtos || 0, d.apuestaTotal); }
    else if (act === '5') enviarAccionFirebase('canto_subida', { tipo: 'envido', canto: 'Falta Envido', apuestaTotal: falta, misPtos: mis, apuestaPrevia: d.apuestaTotal });
    else { enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'no_quiero', ptsRival: loss }); aplicarPuntosHost(0, loss); }
}

async function resolverEnvidoRed(mis, sus, premio) {
    const win = mis > sus || (mis === sus && game.manoDelPartido === 'jugador');
    aplicarPuntosHost(win ? premio : 0, win ? 0 : premio); desbloquearSyncLocal();
    await autoAlert(win ? `¡Ganaste el Envido! (${mis} vs ${sus})` : `Perdiste el Envido (${mis} vs ${sus})`); renderJuego();
}

async function procesarCantoTrucoRed(d) {
    const opts = [{ label: 'QUIERO', value: 'quiero', success: true, primary: true }, { label: 'NO QUIERO', value: 'no_quiero', neutral: true }];
    if (d.sigNivel === 'truco') opts.push({ label: '¡RETRUCO! (3 pts)', value: 'retruco', danger: true });
    else if (d.sigNivel === 'retruco') opts.push({ label: '¡VALE 4! (4 pts)', value: 'vale4', danger: true });
    const el = await window.UI.options(`🌐 Rival: ¡${d.canto}!`, opts, 'Truco');
    if (el === 'quiero') {
        game.apuestaTruco = { valor: d.sigValor, estado: d.sigNivel, turnoCantar: 'jugador' };
        if (miRol === 'creador') sincronizarEstadoMotor();
        enviarAccionFirebase('respuesta_canto', { tipo: 'truco', resp: 'quiero', valorAceptado: d.sigValor, nivelAceptado: d.sigNivel });
        game.fase = 'truco'; desbloquearSyncLocal();
    } else if (el === 'retruco' || el === 'vale4') {
        const nC = el === 'retruco' ? 'Retruco' : 'Vale Cuatro', nV = el === 'retruco' ? 3 : 4;
        game.apuestaTruco = { valor: d.sigValor, estado: d.sigNivel, turnoCantar: 'oponente' };
        window.isAwaitingStateSync = true; window.startSyncTimeout(); playSfx(el === 'vale4' ? 'vale_4' : el);
        enviarAccionFirebase('canto', { tipo: 'truco', nivel: d.sigNivel, sigValor: nV, sigNivel: el, canto: nC });
        await window.UI.alert(`🗣️ Tú: ¡${nC}!<br>(Esperando...)`); game.fase = 'truco';
    } else {
        const fp = Math.max(1, (d.sigValor || (game.apuestaTruco.valor + 1)) - 1);
        aplicarPuntosHost(0, fp, true); enviarAccionFirebase('respuesta_canto', { tipo: 'truco', resp: 'no_quiero', ptsGanador: fp });
        desbloquearSyncLocal(); await window.manejarFinDeRondaUI();
    }
    renderJuego();
}

async function procesarRespuestaCantoRed(d) {
    const mis = _miCalc().puntos;
    if (d.tipo === 'envido') {
        if (d.resp === 'quiero') resolverEnvidoRed(mis, d.susPtos, d.apuestaFinal);
        else if (d.resp === 'quiero_contra_flor') resolverFlorRed(mis, d.susPtos, true);
        else {
            const row = { no_quiero: [`🌐 Rival se achicó (+${d.ptsRival || 1}).`, d.ptsRival || 1, 0], tengo_flor: ['🌐 Rival tiene ¡FLOR! (+3 rival).', 0, 3], con_flor_me_achico: ['🌐 Rival se achicó con Flor (+3).', 3, 0], no_flor: ['🌐 Rival sin Flor (+3).', 3, 0], achico_contra_flor: ['🌐 Rival se achicó en Contra Flor (+3).', 3, 0] }[d.resp];
            if (row) { await autoAlert(row[0]); aplicarPuntosHost(row[1], row[2]); desbloquearSyncLocal(); }
        }
    } else if (d.tipo === 'truco') {
        if (d.resp === 'quiero') {
            await autoAlert('🌐 Rival ACEPTÓ el Truco.');
            if (miRol === 'creador') {
                const nxt = { nada: [2, 'truco'], truco: [3, 'retruco'], retruco: [4, 'vale4'] }[game.apuestaTruco.estado];
                if (d.valorAceptado && d.nivelAceptado) game.apuestaTruco = { valor: d.valorAceptado, estado: d.nivelAceptado, turnoCantar: 'oponente' };
                else if (nxt) game.apuestaTruco = { valor: nxt[0], estado: nxt[1], turnoCantar: 'oponente' };
                sincronizarEstadoMotor();
            }
            desbloquearSyncLocal();
        } else {
            await autoAlert('🌐 Rival se achicó en el Truco.');
            aplicarPuntosHost(d.ptsGanador || game.apuestaTruco.valor, 0, true);
            desbloquearSyncLocal(); await window.manejarFinDeRondaUI();
        }
    }
    renderJuego();
}

async function procesarCantoFlorRed(d) {
    const calc = _miCalc();
    if (calc.tieneFlor) {
        if (await window.UI.confirm('🌐 Rival: ¡Flor! ¿CONTRA FLOR AL RESTO?', 'Choque de Flores')) {
            await window.UI.alert('🗣️ ¡CONTRA FLOR AL RESTO!');
            enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp: 'contra_flor_resto', misPtos: calc.puntos, rivalPtos: d.pts });
        } else { await window.UI.alert('Ambos cobran 3 pts.'); enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp: 'con_flor_me_achico' }); aplicarPuntosHost(3, 3); }
    } else { await window.UI.alert('🌐 Rival: ¡Flor! (+3 rival).'); enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp: 'no_flor' }); aplicarPuntosHost(0, 3); }
    renderJuego();
}

async function procesarRespuestaFlorRed(d) {
    if (d.resp === 'no_flor') { await window.UI.alert('🌐 Rival sin Flor (+3).'); aplicarPuntosHost(3, 0); desbloquearSyncLocal(); }
    else if (d.resp === 'con_flor_me_achico') { await window.UI.alert('🌐 Ambos +3 pts.'); aplicarPuntosHost(3, 3); desbloquearSyncLocal(); }
    else if (d.resp === 'contra_flor_resto') {
        if (await window.UI.confirm('🌐 Rival: ¡CONTRA FLOR AL RESTO! ¿Querés?')) {
            const mis = _miCalc().puntos;
            enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero_contra_flor', susPtos: mis, premio: game.calcPuntosFalta() });
            resolverFlorRed(mis, d.misPtos, true);
        } else { await window.UI.alert('Te achicaste (+3 rival).'); enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'achico_contra_flor' }); aplicarPuntosHost(0, 3); desbloquearSyncLocal(); }
    }
    renderJuego();
}

async function resolverFlorRed(mis, sus, resto) {
    const p = resto ? game.calcPuntosFalta() : 3, win = mis > sus || (mis === sus && game.manoDelPartido === 'jugador');
    aplicarPuntosHost(win ? p : 0, win ? 0 : p); desbloquearSyncLocal();
    await autoAlert(win ? `¡Ganaste la Flor! (+${p})` : `Perdiste la Flor (+${p} rival)`); renderJuego();
}

function detenerHeartbeat() {
    clearInterval(window.heartbeatInterval); window.heartbeatInterval = null;
    if (window.rivalPresenceSubscription && db && codigoSalaActual) { _roomRef(`presence/${miRol === 'creador' ? 'invitado' : 'creador'}`).off('value', window.rivalPresenceSubscription); window.rivalPresenceSubscription = null; }
    setElDisp('overlay-reconnecting', 'none');
}

function reiniciarPartidoLocal() {
    window.ocultarBotonRepartir?.();
    game.puntosPartido = { jugador: 0, oponente: 0 }; game.partidoFinalizado = game.partidoIniciado = false;
    if (miRol === 'creador') { game.iniciarRonda(); sincronizarEstadoMotor(); }
    renderJuego();
}

window.finalizarSalaFirebase = function () {
    window.ocultarBotonRepartir?.(); if (!isMulti() || !codigoSalaActual) return;
    detenerHeartbeat();
    if (miRol === 'creador') _roomRef()?.update({ estado: 'finalizado' });
    const feed = $id('game-feed'); if (!feed) return;
    const div = document.createElement('div'); div.style.cssText = 'padding:20px;display:flex;flex-direction:column;gap:10px';
    const bR = document.createElement('button'); bR.className = 'btn-primary'; bR.style.cssText = 'background:var(--gold);color:#000'; bR.innerText = '🔄 Revancha';
    bR.onclick = () => { window.esperandoRespuestaRevancha = true; enviarAccionFirebase('pedir_revancha'); bR.disabled = true; bR.innerText = 'Esperando...'; };
    const bL = document.createElement('button'); bL.className = 'btn-primary'; bL.style.background = '#c0392b'; bL.innerText = '🚪 Lobby';
    bL.onclick = () => { borrarSesionLocal(); location.reload(); };
    div.append(bR, bL); feed.prepend(div);
};

function mostrarLobbyEspera(codigo, isPub) {
    setElDisp('pantalla-inicio', 'none');
    let l = $id('lobby-espera');
    if (!l) {
        l = document.createElement('div'); l.id = 'lobby-espera'; l.className = 'glass';
        l.innerHTML = '<h2 id="lobby-tipo" style="margin:0">Esperando Rival</h2><div id="lobby-codigo">---</div><p style="margin:0;font-size:.9rem;color:#ccc">Compartí este código con tu amigo.</p><div class="loader"></div><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn-primary" style="background:var(--gold);color:#000;width:auto" onclick="window.copyRoomLink()">📋 Copiar</button><button class="btn-primary" style="background:#c0392b;width:auto" onclick="window.cancelarLobbyEspera()">❌ Cancelar</button></div>';
        document.body.appendChild(l);
    }
    l.style.display = 'flex';
    if ($id('lobby-codigo')) $id('lobby-codigo').innerText = codigo;
    if ($id('lobby-tipo')) $id('lobby-tipo').innerText = isPub ? 'Buscando oponente...' : 'Esperando rival...';
}

window.cancelarLobbyEspera = function () {
    setElDisp('lobby-espera', 'none'); borrarSesionLocal(); window.ChatManager?.habilitarChat(false, null);
    try { if (miRol === 'creador') _roomRef()?.remove(); } catch (_) {}
    codigoSalaActual = miRol = window.codigoSalaActual = window.miRol = null; window.modoJuego = 'singleplayer';
    setElDisp('pantalla-inicio', 'flex');
};

window.enviarChatRed = function (texto) {
    if (!texto) { const inp = $id('chat-text-input'); if (inp) { texto = inp.value; inp.value = ''; } }
    if (!texto || typeof texto !== 'string' || !texto.trim()) return;
    texto = texto.trim().substring(0, 120);
    if (window.ChatManager?.enviarMensaje) { window.ChatManager.enviarMensaje(texto, 'texto'); return; }
    _roomRef('chat')?.push({ id: `msg_${Date.now()}`, autor: game.config.nombreJugador || 'Jugador', asiento: _mySeat(), rol: miRol || 'creador', texto, tipo: 'texto', timestamp: Date.now() });
    logJugada(`💬 Tú: ${texto}`, 'propio');
};

function mostrarEstadoRival(txt) {
    let el = $id('estado-rival');
    if (!el) { el = document.createElement('div'); el.id = 'estado-rival'; el.className = 'glass'; document.querySelector('.table')?.appendChild(el); }
    el.innerText = txt; el.style.display = 'block';
}
function removerEstadoRival() { setElDisp('estado-rival', 'none'); }

window.checkExistingSession = async function () {
    const code = localStorage.getItem('truco_room_code'), role = localStorage.getItem('truco_role');
    if (!code || !role || !db) { borrarSesionLocal(); return; }
    try {
        const ref = db.ref('salas/' + code);
        ref.once('value', snap => {
            const rd = snap.val();
            if (snap.exists() && rd && (!rd.juego || rd.juego === 'truco') && rd.estado !== 'finalizado' && (window.location.hash || rd.estado === 'conectado')) {
                codigoSalaActual = window.codigoSalaActual = code; miRol = window.miRol = role; window.modoJuego = 'multiplayer';
                entrarASalaUI(code);
                if (role === 'creador') {
                    ref.child('estado').on('value', s => { if (s.val() === 'conectado') { ref.onDisconnect().cancel(); ref.child('estado').onDisconnect().set('jugador_desconectado'); setElDisp('lobby-espera', 'none'); } });
                    renderJuego();
                }
                enlazarCanalSala(ref, role, code, false);
            } else { borrarSesionLocal(); setElDisp('pantalla-inicio', 'flex'); }
        });
    } catch (_) { borrarSesionLocal(); }
};

window.copyRoomLink = () => { const u = new URL(window.location.href); u.hash = codigoSalaActual; navigator.clipboard.writeText(u.toString()).then(() => logJugada('📋 ¡Enlace copiado!', 'sistema')); };
document.addEventListener('DOMContentLoaded', () => {
    window.checkExistingSession();
    const h = window.location.hash.substring(1).trim().toUpperCase();
    if (GameStateManager.validarCodigoSala(h) && !localStorage.getItem('truco_room_code')) { if ($id('input-sala')) $id('input-sala').value = h; setTimeout(() => unirseSalaFirebase(h), 500); }
});

function iniciarHeartbeat(code, myR, rivR) {
    detenerHeartbeat(); window.modalAbandonoMostrado = false; setElDisp('ping-container', 'flex');
    const pRef = db.ref(`salas/${code}/presence/${myR}`), rRef = db.ref(`salas/${code}/presence/${rivR}`);
    window.heartbeatInterval = setInterval(() => pRef.set(firebase.database.ServerValue.TIMESTAMP), 2000);
    window.rivalPresenceSubscription = rRef.on('value', s => {
        const last = s.val(); if (!last) return;
        const diff = (Date.now() + serverTimeOffset) - last, ov = $id('overlay-reconnecting');
        if (ov) { ov.style.display = diff > 8000 ? 'flex' : 'none'; if (diff > 8000) ov.style.zIndex = '300000'; else window.modalAbandonoMostrado = false; }
        if (diff > 45000 && !window.modalAbandonoMostrado && isMulti()) {
            window.modalAbandonoMostrado = true;
            window.UI.confirm('Rival sin responder >45s. ¿Reclamar victoria?', '⚠️ Abandono').then(ok => { if (ok) enviarAccionFirebase('ganar_por_abandono'); });
        }
        if ($id('ping-text')) $id('ping-text').innerText = `${Math.max(0, diff)}ms`;
        if ($id('ping-dot')) $id('ping-dot').style.background = diff < 500 ? '#2ecc71' : diff < 2000 ? '#f1c40f' : '#e74c3c';
    });
}

window.toggleChatPanel = () => window.ChatManager?.toggleDrawer?.();
window.salirAlMenu = function () {
    borrarSesionLocal();
    try { window.ChatManager?.habilitarChat(false, null); detenerHeartbeat(); _roomRef('estado')?.onDisconnect().cancel(); } catch (_) {}
    setElDisp('overlay-reconnecting', 'none'); location.reload();
};

const _onVal = (sub, cb, def) => { const r = _roomRef(sub); if (!r) return; r.off('value'); r.on('value', s => { const v = s.val(); if (v !== null || def !== undefined) cb?.(v ?? def); }); };
const _onAdd = (sub, cb, lim) => { const r = _roomRef(sub); if (!r) return; r.off('child_added'); (lim ? r.limitToLast(lim) : r).on('child_added', s => { if (s.val()) cb?.(s.val()); }); };
const _setDisc = (sub, val) => { const r = _roomRef(sub); if (r) { r.onDisconnect().remove(); r.set(val); } };
window.FirebaseManager = {
    isAvailable: () => Boolean(db), getCodigoSala: () => codigoSalaActual, getMiRol: () => miRol, getMiSeat: _mySeat,
    enviarMensajeChat: (m) => _roomRef('chat')?.push(m),
    escucharChat: (cb) => _onAdd('chat', cb, 25),
    enviarEstadoTyping: (isT, autor) => {
        if (!miRol) return;
        const k = `typing/seat_${_mySeat()}`;
        if (isT) _setDisc(k, { typing: true, autor: autor || 'Jugador', rol: miRol, timestamp: Date.now() }); else _roomRef(k)?.remove();
        _roomRef(`typing_${miRol}`)?.set(Boolean(isT));
    },
    escucharTyping: (cb) => _onVal(`typing/seat_${1 - _mySeat()}`, cb, { typing: false }),
    registrarParticipanteVoz: (nombre, muted = false) => _setDisc(`voz/participantes/seat_${_mySeat()}`, { nombre, asiento: _mySeat(), muted: !!muted, speaking: false, timestamp: Date.now() }),
    actualizarEstadoHablandoVoz: (sp) => _roomRef(`voz/participantes/seat_${_mySeat()}/speaking`)?.set(Boolean(sp)),
    removerParticipanteVoz: () => _roomRef(`voz/participantes/seat_${_mySeat()}`)?.remove(),
    escucharParticipantesVoz: (cb) => _onVal('voz/participantes', cb, {}),
    enviarOfertaVoz: (o) => _setDisc('voz/offer', { from: _mySeat(), type: o.type, sdp: o.sdp, timestamp: Date.now() }),
    escucharOfertaVoz: (cb) => _onVal('voz/offer', cb),
    enviarRespuestaVoz: (a) => _setDisc('voz/answer', { from: _mySeat(), type: a.type, sdp: a.sdp, timestamp: Date.now() }),
    escucharRespuestaVoz: (cb) => _onVal('voz/answer', cb),
    enviarCandidatoIceVoz: (c) => { const r = _roomRef(`voz/candidates/seat_${_mySeat()}`); if (r && c) { r.onDisconnect().remove(); r.push(c.toJSON ? c.toJSON() : c); } },
    escucharCandidatosIceVoz: (cb) => _onAdd(`voz/candidates/seat_${1 - _mySeat()}`, cb),
    limpiarSenalesVoz: () => { const s = _mySeat(); _roomRef(`voz/candidates/seat_${s}`)?.remove(); if (s === 0) { _roomRef('voz/offer')?.remove(); _roomRef('voz/answer')?.remove(); } }
};
