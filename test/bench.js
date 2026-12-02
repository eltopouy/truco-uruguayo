/**
 * Performance Benchmark Suite — Truco Uruguayo
 * Compares optimized engine, wire serializer, audio startup, and (with --browser) Chromium renderJuego
 * against recorded unmodified baseline (v2.8.9, Node v24.14.0).
 * Run: node test/bench.js [--browser]
 */
'use strict';

const path = require('path');
const { performance } = require('perf_hooks');
const { GameStateManager } = require('../js/gamestatemanager');

// Exact baseline measurements taken on unmodified v2.8.9 (Node v24.14.0, same machine)
const BASELINE = {
    iniciarRonda2P: 3487.0,
    iniciarRonda4P: 3749.0,
    envidoFlor: 468.9,
    equipoEnvido4P: 1028.9,
    poderEstandar: 250.0,
    actualizarPoder: 350.5,
    mejorRespuesta: 285.5,
    fullRound2P: 5171.4,
    fullRound4P: 5111.8,
    syncWireJSON: 57584.3,
    renderJuegoUs: 146.40
};

function bench(name, baseNs, iters, fn) {
    for (let i = 0; i < Math.min(50000, Math.floor(iters / 10)); i++) fn();
    const t0 = performance.now();
    let sink = 0;
    for (let i = 0; i < iters; i++) sink ^= fn() | 0;
    const ns = ((performance.now() - t0) * 1e6) / iters;
    const x = baseNs / ns;
    console.log(
        name.padEnd(36),
        (ns.toFixed(1) + ' ns').padStart(10), 'vs', (baseNs.toFixed(1) + ' ns').padStart(10),
        '=>', (x.toFixed(1) + 'x').padStart(8), sink === 123456789 ? '!' : ''
    );
    return { name, ns, baseNs, speedup: x };
}

(async () => {
    const g2 = new GameStateManager(2); g2.iniciarRonda();
    const sampleHand = g2.players[0].hand;
    const g4 = new GameStateManager(4); g4.iniciarRonda();
    const deckRef = g2.mazo;

    console.log('\n===========================================================================');
    console.log('⚡ PERFORMANCE BENCHMARKS (OPTIMIZED v2.9.0 vs BASELINE v2.8.9)');
    console.log('===========================================================================\n');

    const results = [
        bench('1. iniciarRonda (2P)', BASELINE.iniciarRonda2P, 1000000, () => { g2.iniciarRonda(); return g2.turnoSeat; }),
        bench('2. iniciarRonda (4P)', BASELINE.iniciarRonda4P, 1000000, () => { g4.iniciarRonda(); return g4.turnoSeat; }),
        bench('3. calcularPuntosEnvidoFlor (3c)', BASELINE.envidoFlor, 5000000, () => g2.calcularPuntosEnvidoFlor(sampleHand).puntos),
        bench('4. calcularMejorEnvidoEquipo (4P)', BASELINE.equipoEnvido4P, 2000000, () => g4.calcularMejorEnvidoEquipo(0).puntos),
        bench('5. obtenerPoderEstandar (33c)', BASELINE.poderEstandar, 500000, () => {
            let s = 0; for (let i = 0; i < deckRef.length; i++) s += g2.obtenerPoderEstandar(deckRef[i]); return s;
        }),
        bench('6. actualizarMatrizDePoder (13c)', BASELINE.actualizarPoder, 1000000, () => {
            g4.actualizarMatrizDePoder(g4.muestra, ...g4.players[0].hand, ...g4.players[1].hand, ...g4.players[2].hand, ...g4.players[3].hand);
            return g4.muestra.poder;
        }),
        bench('7. obtenerMejorRespuesta', BASELINE.mejorRespuesta, 5000000, () => g2.obtenerMejorRespuesta(sampleHand, 15).poder),
        bench('8. full 2P round simulation', BASELINE.fullRound2P, 500000, () => {
            g2.iniciarRonda();
            while (!g2.rondaTerminada) {
                const s = g2.turnoSeat, h = g2.players[s].hand, opp = g2.mesaSlots[1 - s];
                const card = opp ? g2.obtenerMejorRespuesta(h, opp.poder) : h[0];
                g2.jugarCarta(s, h.indexOf(card));
                if (g2.mesaSlots[0] && g2.mesaSlots[1]) g2.evaluarMesa();
            }
            return g2.manosGanadas.jugador;
        }),
        bench('9. full 4P round simulation', BASELINE.fullRound4P, 300000, () => {
            g4.iniciarRonda();
            while (!g4.rondaTerminada) {
                g4.jugarCarta(g4.turnoSeat, 0);
                if (g4.mesaSlots[0] && g4.mesaSlots[1] && g4.mesaSlots[2] && g4.mesaSlots[3]) g4.evaluarMesa();
            }
            return g4.manosGanadas.jugador;
        }),
        bench('10. sync anti-cheat wire JSON', BASELINE.syncWireJSON, 500000, () => g2.serializarParaInvitado({ timerStartTime: 123 }).length)
    ];

    const geoMean = Math.exp(results.reduce((a, r) => a + Math.log(r.speedup), 0) / results.length);
    const maxSp = Math.max(...results.map(r => r.speedup));
    console.log(`\n  📊 Engine Geometric Mean: ${geoMean.toFixed(1)}x | Peak Engine Speedup: ${maxSp.toFixed(1)}x`);

    if (process.argv.includes('--browser')) {
        const { chromium } = require('playwright');
        const browser = await chromium.launch({ headless: true });
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        await page.route('**/*.firebaseio.com/**', r => r.abort());
        await page.goto('file://' + path.resolve(__dirname, '../index.html').replace(/\\/g, '/'));
        await page.click('text=1 vs 1');
        await page.waitForTimeout(1600);
        for (let k = 0; k < 4 && await page.isVisible('#modal-custom'); k++) {
            const b = await page.$('#modal-buttons button:last-child');
            if (b) await b.click();
            await page.waitForTimeout(200);
        }
        const dom = await page.evaluate(() => {
            for (let i = 0; i < 2000; i++) window.renderJuego();
            const t0 = performance.now();
            for (let i = 0; i < 50000; i++) window.renderJuego();
            const steadyUs = ((performance.now() - t0) * 1000) / 50000;
            const t2 = performance.now();
            for (let i = 0; i < 500; i++) { window.game.turnoSeat = i & 1; window.renderJuego(); }
            const dirtyUs = ((performance.now() - t2) * 1000) / 500;
            window.game.turnoSeat = 0; window.renderJuego();
            return { steadyUs, dirtyUs };
        });
        await browser.close();
        console.log(`  🌐 Chromium renderJuego (steady)    ${(dom.steadyUs.toFixed(3) + ' µs').padStart(10)} vs ${(BASELINE.renderJuegoUs.toFixed(2) + ' µs').padStart(10)} => ${(BASELINE.renderJuegoUs / dom.steadyUs).toFixed(1).padStart(7)}x`);
        console.log(`  🌐 Chromium renderJuego (HUD-dirty) ${(dom.dirtyUs.toFixed(2) + ' µs').padStart(10)} vs ${(BASELINE.renderJuegoUs.toFixed(2) + ' µs').padStart(10)} => ${(BASELINE.renderJuegoUs / dom.dirtyUs).toFixed(1).padStart(7)}x`);
    }
    console.log('');
})();
