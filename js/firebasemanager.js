// js/firebasemanager.js — Multijugador Realtime, Sync Resiliente, Heartbeat y Señalización WebRTC

const firebaseConfig = {
    apiKey: "AIzaSyDm0Je0uB5ejXh5e9ZCApWQBBQgbVyPigI",
    authDomain: "truco-25629.firebaseapp.com",
    databaseURL: "https://truco-25629-default-rtdb.firebaseio.com",
    projectId: "truco-25629",
    storageBucket: "truco-25629.firebasestorage.app",
    messagingSenderId: "828862963964",
    appId: "1:828862963964:web:c505946d1e30420af23779"
};

let db = null;
let auth = null;
let _authPromise = null;
let miRol = null;
let codigoSalaActual = null;
let serverTimeOffset = 0;

function ensureAuth() {
    if (!auth) return Promise.resolve(null);
    if (auth.currentUser) return Promise.resolve(auth.currentUser.uid);
    if (!_authPromise) {
        _authPromise = auth.signInAnonymously()
            .then(cred => cred?.user?.uid || auth.currentUser?.uid || null)
            .catch(err => {
                console.warn('Firebase Auth:', err?.message || err);
                _authPromise = null;
                return null;
            });
    }
    return _authPromise;
}

window.myActionSeq = 0;
window.expectedRivalSeq = 0;
window.esperandoRespuestaRevancha = false;
window.heartbeatInterval = null;
window.rivalPresenceSubscription = null;
window.modalAbandonoMostrado = false;
window.serverTimeOffset = 0;
window._rematchPreempted = false;

if (typeof firebase !== 'undefined' && firebase.initializeApp) {
    try {
        firebase.initializeApp(firebaseConfig);
        db = typeof firebase.database === 'function' ? firebase.database() : null;
        auth = typeof firebase.auth === 'function' ? firebase.auth() : null;
        db?.ref('.info/serverTimeOffset').on('value', s => {
            serverTimeOffset = s.val() || 0;
            window.serverTimeOffset = serverTimeOffset;
        });
    } catch (e) {
        console.warn('Firebase:', e);
    }
}

const $id = (id) => document.getElementById(id);
const setElDisp = (id, d) => { const e = $id(id); if (e) e.style.display = d; };
const playSfx = (k) => { if (window.audio && typeof window.audio.play === 'function') window.audio.play(k); };
const isMulti = () => window.modoJuego === 'multiplayer';
const _roomRef = (sub = '') => (db && codigoSalaActual) ? db.ref(`salas/${codigoSalaActual}${sub ? '/' + sub : ''}`) : null;
const _mySeat = () => (miRol === 'invitado' ? 1 : 0);
const _miCalc = () => game.calcularPuntosEnvidoFlor(game.manoInicialJugador?.length ? game.manoInicialJugador : game.manoJugador);

const guardarSesion = (c, r) => {
    try { localStorage.setItem('truco_room_code', c); localStorage.setItem('truco_role', r); } catch (_) {}
};
const borrarSesionLocal = () => {
    try { localStorage.removeItem('truco_room_code'); localStorage.removeItem('truco_role'); } catch (_) {}
};
window.borrarSesionLocal = borrarSesionLocal;

const aislarManoParaInvitado = (o) => GameStateManager.aislarManoParaInvitado(o);
const ocultarMenusOnline = () => { setElDisp('menu-multi', 'none'); setElDisp('overlay-custom', 'none'); };
const errorConexion = (msg, title = 'Error') => {
    setElDisp('lobby-espera', 'none');
    return window.UI.alert(msg, title).then(() => setElDisp('pantalla-inicio', 'flex'));
};
const autoAlert = (msg) => window.UI?.autoAlert ? window.UI.autoAlert(msg, 2800) : window.UI.alert(msg);

// Tipos de acción que esperan respuesta humana del rival (no deben dejar el cartel SINCRONIZANDO bloqueado tras escribir en Firebase)
const HUMAN_REPLY_ACTIONS = new Set(['canto', 'canto_subida', 'pedir_revancha']);
const FIRE_AND_FORGET_ACTIONS = new Set(['abandonar_sala', 'ganar_por_abandono', 'respuesta_revancha', 'chat']);

function entrarASalaUI(codigo) {
    setElDisp('lobby-espera', 'none');
    setElDisp('pantalla-inicio', 'none');
    const ct = $id('btn-chat-toggle');
    if (ct) { ct.style.display = 'inline-flex'; ct.classList.remove('hidden'); }
    window.ChatManager?.habilitarChat?.(true, codigo);
    setElDisp('actions-panel', window.innerWidth <= 768 ? 'flex' : 'block');
}

function enlazarCanalSala(ref, role, code, isFreshRoom) {
    const rival = role === 'creador' ? 'invitado' : 'creador';
    const actNode = ref.child(role === 'creador' ? 'acciones_in' : 'acciones_host');
    actNode.off('child_added');
    // No usar startAt(Date.now()) por desfase de relojes entre dispositivos; filtrarSecuencia garantiza orden e idempotencia
    actNode.on('child_added', procesarAccionRed);
    if (role === 'invitado') {
        const estNode = ref.child('estado_maestro');
        estNode.off('value');
        estNode.on('value', s => { if (s.val()) asignarEstadoDesdeRed(s.val()); });
    }
    iniciarHeartbeat(code, role, rival);
    if (!isFreshRoom) {
        logJugada('🔄 Reconectado a la sala.', 'sistema');
    }
}

if (db) {
    ensureAuth().then((uid) => {
        if (auth && !uid) return;
        try {
            db.ref('salas_publicas').orderByChild('estado').equalTo('esperando').on('value', (snap) => {
                const box = $id('lista-salas-publicas');
                if (!box) return;
                box.innerHTML = '';
                let count = 0;
                const esc = window.escapeHTML || String;
                snap.exists() && snap.forEach(c => {
                    const data = c.val();
                    if (data && (!data.juego || data.juego === 'truco')) {
                        count++;
                        const item = document.createElement('div');
                        item.className = 'glass public-room-item';
                        item.onclick = () => unirseSalaFirebase(c.key, true);
                        item.innerHTML = `<div style="text-align:left"><span style="color:var(--gold);font-weight:bold">${esc(c.key)}</span><br><span style="font-size:.7rem;color:#aaa">Host: ${esc(data.creadorName || 'Jugador')}</span></div><button class="btn-action" style="padding:5px 10px;font-size:.7rem">UNIRSE</button>`;
                        box.appendChild(item);
                    }
                });
                if (!count) box.innerHTML = '<p style="font-size:.8rem;color:#888;font-style:italic">No hay salas públicas activas...</p>';
            });
        } catch (_) {}
    });
}

