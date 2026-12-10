# 📦 Truco Uruguayo - Juego de Cartas Online (v2.10.0)

> **Proyecto Antigravity** | Generado: 29/09/2026 | Última actualización: 10/12/2026

---

## 🏷️ Categoría
Juego / Web App PWA / Multijugador Realtime (Firebase + WebRTC)

## 📋 Descripción
Implementación web completa del **Truco Uruguayo** con reglas charrúas auténticas (Muestra, Piezas, Matas, Regla del Alcahuete, Envido, Real/Falta Envido, Flor obligatoria y Contra Flor al Resto), modos **1 vs 1 contra IA**, **2 vs 2 en Parejas** y **Multijugador online en tiempo real** con chat, historial de mano y llamadas de voz P2P por WebRTC. Publicado en `truco-uruguayo.servicioti.com.uy`.

## 🛠️ Tecnologías
- JavaScript Vanilla (ES2020+, cero dependencias en runtime)
- HTML5 / CSS3 (CSS nesting nativo, layout responsivo móvil/escritorio)
- Firebase Realtime Database (salas públicas/privadas, anti-cheat, heartbeat activo, señalización WebRTC)
- Web Audio API (síntesis procedural + carga perezosa de voces rioplatenses) & WebRTC
- PWA (Service Worker `sw.js` + `manifest.json`)
- Playwright (tests E2E reales en Chromium móvil y escritorio)

## ✅ Estado
**✅ Estable, Mantenible y Verificado Formalmente (v2.10.0)**

## ⚡ Arquitectura y Mejoras v2.9.0 – v2.10.0
- **Motor de alto rendimiento y aislamiento (`js/gamestatemanager.js`):** 24×40 cartas precalculadas e inmutables en LUT (`POOL_BY_CFG` congelado + clonado rápido `FastCard`), reparto parcial Fisher-Yates sobre `Uint8Array(40)`, evaluación Envido/Flor cero-alloc (`RES_TABLE`) segura ante cartas ocultas, reinicio incondicional de ronda, serializador anti-cheat directo a JSON (`serializarParaInvitado`, **>500x** respecto al baseline) e IA cooperativa 1v1/2v2 (`elegirCartaBot`).
- **Renderizado diferencial y flujo seguro (`js/app.js`):** Caché DOM por regiones con invalidación ante cambios de `muestra`/fin de ronda, guardias contra doble clic durante `botDelay()` (`isResolvingCanto`), preservación de arrastre en mano ante jugadas del rival y temporizador compensado por `serverTimeOffset`.
- **Sincronización no intrusiva y resiliencia multijugador (`js/firebasemanager.js`, `js/uimanager.js`, `css/style.css`):**
  - El cartel `#overlay-sync` y `.sync-locked` **no oscurecen, desaturan ni desenfocan** el tablero, se liberan incluso durante animaciones de reparto o fallos de escritura Firebase, y ocultan el indicador de red tras el ACK para esperas humanas (cantos/revancha).
  - `UI.autoAlert` con token por instancia, cierre seguro con `Escape` sin promesas colgadas, eliminación de desfase de relojes (`startAt` local reemplazado por `seq` + `roundId`), detección activa de desconexión silenciosa en `iniciarHeartbeat`, manejo seguro de preempción en revancha y limpieza de sesión al abandonar.
  - `sanitizeHTML` endurecido en punto fijo contra atributos sin espacio (`"onerror=`), entidades numéricas (`&#106;avascript:`) y `<details>`.
- **Interfaz limpia y Zoom/Paneo táctil y de escritorio (`index.html`, `css/style.css`, `js/app.js`, `js/chatmanager.js`):**
  - Consolidación del chat a un único botón (`#btn-chat-toggle`) con estado `#top-chat-status-dot` y contador `#chat-badge`, eliminando el botón duplicado y el mate decorativo flotante (`.mate-container`).
  - `window.TableZoom` sobre `#table-zoom-stage`: zoom `[0.65, 2.4]` con rueda del mouse y gesto táctil *pinch-to-zoom* de dos dedos (con paneo cuando `zoom > 1.02`, restablecimiento rápido mediante `#btn-reset-zoom` o doble clic, y arrastre de cartas compensado por escala), manteniendo controles y marcadores fijos en pantalla.
  - Hover de cartas protegido con `@media (hover: hover) and (pointer: fine)` para evitar escalado residual tras toques en dispositivos móviles.
