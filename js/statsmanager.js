/**
 * js/statsmanager.js — Estadísticas persistentes por modo y logros criollos desbloqueables
 */
(function (root) {
    'use strict';

    const STORAGE_KEY = 'truco_stats_v1';

    const ACHIEVEMENTS = [
        { id: 'primera_victoria', icon: '🏆', title: 'Primer Partido', desc: 'Ganá tu primera partida de Truco Uruguayo', check: (s) => s.wins >= 1 },
        { id: 'flor_ligador', icon: '🌸', title: 'Flor de Ligador', desc: 'Cantá o ganá tu primera Flor', check: (s) => s.flores >= 1 },
        { id: 'rey_alcahuete', icon: '👑', title: 'Rey del Alcahuete', desc: 'Ganá una baza con el Alcahuete (12 de la Muestra)', check: (s) => s.alcahueteTricks >= 1 },
        { id: 'envido_bravo', icon: '🔥', title: 'Envido Bravo', desc: 'Ganá un Envido declarando 33 puntos o más', check: (s) => s.maxEnvido >= 33 },
        { id: 'racha_charrua', icon: '🇺🇾', title: 'Racha Charrúa', desc: 'Lográ 3 victorias consecutivas', check: (s) => s.bestStreak >= 3 },
        { id: 'vale_cuatro', icon: '⚔️', title: 'Guapo en Vale 4', desc: 'Ganá una mano en Vale Cuatro', check: (s) => s.vale4Wins >= 1 },
        { id: 'en_pareja', icon: '🤝', title: 'Compañero Fiel', desc: 'Ganá un partido en modo Parejas 2 vs 2', check: (s) => (s.byMode?.['2v2']?.w || 0) >= 1 },
        { id: 'online_campeon', icon: '🌐', title: 'Leyenda Online', desc: 'Ganá una partida multijugador en red', check: (s) => (s.byMode?.online?.w || 0) >= 1 }
    ];

    function defaultStats() {
        return {
            played: 0,
            wins: 0,
            losses: 0,
            byMode: {
                '1v1': { p: 0, w: 0 },
                '2v2': { p: 0, w: 0 },
                online: { p: 0, w: 0 }
            },
            currentStreak: 0,
            bestStreak: 0,
            flores: 0,
            envidosWon: 0,
            maxEnvido: 0,
            trucosWon: 0,
            vale4Wins: 0,
            alcahueteTricks: 0,
            comebacks: 0,
            achievements: []
        };
    }

    function normalize(raw) {
        const d = defaultStats();
        if (!raw || typeof raw !== 'object') return d;
        const pos = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0) ? Math.floor(v) : 0;
        d.wins = pos(raw.wins);
        d.losses = pos(raw.losses);
        d.played = Math.max(pos(raw.played), d.wins + d.losses);
        d.currentStreak = Math.min(pos(raw.currentStreak), d.wins);
        d.bestStreak = Math.min(Math.max(pos(raw.bestStreak), d.currentStreak), d.wins);
        d.flores = pos(raw.flores);
        d.envidosWon = pos(raw.envidosWon);
        d.maxEnvido = Math.min(47, pos(raw.maxEnvido));
        d.trucosWon = pos(raw.trucosWon);
        d.vale4Wins = pos(raw.vale4Wins);
        d.alcahueteTricks = pos(raw.alcahueteTricks);
        d.comebacks = pos(raw.comebacks);
        for (const m of ['1v1', '2v2', 'online']) {
            const bm = raw.byMode?.[m];
            const mw = pos(bm?.w);
            d.byMode[m] = { p: Math.max(pos(bm?.p), mw), w: mw };
        }
        const validIds = new Set(ACHIEVEMENTS.map(a => a.id));
        const uniq = [];
        const seen = new Set();
        if (Array.isArray(raw.achievements)) {
            for (const id of raw.achievements) {
                if (validIds.has(id) && !seen.has(id)) { seen.add(id); uniq.push(id); }
            }
        }
        d.achievements = uniq;
        return d;
    }

    class StatsManager {
        constructor() {
            this._memory = null;
            this._toastTimer = null;
            this.stats = this._load();
        }

        _load() {
            try {
                if (typeof localStorage !== 'undefined') {
                    const txt = localStorage.getItem(STORAGE_KEY);
                    if (txt) return normalize(JSON.parse(txt));
                }
            } catch (_) {}
            return this._memory ? normalize(this._memory) : defaultStats();
        }

        _save() {
            this._memory = normalize(this.stats);
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
                }
            } catch (_) {}
        }

        _evaluateAchievements() {
            const owned = new Set(this.stats.achievements);
            const unlockedNow = [];
            for (const ach of ACHIEVEMENTS) {
                if (!owned.has(ach.id) && ach.check(this.stats)) {
                    owned.add(ach.id);
                    this.stats.achievements.push(ach.id);
                    unlockedNow.push(ach);
                }
            }
            if (unlockedNow.length) this._showToast(unlockedNow);
            return unlockedNow;
        }

        _showToast(unlocked) {
            if (typeof document === 'undefined' || !unlocked.length) return;
            try { window.audio?.play?.('achievement'); } catch (_) {}
            const el = document.getElementById('achievement-toast');
            if (!el) return;
            const first = unlocked[0];
            const esc = window.escapeHTML || String;
            el.innerHTML = `<span class="ach-toast-icon">${first.icon}</span><div><div class="ach-toast-kicker">¡Logro desbloqueado!</div><div class="ach-toast-title">${esc(first.title)}${unlocked.length > 1 ? ` (+${unlocked.length - 1})` : ''}</div></div>`;
            el.classList.remove('hidden');
            el.style.display = 'flex';
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => {
                el.style.display = 'none';
                el.classList.add('hidden');
            }, 3400);
        }

        recordMatch({ mode = '1v1', won = false, comeback = false } = {}) {
            const key = (mode === '2v2' || mode === 'online') ? mode : '1v1';
            const s = this.stats;
            s.played++;
            s.byMode[key].p++;
            if (won) {
                s.wins++;
                s.byMode[key].w++;
                s.currentStreak++;
                if (s.currentStreak > s.bestStreak) s.bestStreak = s.currentStreak;
                if (comeback) s.comebacks++;
            } else {
                s.losses++;
                s.currentStreak = 0;
            }
            const unlocked = this._evaluateAchievements();
            this._save();
            return unlocked;
        }

        recordEvent(type, value = 1) {
            const s = this.stats;
            if (type === 'flor') {
                s.flores++;
            } else if (type === 'envido_win') {
                s.envidosWon++;
                const pts = Number(value);
                if (Number.isFinite(pts) && pts > s.maxEnvido) s.maxEnvido = Math.min(47, Math.floor(pts));
            } else if (type === 'truco_win') {
                s.trucosWon++;
            } else if (type === 'vale4_win') {
                s.vale4Wins++;
            } else if (type === 'alcahuete_trick') {
                s.alcahueteTricks++;
            }
            const unlocked = this._evaluateAchievements();
            this._save();
            return unlocked;
        }

        getWinRate() {
            if (!this.stats.played) return 0;
            return Math.min(100, Math.max(0, Math.round((this.stats.wins / this.stats.played) * 100)));
        }

        getStats() {
            return normalize(this.stats);
        }

        getAchievementsCatalog() {
            const owned = new Set(this.stats.achievements);
            return ACHIEVEMENTS.map(a => ({ ...a, unlocked: owned.has(a.id) }));
        }

        reset() {
            this.stats = defaultStats();
            this._save();
            return this.getStats();
        }
    }

    const instance = new StatsManager();
    if (typeof root !== 'undefined') {
        root.StatsManagerClass = StatsManager;
        root.StatsManager = instance;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { StatsManager, ACHIEVEMENTS };
    }
})(typeof window !== 'undefined' ? window : globalThis);