window.crearSalaFirebase = async function (isPublica = false) {
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.', 'Error');
    const uid = await ensureAuth();
    if (auth && !uid) return errorConexion('❌ No se pudo autenticar con Firebase.', 'Error de Auth');
    window.modoJuego = 'multiplayer';
    codigoSalaActual = window.codigoSalaActual = Math.random().toString(36).substring(2, 8).toUpperCase();
    miRol = window.miRol = 'creador';
    mostrarLobbyEspera(codigoSalaActual, isPublica);

    const ref = _roomRef();
    const pubRef = isPublica ? db.ref(`salas_publicas/${codigoSalaActual}`) : null;
    ref.onDisconnect().remove();
    pubRef?.onDisconnect().remove();
    const roomPayload = {
        juego: 'truco',
        estado: 'esperando',
        publica: isPublica,
        timestamp: Date.now(),
        creadorName: game.config.nombreJugador || 'Jugador',
        config: { limitePuntos: game.config.limitePuntos || 30, conFlor: game.config.conFlor !== false }
    };
    if (uid) {
        roomPayload.ownerUid = uid;
        roomPayload.miembros = { [uid]: true };
    }
    ref.set(roomPayload).then(() => {
        if (pubRef) {
            pubRef.set({
                codigo: codigoSalaActual,
                juego: 'truco',
                estado: 'esperando',
                creadorName: roomPayload.creadorName,
                ownerUid: uid || '',
                creadaEn: roomPayload.timestamp
            }).catch(() => {});
        }
        guardarSesion(codigoSalaActual, miRol);
        let initialized = false;
        ref.child('estado').on('value', s => {
            const val = s.val();
            if (val !== 'conectado' || initialized) return;
            initialized = true;
            pubRef?.onDisconnect().cancel();
            pubRef?.remove().catch(() => {});
            ref.onDisconnect().cancel();
            ref.child('estado').onDisconnect().set('jugador_desconectado');
            entrarASalaUI(codigoSalaActual);
            if (miRol === 'creador') {
                game.configurarJugadores(2);
                game.iniciarRonda();
                window.myActionSeq = window.expectedRivalSeq = 0;
                sincronizarEstadoMotor({ timerStartTime: Date.now() + serverTimeOffset });
            }
            ref.child('invitadoName').once('value', n => {
                if (n.val()) {
                    game.config.nombreOponente = n.val();
                    if (game.players[1]) game.players[1].name = n.val();
                    renderJuego();
                }
            });
            renderJuego();
            logJugada('🎮 ¡Rival Conectado!', 'sistema');
            enlazarCanalSala(ref, 'creador', codigoSalaActual, true);
        });
    }).catch(err => errorConexion('❌ Error al crear sala: ' + (err.message || 'Red')));
};

window.buscarPartidaRapida = async function () {
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.');
    await ensureAuth();
    window.modoJuego = 'multiplayer';
    mostrarLobbyEspera('BUSCANDO...', true);
    try {
        db.ref('salas_publicas').orderByChild('estado').equalTo('esperando').once('value', snap => {
            let found = null;
            snap?.exists() && snap.forEach(c => {
                const d = c.val();
                if (!found && (!d?.juego || d.juego === 'truco')) found = c.key;
            });
            found ? unirseSalaFirebase(found, true) : crearSalaFirebase(true);
        }, () => crearSalaFirebase(true));
    } catch (_) {
        crearSalaFirebase(true);
    }
};

window.unirseSalaFirebase = async function (codigo, isPublica = false) {
    if (!codigo || typeof codigo !== 'string') { await window.UI.alert('Ingresá un código.'); return; }
    codigo = codigo.trim().toUpperCase();
    if (!GameStateManager.validarCodigoSala(codigo)) {
        await window.UI.alert('❌ Código inválido (solo letras y números, máx 12).');
        return;
    }
    ocultarMenusOnline();
    if (!db) return errorConexion('❌ Sin conexión con Firebase.');
    const uid = await ensureAuth();
    if (auth && !uid) return errorConexion('❌ No se pudo autenticar con Firebase.', 'Error de Auth');
    window.modoJuego = 'multiplayer';
    codigoSalaActual = window.codigoSalaActual = codigo;
    miRol = window.miRol = 'invitado';
    mostrarLobbyEspera('CONECTANDO...', isPublica);

    const ref = _roomRef();
    ref.once('value', async snap => {
        if (!snap.exists()) return errorConexion('❌ Sala inexistente.', 'No encontrada');
        const rd = snap.val();
        if (rd.juego && rd.juego !== 'truco') return errorConexion('❌ Código de otro juego.', 'Incompatible');
        if (rd.estado !== 'esperando') {
            setElDisp('lobby-espera', 'none');
            return isPublica ? buscarPartidaRapida() : errorConexion('❌ Sala ocupada.', 'No disponible');
        }
        ref.child('estado').onDisconnect().set('jugador_desconectado');
        const joinPayload = { estado: 'conectado', invitadoName: game.config.nombreJugador || 'Invitado' };
        if (uid) joinPayload[`miembros/${uid}`] = true;
        ref.update(joinPayload).then(() => {
            if (rd.creadorName) {
                game.config.nombreOponente = rd.creadorName;
                if (game.players[1]) game.players[1].name = rd.creadorName;
            }
            guardarSesion(codigoSalaActual, miRol);
            entrarASalaUI(codigoSalaActual);
            window.myActionSeq = window.expectedRivalSeq = 0;
            enlazarCanalSala(ref, 'invitado', codigoSalaActual, true);
            if (isPublica) logJugada('Conectado a partida pública.', 'sistema');
        }).catch(err => errorConexion('❌ Error: ' + (err.message || 'Red')));
    }, err => errorConexion('❌ Error: ' + (err.message || 'Red')));
};