- **Experiencia de Mesa Charrúa, Personalización, Audio Offline y Progresión v2.10.0 (`js/gamestatemanager.js`, `js/soundmanager.js`, `js/statsmanager.js`, `js/app.js`, `js/firebasemanager.js`):**
  - **Lectura de mesa:** Tanteador gráfico tradicional de **fósforos SVG (5 en 5 · Malas / Buenas)** con opción para fijar el mini-marcador, placas por asiento (`#seat-badge-0..3`) con turno activo e insignia `✋ MANO`, píldora de apuesta activa (`#bet-pill`), resaltado del ganador de cada baza, visor de **Última Baza** al tocar `#mini-bazas`, e inspección rápida de carta (clic derecho / pulsación larga).
  - **Personalización y Audio 100% offline:** Selector de baraja (*Tatú Pixel* vs *Española Clásica*), dorso (*Tatú*, *Azul*, *Rojo*) y 4 temas de paño (*Verde*, *Azul*, *Borgoña*, *Madera*) reutilizando `assets/cards/`; efectos Web Audio locales (sin URLs externas), volumen ajustable, música ambiente opcional (`assets/cards_tatu/The_Velvet_Shuffle.mp3`) con atenuación durante llamadas WebRTC, y conexión completa de `contra_flor`, `contra_flor_al_resto`, `con_flor_me_achico` y `son_buenas`.
  - **Reglas, IA y Progresión:** Partidos a **15 / 30 / 40 pts**, toggle **Con Flor / Sin Flor** (sincronizado en red), cadenas completas **Envido → Envido** y **Contra Flor**, 3 niveles de IA (*Novato / Charrúa / Taita*) con iniciativa de *Retruco / Vale 4*, módulo `StatsManager` con métricas persistentes + **8 logros criollos** con notificación toast, compartir sala (`navigator.share`) + serie en revancha, y atajos `+` / `-` / `0` de zoom.
- **GEO (Generative Engine Optimization) y SEO Técnico Exhaustivo (`llms.txt`, `llms-full.txt`, `guia-truco-uruguayo.html`, `robots.txt`, `sitemap.xml`, `index.html`, `test/check_geo.js`):**
  - Gobernanza explícita de crawlers de búsqueda IA en `robots.txt` (`OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `Google-Extended`, `PerplexityBot`, `ClaudeBot`, `Applebot-Extended`, `Bingbot`, `Meta-ExternalAgent`, etc.), índice `llms.txt` y base de conocimiento `llms-full.txt` conforme a `llmstxt.org`.
  - Página estática semántica `/guia-truco-uruguayo.html` con arquitectura *answer-first*, 4 tablas comparativas/probabilísticas accesibles (incluyendo la distribución combinatoria exacta sobre `365.560` manos), y grafo Schema.org JSON-LD unificado (`VideoGame`+`WebApplication`, `Organization`, `Person`, `Article`, `Dataset`, `HowTo`, `BreadcrumbList`, `FAQPage`) con dimensiones reales verificadas de `assets/thumb.jpg` (`1024×480`).
- **Verificación formal y property-based testing:**
  - `test/invariants.test.js`: Demostración exhaustiva de **13 teoremas formales** sobre las 1,600 parejas `(muestra, carta)`, las 365,560 manos legales (Flor = `56,760`), los 54 árboles 2P + 108 árboles 4P de bazas, nomenclatura criolla, cartas ocultas/parciales, serialización/involución y reinicio de ronda.
  - `test/properties.test.js`: **23 propiedades generativas** con *shrinking* automático (**8,970 comprobaciones**) cubriendo cada error histórico, los **24 contraejemplos** (`CE-1`..`CE-24`), zoom, última baza, cadenas `Envido-Envido`, modo `Sin Flor`, dificultad IA, barajas, estadísticas, audio offline y cuadros de diálogo flotantes/arrastrables sin tapar cartas.
  - `test/bench.js`: Suite de benchmarks reproducibles (`npm run bench` y `node test/bench.js --browser`).

## 🧪 Comandos de Verificación
```bash
npm test                      # Unitarios (56) + E2E (28) + Properties (23) + Invariantes (13) + Auditoría estática + GEO (7)
npm run test:geo              # Auditoría exhaustiva GEO (robots.txt, llms.txt, JSON-LD, tablas y dimensiones de imagen)
npm run test:browser          # E2E en Chromium real vía Playwright (19 tests móvil/escritorio)
npm run test:all              # Toda la suite completa
npm run bench                 # Benchmarks del motor y serializador wire JSON
node test/bench.js --browser  # Incluye benchmark real de renderJuego en Chromium
```

## 📁 Archivos Clave
- Código fuente: `index.html`, `guia-truco-uruguayo.html`, `css/style.css`, `sw.js`, `js/gamestatemanager.js`, `js/app.js`, `js/firebasemanager.js`, `js/chatmanager.js`, `js/uimanager.js`, `js/soundmanager.js`, `js/statsmanager.js`
- Tests y benchmarks: `test/truco.test.js`, `test/e2e.test.js`, `test/properties.test.js`, `test/invariants.test.js`, `test/check_inconsistencies.js`, `test/check_geo.js`, `test/browser.test.js`, `test/bench.js`
- Documentación, GEO y configuración: `SPEC.md`, `INVARIANTS.md`, `reglas.md`, `llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml`, `CHANGELOG.md`, `database.rules.json`, `manifest.json`, `package.json`

---

## 🗺️ Ruta Local
```
C:\Users\Andrés\.gemini\antigravity\scratch\truco_uruguayo\
```

---
*Actualizado por Antigravity · www.servicioti.com.uy*
