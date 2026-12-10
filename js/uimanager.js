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
    _userMoved: false,
    _isCriticalOpen: false,
    _dragBound: false,
    _resizeBound: false,

    init() {
        this.modal = document.getElementById('modal-custom');
        this.overlay = document.getElementById('overlay-custom');
        this.title = document.getElementById('modal-title');
        this.message = document.getElementById('modal-message');
        this.buttonsContainer = document.getElementById('modal-buttons');
        this.dragHandle = document.getElementById('modal-drag-handle');
        this._bindDrag();
    },

    computeSafePosition({ vw = 1280, vh = 800, modalW = 300, modalH = 140, handTop = null, safeTop = 52, margin = 8, gap = 12 } = {}) {
        const w = Math.max(200, Number(vw) || 1280);
        const h = Math.max(320, Number(vh) || 800);
        const mw = Math.min(w - margin * 2, Math.max(120, Number(modalW) || 300));
        const mh = Math.max(60, Number(modalH) || 140);
        const left = Math.max(margin, Math.min(Math.max(margin, w - mw - margin), Math.round((w - mw) / 2)));
        const hasHand = Number.isFinite(handTop) && handTop > safeTop + 60;
        const maxBottom = hasHand ? (handTop - gap) : (h - margin);
        const maxHeight = Math.max(120, maxBottom - safeTop);
        const effH = Math.min(mh, maxHeight);
        const availH = Math.max(0, maxBottom - safeTop);
        const desiredTop = safeTop + Math.round(Math.max(0, availH - effH) * 0.42);
        const maxTop = Math.max(margin, maxBottom - effH);
        const top = Math.max(margin, Math.min(maxTop, desiredTop));
        return { left, top, maxHeight };
    },

    clampDragPosition({ left = 0, top = 0, vw = 1280, vh = 800, modalW = 300, modalH = 140, margin = 8 } = {}) {
        const w = Math.max(200, Number(vw) || 1280);
        const h = Math.max(320, Number(vh) || 800);
        const mw = Math.max(80, Number(modalW) || 300);
        const mh = Math.max(60, Number(modalH) || 140);
        const maxLeft = Math.max(margin, w - mw - margin);
        const maxTop = Math.max(margin, h - mh - margin);
        return {
            left: Math.max(margin, Math.min(maxLeft, Math.round(left))),
            top: Math.max(margin, Math.min(maxTop, Math.round(top)))
        };
    },

    _getHandTop() {
        const handEl = typeof document.getElementById === 'function' ? document.getElementById('player-hand') : null;
        if (!handEl || typeof handEl.getBoundingClientRect !== 'function') return null;
        const hr = handEl.getBoundingClientRect();
        if (!hr || hr.height <= 20) return null;
        let minTop = hr.top;
        const cards = handEl.children;
        if (cards && cards.length) {
            for (let i = 0; i < cards.length; i++) {
                const cr = typeof cards[i].getBoundingClientRect === 'function' ? cards[i].getBoundingClientRect() : null;
                if (cr && cr.height > 20 && cr.top < minTop) minTop = cr.top;
            }
        }
        return minTop;
    },

    reposition(keepUserPos = false) {
        if (!this.modal || this.modal.style.display !== 'block' || this._isCriticalOpen) return;
        if (typeof this.modal.getBoundingClientRect !== 'function') return;
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
        const rect = this.modal.getBoundingClientRect();
        const modalW = this.modal.offsetWidth || rect.width || 300;
        const modalH = this.modal.offsetHeight || rect.height || 140;
        if (keepUserPos && this._userMoved) {
            const c = this.clampDragPosition({
                left: parseFloat(this.modal.style.left) || rect.left,
                top: parseFloat(this.modal.style.top) || rect.top,
                vw, vh, modalW, modalH
            });
            this.modal.style.left = `${c.left}px`;
            this.modal.style.top = `${c.top}px`;
            return;
        }
        const handTop = this._getHandTop();
        const pos = this.computeSafePosition({
            vw, vh, modalW, modalH, handTop,
            safeTop: vw <= 768 ? 50 : 60,
            margin: 8, gap: 12
        });
        this.modal.style.left = `${pos.left}px`;
        this.modal.style.top = `${pos.top}px`;
        this.modal.style.maxHeight = `${pos.maxHeight}px`;
        const effH = this.modal.offsetHeight || this.modal.getBoundingClientRect().height || modalH;
        const limitBottom = (Number.isFinite(handTop) && handTop > 110) ? (handTop - 12) : (vh - 8);
        if (pos.top + effH > limitBottom) {
            this.modal.style.top = `${Math.max(8, Math.round(limitBottom - effH))}px`;
        }
    },

    _bindDrag() {
        if (!this._dragBound && typeof this.modal?.addEventListener === 'function') {
            this._dragBound = true;
            let pid = null, sx = 0, sy = 0, startL = 0, startT = 0, dragging = false, fromHandle = false;
            this.modal.addEventListener('pointerdown', (e) => {
                if ((e.pointerType === 'mouse' && e.button !== 0) || this.modal.style.display !== 'block') return;
                if (e.target?.closest?.('button, a, input, select, textarea, label')) return;
                if (typeof this.modal.getBoundingClientRect !== 'function') return;
                const r = this.modal.getBoundingClientRect();
                pid = e.pointerId;
                sx = e.clientX;
                sy = e.clientY;
                startL = r.left;
                startT = r.top;
                fromHandle = Boolean(this.dragHandle && this.dragHandle.contains?.(e.target));
                dragging = fromHandle;
                if (dragging) {
                    this._userMoved = true;
                    this.modal.classList?.add?.('modal-floating', 'is-dragging-modal');
                    this.modal.style.left = `${Math.round(startL)}px`;
                    this.modal.style.top = `${Math.round(startT)}px`;
                }
                try { this.modal.setPointerCapture?.(e.pointerId); } catch (_) {}
            });
            this.modal.addEventListener('pointermove', (e) => {
                if (pid === null || e.pointerId !== pid) return;
                const dx = e.clientX - sx, dy = e.clientY - sy;
                if (!dragging && Math.hypot(dx, dy) >= 4) {
                    dragging = true;
                    this._userMoved = true;
                    this.modal.classList?.add?.('modal-floating', 'is-dragging-modal');
                }
                if (!dragging) return;
                const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
                const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
                const mw = this.modal.offsetWidth || this.modal.getBoundingClientRect().width || 300;
                const mh = this.modal.offsetHeight || this.modal.getBoundingClientRect().height || 140;
                const c = this.clampDragPosition({ left: startL + dx, top: startT + dy, vw, vh, modalW: mw, modalH: mh });
                this.modal.style.left = `${c.left}px`;
                this.modal.style.top = `${c.top}px`;
            });
            const endDrag = (e) => {
                if (pid === null || e.pointerId !== pid) return;
                try { this.modal.releasePointerCapture?.(e.pointerId); } catch (_) {}
                pid = null;
                dragging = false;
                this.modal.classList?.remove?.('is-dragging-modal');
            };
            this.modal.addEventListener('pointerup', endDrag);
            this.modal.addEventListener('pointercancel', endDrag);
        }
        if (!this._resizeBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            this._resizeBound = true;
            window.addEventListener('resize', () => this.reposition(this._userMoved));
        }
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
            const badge = (game.config?.conFlor !== false && c.tieneFlor) ? '<span class="modal-flor-badge">🌸 FLOR</span>' : '';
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
        this._userMoved = false;
        this._isCriticalOpen = isCritical;

        // Solo oscurecer el tablero en modales críticos del sistema o fuera de partida
        if (isCritical) {
            this.modal.classList.remove('modal-floating', 'is-dragging-modal');
            Object.assign(this.overlay.style, { background: 'rgba(0,0,0,.78)', backdropFilter: 'blur(8px)' });
        } else {
            this.modal.classList.add('modal-floating');
            Object.assign(this.overlay.style, { background: 'transparent', backdropFilter: 'none' });
        }

        if (compactPrompt) {
            this.title.style.display = 'none';
            const lines = safeMsg.replace(/<br\s*\/?>/gi, '\n').split('\n').filter(l => l.trim() !== '');
            const headline = lines[0] || '';
            const details = lines.slice(1).join('<br>');
            const extra = (details || ctxHTML)
                ? `<div style="text-align:center;margin-bottom:4px"><button id="btn-info-extra" class="btn-info-extra" onclick="var e=document.getElementById('info-text-extra');e.style.display=e.style.display==='none'?'block':'none';window.UI&&window.UI.reposition&&window.UI.reposition(window.UI._userMoved);">ℹ️ Ver Info</button></div><div id="info-text-extra" class="info-text-extra" style="display:none">${ctxHTML}${details}</div>`
                : '';
            this.message.innerHTML = `<div class="modal-headline">${headline}</div>${extra}`;
            Object.assign(this.message.style, { marginBottom: '5px', fontSize: '1.05rem' });
            Object.assign(this.modal.style, {
                border: 'none',
                background: 'rgba(15,15,15,.68)',
                backdropFilter: 'blur(6px)',
                boxShadow: '0 5px 15px rgba(0,0,0,.6),0 0 0 1px rgba(255,215,0,.35)',
                padding: '8px 14px 10px'
            });
            Object.assign(this.buttonsContainer.style, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' });
        } else {
            this.message.innerHTML = ctxHTML + safeMsg.replace(/\n/g, '<br>');
            this.title.style.display = 'block';
            Object.assign(this.message.style, { marginBottom: '20px', fontSize: '1.1rem' });
            Object.assign(this.modal.style, {
                border: '1px solid var(--gold)',
                background: isCritical ? 'rgba(11,25,18,.94)' : 'rgba(14,28,20,.9)',
                backdropFilter: 'blur(10px)',
                boxShadow: '0 8px 32px rgba(0,0,0,.45)',
                padding: isCritical ? '25px' : '12px 18px 16px'
            });
            if (isCritical) {
                Object.assign(this.modal.style, { left: '50%', top: '50%', maxHeight: '85vh' });
            }
            Object.assign(this.buttonsContainer.style, { flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'stretch' });
        }
        this.overlay.style.display = 'block';
        document.body.classList.add('modal-active');
        if (!isCritical) this.reposition(false);
    },

    _hide(fromResolver = false) {
        if (!fromResolver) this._cleanupPending();
        if (!this.modal) return;
        this.modal.style.display = 'none';
        this.overlay.style.display = 'none';
        this.modal.classList.remove('modal-animate-pop', 'modal-floating', 'is-dragging-modal');
        this._userMoved = false;
        this._isCriticalOpen = false;
        Object.assign(this.modal.style, { left: '50%', top: '50%', maxHeight: '85vh' });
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
            if (!this._isCriticalOpen) this.reposition(false);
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