function asignarEstadoDesdeRed(dataStr) {
    let raw;
    try { raw = JSON.parse(dataStr); } catch (_) { desbloquearSyncLocal(false); return; }
    const data = miRol === 'invitado' ? aislarManoParaInvitado(raw) : raw;
    if (!data) { desbloquearSyncLocal(false); return; }

    window.lastServerData = data;
    if (Number.isFinite(data.lastSeq)) {
        window.expectedRivalSeq = Math.max(window.expectedRivalSeq || 0, data.lastSeq);
    }

    const prevR = game.idRonda || 0;
    const myN = game.config.nombreJugador;
    const oppN = game.config.nombreOponente;
    const myAyuda = game.config.mostrarAyuda;
    const myVib = game.config.vibration;
    const myDif = game.config.dificultadIA;
    const myDeck = game.config.deckStyle;
    const myBack = game.config.backStyle;
    const myFelt = game.config.feltTheme;

    game.importarEstado(data);
    if (myN && myN !== 'TÚ') game.config.nombreJugador = myN;
    if (oppN && oppN !== 'RIVAL') game.config.nombreOponente = oppN;
    game.config.mostrarAyuda = myAyuda;
    game.config.vibration = myVib;
    if (myDif) game.config.dificultadIA = myDif;
    if (myDeck) game.config.deckStyle = myDeck;
    if (myBack) game.config.backStyle = myBack;
    if (myFelt) game.config.feltTheme = myFelt;

    desbloquearSyncLocal(false);

    if (data.idRonda > prevR) {
        window.ocultarBotonRepartir?.();
        window.animarReparto();
    } else if (!window.isAnimatingDeal) {
        renderJuego();
    }

    if (data.rondaTerminada === false) {
        window.ocultarBotonRepartir?.();
        if (game.manoJugador.length === 3 && !game.mesa.jugador && !game.mesa.oponente &&
            window.UI.modal?.style.display === 'block' && /Esperando|Atención/.test(window.UI.title.innerText)) {
            window.UI._hide();
        }
    }

    clearTimeout(window._finDeRondaTimeout);
    if (game.puntosPartido.jugador >= game.config.limitePuntos || game.puntosPartido.oponente >= game.config.limitePuntos) {
        if (!game.partidoFinalizado && typeof verificarLimitesPartido === 'function') {
            window._finDeRondaTimeout = setTimeout(verificarLimitesPartido, 500);
        }
    } else if (game.rondaTerminada && window.manejarFinDeRondaUI) {
        window._finDeRondaTimeout = setTimeout(() => {
            window._finDeRondaTimeout = null;
            if (game.rondaTerminada && !game.partidoFinalizado) window.manejarFinDeRondaUI();
        }, 500);
    }
}

window.sincronizarEstadoMotor = function (extra = {}) {
    if (!isMulti() || miRol !== 'creador' || !db) return Promise.resolve();
    const ref = _roomRef();
    if (!ref) return Promise.resolve();
    const payloadExtra = {
        ...extra,
        lastSeq: window.myActionSeq,
        timerStartTime: extra.timerStartTime || (Date.now() + serverTimeOffset)
    };
    const wire = game.serializarParaInvitado(payloadExtra);
    return ref.update({
        estado_maestro: wire,
        lastUpdate: Date.now() + serverTimeOffset,
        lastSeq: window.myActionSeq
    }).then(() => {
        desbloquearSyncLocal();
    }).catch(() => {
        desbloquearSyncLocal();
    });
};

window.enviarAccionFirebase = function (tipo, payload = {}) {
    if (!isMulti() || !db) return Promise.resolve();
    const ref = _roomRef(miRol === 'creador' ? 'acciones_host' : 'acciones_in');
    if (!ref) return Promise.resolve();

    window.myActionSeq++;
    const dataWithRound = (payload && typeof payload === 'object' && payload.roundId === undefined)
        ? { ...payload, roundId: game.idRonda }
        : payload;

    const isFireAndForget = FIRE_AND_FORGET_ACTIONS.has(tipo);
    const isHumanReplyWait = HUMAN_REPLY_ACTIONS.has(tipo) ||
        (tipo === 'accion' && dataWithRound?.tipo === 'canta_flor');

    if (!isFireAndForget) {
        window.isAwaitingStateSync = true;
        window.startSyncTimeout?.(isHumanReplyWait ? 4500 : (miRol === 'creador' ? 4500 : 3500));
        window.toggleSyncOverlay?.(true);
        window.updateSyncUIState?.();
    }

    const writePromise = ref.push().set({
        tipo,
        data: dataWithRound,
        sender: miRol,
        ts: Date.now() + serverTimeOffset,
        seq: window.myActionSeq
    });

    if (isHumanReplyWait) {
        // Ocultar el indicador "SINCRONIZANDO..." apenas Firebase confirme la escritura; el bloqueo de jugadas expira o se libera al llegar la respuesta
        writePromise.then(() => {
            window.toggleSyncOverlay?.(false);
        }).catch(() => {
            desbloquearSyncLocal();
        });
    } else if (!isFireAndForget) {
        writePromise.catch(() => {
            desbloquearSyncLocal();
        });
    }
    return writePromise;
};

window.desbloquearSyncLocal = function (render = true) {
    window.isAwaitingStateSync = false;
    window.toggleSyncOverlay?.(false);
    window.updateSyncUIState?.();
    clearTimeout(window.syncTimeout);
    window.syncTimeout = null;
    if (render && typeof window.renderJuego === 'function') window.renderJuego();
};

function aplicarPuntosHost(pYo, pRiv, fin = false) {
    if (miRol === 'creador') {
        if (pYo) game.puntosPartido.jugador += pYo;
        if (pRiv) game.puntosPartido.oponente += pRiv;
        if (fin) game.rondaTerminada = true;
        else game.fase = 'truco';
        return sincronizarEstadoMotor();
    }
    if (fin) game.rondaTerminada = true;
    else game.fase = 'truco';
    return Promise.resolve();
}

