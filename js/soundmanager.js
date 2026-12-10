/**
 * SoundManager optimizado para Truco Uruguayo.
 * Efectos 100% offline vía Web Audio API, voces rioplatenses locales y música ambiente opcional.
 */
const SOUND_URLS = {
    truco: 'assets/audio_voices/truco.mp3',
    retruco: 'assets/audio_voices/retruco.mp3',
    vale_4: 'assets/audio_voices/vale_4.mp3',
    envido: 'assets/audio_voices/envido.mp3',
    real_envido: 'assets/audio_voices/real_envido.mp3',
    falta_envido: 'assets/audio_voices/falta_envido.mp3',
    flor: 'assets/audio_voices/flor.mp3',
    contra_flor: 'assets/audio_voices/contra_flor.mp3',
    contra_flor_al_resto: 'assets/audio_voices/contra_flor_al_resto.mp3',
    con_flor_me_achico: 'assets/audio_voices/con_flor_me_achico.mp3',
    quiero: 'assets/audio_voices/quiero.mp3',
    no_quiero: 'assets/audio_voices/no_quiero.mp3',
    son_buenas: 'assets/audio_voices/son_buenas.mp3',
    mazo: 'assets/audio_voices/me_voy_al_mazo.mp3'
};

const SYNTH_SFX = new Set(['card-play', 'card-deal', 'win-baza', 'loss', 'chat-message', 'achievement']);

const SYNTH_TONES = {
    'win-baza': { freqs: [523.25, 659.25, 783.99], step: 0.065, gain: 0.16, dur: 0.2 },
    loss: { freqs: [349.23, 261.63], step: 0.1, gain: 0.16, dur: 0.22 },
    'chat-message': { freqs: [880, 1318.5], step: 0.055, gain: 0.09, dur: 0.12 },
    achievement: { freqs: [523.25, 659.25, 783.99, 1046.5], step: 0.075, gain: 0.14, dur: 0.24 }
};

class SoundManager {
    constructor() {
        this.soundUrls = SOUND_URLS;
        this.sounds = {};
        this.muted = false;
        this.volume = 0.75;
        this.musicEnabled = false;
        this.musicAudio = null;
        this._ducked = false;
        this.audioCtx = null;
        try {
            if (typeof localStorage !== 'undefined') {
                if (localStorage.getItem('truco_sound_muted') === 'true') this.muted = true;
                const v = parseFloat(localStorage.getItem('truco_sound_volume'));
                if (Number.isFinite(v)) this.volume = Math.min(1, Math.max(0, v));
                this.musicEnabled = localStorage.getItem('truco_music_enabled') === 'true';
            }
        } catch (_) {}
    }

    _getAudioContext() {
        if (!this.audioCtx && typeof window !== 'undefined') {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) try { this.audioCtx = new Ctx(); } catch (_) {}
        }
        if (this.audioCtx && this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
        return this.audioCtx;
    }

    unlock() {
        this._getAudioContext();
        if (this.musicEnabled && !this.muted) this._syncMusic();
    }

    setMuted(mute) {
        this.muted = !!mute;
        try { if (typeof localStorage !== 'undefined') localStorage.setItem('truco_sound_muted', this.muted ? 'true' : 'false'); } catch (_) {}
        this._syncMusic();
    }

    setVolume(v) {
        const num = Number(v);
        if (!Number.isFinite(num)) return this.volume;
        this.volume = Math.min(1, Math.max(0, num));
        try { if (typeof localStorage !== 'undefined') localStorage.setItem('truco_sound_volume', String(this.volume)); } catch (_) {}
        for (const k in this.sounds) {
            try { this.sounds[k].volume = this.volume; } catch (_) {}
        }
        this._syncMusic();
        return this.volume;
    }

    setMusicEnabled(on) {
        this.musicEnabled = !!on;
        try { if (typeof localStorage !== 'undefined') localStorage.setItem('truco_music_enabled', this.musicEnabled ? 'true' : 'false'); } catch (_) {}
        this._syncMusic();
    }

    setVoiceDucking(active) {
        this._ducked = !!active;
        this._syncMusic();
    }

