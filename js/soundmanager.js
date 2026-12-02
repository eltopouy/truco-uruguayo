/**
 * SoundManager optimizado para Truco Uruguayo.
 * Carga perezosa (lazy) de Audio + síntesis Web Audio API 100% offline.
 */
const SOUND_URLS = {
    'card-play': 'https://assets.mixkit.co/active_storage/sfx/2017/2017-preview.mp3',
    'card-deal': 'https://assets.mixkit.co/active_storage/sfx/2016/2016-preview.mp3',
    'win-baza': 'https://assets.mixkit.co/active_storage/sfx/2015/2015-preview.mp3',
    'loss': 'https://assets.mixkit.co/active_storage/sfx/2014/2014-preview.mp3',
    truco: 'assets/audio_voices/truco.mp3', retruco: 'assets/audio_voices/retruco.mp3',
    vale_4: 'assets/audio_voices/vale_4.mp3', envido: 'assets/audio_voices/envido.mp3',
    real_envido: 'assets/audio_voices/real_envido.mp3', falta_envido: 'assets/audio_voices/falta_envido.mp3',
    flor: 'assets/audio_voices/flor.mp3', contra_flor: 'assets/audio_voices/contra_flor.mp3',
    contra_flor_al_resto: 'assets/audio_voices/contra_flor_al_resto.mp3',
    con_flor_me_achico: 'assets/audio_voices/con_flor_me_achico.mp3',
    quiero: 'assets/audio_voices/quiero.mp3', no_quiero: 'assets/audio_voices/no_quiero.mp3',
    son_buenas: 'assets/audio_voices/son_buenas.mp3', mazo: 'assets/audio_voices/me_voy_al_mazo.mp3'
};

const SYNTH_TONES = {
    'win-baza': { freqs: [523.25, 783.99], step: 0.08, gain: 0.2, dur: 0.22 },
    loss: { freqs: [349.23, 261.63], step: 0.1, gain: 0.18, dur: 0.2 },
    'chat-message': { freqs: [880, 1318.5], step: 0.055, gain: 0.09, dur: 0.12 }
};

class SoundManager {
    constructor() {
        this.soundUrls = SOUND_URLS;
        this.sounds = {};
        this.muted = false;
        this.audioCtx = null;
        try {
            if (typeof localStorage !== 'undefined' && localStorage.getItem('truco_sound_muted') === 'true') this.muted = true;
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

    unlock() { this._getAudioContext(); }

    setMuted(mute) {
        this.muted = !!mute;
        try { if (typeof localStorage !== 'undefined') localStorage.setItem('truco_sound_muted', this.muted ? 'true' : 'false'); } catch (_) {}
    }

    _playSynthFallback(name) {
        const ctx = this._getAudioContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            if (name === 'card-play') {
                const osc = ctx.createOscillator(), g = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(140, now);
                osc.frequency.exponentialRampToValueAtTime(30, now + 0.08);
                g.gain.setValueAtTime(0.4, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
                osc.connect(g); g.connect(ctx.destination);
                osc.start(now); osc.stop(now + 0.09);
            } else if (name === 'card-deal') {
                const n = Math.floor(ctx.sampleRate * 0.06), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
                for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
                const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
                src.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(1200, now); f.Q.value = 1.5;
                g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
                src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(now);
            } else if (SYNTH_TONES[name]) {
                const tCfg = SYNTH_TONES[name];
                tCfg.freqs.forEach((freq, idx) => {
                    const osc = ctx.createOscillator(), g = ctx.createGain(), t = now + idx * tCfg.step;
                    osc.type = 'sine'; osc.frequency.setValueAtTime(freq, t);
                    g.gain.setValueAtTime(tCfg.gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + tCfg.dur);
                    osc.connect(g); g.connect(ctx.destination); osc.start(t); osc.stop(t + tCfg.dur + 0.02);
                });
            }
        } catch (_) {}
    }

    play(name) {
        if (this.muted) return;
        if (name === 'chat-message') { this._playSynthFallback('chat-message'); return; }
        try {
            const url = this.soundUrls[name];
            if (url && typeof Audio !== 'undefined') {
                let s = this.sounds[name];
                if (!s) { s = new Audio(url); s.volume = 0.5; this.sounds[name] = s; }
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
                u.lang = 'es-AR'; u.rate = 1.2; u.pitch = 0.8;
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