async function procesarAccionRed(snap) {
    const a = snap.val();
    if (!a || a.sender === miRol) return;
    const seq = GameStateManager.filtrarSecuencia(a.seq, window.expectedRivalSeq);
    if (!seq.accept) return;
    window.expectedRivalSeq = seq.nextExpected;

    const t = a.tipo;
    const d = a.data || {};
    const roundMismatch = Number.isFinite(d.roundId) && d.roundId !== game.idRonda;

    if (t === 'jugar_carta') {
        if (roundMismatch) return;
        window.resetTimer();
        desbloquearSyncLocal(false);
        let idx = d.index;
        if (d.carta && game.players[1]) {
            const fi = game.players[1].hand.findIndex(c => c && c.valor === d.carta.valor && c.palo === d.carta.palo);
            if (fi !== -1) idx = fi;
        }
        const c = game.jugarCarta('oponente', idx);
        if (c) logJugada(`🌐 Rival juega ${c.getNombreCriollo(game.paloMuestra, game.piezasActivas)}`, 'rival');
        renderJuego();
        if (miRol === 'creador') {
            sincronizarEstadoMotor({ timerStartTime: Date.now() + serverTimeOffset });
            if (game.mesa.jugador && game.mesa.oponente) {
                await verificarResolucionMesa();
                sincronizarEstadoMotor({ timerStartTime: Date.now() + serverTimeOffset });
            }
        }
    } else if (t === 'canto') {
        if (roundMismatch) return;
        window.resetTimer();
        desbloquearSyncLocal(false);
        if (d.tipo === 'truco') { playSfx('truco'); procesarCantoTrucoRed(d); }
        else if (/envido/.test(d.tipo)) { game.envidoCantado = true; playSfx(d.tipo); procesarCantoEnvidoRed(d); }
    } else if (t === 'canto_subida') {
        if (roundMismatch) return;
        playSfx('truco');
        window.resetTimer();
        desbloquearSyncLocal(false);
        procesarCantoSubidaRed(d);
    } else if (t === 'respuesta_canto') {
        if (roundMismatch) return;
        window.resetTimer();
        desbloquearSyncLocal(false);
        procesarRespuestaCantoRed(d);
    } else if (t === 'accion') {
        if (d.tipo === 'repartir' && miRol === 'creador') {
            desbloquearSyncLocal(false);
            window.ocultarBotonRepartir?.();
            game.iniciarRonda();
            sincronizarEstadoMotor({ timerStartTime: Date.now() + serverTimeOffset });
            window.animarReparto();
            return;
        }
        if (roundMismatch) return;
        if (d.tipo === 'mazo') {
            const rid = game.idRonda;
            const pts = (Number.isFinite(d.cost) && d.cost > 0) ? d.cost : 1;
            desbloquearSyncLocal(false);
            aplicarPuntosHost(pts, 0, true);
            renderJuego();
            await autoAlert(`🌐 Rival al mazo (+${pts} Pts).`);
            if (game.idRonda === rid) await window.manejarFinDeRondaUI();
        } else if (d.tipo === 'canta_flor') {
            playSfx('flor');
            window.resetTimer();
            desbloquearSyncLocal(false);
            game.envidoCantado = true;
            procesarCantoFlorRed(d);
        } else if (d.tipo === 'respuesta_flor') {
            if (d.aceptada) playSfx('flor');
            desbloquearSyncLocal(false);
            procesarRespuestaFlorRed(d);
        }
    } else if (t === 'chat') {
        if (window.ChatManager?.recibirMensajeRemoto) {
            window.ChatManager.recibirMensajeRemoto({
                id: `legacy_${a.ts || Date.now()}`,
                autor: game.config.nombreOponente || 'Rival',
                asiento: 1 - _mySeat(),
                rol: a.sender || 'rival',
                texto: d.msg || '',
                tipo: 'texto',
                timestamp: a.ts || Date.now()
            });
        } else {
            logJugada(`💬 Rival: ${d.msg}`, 'rival');
            playSfx('chat-message');
        }
    } else if (/abandonar_sala|jugador_desconectado|ganar_por_abandono/.test(t)) {
        detenerHeartbeat();
        borrarSesionLocal();
        await window.UI.alert('🏆 ¡Victoria por abandono!', 'Fin de Partida');
        location.reload();
    } else if (t === 'pedir_revancha') {
        desbloquearSyncLocal(false);
        if (window.esperandoRespuestaRevancha) {
            window.esperandoRespuestaRevancha = false;
            enviarAccionFirebase('respuesta_revancha', { aceptada: true });
            reiniciarPartidoLocal();
            return;
        }
        window._rematchPreempted = true;
        const ok = await window.UI.confirm('El rival pide revancha. ¿Aceptás?', 'Revancha');
        window._rematchPreempted = false;
        await enviarAccionFirebase('respuesta_revancha', { aceptada: ok });
        if (ok) {
            reiniciarPartidoLocal();
        } else {
            borrarSesionLocal();
            location.reload();
        }
    } else if (t === 'respuesta_revancha') {
        window.esperandoRespuestaRevancha = false;
        desbloquearSyncLocal(false);
        await window.UI.alert(d.aceptada ? '¡Revancha aceptada!' : 'Revancha rechazada.', 'Revancha');
        if (d.aceptada) {
            reiniciarPartidoLocal();
        } else {
            borrarSesionLocal();
            location.reload();
        }
    }
}

async function procesarCantoEnvidoRed(d) {
    const rid = game.idRonda;
    const tipo = d.tipo || 'envido';
    const nom = { envido: '¡Envido!', real_envido: '¡Real Envido!', falta_envido: '¡Falta Envido!' }[tipo] || '¡Envido!';
    const falta = game.calcPuntosFalta();
    const base = d.valor_pts || (tipo === 'real_envido' ? 3 : tipo === 'falta_envido' ? falta : 2);
    const conFlor = game.config?.conFlor !== false;
    const calc = _miCalc();

    if (conFlor && calc.tieneFlor) {
        aplicarPuntosHost(3, 0);
        enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'tengo_flor', roundId: rid });
        await autoAlert(`🌐 Rival cantó ${nom}, pero tenés ¡FLOR! (+3 pts)`);
    } else {
        const opts = [
            { label: 'QUIERO', value: '1', success: true, primary: true },
            { label: 'NO QUIERO', value: '2', neutral: true }
        ];
        if (tipo === 'envido') {
            opts.push({ label: 'Envido (+2)', value: '3' }, { label: 'Real Envido (+3)', value: '4' }, { label: `Falta Envido (${falta})`, value: '5', danger: true });
        } else if (tipo === 'real_envido') {
            opts.push({ label: `Falta Envido (${falta})`, value: '5', danger: true });
        }
        const act = await window.UI.options(`Rival: ${nom}<br>Tus puntos: ${calc.puntos}`, opts, nom);
        if (game.idRonda !== rid) return;
        if (act === '1') {
            enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero', susPtos: calc.puntos, apuestaFinal: base, roundId: rid });
            resolverEnvidoRed(calc.puntos, d.pts, base);
        } else if (act === '2') {
            playSfx('no_quiero');
            aplicarPuntosHost(0, 1);
            enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'no_quiero', ptsRival: 1, roundId: rid });
        } else {
            const subTipo = act === '3' ? 'envido' : act === '4' ? 'real_envido' : 'falta_envido';
            playSfx(subTipo);
            enviarAccionFirebase('canto_subida', {
                tipo: 'envido',
                canto: act === '3' ? 'Envido' : act === '4' ? 'Real Envido' : 'Falta Envido',
                apuestaTotal: act === '3' ? base + 2 : act === '4' ? base + 3 : falta,
                misPtos: calc.puntos,
                apuestaPrevia: base,
                roundId: rid
            });
        }
    }
    renderJuego();
}

