// js/chatmanager.js — Chat en vivo, historial de mano, reacciones, burbujas y voz WebRTC
window.ChatManager = (function () {
    'use strict';

    const COOLDOWN_MS = 900, MAX_MESSAGES = 60, MAX_SEEN = 500;
    const RTC_CFG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
    const BOT_REPLIES_1V1 = [
        '¡Jajaja, no te achiques ahora, bo! 😎', '¡Con esa cara no asustás a nadie! 🃏',
        "¡Vamo' arriba que esto recién empieza! 🇺🇾", 'Mmm... estás cargando sin nada 🤔',
        '¡Jugá rápido que se enfría el mate! 🧉', '¡Qué ligue tenés hoy! 🍀',
        '¡Ojo que tengo el Macho guardado! ⚔️', '¡A mí no me corrés con la vaina vacía! 🔥'
    ];
    const BOT_REPLIES_2V2 = [
        { autor: 'Compañero', texto: "¡Vamo' compañero, pasame seña! 😉" },
        { autor: 'Rival 1', texto: '¡Están pasando señas truchas ahí! 👀' },
        { autor: 'Rival 2', texto: '¡A la cucha los dos! 🐕' },
        { autor: 'Compañero', texto: '¡Tranquilo que yo te cubro esta mano! 🛡️' },
        { autor: 'Rival 1', texto: '¡Qué tarro tienen hoy, bo! 🍀' }
    ];
    const HIST_ICONS = { canto: '🗣️', baza: '⚔️', muestra: '🎴', ronda: '🏆', carta: '🃏' };
    const VAL_NOM = { 1: 'As', 2: 'Dos', 3: 'Tres', 4: 'Cuatro', 5: 'Cinco', 6: 'Seis', 7: 'Siete', 10: 'Sota', 11: 'Caballo', 12: 'Rey' };

    let isOpen = false, unread = 0, isOnline = false, roomCode = null, activeTab = 'messages';
    let messages = [], handHistory = [], seenIds = new Set(), lastSent = 0;
    let typingTimer = null, remoteTypingTimer = null, localTyping = false;
    let inVoice = false, isMuted = false, isDeaf = false, isSpeaking = false;
    let localStream = null, pc = null, voicePeers = {}, vadCtx = null, vadInt = null, iceQ = [], els = {};

    const fb = () => window.FirebaseManager;
    const fbReady = () => Boolean(isOnline && fb()?.isAvailable());
    const mySeat = () => (fbReady() ? fb().getMiSeat() : 0);
    const setVis = (el, show, d = '') => { if (el) { el.classList.toggle('hidden', !show); el.style.display = show ? d : 'none'; } };
    const clean = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().substring(0, 120) : '');
    const playSfx = () => { try { window.SoundManager?.play?.('chat-message'); } catch (_) {} };
    const scrollBot = () => { if (els.msgs) els.msgs.scrollTop = els.msgs.scrollHeight; };
    const getNombre = () => {
        try { const s = localStorage.getItem('truco_player_name'); if (s?.trim()) return s.trim().substring(0, 18); } catch (_) {}
        return window.game?.players?.[0]?.name || 'Vos';
    };

    function init() {
        const $ = (id) => document.getElementById(id);
        els = {
            toggle: $('btn-chat-toggle'), fab: $('floating-chat-btn'), badge: $('chat-unread-badge'),
            vBadge: $('voice-active-indicator'), dot: $('chat-status-dot'), topDot: $('top-chat-status-dot'),
            drawer: $('chat-drawer'), close: $('btn-chat-close'), roomBadge: $('chat-room-badge'),
            msgs: $('chat-messages-container'), empty: $('chat-empty-state'), reacts: $('chat-quick-reactions'),
            form: $('chat-input-form'), input: $('chat-text-input'), bubbles: $('floating-speech-bubbles-container'),
            tabChat: $('tab-btn-chat'), tabHist: $('tab-btn-history'), hist: $('chat-history-container'),
            histCount: $('history-event-count'), histEmpty: $('history-empty-state'),
            vBar: $('voice-call-bar'), vJoin: $('btn-voice-join'), vCtrls: $('voice-active-controls'),
            vMute: $('btn-voice-mute'), vDeaf: $('btn-voice-deafen'), vHang: $('btn-voice-hangup'),
            vLabel: $('voice-status-label'), vUsers: $('voice-users-list'), audio: $('webrtc-remote-audio')
        };
        if (!els.drawer) return;

        els.tabChat?.addEventListener('click', () => switchTab('messages'));
        els.tabHist?.addEventListener('click', () => switchTab('history'));
        [els.toggle, els.fab].forEach(b => b?.addEventListener('click', e => { e.stopPropagation(); toggleDrawer(); }));
        els.close?.addEventListener('click', closeDrawer);
        document.addEventListener('click', e => {
            if (isOpen && !els.drawer.contains(e.target) && !els.toggle?.contains(e.target) && !els.fab?.contains(e.target)) closeDrawer();
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen) closeDrawer(); });
        els.form?.addEventListener('submit', e => {
            e.preventDefault();
            const t = els.input?.value.trim();
            if (t && enviarMensaje(t, 'texto')) { els.input.value = ''; setTyping(false); }
        });
        els.input?.addEventListener('input', () => {
            const has = els.input.value.trim().length > 0;
            setTyping(has); clearTimeout(typingTimer);
            if (has) typingTimer = setTimeout(() => setTyping(false), 2500);
        });
        els.reacts?.querySelectorAll('.quick-reaction-btn').forEach(b => b.addEventListener('click', () => { const m = b.getAttribute('data-msg'); if (m) enviarMensaje(m, 'reaccion'); }));
        els.vJoin?.addEventListener('click', iniciarLlamadaVoz);
        els.vMute?.addEventListener('click', toggleMuteVoz);
        els.vDeaf?.addEventListener('click', toggleDeafenVoz);
        els.vHang?.addEventListener('click', () => colgarLlamadaVoz());
        window.addEventListener('beforeunload', () => { if (inVoice) colgarLlamadaVoz(true); });

        setVis(els.drawer, false);
        if (els.fab?.classList.contains('hidden')) els.fab.style.display = 'none';
        updateDot();
    }

    function updateDot() {
        const cls = (inVoice || Object.keys(voicePeers).length) ? 'dot-rojo' : (unread > 0 && !isOpen) ? 'dot-amarillo' : 'dot-verde';
        [els.dot, els.topDot].forEach(d => { if (d) { d.classList.remove('dot-verde', 'dot-amarillo', 'dot-rojo'); d.classList.add(cls); } });
    }

    function habilitarChat(enabled, code = null) {
        if (!els.drawer) init();
        if (inVoice && (!enabled || code !== roomCode)) colgarLlamadaVoz(true);
        const changed = code !== roomCode || Boolean(code) !== isOnline;
        isOnline = Boolean(code); roomCode = code;
        setVis(els.toggle, enabled, 'inline-flex');
        setVis(els.fab, enabled, '');
        if (!enabled) closeDrawer();
        if (els.roomBadge) els.roomBadge.textContent = code ? `SALA ${code}` : 'MESA LOCAL (VS IA)';
        if (!enabled || changed) limpiarHistorial();
        if (enabled && fbReady()) {
            fb().escucharChat(recibirMensajeRemoto);
            fb().escucharTyping?.(showRemoteTyping);
            setupVoiceListeners();
        }
        updateDot();
    }

    const toggleDrawer = () => (isOpen ? closeDrawer() : openDrawer());
    function openDrawer() {
        if (!els.drawer) return;
        isOpen = true; setVis(els.drawer, true, 'flex');
        [els.toggle, els.fab].forEach(b => b?.classList.add('chat-open'));
        resetUnread(); switchTab(activeTab);
        setTimeout(() => { if (activeTab === 'history') { if (els.hist) els.hist.scrollTop = els.hist.scrollHeight; } else { scrollBot(); if (window.innerWidth > 640) els.input?.focus(); } }, 80);
    }
    function closeDrawer() {
        if (!els.drawer) return;
        isOpen = false; setVis(els.drawer, false);
        [els.toggle, els.fab].forEach(b => b?.classList.remove('chat-open'));
        updateDot();
    }

    function switchTab(tab) {
        activeTab = tab; if (!els.drawer) return;
        const isH = tab === 'history';
        els.tabChat?.classList.toggle('active', !isH); els.tabChat?.setAttribute('aria-selected', String(!isH));
        els.tabHist?.classList.toggle('active', isH); els.tabHist?.setAttribute('aria-selected', String(isH));
        [els.msgs, els.reacts, els.form].forEach(e => { if (e) e.style.display = isH ? 'none' : 'flex'; });
        if (els.hist) { els.hist.style.display = isH ? 'flex' : 'none'; if (isH) els.hist.scrollTop = els.hist.scrollHeight; }
    }

    function registrarEventoMano(ev) {
        if (!ev) return;
        const e = { id: 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7), tipo: ev.tipo || 'carta', autor: ev.autor || 'Sistema', titulo: ev.titulo || '', detalle: ev.detalle || '', tiempo: ev.tiempo || Date.now() };
        handHistory.push(e);
        if (els.histCount) els.histCount.innerText = String(handHistory.length);
        if (els.histEmpty) els.histEmpty.style.display = 'none';
        if (!els.hist) return;
        const item = document.createElement('div');
        item.className = `chat-history-item tipo-${e.tipo}`;
        const al = e.autor.toLowerCase(), aCls = (al === 'tú' || al === 'yo') ? 'autor-yo' : /rival|oponente|ia/.test(al) ? 'autor-rival' : al.includes('compañero') ? 'autor-companero' : '';
        const esc = window.escapeHTML || String, d = new Date(e.tiempo);
        const ts = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
        item.innerHTML = `<div class="chat-history-icon">${HIST_ICONS[e.tipo] || '🃏'}</div><div class="chat-history-body"><div class="chat-history-header"><span class="chat-history-autor ${aCls}">${esc(e.autor)}${e.titulo ? ' · ' + esc(e.titulo) : ''}</span><span class="chat-history-time">${ts}</span></div><div class="chat-history-text">${esc(e.detalle)}</div></div>`;
        els.hist.appendChild(item);
        if (activeTab === 'history') els.hist.scrollTop = els.hist.scrollHeight;
    }

    function reiniciarHistorialMano(muestra) {
        handHistory = [];
        if (els.hist) els.hist.innerHTML = '';
        if (els.histEmpty) els.histEmpty.style.display = 'none';
        if (els.histCount) els.histCount.innerText = '0';
        if (muestra) registrarEventoMano({ tipo: 'muestra', autor: 'Mesa', titulo: 'Nueva Mano', detalle: `Muestra: ${VAL_NOM[muestra.valor] || muestra.valor} de ${muestra.palo}`, tiempo: Date.now() });
    }

    function limpiarHistorial() {
        messages = []; seenIds.clear(); voicePeers = {}; resetUnread();
        els.msgs?.querySelectorAll('.chat-msg-bubble,.chat-system-notice,.chat-typing-indicator').forEach(e => e.remove());
        setVis(els.empty, true, 'flex'); updateVoiceUI(); updateDot();
    }

    function setTyping(t) {
        if (localTyping === t) return;
        localTyping = t;
        if (fbReady()) fb().enviarEstadoTyping?.(t, getNombre());
    }

    function showRemoteTyping(data) {
        if (!els.msgs) return;
        let ind = document.getElementById('chat-remote-typing');
        if (!data?.typing || !data.timestamp || Date.now() - data.timestamp >= 6000) { ind?.remove(); return; }
        if (!ind) { ind = document.createElement('div'); ind.id = 'chat-remote-typing'; ind.className = 'chat-typing-indicator'; els.msgs.appendChild(ind); }
        ind.textContent = `✍️ ${clean(data.autor || 'Rival')} está escribiendo...`; scrollBot();
        clearTimeout(remoteTypingTimer);
        remoteTypingTimer = setTimeout(() => document.getElementById('chat-remote-typing')?.remove(), 4000);
    }

    function trackId(id) {
        if (seenIds.has(id)) return false;
        if (seenIds.size >= MAX_SEEN) seenIds.delete(seenIds.values().next().value);
        seenIds.add(id); return true;
    }

    function enviarMensaje(raw, tipo = 'texto') {
        const now = Date.now(), texto = clean(raw);
        if (now - lastSent < COOLDOWN_MS || !texto) return false;
        lastSent = now;
        const msg = { id: `msg_${now}_${Math.random().toString(36).substring(2, 7)}`, autor: getNombre(), asiento: mySeat(), rol: (typeof window.miRol === 'string' && window.miRol) ? window.miRol : 'local', texto, tipo: tipo === 'reaccion' ? 'reaccion' : 'texto', timestamp: now };
        trackId(msg.id); renderMsg(msg, true); showBubble(msg, true); playSfx();
        window.agregarLogChat?.(msg.autor, msg.texto, true);
        if (fbReady()) fb().enviarMensajeChat(msg); else botReply(msg);
        return true;
    }

    function recibirMensajeRemoto(msg) {
        if (!msg?.id || !msg.texto || !trackId(msg.id) || (msg.timestamp && Date.now() - msg.timestamp > 600000)) return;
        const rol = fb()?.getMiRol?.() || window.miRol;
        const mio = (msg.rol && rol && msg.rol === rol) || (!msg.rol && msg.asiento === mySeat() && msg.autor === getNombre());
        if (!mio) document.getElementById('chat-remote-typing')?.remove();
        renderMsg(msg, mio); showBubble(msg, mio);
        if (!mio) { playSfx(); window.agregarLogChat?.(msg.autor || 'Rival', msg.texto, false); if (!isOpen) incUnread(); }
    }

    function botReply(pMsg) {
        if (isOnline || Math.random() > 0.65) return;
        const is4 = window.game && (window.game.numJugadores === 4 || window.game.numPlayers === 4);
        let autor = 'Computadora', texto = BOT_REPLIES_1V1[Math.floor(Math.random() * BOT_REPLIES_1V1.length)];
        if (is4) { const p = BOT_REPLIES_2V2[Math.floor(Math.random() * BOT_REPLIES_2V2.length)]; autor = p.autor; texto = p.texto; }
        else if (/Buena jugada|👏/.test(pMsg.texto)) texto = '¡Gracias bo, se hace lo que se puede! 🎩';
        else if (/No tenés nada|🤏/.test(pMsg.texto)) texto = '¡Cantame Truco si te animás entonces! 🔥';
        else if (/suerte|🍀/.test(pMsg.texto)) texto = '¡Suerte las ganas, esto es pura muñeca! 😉';
        setTimeout(() => { if (!isOnline) showRemoteTyping({ typing: true, autor, timestamp: Date.now() }); }, 500);
        setTimeout(() => {
            if (isOnline) return;
            showRemoteTyping({ typing: false });
            recibirMensajeRemoto({ id: `bot_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, autor, asiento: 1, rol: 'bot', texto, tipo: 'texto', timestamp: Date.now() });
        }, 1400 + Math.floor(Math.random() * 1000));
    }

    function renderMsg(msg, mio) {
        if (!els.msgs) return;
        setVis(els.empty, false); messages.push(msg);
        if (messages.length > MAX_MESSAGES) { messages.shift(); els.msgs.querySelector('.chat-msg-bubble')?.remove(); }
        const b = document.createElement('div');
        b.className = `chat-msg-bubble ${mio ? 'msg-own' : 'msg-remote'}${msg.tipo === 'reaccion' ? ' msg-reaction' : ''}`;
        const m = document.createElement('div'); m.className = 'chat-msg-meta';
        const a = document.createElement('span'); a.className = 'chat-msg-author'; a.textContent = mio ? 'Vos' : clean(msg.autor || 'Rival');
        const t = document.createElement('span'); t.className = 'chat-msg-time';
        t.textContent = (msg.timestamp ? new Date(msg.timestamp) : new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        m.append(a, t);
        const tx = document.createElement('div'); tx.className = 'chat-msg-text'; tx.textContent = clean(msg.texto);
        b.append(m, tx);
        const typ = document.getElementById('chat-remote-typing');
        if (typ && typ.parentNode === els.msgs) els.msgs.insertBefore(b, typ); else els.msgs.appendChild(b);
        scrollBot();
    }

    function addNotice(txt) {
        if (!els.msgs) return;
        setVis(els.empty, false);
        const n = document.createElement('div'); n.className = 'chat-system-notice'; n.textContent = txt;
        els.msgs.appendChild(n); scrollBot();
    }

    function showBubble(msg, mio) {
        if (!els.bubbles || (isOpen && mio)) return;
        const pop = document.createElement('div'); pop.className = `speech-bubble-pop ${mio ? 'own-pop' : 'remote-pop'}`;
        const a = document.createElement('span'); a.className = 'pop-author'; a.textContent = mio ? 'Vos:' : `${clean(msg.autor || 'Rival')}:`;
        const c = document.createElement('span'); c.textContent = clean(msg.texto);
        pop.append(a, c); els.bubbles.appendChild(pop);
        while (els.bubbles.children.length > 3) els.bubbles.firstElementChild.remove();
        setTimeout(() => pop.remove(), 3800);
    }

    function incUnread() { unread++; if (els.badge) { els.badge.textContent = unread > 9 ? '9+' : String(unread); setVis(els.badge, true, 'flex'); } updateDot(); }
    function resetUnread() { unread = 0; if (els.badge) { els.badge.textContent = '0'; setVis(els.badge, false); } updateDot(); }

    // --- WebRTC P2P Voice ---
    function setupVoiceListeners() {
        const f = fb(); if (!f) return;
        f.escucharParticipantesVoz(p => { voicePeers = p || {}; updateVoiceUI(); updateDot(); if (inVoice) checkRTC(); });
        f.escucharOfertaVoz(async o => {
            if (!inVoice || !o || o.from === f.getMiSeat()) return;
            try {
                const c = createPC(); await c.setRemoteDescription(new RTCSessionDescription({ type: o.type, sdp: o.sdp }));
                await flushIce(); const ans = await c.createAnswer(); await c.setLocalDescription(ans); f.enviarRespuestaVoz(ans);
            } catch (_) {}
        });
        f.escucharRespuestaVoz(async a => {
            if (!inVoice || !a || !pc || a.from === f.getMiSeat() || pc.signalingState !== 'have-local-offer') return;
            try { await pc.setRemoteDescription(new RTCSessionDescription({ type: a.type, sdp: a.sdp })); await flushIce(); } catch (_) {}
        });
        f.escucharCandidatosIceVoz(async c => {
            if (!inVoice || !c) return;
            try { const cand = new RTCIceCandidate(c); if (pc?.remoteDescription?.type) await pc.addIceCandidate(cand); else iceQ.push(cand); } catch (_) {}
        });
    }

    async function iniciarLlamadaVoz() {
        if (inVoice) return;
        if (!navigator.mediaDevices?.getUserMedia) { addNotice('⚠️ Sin acceso al micrófono.'); return; }
        if (els.vLabel) els.vLabel.textContent = 'Solicitando micrófono...';
        try { localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
        catch (_) { if (els.vLabel) els.vLabel.textContent = 'Permiso denegado'; addNotice('🎙️ Permiso denegado.'); return; }
        inVoice = true; isMuted = isDeaf = false; startVAD(localStream);
        const nom = getNombre(), seat = mySeat();
        if (fbReady()) { voicePeers[`seat_${seat}`] = { nombre: nom, asiento: seat, muted: false, speaking: false }; fb().registrarParticipanteVoz(nom, false); addNotice('🔊 Conectado al canal de voz.'); checkRTC(); }
        else { voicePeers = { seat_0: { nombre: nom, asiento: 0, muted: false, speaking: false } }; addNotice('🎙️ Micrófono activo (Local).'); }
        updateVoiceUI(); updateDot();
    }

    function colgarLlamadaVoz(silent = false) {
        inVoice = isMuted = isDeaf = isSpeaking = false; iceQ = [];
        clearInterval(vadInt); vadInt = null;
        try { vadCtx?.close(); } catch (_) {} vadCtx = null;
        try { if (pc) { pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null; pc.close(); } } catch (_) {} pc = null;
        localStream?.getTracks().forEach(t => { try { t.stop(); } catch (_) {} }); localStream = null;
        if (els.audio) els.audio.srcObject = null;
        if (fbReady()) { fb().removerParticipanteVoz(); fb().limpiarSenalesVoz(); } else voicePeers = {};
        if (!silent) addNotice('📴 Desconectado del canal de voz.');
        updateVoiceUI(); updateDot();
    }

    function toggleMuteVoz() {
        if (!inVoice || !localStream) return;
        isMuted = !isMuted; localStream.getAudioTracks().forEach(t => { t.enabled = !isMuted; });
        const k = `seat_${mySeat()}`;
        if (voicePeers[k]) { voicePeers[k].muted = isMuted; if (isMuted) voicePeers[k].speaking = false; }
        if (fbReady()) fb().registrarParticipanteVoz(getNombre(), isMuted);
        updateVoiceUI();
    }

    function toggleDeafenVoz() { if (!inVoice) return; isDeaf = !isDeaf; if (els.audio) els.audio.muted = isDeaf; updateVoiceUI(); }

    function createPC() {
        try { pc?.close(); } catch (_) {}
        pc = new RTCPeerConnection(RTC_CFG); iceQ = [];
        localStream?.getTracks().forEach(t => pc.addTrack(t, localStream));
        pc.onicecandidate = e => { if (e.candidate && fbReady()) fb().enviarCandidatoIceVoz(e.candidate); };
        pc.ontrack = e => { if (els.audio && e.streams?.[0]) { els.audio.srcObject = e.streams[0]; els.audio.muted = isDeaf; els.audio.play().catch(() => {}); } };
        pc.onconnectionstatechange = () => { if (pc?.connectionState === 'connected') updateVoiceUI('Conectado en vivo 🔊'); else if (pc && /disconnected|failed/.test(pc.connectionState)) updateVoiceUI('Reconectando audio...'); };
        return pc;
    }

    async function checkRTC() {
        if (!inVoice || !fbReady() || Object.keys(voicePeers).length < 2 || mySeat() !== 0 || (pc && /connected|connecting/.test(pc.connectionState))) return;
        try { const c = createPC(), o = await c.createOffer(); await c.setLocalDescription(o); fb().enviarOfertaVoz(o); } catch (_) {}
    }
    async function flushIce() { if (pc?.remoteDescription) while (iceQ.length) { try { await pc.addIceCandidate(iceQ.shift()); } catch (_) {} } }

    function startVAD(stream) {
        clearInterval(vadInt); try { vadCtx?.close(); } catch (_) {}
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
            vadCtx = new Ctx(); const an = vadCtx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = 0.5;
            vadCtx.createMediaStreamSource(stream).connect(an);
            const buf = new Uint8Array(an.frequencyBinCount);
            vadInt = setInterval(() => {
                let sp = false;
                if (inVoice && !isMuted) { an.getByteFrequencyData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i]; sp = (s / buf.length) > 18; }
                if (isSpeaking === sp) return;
                isSpeaking = sp; const k = `seat_${mySeat()}`;
                if (voicePeers[k]) voicePeers[k].speaking = sp;
                if (fbReady()) fb().actualizarEstadoHablandoVoz(sp);
                renderChips();
            }, 220);
        } catch (_) {}
    }

    function updateVoiceUI(custom = null) {
        if (!els.vBar) return;
        const n = Object.keys(voicePeers).length;
        setVis(els.vBadge, inVoice || n > 0, 'inline-block');
        els.vBar.classList.toggle('in-call', inVoice);
        setVis(els.vJoin, !inVoice, 'flex'); setVis(els.vCtrls, inVoice, 'flex');
        if (inVoice) {
            if (els.vMute) { els.vMute.textContent = isMuted ? '🔇' : '🎙️'; els.vMute.classList.toggle('is-muted', isMuted); }
            if (els.vDeaf) { els.vDeaf.textContent = isDeaf ? '🔈' : '🔊'; els.vDeaf.classList.toggle('is-deafened', isDeaf); }
            if (els.vLabel) els.vLabel.textContent = custom || (!isOnline ? (isMuted ? 'Micrófono silenciado' : 'Voz activa (Local)') : (n > 1 ? (isMuted ? 'En llamada (Silenciado)' : 'En llamada de voz 🔊') : 'Esperando al rival...'));
        } else {
            const t = els.vJoin?.querySelector('.voice-btn-text'); if (t) t.textContent = n > 0 ? 'Unirse a la llamada' : 'Conectar Voz';
            if (els.vLabel) els.vLabel.textContent = n > 0 ? `🎙️ ${n} jugador(es) en voz` : 'Canal de voz disponible';
        }
        renderChips(); updateDot();
    }

    function renderChips() {
        if (!els.vUsers) return;
        const keys = Object.keys(voicePeers); els.vUsers.innerHTML = ''; setVis(els.vUsers, keys.length > 0, 'flex');
        keys.forEach(k => {
            const p = voicePeers[k]; if (!p) return;
            const ch = document.createElement('div'); ch.className = `voice-user-chip${p.speaking && !p.muted ? ' is-speaking' : ''}${p.muted ? ' is-muted' : ''}`;
            const d = document.createElement('span'); d.className = 'voice-speaking-dot';
            const nm = document.createElement('span'); nm.textContent = `${clean(p.nombre || 'Jugador')} ${p.muted ? '🔇' : ''}`;
            ch.append(d, nm); els.vUsers.appendChild(ch);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    return {
        init, habilitarChat, enviarMensaje, recibirMensajeRemoto, limpiarHistorial, openDrawer, closeDrawer, toggleDrawer,
        iniciarLlamadaVoz, colgarLlamadaVoz, toggleMuteVoz, toggleDeafenVoz, registrarEventoMano, reiniciarHistorialMano,
        switchTab, cambiarTab: switchTab, getHistorialMano: () => [...handHistory], getUnreadCount: () => unread, isOpen: () => isOpen
    };
})();
