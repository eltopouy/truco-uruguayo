# 📦 Truco Uruguayo - Juego de Cartas Online (v2.9.0)

> **Proyecto Antigravity** | Generado: 29/09/2026 | Última actualización: 02/12/2026

---

## 🏷️ Categoría
Juego / Web App PWA / Multijugador Realtime (Firebase + WebRTC)

## 📋 Descripción
Implementación web completa del **Truco Uruguayo** con reglas charrúas auténticas (Muestra, Piezas, Matas, Regla del Alcahuete, Envido, Real/Falta Envido, Flor obligatoria y Contra Flor al Resto), modos **1 vs 1 contra IA**, **2 vs 2 en Parejas** y **Multijugador online en tiempo real** con chat, historial de mano y llamadas de voz P2P por WebRTC. Publicado en `truco-uruguayo.servicioti.com.uy`.

## 🛠️ Tecnologías
- JavaScript Vanilla (ES2020+, cero dependencias en runtime)
- HTML5 / CSS3 (CSS nesting nativo, layout responsivo móvil/escritorio)
- Firebase Realtime Database (salas públicas/privadas, anti-cheat, heartbeat, señalización WebRTC)
- Web Audio API (síntesis procedural + carga perezosa de voces rioplatenses) & WebRTC
- PWA (Service Worker `sw.js` + `manifest.json`)
- Playwright (tests E2E reales en Chromium móvil y escritorio)

## ✅ Estado
**✅ Completado / Optimizado y Verificado Formalmente (v2.9.0)**

## ⚡ Arquitectura y Mejoras v2.9.0
- **Motor de alto rendimiento (`js/gamestatemanager.js`):** 24×40 cartas precalculadas en LUT (`POOL_BY_CFG`), reparto parcial Fisher-Yates sobre `Uint8Array(40)` con PRNG xorshift32/Lemire, mazo perezoso, evaluación Envido/Flor cero-alloc (`RES_TABLE`), serializador anti-cheat directo a JSON (`serializarParaInvitado`, **>100x** más rápido que `JSON.parse(JSON.stringify)`), e IA simétrica 1v1/2v2 (`elegirCartaBot`).
- **Renderizado diferencial cero-alloc (`js/app.js`):** Caché de referencias DOM + diffing por regiones con comparación primitiva (**>400x** más rápido en re-renders estables de Chromium).
- **Audio perezoso (`js/soundmanager.js`):** Cero instancias `Audio` al arrancar; síntesis procedural data-driven bajo demanda.
- **Seguridad y resiliencia (`js/uimanager.js`, `js/firebasemanager.js`, `js/chatmanager.js`):** `sanitizeHTML` idempotente de punto fijo contra XSS, preempción segura de modales tipados, validación estricta de salas/secuencias y deduplicación de toda la capa de red y UI (**-68.1% líneas de código totales** respecto a v2.8.9).
- **Verificación formal y property-based testing:**
  - `test/invariants.test.js`: Demostración exhaustiva de **8 teoremas formales** sobre las 1,600 parejas `(muestra, carta)`, las 365,560 manos legales (conteo exacto de Flor = `56,760`), los 54 árboles de bazas y simetría 2v2.
  - `test/properties.test.js`: **13 propiedades generativas** con *shrinking* automático (5,550 comprobaciones) cubriendo cada bug histórico y los 14 contraejemplos hallados en v2.8.9.
  - `test/bench.js`: Suite de benchmarks reproducibles (`npm run bench` y `node test/bench.js --browser`).

## 🧪 Comandos de Verificación
```bash
npm test                  # Unitarios (56) + E2E (28) + Properties (13) + Invariantes (8) + Auditoría estática
npm run test:browser      # E2E en Chromium real vía Playwright (14 tests móvil/escritorio)
npm run test:all          # Toda la suite completa
npm run bench             # Benchmarks del motor y serializador wire JSON
node test/bench.js --browser  # Incluye benchmark real de renderJuego en Chromium
```

## 📁 Archivos Clave
- Código fuente: `index.html`, `css/style.css`, `sw.js`, `js/gamestatemanager.js`, `js/app.js`, `js/firebasemanager.js`, `js/chatmanager.js`, `js/uimanager.js`, `js/soundmanager.js`
- Tests y benchmarks: `test/truco.test.js`, `test/e2e.test.js`, `test/properties.test.js`, `test/invariants.test.js`, `test/check_inconsistencies.js`, `test/browser.test.js`, `test/bench.js`
- Documentación y configuración: `SPEC.md`, `INVARIANTS.md`, `reglas.md`, `CHANGELOG.md`, `database.rules.json`, `manifest.json`, `package.json`

---

## 🗺️ Ruta Local
```
C:\Users\Andrés\.gemini\antigravity\scratch\truco_uruguayo\
```

---
*Actualizado por Antigravity · www.servicioti.com.uy*