    _syncMusic() {
        try {
            if (typeof Audio === 'undefined') return;
            if (this.musicEnabled && !this.muted) {
                if (!this.musicAudio) {
                    this.musicAudio = new Audio('assets/cards_tatu/The_Velvet_Shuffle.mp3');
                    this.musicAudio.loop = true;
                }
                this.musicAudio.volume = Math.min(1, Math.max(0, (this._ducked ? 0.04 : 0.22) * this.volume));
                const p = this.musicAudio.play();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } else if (this.musicAudio) {
                this.musicAudio.pause();
            }
        } catch (_) {}
    }

    _playSynthFallback(name) {
        const ctx = this._getAudioContext();
        if (!ctx) return;
        const vol = this.volume;
        if (vol <= 0) return;
        try {
            const now = ctx.currentTime;
            if (name === 'card-play') {
                const n = Math.floor(ctx.sampleRate * 0.045);
                const buf = ctx.createBuffer(1, n, ctx.sampleRate);
                const d = buf.getChannelData(0);
                for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
                const src = ctx.createBufferSource();
                const flt = ctx.createBiquadFilter();
                const gn = ctx.createGain();
                src.buffer = buf; flt.type = 'lowpass'; flt.frequency.setValueAtTime(1400, now);
                gn.gain.setValueAtTime(0.32 * vol, now);
                gn.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
                src.connect(flt); flt.connect(gn); gn.connect(ctx.destination); src.start(now);

                const osc = ctx.createOscillator(), g = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(150, now);
                osc.frequency.exponentialRampToValueAtTime(36, now + 0.075);
                g.gain.setValueAtTime(0.35 * vol, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
                osc.connect(g); g.connect(ctx.destination);
                osc.start(now); osc.stop(now + 0.085);
            } else if (name === 'card-deal') {
                const n = Math.floor(ctx.sampleRate * 0.06), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
                for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
                const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
                src.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(1250, now); f.Q.value = 1.6;
                g.gain.setValueAtTime(0.2 * vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
                src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(now);
            } else if (SYNTH_TONES[name]) {
                const tCfg = SYNTH_TONES[name];
                tCfg.freqs.forEach((freq, idx) => {
                    const osc = ctx.createOscillator(), g = ctx.createGain(), t = now + idx * tCfg.step;
                    osc.type = 'sine'; osc.frequency.setValueAtTime(freq, t);
                    g.gain.setValueAtTime(tCfg.gain * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + tCfg.dur);
                    osc.connect(g); g.connect(ctx.destination); osc.start(t); osc.stop(t + tCfg.dur + 0.02);
                });
            }
        } catch (_) {}
    }

    play(name) {
        if (this.muted) return;
        if (SYNTH_SFX.has(name)) {
            this._playSynthFallback(name);
            return;
        }
        try {
            const url = this.soundUrls[name];
            if (url && typeof Audio !== 'undefined') {
                let s = this.sounds[name];
                if (!s) { s = new Audio(url); this.sounds[name] = s; }
                s.volume = Math.min(1, Math.max(0, this.volume));
                s.currentTime = 0;
                const p = s.play();
                if (p && typeof p.catch === 'function') p.catch(() => this._playSynthFallback(name));
            } else if (url) {
                this._playSynthFallback(name);
            } else {
                this.reproduceVoz(name);
            }
        } catch (_) { this._playSynthFallback(name); }
    }

    reproduceVoz(texto) {
        try {
            if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
                const u = new SpeechSynthesisUtterance(texto);
                u.lang = 'es-AR'; u.rate = 1.2; u.pitch = 0.8; u.volume = Math.min(1, Math.max(0, this.volume));
                window.speechSynthesis.speak(u);
            }
        } catch (_) {}
    }
}

if (typeof window !== 'undefined') {
    window.SoundManager = SoundManager;
    window.audio = new SoundManager();
    SoundManager.play = (name) => { if (window.audio && typeof window.audio.play === 'function') window.audio.play(name); };
    const unlock = () => { if (window.audio) window.audio.unlock(); };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
}
if (typeof module !== 'undefined' && module.exports) module.exports = SoundManager;