async function procesarCantoSubidaRed(d) {
    const rid = game.idRonda;
    const mis = _miCalc().puntos;
    const loss = d.apuestaPrevia || 2;
    const falta = game.calcPuntosFalta();
    const opts = [
        { label: 'QUIERO', value: '1', primary: true, success: true },
        { label: `SON BUENAS (-${loss})`, value: '2', neutral: true }
    ];
    if (d.canto === 'Envido') opts.push({ label: `Real Envido (${d.apuestaTotal + 3} pts)`, value: '4' });
    if (d.canto === 'Envido' || d.canto === 'Real Envido') opts.push({ label: `Falta Envido (${falta})`, value: '5', danger: true });

    const act = await window.UI.options(`🌐 Rival: ¡${d.canto}! (${d.apuestaTotal} pts)<br>Tus puntos: ${mis}`, opts, 'Subida');
    if (game.idRonda !== rid) return;
    if (act === '1') {
        enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero', susPtos: mis, apuestaFinal: d.apuestaTotal, roundId: rid });
        resolverEnvidoRed(mis, d.misPtos || 0, d.apuestaTotal);
    } else if (act === '4' || act === '5') {
        playSfx(act === '4' ? 'real_envido' : 'falta_envido');
        enviarAccionFirebase('canto_subida', {
            tipo: 'envido',
            canto: act === '4' ? 'Real Envido' : 'Falta Envido',
            apuestaTotal: act === '4' ? (d.apuestaTotal + 3) : falta,
            misPtos: mis,
            apuestaPrevia: d.apuestaTotal,
            roundId: rid
        });
    } else {
        playSfx('son_buenas');
        aplicarPuntosHost(0, loss);
        enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'no_quiero', ptsRival: loss, roundId: rid });
    }
}

async function resolverEnvidoRed(mis, sus, premio) {
    const win = mis > sus || (mis === sus && game.manoDelPartido === 'jugador');
    aplicarPuntosHost(win ? premio : 0, win ? 0 : premio);
    if (win) window.StatsManager?.recordEvent?.('envido_win', mis);
    desbloquearSyncLocal();
    await autoAlert(win ? `¡Ganaste el Envido! (${mis} vs ${sus})` : `Perdiste el Envido (${mis} vs ${sus})`);
    renderJuego();
}

async function procesarCantoTrucoRed(d) {
    const rid = game.idRonda;
    const opts = [
        { label: 'QUIERO', value: 'quiero', success: true, primary: true },
        { label: 'NO QUIERO', value: 'no_quiero', neutral: true }
    ];
    if (d.sigNivel === 'truco') opts.push({ label: '¡RETRUCO! (3 pts)', value: 'retruco', danger: true });
    else if (d.sigNivel === 'retruco') opts.push({ label: '¡VALE 4! (4 pts)', value: 'vale4', danger: true });

    const el = await window.UI.options(`🌐 Rival: ¡${d.canto}!`, opts, 'Truco');
    if (game.idRonda !== rid) return;

    if (el === 'quiero') {
        game.apuestaTruco = { valor: d.sigValor, estado: d.sigNivel, turnoCantar: 'jugador' };
        game.fase = 'truco';
        if (miRol === 'creador') sincronizarEstadoMotor();
        enviarAccionFirebase('respuesta_canto', { tipo: 'truco', resp: 'quiero', valorAceptado: d.sigValor, nivelAceptado: d.sigNivel, roundId: rid });
        if (miRol !== 'creador') desbloquearSyncLocal();
    } else if (el === 'retruco' || el === 'vale4') {
        const nC = el === 'retruco' ? 'Retruco' : 'Vale Cuatro';
        const nV = el === 'retruco' ? 3 : 4;
        game.apuestaTruco = { valor: d.sigValor, estado: d.sigNivel, turnoCantar: 'oponente' };
        game.fase = 'truco';
        playSfx(el === 'vale4' ? 'vale_4' : el);
        enviarAccionFirebase('canto', { tipo: 'truco', nivel: d.sigNivel, sigValor: nV, sigNivel: el, canto: nC, roundId: rid });
        await autoAlert(`🗣️ Tú: ¡${nC}!<br>(Esperando respuesta...)`);
    } else {
        const fp = Math.max(1, (d.sigValor || (game.apuestaTruco.valor + 1)) - 1);
        aplicarPuntosHost(0, fp, true);
        enviarAccionFirebase('respuesta_canto', { tipo: 'truco', resp: 'no_quiero', ptsGanador: fp, roundId: rid });
        desbloquearSyncLocal();
        await window.manejarFinDeRondaUI();
    }
    renderJuego();
}

async function procesarRespuestaCantoRed(d) {
    const rid = game.idRonda;
    const mis = _miCalc().puntos;
    if (d.tipo === 'envido') {
        if (d.resp === 'quiero') {
            resolverEnvidoRed(mis, d.susPtos, d.apuestaFinal);
        } else if (d.resp === 'quiero_contra_flor') {
            resolverFlorRed(mis, d.susPtos, d.resto !== false);
        } else {
            const row = {
                no_quiero: [`🌐 Rival se achicó (+${d.ptsRival || 1}).`, d.ptsRival || 1, 0],
                tengo_flor: ['🌐 Rival tiene ¡FLOR! (+3 rival).', 0, 3],
                con_flor_me_achico: ['🌐 Rival se achicó con Flor (+3).', 3, 0],
                no_flor: ['🌐 Rival sin Flor (+3).', 3, 0],
                achico_contra_flor: ['🌐 Rival se achicó en Contra Flor (+3).', 3, 0]
            }[d.resp];
            if (row) {
                aplicarPuntosHost(row[1], row[2]);
                desbloquearSyncLocal();
                await autoAlert(row[0]);
            }
        }
    } else if (d.tipo === 'truco') {
        if (d.resp === 'quiero') {
            if (miRol === 'creador') {
                const nxt = { nada: [2, 'truco'], truco: [3, 'retruco'], retruco: [4, 'vale4'] }[game.apuestaTruco.estado];
                if (d.valorAceptado && d.nivelAceptado) {
                    game.apuestaTruco = { valor: d.valorAceptado, estado: d.nivelAceptado, turnoCantar: 'oponente' };
                } else if (nxt) {
                    game.apuestaTruco = { valor: nxt[0], estado: nxt[1], turnoCantar: 'oponente' };
                }
                game.fase = 'truco';
                sincronizarEstadoMotor();
            } else {
                desbloquearSyncLocal();
            }
            await autoAlert('🌐 Rival ACEPTÓ el Truco.');
        } else {
            aplicarPuntosHost(d.ptsGanador || game.apuestaTruco.valor, 0, true);
            desbloquearSyncLocal();
            await autoAlert('🌐 Rival se achicó en el Truco.');
            if (game.idRonda === rid) await window.manejarFinDeRondaUI();
        }
    }
    renderJuego();
}

