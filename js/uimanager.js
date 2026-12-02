// js/uimanager.js — Sanitización XSS idempotente y sistema de modales a prueba de bloqueos
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
window.escapeHTML = (str) => (str === null || str === undefined) ? '' : String(str).replace(/[&<>"']/g, ch => ESC_MAP[ch]);

window.sanitizeHTML = function (html) {
    if (html === null || html === undefined) return '';
    let out = String(html), prev;
    do {
        prev = out;
        out = out
            .replace(/<(script|iframe|object|embed|svg|style|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
            .replace(/<\/?(script|iframe|object|embed|svg|style|math)\b[^>]*\/?>/gi, '')
            .replace(/<(script|iframe|object|embed|svg|style|math)\b[^>]*/gi, '')
            .replace(/([\s\/])on[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '$1')
            .replace(/(href|src|action|formaction)\s*=\s*['"]?\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^'"\s>]*['"]?/gi, '$1="#"')
            .replace(/(?:javascript|vbscript)\s*:/gi, '');
    } while (out !== prev);
    return out;
};

const PALO_COLORS = { Oro: '#d35400', Copa: '#c0392b', Espada: '#2c3e50', Basto: '#27ae60' };

window.UI = {
    init() {
        this.modal = document.getElementById('modal-custom');
        this.overlay = document.getElementById('overlay-custom');
        this.title = document.getElementById('modal-title');
        this.message = document.getElementById('modal-message');
        this.buttonsContainer = document.getElementById('modal-buttons');
    },

    _buildContextWidget() {
        if (typeof game === 'undefined' || !game.muestra || !game.partidoIniciado) return '';
        const m = game.muestra;
        const url = typeof Carta !== 'undefined' ? Carta.getImageUrl(m) : 'assets/cards_tatu/carta_reverso.png';
        const color = PALO_COLORS[m.palo] || '#333';
        let envidoInfo = '';
        if (typeof game.calcularPuntosEnvidoFlor === 'function') {
            const mano = (game.manoInicialJugador && game.manoInicialJugador.length > 0) ? game.manoInicialJugador : game.manoJugador;
            const c = game.calcularPuntosEnvidoFlor(mano);
            const badge = c.tieneFlor ? '<span class="modal-flor-badge">🌸 FLOR</span>' : '';
            envidoInfo = `<div class="modal-ctx-row"><span class="modal-ctx-lbl">Tu Envido:</span><span class="modal-ctx-pts">${c.puntos} pts</span><span class="modal-ctx-tipo">(${c.tipo})</span>${badge}</div>`;
        }
        return `<div id="modal-game-context" class="modal-ctx-box"><div class="modal-ctx-card" style="background-image:url('${url}')"></div><div class="modal-ctx-info"><div class="modal-ctx-row"><span class="modal-ctx-lbl">Palo:</span><span style="color:${color};font-weight:bold;font-size:.9rem">${m.palo}</span></div>${envidoInfo}</div></div>`;
    },

    _show(title, msg) {
        if (!this.modal) this.init();
        this.title.innerText = title;
        const safeMsg = window.sanitizeHTML(msg);
        const ctxHTML = this._buildContextWidget();
        this.buttonsContainer.innerHTML = '';
        this.modal.style.display = 'block';
        this.modal.classList.remove('modal-animate-pop');
        void this.modal.offsetWidth;
        this.modal.classList.add('modal-animate-pop');

        const isDecision = !/Cagazo|Revancha|Atención|Fin de/.test(title);
        if (isDecision) {
            this.overlay.style.background = 'transparent';
            this.overlay.style.backdropFilter = 'none';
            this.title.style.display = 'none';
            const lines = safeMsg.replace(/<br\s*\/?>/gi, '\n').split('\n').filter(l => l.trim() !== '');
            const headline = lines[0] || '', details = lines.slice(1).join('<br>');
            const extra = (details || ctxHTML)
                ? `<div style="text-align:center;margin-bottom:4px"><button id="btn-info-extra" class="btn-info-extra" onclick="var e=document.getElementById('info-text-extra');e.style.display=e.style.display==='none'?'block':'none'">ℹ️ Ver Info</button></div><div id="info-text-extra" class="info-text-extra" style="display:none">${ctxHTML}${details}</div>`
                : '';
            this.message.innerHTML = `<div class="modal-headline">${headline}</div>${extra}`;
            Object.assign(this.message.style, { marginBottom: '5px' });
            Object.assign(this.modal.style, { border: 'none', background: 'rgba(15,15,15,.5)', backdropFilter: 'blur(6px)', boxShadow: '0 5px 15px rgba(0,0,0,.6),0 0 0 1px rgba(255,215,0,.3)', top: '65%', padding: '10px 14px' });
            Object.assign(this.buttonsContainer.style, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' });
        } else {
            this.message.innerHTML = ctxHTML + safeMsg.replace(/\n/g, '<br>');
            Object.assign(this.overlay.style, { background: 'rgba(0,0,0,.8)', backdropFilter: 'blur(8px)' });
            this.title.style.display = 'block';
            Object.assign(this.message.style, { marginBottom: '20px', fontSize: '1.1rem' });
            Object.assign(this.modal.style, { border: '1px solid var(--gold)', boxShadow: '0 8px 32px rgba(0,0,0,.4)', top: '50%', padding: '25px' });
            this.buttonsContainer.style.flexDirection = 'column';
        }
        this.overlay.style.display = 'block';
        document.body.classList.add('modal-active');
    },

    _hide() {
        if (!this.modal) return;
        this.modal.style.display = 'none';
        this.overlay.style.display = 'none';
        this.modal.classList.remove('modal-animate-pop');
        Object.assign(this.overlay.style, { background: 'rgba(0,0,0,.8)', backdropFilter: 'blur(8px)' });
        this.title.style.display = 'block';
        this.buttonsContainer.style.flexDirection = 'column';
        document.body.classList.remove('modal-active');
    },

    _cleanupPending(explicitVal) {
        if (this._pendingTimeout) { clearTimeout(this._pendingTimeout); this._pendingTimeout = null; }
        if (typeof this._currentResolver === 'function') {
            const res = this._currentResolver;
            const val = arguments.length > 0 ? explicitVal : this._currentDefault;
            this._currentResolver = null;
            this._currentDefault = undefined;
            try { res(val); } catch (_) {}
        }
    },

    _openModal(title, msg, defaultVal, timeoutMs, buildBtns) {
        this._cleanupPending();
        return new Promise((resolve) => {
            this._currentResolver = resolve;
            this._currentDefault = defaultVal;
            this._show(title, msg);
            this._pendingTimeout = setTimeout(() => {
                if (this.modal && this.modal.style.display === 'block' && this.title.innerText === title) {
                    this._hide();
                    this._cleanupPending(defaultVal);
                }
            }, timeoutMs);
            buildBtns((val) => { this._hide(); this._cleanupPending(val); });
        });
    },

    _mkBtn(label, cls, bg, shadow, onClick) {
        const b = document.createElement('button');
        b.className = cls;
        if (bg) b.style.background = bg;
        if (shadow) b.style.boxShadow = shadow;
        b.innerText = label;
        b.onclick = onClick;
        this.buttonsContainer.appendChild(b);
    },

    alert(msg, title = 'Atención') {
        return this._openModal(title, msg, undefined, 10000, (done) => {
            this._mkBtn('Entendido', 'btn-primary', null, null, () => done(undefined));
        });
    },

    confirm(msg, title = 'Decisión', textYes = '¡Quiero!', textNo = 'No quiero') {
        if (typeof title === 'function') title = 'Decisión';
        return this._openModal(title, msg, false, 25000, (done) => {
            this._mkBtn(textYes || '¡Quiero!', 'btn-action btn-truco', null, null, () => done(true));
            this._mkBtn(textNo || 'No quiero', 'btn-action', 'linear-gradient(135deg,#7f8c8d,#34495e)', '0 4px 0 #1a252f', () => done(false));
        });
    },

    options(msg, optionsList = [], title = 'Opciones') {
        const safeOpt = optionsList.find(o => o.neutral || o.danger) || optionsList[optionsList.length - 1];
        const safeVal = safeOpt ? safeOpt.value : null;
        return this._openModal(title, msg, safeVal, 25000, (done) => {
            optionsList.forEach(opt => {
                const bg = opt.neutral ? 'linear-gradient(135deg,#7f8c8d,#34495e)' : opt.danger ? 'linear-gradient(135deg,#e74c3c,#c0392b)' : opt.success ? 'linear-gradient(135deg,#27ae60,#2ecc71)' : null;
                const sh = opt.neutral ? '0 4px 0 #1a252f' : opt.danger ? '0 4px 0 #922b21' : opt.success ? '0 4px 0 #1e8449' : null;
                this._mkBtn(opt.label, opt.primary ? 'btn-action btn-truco' : 'btn-action', bg, sh, () => done(opt.value));
            });
        });
    }
};

window.toggleSyncOverlay = function (show) {
    const overlay = document.getElementById('overlay-sync');
    if (overlay) overlay.style.display = show ? 'flex' : 'none';
};
