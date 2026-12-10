// js/uimanager.js — Sanitización XSS idempotente, modales sin bloqueo y control visual de sincronización

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };

/**
 * Escapa caracteres HTML especiales para inserción segura como texto plano.
 */
window.escapeHTML = (str) => (str === null || str === undefined)
    ? ''
    : String(str).replace(/[&<>"']/g, ch => ESC_MAP[ch]);

/**
 * Decodifica entidades HTML numéricas dentro de URLs para evitar evasión de esquema (ej. &#106;avascript:).
 */
function decodeNumericEntities(str) {
    return str
        .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10FFFF)) : '';
        })
        .replace(/&#(\d+);?/g, (_, dec) => {
            const code = parseInt(dec, 10);
            return Number.isFinite(code) && code > 0 ? String.fromCodePoint(Math.min(code, 0x10FFFF)) : '';
        });
}

/**
 * Sanitiza HTML permitiendo formato básico seguro y eliminando XSS en punto fijo idempotente.
 */
window.sanitizeHTML = function (html) {
    if (html === null || html === undefined) return '';
    const DANGEROUS_TAGS = 'script|iframe|object|embed|svg|style|math|meta|link|base|template|marquee|video|audio|source|form|input|textarea|select|button|details';
    const reFullTag = new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, 'gi');
    const reSelfTag = new RegExp(`<\\/?(${DANGEROUS_TAGS})\\b[^>]*\\/?>`, 'gi');
    const reOpenTag = new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*`, 'gi');

    let out = String(html);
    let prev;
    do {
        prev = out;
        out = out
            .replace(reFullTag, '')
            .replace(reSelfTag, '')
            .replace(reOpenTag, '')
            // Elimina manejadores on* incluso sin espacio tras comillas (ej. src="x"onerror=...)
            .replace(/([\s\/"'])on[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]*)/gi, '$1')
            // Neutraliza atributos de URI peligrosos (incluyendo entidades numéricas o espacios de control)
            .replace(/(href|src|action|formaction|xlink:href)\s*=\s*(['"]?)([\s\S]*?)\2(?=[\s>\/]|$)/gi, (full, attr, q, val) => {
                const decoded = decodeNumericEntities(val).replace(/[\u0000-\u0020]+/g, '');
                if (/^(?:javascript|vbscript|data\s*:\s*text\/html):?/i.test(decoded) && /^(?:javascript|vbscript):|data\s*:\s*text\/html/i.test(decoded)) {
                    return `${attr}="#"`;
                }
                return full;
            })
            .replace(/(href|src|action|formaction)\s*=\s*['"]?\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^'"\s>]*['"]?/gi, '$1="#"')
            .replace(/(?:javascript|vbscript)\s*:/gi, '');

        // Segunda pasada para entidades numéricas sueltas que formen javascript: / vbscript:
        if (/&#/.test(out)) {
            const unent = decodeNumericEntities(out).replace(/[\u0000-\u001F]+/g, '');
            if (/(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i.test(unent)) {
                out = out.replace(/&#x?[0-9a-f]+;?/gi, '');
            }
        }
    } while (out !== prev);
    return out;
};

const PALO_COLORS = { Oro: '#d35400', Copa: '#c0392b', Espada: '#2c3e50', Basto: '#27ae60' };
const CRITICAL_MODAL_TITLE_RE = /Cagazo|Revancha|Fin de|Error|Abandono|Incompatible|No encontrada|No disponible/;

window.UI = {
    _modalToken: 0,
    _currentKind: null,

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
        const safePalo = window.escapeHTML(m.palo);
        let envidoInfo = '';
        if (typeof game.calcularPuntosEnvidoFlor === 'function') {
            const mano = (game.manoInicialJugador && game.manoInicialJugador.length > 0) ? game.manoInicialJugador : game.manoJugador;
            const c = game.calcularPuntosEnvidoFlor(mano);
            const badge = c.tieneFlor ? '<span class="modal-flor-badge">🌸 FLOR</span>' : '';
            envidoInfo = `<div class="modal-ctx-row"><span class="modal-ctx-lbl">Tu Envido:</span><span class="modal-ctx-pts">${Number(c.puntos) || 0} pts</span><span class="modal-ctx-tipo">(${window.escapeHTML(c.tipo)})</span>${badge}</div>`;
        }
        return `<div id="modal-game-context" class="modal-ctx-box"><div class="modal-ctx-card" style="background-image:url('${url}')"></div><div class="modal-ctx-info"><div class="modal-ctx-row"><span class="modal-ctx-lbl">Palo:</span><span style="color:${color};font-weight:bold;font-size:.9rem">${safePalo}</span></div>${envidoInfo}</div></div>`;
    },

    _show(title, msg, opts = {}) {
        if (!this.modal) this.init();
        this.title.innerText = title;
        const safeMsg = window.sanitizeHTML(msg);
        const ctxHTML = this._buildContextWidget();
        this.buttonsContainer.innerHTML = '';
        this.modal.style.display = 'block';
        this.modal.classList.remove('modal-animate-pop');
        void this.modal.offsetWidth;
        this.modal.classList.add('modal-animate-pop');

        const inMatch = typeof game !== 'undefined' && game.partidoIniciado && !game.partidoFinalizado;
        const isCritical = CRITICAL_MODAL_TITLE_RE.test(title) || !inMatch;
        const compactPrompt = opts.compact !== undefined ? opts.compact : (!CRITICAL_MODAL_TITLE_RE.test(title) && title !== 'Atención');

        // Solo oscurecer el tablero en modales críticos del sistema o fuera de partida
        if (isCritical) {
            Object.assign(this.overlay.style, { background: 'rgba(0,0,0,.78)', backdropFilter: 'blur(8px)' });
        } else {
            Object.assign(this.overlay.style, { background: 'transparent', backdropFilter: 'none' });
        }

        if (compactPrompt) {
            this.title.style.display = 'none';
            const lines = safeMsg.replace(/<br\s*\/?>/gi, '\n').split('\n').filter(l => l.trim() !== '');
            const headline = lines[0] || '';
            const details = lines.slice(1).join('<br>');
            const extra = (details || ctxHTML)
                ? `<div style="text-align:center;margin-bottom:4px"><button id="btn-info-extra" class="btn-info-extra" onclick="var e=document.getElementById('info-text-extra');e.style.display=e.style.display==='none'?'block':'none'">ℹ️ Ver Info</button></div><div id="info-text-extra" class="info-text-extra" style="display:none">${ctxHTML}${details}</div>`
                : '';
            this.message.innerHTML = `<div class="modal-headline">${headline}</div>${extra}`;
            Object.assign(this.message.style, { marginBottom: '5px', fontSize: '1.05rem' });
            Object.assign(this.modal.style, {
                border: 'none',
                background: 'rgba(15,15,15,.55)',
                backdropFilter: 'blur(6px)',
                boxShadow: '0 5px 15px rgba(0,0,0,.6),0 0 0 1px rgba(255,215,0,.3)',
                top: '65%',
                padding: '10px 14px'
            });
            Object.assign(this.buttonsContainer.style, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' });
        } else {
            this.message.innerHTML = ctxHTML + safeMsg.replace(/\n/g, '<br>');
            this.title.style.display = 'block';
            Object.assign(this.message.style, { marginBottom: '20px', fontSize: '1.1rem' });
            Object.assign(this.modal.style, {
                border: '1px solid var(--gold)',
                background: isCritical ? 'rgba(11,25,18,.94)' : 'rgba(14,28,20,.88)',
                backdropFilter: 'blur(10px)',
                boxShadow: '0 8px 32px rgba(0,0,0,.45)',
                top: isCritical ? '50%' : '62%',
                padding: isCritical ? '25px' : '16px 20px'
            });
            Object.assign(this.buttonsContainer.style, { flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'stretch' });
        }
        this.overlay.style.display = 'block';
        document.body.classList.add('modal-active');
    },

    _hide(fromResolver = false) {
        if (!fromResolver) this._cleanupPending();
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
        if (this._pendingTimeout) {
            clearTimeout(this._pendingTimeout);
            this._pendingTimeout = null;
        }
        if (typeof this._currentResolver === 'function') {
            const res = this._currentResolver;
            const val = arguments.length > 0 ? explicitVal : this._currentDefault;
            this._currentResolver = null;
            this._currentDefault = undefined;
            this._currentKind = null;
            try { res(val); } catch (_) {}
        }
    },

    _openModal(title, msg, defaultVal, timeoutMs, buildBtns, meta = {}) {
        this._cleanupPending();
        const token = ++this._modalToken;
        return new Promise((resolve) => {
            this._currentResolver = resolve;
            this._currentDefault = defaultVal;
            this._currentKind = meta.kind || null;
            this._show(title, msg, meta);
            this._pendingTimeout = setTimeout(() => {
                if (this._modalToken === token && this.modal && this.modal.style.display === 'block') {
                    this._cleanupPending(defaultVal);
                    this._hide(true);
                }
            }, timeoutMs);
            buildBtns((val) => {
                this._cleanupPending(val);
                this._hide(true);
            });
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

    alert(msg, title = 'Atención', opts = {}) {
        return this._openModal(title, msg, undefined, opts.timeoutMs || 10000, (done) => {
            this._mkBtn('Entendido', 'btn-primary', null, null, () => done(undefined));
        }, opts);
    },

    /**
     * Alerta auto-descartable ligada al token de su propio modal (nunca cierra un modal posterior).
     */
    autoAlert(msg, ms = 2800, title = 'Atención') {
        const p = this.alert(msg, title, { timeoutMs: Math.max(ms, 500) });
        const tok = this._modalToken;
        setTimeout(() => {
            if (this._modalToken === tok && this.modal?.style.display === 'block') {
                this._hide();
            }
        }, ms);
        return p;
    },

    confirm(msg, title = 'Decisión', textYes = '¡Quiero!', textNo = 'No quiero', opts = {}) {
        if (typeof title === 'function') title = 'Decisión';
        return this._openModal(title, msg, false, 25000, (done) => {
            this._mkBtn(textYes || '¡Quiero!', 'btn-action btn-truco', null, null, () => done(true));
            this._mkBtn(textNo || 'No quiero', 'btn-action', 'linear-gradient(135deg,#7f8c8d,#34495e)', '0 4px 0 #1a252f', () => done(false));
        }, opts);
    },

    options(msg, optionsList = [], title = 'Opciones', opts = {}) {
        const safeOpt = optionsList.find(o => o.neutral || o.danger) || optionsList[optionsList.length - 1];
        const safeVal = safeOpt ? safeOpt.value : null;
        return this._openModal(title, msg, safeVal, 25000, (done) => {
            optionsList.forEach(opt => {
                const bg = opt.neutral
                    ? 'linear-gradient(135deg,#7f8c8d,#34495e)'
                    : opt.danger
                        ? 'linear-gradient(135deg,#e74c3c,#c0392b)'
                        : opt.success
                            ? 'linear-gradient(135deg,#27ae60,#2ecc71)'
                            : null;
                const sh = opt.neutral
                    ? '0 4px 0 #1a252f'
                    : opt.danger
                        ? '0 4px 0 #922b21'
                        : opt.success
                            ? '0 4px 0 #1e8449'
                            : null;
                this._mkBtn(opt.label, opt.primary ? 'btn-action btn-truco' : 'btn-action', bg, sh, () => done(opt.value));
            });
        }, opts);
    }
};

/**
 * Control visual único de sincronización multijugador: nunca oscurece la mesa ni deja estado colgado.
 */
window.toggleSyncOverlay = function (show) {
    const overlay = document.getElementById('overlay-sync');
    if (overlay) {
        overlay.style.display = show ? 'flex' : 'none';
        overlay.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
};

window.updateSyncUIState = function () {
    const locked = Boolean(window.isAwaitingStateSync && window.modoJuego === 'multiplayer');
    const table = document.getElementById('game-table') || document.querySelector('.table');
    if (table) table.classList.toggle('sync-locked', locked);
    window._syncLockedDOM = locked;
};