async function procesarCantoFlorRed(d) {
    if (game.config?.conFlor === false) return;
    const rid = game.idRonda;
    const calc = _miCalc();
    if (calc.tieneFlor) {
        const resp = await window.UI.options('🌐 Rival: ¡Flor! ¿Cómo respondés?', [
            { label: '¡Contra Flor! (6 pts)', value: 'contra_flor' },
            { label: '¡CONTRA FLOR AL RESTO!', value: 'contra_flor_resto', danger: true },
            { label: 'Con Flor me achico (+3)', value: 'achico', neutral: true }
        ], 'Choque de Flores');
        if (game.idRonda !== rid) return;
        if (resp === 'contra_flor' || resp === 'contra_flor_resto') {
            const isResto = resp === 'contra_flor_resto';
            playSfx(isResto ? 'contra_flor_al_resto' : 'contra_flor');
            enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp, misPtos: calc.puntos, rivalPtos: d.pts, roundId: rid });
            await autoAlert(isResto ? '🗣️ ¡CONTRA FLOR AL RESTO!' : '🗣️ ¡CONTRA FLOR! (6 pts)');
        } else {
            playSfx('con_flor_me_achico');
            aplicarPuntosHost(3, 3);
            enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp: 'con_flor_me_achico', roundId: rid });
            await autoAlert('Ambos cobran 3 pts.');
        }
    } else {
        aplicarPuntosHost(0, 3);
        enviarAccionFirebase('accion', { tipo: 'respuesta_flor', resp: 'no_flor', roundId: rid });
        await autoAlert('🌐 Rival: ¡Flor! (+3 rival).');
    }
    renderJuego();
}

async function procesarRespuestaFlorRed(d) {
    const rid = game.idRonda;
    if (d.resp === 'no_flor') {
        aplicarPuntosHost(3, 0);
        desbloquearSyncLocal();
        await autoAlert('🌐 Rival sin Flor (+3).');
    } else if (d.resp === 'con_flor_me_achico') {
        playSfx('con_flor_me_achico');
        aplicarPuntosHost(3, 3);
        desbloquearSyncLocal();
        await autoAlert('🌐 Ambos +3 pts.');
    } else if (d.resp === 'contra_flor' || d.resp === 'contra_flor_resto') {
        const isResto = d.resp === 'contra_flor_resto';
        const lbl = isResto ? '¡CONTRA FLOR AL RESTO!' : '¡CONTRA FLOR! (6 pts)';
        const ok = await window.UI.confirm(`🌐 Rival: ${lbl} ¿Querés?`, 'Choque de Flores');
        if (game.idRonda !== rid) return;
        if (ok) {
            const mis = _miCalc().puntos;
            playSfx('quiero');
            enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'quiero_contra_flor', resto: isResto, susPtos: mis, premio: isResto ? game.calcPuntosFalta() : 6, roundId: rid });
            resolverFlorRed(mis, d.misPtos, isResto);
        } else {
            playSfx('no_quiero');
            aplicarPuntosHost(0, 3);
            enviarAccionFirebase('respuesta_canto', { tipo: 'envido', resp: 'achico_contra_flor', roundId: rid });
            desbloquearSyncLocal();
            await autoAlert('Te achicaste (+3 rival).');
        }
    }
    renderJuego();
}

async function resolverFlorRed(mis, sus, resto) {
    const p = resto ? game.calcPuntosFalta() : 3;
    const win = mis > sus || (mis === sus && game.manoDelPartido === 'jugador');
    aplicarPuntosHost(win ? p : 0, win ? 0 : p);
    desbloquearSyncLocal();
    await autoAlert(win ? `¡Ganaste la Flor! (+${p})` : `Perdiste la Flor (+${p} rival)`);
    renderJuego();
}

function detenerHeartbeat() {
    clearInterval(window.heartbeatInterval);
    window.heartbeatInterval = null;
    if (window.rivalPresenceSubscription && db && codigoSalaActual) {
        _roomRef(`presence/${miRol === 'creador' ? 'invitado' : 'creador'}`).off('value', window.rivalPresenceSubscription);
        window.rivalPresenceSubscription = null;
    }
    setElDisp('overlay-reconnecting', 'none');
}

function reiniciarPartidoLocal() {
    window.ocultarBotonRepartir?.();
    window.isWinnerAlertShowing = false;
    window.esperandoRespuestaRevancha = false;
    window._rematchPreempted = false;
    window.florResuelta = false;
    desbloquearSyncLocal(false);

    game.puntosPartido = { jugador: 0, oponente: 0 };
    game.partidoFinalizado = false;
    game.partidoIniciado = false;
    window.resetRenderCache?.();

    if (miRol === 'creador') {
        _roomRef()?.update({ estado: 'conectado' });
        game.iniciarRonda();
        sincronizarEstadoMotor({ timerStartTime: Date.now() + serverTimeOffset });
    }
    iniciarHeartbeat(codigoSalaActual, miRol, miRol === 'creador' ? 'invitado' : 'creador');
    renderJuego();
}

window.finalizarSalaFirebase = function () {
    window.ocultarBotonRepartir?.();
    if (!isMulti() || !codigoSalaActual) return;
    detenerHeartbeat();
    if (miRol === 'creador') _roomRef()?.update({ estado: 'finalizado' });
    const feed = $id('game-feed');
    if (!feed) return;
    const div = document.createElement('div');
    div.style.cssText = 'padding:20px;display:flex;flex-direction:column;gap:10px';
    const bR = document.createElement('button');
    bR.className = 'btn-primary';
    bR.style.cssText = 'background:var(--gold);color:#000';
    bR.innerText = '🔄 Revancha';
    bR.onclick = () => {
        window.esperandoRespuestaRevancha = true;
        enviarAccionFirebase('pedir_revancha');
        bR.disabled = true;
        bR.innerText = 'Esperando...';
    };
    const bL = document.createElement('button');
    bL.className = 'btn-primary';
    bL.style.background = '#c0392b';
    bL.innerText = '🚪 Lobby';
    bL.onclick = () => {
        borrarSesionLocal();
        location.reload();
    };
    div.append(bR, bL);
    feed.prepend(div);
};

function mostrarLobbyEspera(codigo, isPub) {
    setElDisp('pantalla-inicio', 'none');
    let l = $id('lobby-espera');
    if (!l) {
        l = document.createElement('div');
        l.id = 'lobby-espera';
        l.className = 'glass';
        l.innerHTML = '<h2 id="lobby-tipo" style="margin:0">Esperando Rival</h2><div id="lobby-codigo">---</div><p style="margin:0;font-size:.9rem;color:#ccc">Compartí este código con tu amigo.</p><div class="loader"></div><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn-primary" style="background:var(--gold);color:#000;width:auto" onclick="window.copyRoomLink()">📋 Copiar</button><button class="btn-primary" style="background:linear-gradient(135deg,#25D366,#128C7E);width:auto" onclick="window.shareRoomLink()">📲 Compartir</button><button class="btn-primary" style="background:#c0392b;width:auto" onclick="window.cancelarLobbyEspera()">❌ Cancelar</button></div>';
        document.body.appendChild(l);
    }
    l.style.display = 'flex';
    if ($id('lobby-codigo')) $id('lobby-codigo').innerText = codigo;
    if ($id('lobby-tipo')) $id('lobby-tipo').innerText = isPub ? 'Buscando oponente...' : 'Esperando rival...';
}

window.cancelarLobbyEspera = function () {
    setElDisp('lobby-espera', 'none');
    borrarSesionLocal();
    desbloquearSyncLocal(false);
    window.ChatManager?.habilitarChat(false, null);
    try {
        if (miRol === 'creador' && codigoSalaActual) {
            db?.ref(`salas_publicas/${codigoSalaActual}`)?.remove().catch(() => {});
            _roomRef()?.remove();
        }
    } catch (_) {}
    codigoSalaActual = miRol = window.codigoSalaActual = window.miRol = null;
    window.modoJuego = 'singleplayer';
    setElDisp('pantalla-inicio', 'flex');
};

window.enviarChatRed = function (texto) {
    if (!texto) {
        const inp = $id('chat-text-input');
        if (inp) { texto = inp.value; inp.value = ''; }
    }
    if (!texto || typeof texto !== 'string' || !texto.trim()) return;
    texto = texto.trim().substring(0, 120);
    if (window.ChatManager?.enviarMensaje) {
        window.ChatManager.enviarMensaje(texto, 'texto');
        return;
    }
    _roomRef('chat')?.push({
        id: `msg_${Date.now()}`,
        autor: game.config.nombreJugador || 'Jugador',
        asiento: _mySeat(),
        rol: miRol || 'creador',
        texto,
        tipo: 'texto',
        timestamp: Date.now()
    });
    logJugada(`💬 Tú: ${texto}`, 'propio');
};

function mostrarEstadoRival(txt) {
    let el = $id('estado-rival');
    if (!el) {
        el = document.createElement('div');
        el.id = 'estado-rival';
        el.className = 'glass';
        document.querySelector('.table')?.appendChild(el);
    }
    el.innerText = txt;
    el.style.display = 'block';
}
function removerEstadoRival() { setElDisp('estado-rival', 'none'); }

window.checkExistingSession = async function () {
    const code = localStorage.getItem('truco_room_code');
    const role = localStorage.getItem('truco_role');
    if (!code || !role || !db) { borrarSesionLocal(); return; }
    const uid = await ensureAuth();
    if (auth && !uid) { borrarSesionLocal(); return; }
    try {
        const ref = db.ref('salas/' + code);
        ref.once('value', snap => {
            const rd = snap.val();
            if (snap.exists() && rd && (!rd.juego || rd.juego === 'truco') &&
                rd.estado !== 'finalizado' &&
                (window.location.hash || rd.estado === 'conectado' || rd.estado === 'jugador_desconectado')) {
                codigoSalaActual = window.codigoSalaActual = code;
                miRol = window.miRol = role;
                window.modoJuego = 'multiplayer';
                if (rd.estado === 'jugador_desconectado') ref.child('estado').set('conectado');
                entrarASalaUI(code);

                const rivalKey = role === 'creador' ? 'acciones_in' : 'acciones_host';
                const rivalActions = rd[rivalKey] || {};
                let maxSeq = 0;
                for (const k in rivalActions) {
                    const s = rivalActions[k]?.seq;
                    if (Number.isFinite(s) && s > maxSeq) maxSeq = s;
                }
                window.expectedRivalSeq = maxSeq;
                const myKey = role === 'creador' ? 'acciones_host' : 'acciones_in';
                const myActions = rd[myKey] || {};
                let maxMy = Number.isFinite(rd.lastSeq) ? rd.lastSeq : 0;
                for (const k in myActions) {
                    const s = myActions[k]?.seq;
                    if (Number.isFinite(s) && s > maxMy) maxMy = s;
                }
                window.myActionSeq = maxMy;

                if (role === 'creador') {
                    if (rd.estado_maestro) asignarEstadoDesdeRed(rd.estado_maestro);
                    ref.child('estado').on('value', s => {
                        if (s.val() === 'conectado') {
                            ref.onDisconnect().cancel();
                            ref.child('estado').onDisconnect().set('jugador_desconectado');
                            setElDisp('lobby-espera', 'none');
                        }
                    });
                    renderJuego();
                }
                enlazarCanalSala(ref, role, code, false);
            } else {
                borrarSesionLocal();
                setElDisp('pantalla-inicio', 'flex');
            }
        });
    } catch (_) {
        borrarSesionLocal();
    }
};

window.copyRoomLink = () => {
    const u = new URL(window.location.href);
    u.hash = codigoSalaActual || '';
    navigator.clipboard?.writeText?.(u.toString())?.then?.(() => logJugada('📋 ¡Enlace copiado!', 'sistema'));
};

window.shareRoomLink = async () => {
    const u = new URL(window.location.href);
    u.hash = codigoSalaActual || '';
    const text = `¡Sumate a jugar al Truco Uruguayo! Sala: ${codigoSalaActual || ''}`;
    if (navigator.share) {
        try {
            await navigator.share({ title: 'Truco Uruguayo Online', text, url: u.toString() });
            return;
        } catch (_) {}
    }
    window.copyRoomLink();
};

document.addEventListener('DOMContentLoaded', () => {
    window.checkExistingSession();
    const h = window.location.hash.substring(1).trim().toUpperCase();
    if (GameStateManager.validarCodigoSala(h) && !localStorage.getItem('truco_room_code')) {
        if ($id('input-sala')) $id('input-sala').value = h;
        setTimeout(() => unirseSalaFirebase(h), 500);
    }
});

/**
 * Heartbeat con evaluación periódica activa: detecta caídas silenciosas cuando el rival deja de emitir timestamps.
 */
function evaluateRivalPresence(lastSeen, nowMs, deps = {}) {
    if (!lastSeen) return { diff: 0, reconnecting: false, triggerAbandon: false };
    const diff = Math.max(0, nowMs - lastSeen);
    const reconnecting = diff > 8000;
    const triggerAbandon = diff > 45000;
    if (deps.updateUI) deps.updateUI(diff, reconnecting, triggerAbandon);
    return { diff, reconnecting, triggerAbandon };
}

function iniciarHeartbeat(code, myR, rivR) {
    detenerHeartbeat();
    window.modalAbandonoMostrado = false;
    setElDisp('ping-container', 'flex');
    const pRef = db.ref(`salas/${code}/presence/${myR}`);
    const rRef = db.ref(`salas/${code}/presence/${rivR}`);
    let lastRivalSeen = 0;

    const checkHealth = () => {
        if (!lastRivalSeen) return;
        evaluateRivalPresence(lastRivalSeen, Date.now() + serverTimeOffset, {
            updateUI: (diff, reconnecting, triggerAbandon) => {
                const ov = $id('overlay-reconnecting');
                if (ov) {
                    ov.style.display = reconnecting ? 'flex' : 'none';
                    if (reconnecting) ov.style.zIndex = '300000';
                    else window.modalAbandonoMostrado = false;
                }
                if (triggerAbandon && !window.modalAbandonoMostrado && isMulti()) {
                    window.modalAbandonoMostrado = true;
                    window.UI.confirm('Rival sin responder >45s. ¿Reclamar victoria?', '⚠️ Abandono').then(async ok => {
                        if (ok) {
                            await Promise.race([
                                enviarAccionFirebase('ganar_por_abandono'),
                                new Promise(r => setTimeout(r, 600))
                            ]);
                            borrarSesionLocal();
                            location.reload();
                        }
                    });
                }
                if ($id('ping-text')) $id('ping-text').innerText = `${diff}ms`;
                if ($id('ping-dot')) {
                    $id('ping-dot').style.background = diff < 500 ? '#2ecc71' : diff < 2000 ? '#f1c40f' : '#e74c3c';
                }
            }
        });
    };

    window.heartbeatInterval = setInterval(() => {
        pRef.set(firebase.database.ServerValue.TIMESTAMP);
        checkHealth();
    }, 2000);

    window.rivalPresenceSubscription = rRef.on('value', s => {
        const last = s.val();
        if (!last) return;
        lastRivalSeen = last;
        checkHealth();
    });
}

window.toggleChatPanel = () => window.ChatManager?.toggleDrawer?.();

window.salirAlMenu = function () {
    borrarSesionLocal();
    desbloquearSyncLocal(false);
    try {
        window.ChatManager?.habilitarChat(false, null);
        detenerHeartbeat();
        _roomRef('estado')?.onDisconnect().cancel();
    } catch (_) {}
    setElDisp('overlay-reconnecting', 'none');
    location.reload();
};

const _onVal = (sub, cb, def) => {
    const r = _roomRef(sub);
    if (!r) return;
    r.off('value');
    r.on('value', s => {
        const v = s.val();
        if (v !== null || def !== undefined) cb?.(v ?? def);
    });
};
const _onAdd = (sub, cb, lim) => {
    const r = _roomRef(sub);
    if (!r) return;
    r.off('child_added');
    (lim ? r.limitToLast(lim) : r).on('child_added', s => { if (s.val()) cb?.(s.val()); });
};
const _setDisc = (sub, val) => {
    const r = _roomRef(sub);
    if (r) { r.onDisconnect().remove(); r.set(val); }
};

window.FirebaseManager = {
    isAvailable: () => Boolean(db),
    getCodigoSala: () => codigoSalaActual,
    getMiRol: () => miRol,
    getMiSeat: _mySeat,
    enviarMensajeChat: (m) => _roomRef('chat')?.push(m),
    escucharChat: (cb) => _onAdd('chat', cb, 25),
    enviarEstadoTyping: (isT, autor) => {
        if (!miRol) return;
        const k = `typing/seat_${_mySeat()}`;
        if (isT) _setDisc(k, { typing: true, autor: autor || 'Jugador', rol: miRol, timestamp: Date.now() });
        else _roomRef(k)?.remove();
        _roomRef(`typing_${miRol}`)?.set(Boolean(isT));
    },
    escucharTyping: (cb) => _onVal(`typing/seat_${1 - _mySeat()}`, cb, { typing: false }),
    registrarParticipanteVoz: (nombre, muted = false) => _setDisc(`voz/participantes/seat_${_mySeat()}`, {
        nombre,
        asiento: _mySeat(),
        muted: !!muted,
        speaking: false,
        timestamp: Date.now()
    }),
    actualizarEstadoHablandoVoz: (sp) => _roomRef(`voz/participantes/seat_${_mySeat()}/speaking`)?.set(Boolean(sp)),
    removerParticipanteVoz: () => _roomRef(`voz/participantes/seat_${_mySeat()}`)?.remove(),
    escucharParticipantesVoz: (cb) => _onVal('voz/participantes', cb, {}),
    enviarOfertaVoz: (o) => _setDisc('voz/offer', { from: _mySeat(), type: o.type, sdp: o.sdp, timestamp: Date.now() }),
    escucharOfertaVoz: (cb) => _onVal('voz/offer', cb),
    enviarRespuestaVoz: (a) => _setDisc('voz/answer', { from: _mySeat(), type: a.type, sdp: a.sdp, timestamp: Date.now() }),
    escucharRespuestaVoz: (cb) => _onVal('voz/answer', cb),
    enviarCandidatoIceVoz: (c) => {
        const r = _roomRef(`voz/candidates/seat_${_mySeat()}`);
        if (r && c) { r.onDisconnect().remove(); r.push(c.toJSON ? c.toJSON() : c); }
    },
    escucharCandidatosIceVoz: (cb) => _onAdd(`voz/candidates/seat_${1 - _mySeat()}`, cb),
    limpiarSenalesVoz: () => {
        const s = _mySeat();
        _roomRef(`voz/candidates/seat_${s}`)?.remove();
        if (s === 0) { _roomRef('voz/offer')?.remove(); _roomRef('voz/answer')?.remove(); }
    },
    _evaluateRivalPresence: evaluateRivalPresence
};
