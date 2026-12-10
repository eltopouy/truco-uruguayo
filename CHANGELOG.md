# Changelog - Truco Uruguayo 🇺🇾

Todas las mejoras notables y correcciones aplicadas al proyecto se documentan en este archivo.

---

## [v2.10.0] - 2026-12-10

### 🃏 Mesa Viva, Fósforos SVG, Barajas Alternativas, Audio Offline y Progresión Charrúa

- **Lectura Táctica de Mesa y Fósforos Tradicionales (`index.html`, `css/style.css`, `js/app.js`, `js/gamestatemanager.js`)**:
  - Nuevo **Tanteador Gráfico de Fósforos SVG** agrupados de 5 en 5 en *Malas* y *Buenas* (`renderFosforosSVG`), accesible desde `#mini-marcador` y el menú, con opción de dejar el mini-marcador fijado en pantalla (`#marcador-pin-toggle`).
  - Placas por asiento (`#seat-badge-0..3`) para modos 1v1 y 2v2 indicando turno activo e insignia `✋ MANO`, junto con la píldora de apuesta actual (`#bet-pill`).
  - Animación de lanzamiento al paño (`.card-played-enter`), resaltado dorado/ámbar sobre el ganador o parda en cada baza, **visor de Última Baza** (`#last-trick-popover` al tocar `#mini-bazas`, respaldado por `game.ultimaBaza`), e **inspección rápida de carta** mediante clic derecho o pulsación larga (`#card-inspect-tip`).
  - **Cuadros de decisión sin tapar cartas y arrastrables (`js/uimanager.js`, `index.html`, `css/style.css`):** todos los diálogos de Envido, Subida, Truco, Flor, Mazo y alertas en partida se posicionan automáticamente por encima de `#player-hand` (`UI.computeSafePosition`) y pueden moverse libremente con mouse o dedo mediante `#modal-drag-handle` (`UI.clampDragPosition`).
- **Personalización con Assets Locales y Audio 100% Offline (`js/soundmanager.js`, `assets/cards/`, `sw.js`)**:
  - Selectores persistentes en `#modal-config` para **Baraja** (*Tatú Pixel* vs *Española Clásica*), **Dorso** (*Tatú*, *Azul*, *Rojo*) y **4 temas de paño** (*Verde*, *Azul*, *Borgoña*, *Madera*).
  - Efectos de cartas y notificaciones (`card-play`, `card-deal`, `win-baza`, `loss`, `chat-message`, `achievement`) sintetizados localmente vía Web Audio API sin URLs externas, control de volumen general y **Música ambiente opcional** (`The_Velvet_Shuffle.mp3`) con atenuación automática en llamadas de voz WebRTC.
  - Integración completa de las 4 voces previamente inactivas en disco: `contra_flor`, `contra_flor_al_resto`, `con_flor_me_achico` y `son_buenas`.
- **Reglas Configurables, IA 3 Niveles, Estadísticas y Calidad de Vida (`js/statsmanager.js`, `js/firebasemanager.js`, `js/app.js`)**:
  - Límites de **15 / 30 / 40 pts**, toggle **Con Flor / Sin Flor** (sincronizado en salas online), cadena **Envido → Envido (4 pts)**, **Contra Flor (6 pts)**, 3 niveles de dificultad para bots (*Novato / Charrúa / Taita*) y cantos de *Retruco / Vale 4* por iniciativa de la IA.
  - Nuevo módulo [js/statsmanager.js](file:///C:/Users/Andrés/.gemini/antigravity/scratch/truco_uruguayo/js/statsmanager.js) con métricas acumuladas por modo y **8 logros criollos** con notificación toast (`#achievement-toast`) y modal `#modal-stats`.
  - Botón `📲 Compartir` en lobby online (`navigator.share` con fallback), contador de serie en revancha, guía de atajos (`#modal-atajos`) y atajos de zoom `+` / `-` / `0`.
- **GEO (Generative Engine Optimization) y SEO Técnico Exhaustivo (`llms.txt`, `llms-full.txt`, `guia-truco-uruguayo.html`, `robots.txt`, `sitemap.xml`, `index.html`, `test/check_geo.js`)**:
  - Creación de `llms.txt` y `llms-full.txt` conforme a `llmstxt.org`, y autorización explícita en `robots.txt` (RFC 9309) para motores de búsqueda con IA (`OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `Google-Extended`, `PerplexityBot`, `ClaudeBot`, `Applebot-Extended`, `Bingbot`, `Meta-ExternalAgent`).
  - Nueva guía semántica estática `/guia-truco-uruguayo.html` con arquitectura *answer-first*, tablas comparativas (Truco Uruguayo vs. Argentino, Jerarquía/Alcahuete, Señas 2v2) y tabla de probabilidades combinatorias exactas demostradas sobre `365.560` manos.
  - Unificación del grafo Schema.org JSON-LD (`VideoGame`+`WebApplication`, `Organization`, `Person`, `Article`, `Dataset`, `HowTo`, `BreadcrumbList`, `FAQPage`), corrección de dimensiones físicas exactas de `assets/thumb.jpg` (`1024×480` en OpenGraph y `ImageObject`), actualización de `sitemap.xml` y nuevo auditor automatizado `test/check_geo.js`.
- **Verificación Extendida (`test/properties.test.js`, `test/browser.test.js`, `test/check_inconsistencies.js`, `test/check_geo.js`)**:
  - **23 propiedades generativas** (**8,970 comprobaciones**, sumando `P20`, `P21` y `P22-MODAL-NO-CARD-OVERLAP-DRAG`), **13 teoremas formales**, auditoría estática (`151` IDs únicos), **7 controles automatizados GEO/SEO** y **19 tests E2E en Chromium real**.

---

## [v2.9.1] - 2026-12-10

### 🛡️ Mantenibilidad, Sincronización Multijugador No-Intrusiva y Verificación Formal Extendida

- **Sincronización Multijugador sin Bloqueos ni Oscurecimiento (`js/firebasemanager.js`, `js/uimanager.js`, `css/style.css`)**:
  - Eliminación del oscurecimiento, escala de grises y desenfoque de `.sync-locked` sobre `#game-table` y mantenimiento de fondo transparente en alertas y modales dentro de partida.
  - Garantía de cierre de `#overlay-sync` y `.sync-locked` en `desbloquearSyncLocal` / `startSyncTimeout` (incluso durante `isAnimatingDeal`), en `.catch()` de Firebase, tras el ACK de escritura para cantos humanos y al recibir respuestas/subidas del rival.
  - Reemplazo de `autoAlert` bloqueante por `UI.autoAlert` ligado a token único (`_modalToken`) y actualización de estado/sync en Host antes de mostrar alertas visuales.
  - Corrección de pérdida de acciones por desfase de relojes locales (eliminación de `startAt(Date.now())`), etiquetado `roundId` en acciones de ronda, inclusión de `lastSeq` en `estado_maestro`, evaluación activa de caídas silenciosas en `iniciarHeartbeat`, soporte seguro de preempción mutua en revancha y limpieza de sesión local antes de recargar al abandonar.
- **Mantenibilidad y Correcciones en Motor y UI (`js/gamestatemanager.js`, `js/app.js`, `js/chatmanager.js`)**:
  - Descompactación limpia y legible de toda la base de código preservando el rendimiento LUT/cero-alloc.
  - Reinicio incondicional de ronda en `iniciarRonda()` (corrigiendo bloqueo tras fin de ronda sin cartas tiradas), congelación e independencia de `POOL_BY_CFG`, caché completa en `serializarParaInvitado`, neutralidad ante cartas ocultas en Envido/Flor, sinergia 2v2 mejorada para evitar pisar al compañero ganador y guardias contra doble clic durante `botDelay()`.
  - Cierre de modales con `Escape` resolviendo siempre su Promesa pendiente (`_cleanupPending`), y sanitizador `sanitizeHTML` blindado contra `"onerror=`, `&#106;avascript:` y `<details>`.
- **Interfaz Unificada y Zoom/Paneo en el Paño (`index.html`, `css/style.css`, `js/app.js`, `js/chatmanager.js`)**:
  - Consolidación a un único botón de chat (`#btn-chat-toggle`) conservando `#top-chat-status-dot` y `#chat-badge`, eliminando el botón flotante redundante (`#floating-chat-btn`).
  - Eliminación del mate decorativo flotante (`.mate-container`) en la esquina inferior izquierda de la mesa.
  - Nuevo controlador `window.TableZoom` sobre `#table-zoom-stage` con zoom continuo `[0.65, 2.4]` mediante rueda del mouse y gestos táctiles *pinch-to-zoom* de dos dedos, paneo sobre el tablero ampliado (`zoom > 1.02`), botón `#btn-reset-zoom` / doble clic para volver al `100%`, ajuste proporcional del arrastre de cartas y regla `:hover` acotada a `@media (hover: hover) and (pointer: fine)` para evitar escalado residual en móviles.
- **Tests Basados en Propiedades y Demostraciones Formales (`test/properties.test.js`, `test/invariants.test.js`, `test/browser.test.js`)**:
  - Suite ampliada a **13 teoremas formales** (incluyendo árboles 4P, nomenclatura criolla, cartas ocultas/parciales, wire/involución y reinicio de ronda), **20 propiedades generativas** (7,870 comprobaciones, incluyendo `P19-TABLE-ZOOM-INVARIANT`) cubriendo los **24 contraejemplos**, y **16 tests E2E en Chromium**.

---

## [v2.9.0] - 2026-12-02

### ⚡ Rendimiento (>100x), Simplificación (-67% LOC) y Verificación Formal

- **Aceleraciones >100x en Motor y Renderizado (`js/gamestatemanager.js`, `js/app.js`, `js/soundmanager.js`)**:
  - **Renderizado diferencial cero-alloc (`renderJuego`)**: Caché de referencias DOM y diffing por regiones con comparación primitiva (**~296x** más rápido en estado estable en Chromium según `test/bench.js --browser`, y **~12x** cuando cambia el HUD).
  - **Serializador anti-cheat directo a JSON (`serializarParaInvitado`)**: Reemplaza `JSON.parse(JSON.stringify(game))` con generación directa de wire JSON y caché incremental de prefijo/manos/cuerpo con invalidación completa (**~600x** más rápido en `test/bench.js`).
  - **Motor LUT + Bit-packing (`GameStateManager`)**: 24 configuraciones de muestra × 40 cartas precalculadas (`POOL_BY_CFG`), reparto parcial Fisher-Yates sobre `Uint8Array(40)` con PRNG xorshift32 (**~55x** en `iniciarRonda` 2P, **~29x** en 4P), y evaluación cero-alloc de Envido/Flor sobre `RES_TABLE` (**~17x**).
  - **Audio perezoso (`SoundManager`)**: Eliminación de carga anticipada de instancias `Audio` al arrancar; síntesis procedural data-driven bajo demanda.

- **Reducción de >50% de la Base de Código (~67% menos líneas)**:
  - Compactación y deduplicación integral en `js/app.js`, `js/firebasemanager.js`, `js/chatmanager.js`, `js/gamestatemanager.js`, `js/uimanager.js`, `js/soundmanager.js`, `css/style.css`, `index.html` y `sw.js` manteniendo intactos los metadatos SEO/JSON-LD (`ImageObject`), reglas charrúas, PWA y funcionalidades online.

- **Property-Based Testing (`test/properties.test.js`)**:
  - **13 propiedades generativas** (5,550 comprobaciones con PRNG determinístico y *shrinking* automático) que convierten cada error histórico y contraejemplo en invariantes permanentes (`P1-ALCAHUETE` hasta `P12-BOT-2V2`).

- **Invariantes Formales y Contraejemplos (`INVARIANTS.md`, `test/invariants.test.js`)**:
  - **8 teoremas formales demostrados exhaustivamente** sobre las 1,600 parejas `(muestra, carta)`, las 365,560 manos legales (conteo exacto de Flor = `56,760`), los 54 árboles de bazas y la simetría 2v2.
  - **14 contraejemplos reales** hallados sobre el baseline v2.8.9 y corregidos en el motor, capa de red, sanitización XSS (`sanitizeHTML` idempotente de punto fijo) y modales (`UI._cleanupPending`).

---

## [v2.5.1] - 2026-09-04

### 🐛 Corrección Exhaustiva de Bugs y Estabilidad

- **Multijugador Online (Firebase)**:
  - **Soporte Completo de Cantos de Envido por Red**: Se corrigió la pérdida silenciosa de paquetes en Firebase cuando se cantaba `real_envido` o `falta_envido`. Ahora ambos jugadores reciben las opciones dinámicas correspondientes, la alerta con el nombre tradicional del canto y el cálculo exacto de puntos mediante `calcPuntosFalta()`.
  - **Reinicio de Partida / Revancha en Multijugador**: Se aseguró el reset de `partidoFinalizado = false` en `reiniciarPartidoLocal()` para que el invitado no quede bloqueado con la interfaz congelada tras aceptar la revancha.
  - **Animación de Reparto para el Creador**: Al pulsar "Repartir" en multijugador, el anfitrión ahora también ejecuta la animación fluida de reparto (`animarReparto()`) al igual que el invitado.

- **Motor de Juego (`GameStateManager`)**:
  - **Cálculo de Mano por Equipos en 4 Jugadores**: Se corrigió el getter `manoDelPartido` para determinar el equipo según el asiento (`manoSeat % 2` o `players[manoSeat].team`), resolviendo correctamente a `'jugador'` cuando el compañero (Asiento 2) es la Mano.

- **Lógica de Partida y Táctica IA (`app.js`)**:
  - **Derecho a Subir Apuesta tras Aceptar Retruco**: Se corrigió el traspaso de turno de canto cuando el usuario acepta el Retruco del bot (`quiereSuba`). Ahora el jugador retiene el turno (`turnoCantar = 'jugador'`) para poder cantar "Vale 4", y el botón se actualiza visualmente a *"Gritar Vale 4"*.
  - **Táctica Inteligente del Bot al Abrir Baza**: Si la primera baza terminó en empate (parda) o si el bot perdió la primera baza, al liderar la segunda baza ya no tira automáticamente su peor carta, sino que juega su carta de mayor poder para asegurar la ronda o mantenerse con vida.
  - **Protección contra Clics en Reparto y Resolución**: Se añadieron protecciones de concurrencia en `jugarUI` para evitar tiros de cartas mientras se ejecuta la animación de reparto (`isAnimatingDeal`) o la resolución de baza (`isResolvingTrick`).
  - **Bloqueo de Envido con Flor**: Se añadió validación defensiva en el botón de Envido para impedir que se cante Envido si el jugador tiene Flor.

- **Sistema de Modales y Promesas (`uimanager.js`)**:
  - **Limpieza de Promesas Pendientes (`_cleanupPending`)**: Se implementó cancelación limpia y resolución preventiva de modales encolados o superpuestos para evitar que promesas asíncronas queden esperando indefinidamente por 25 segundos ante eventos concurrentes.

---

## [v2.5.0] - 2026-08-24

### 🤖 Motor de Inteligencia Artificial y Decisiones Tácticas
- **Decisiones Centralizadas y Testeables (`GameStateManager`)**:
  - Implementación de `decidirEnvido(tipoCanto, misPtos, diferenciaPuntos)` con soporte de estrategia táctica y modo kamikaze cuando el bot está en desventaja por más de 10 puntos.
  - Implementación de `decidirTruco(poderMano, rivalEsMentiroso, sospechaRapidez)` con respuesta a Retruco/Vale 4 ('voto') ante manos de poder > 80 y ajuste de umbral ante rivales bluffeadores.
  - Integración de los métodos de decisión en los controladores de eventos de Envido y Truco en `app.js`.

### 💾 Snapshot y Replay de Partidas
- **Serialización Completa del Motor (`exportarEstado` / `importarEstado`)**:
  - Función de exportación de snapshots completos de la partida (manos, rondas, apuestas, perfil de rival, memorias y estado de mesa).
  - Función de importación para restaurar instantáneamente el estado completo del motor, facilitando depuración, sincronización y futuras funciones de replay/deshacer jugada.

### 🎮 Mejoras de Experiencia de Usuario (UX)
- **Rotación Dinámica del Mazo según Repartidor (2v2 y 1v1)**:
  - El mazo y la muestra rotan fluidamente alrededor de la mesa ubicándose al lado del jugador al que le correspondió repartir las cartas en cada ronda (`deck-seat-0` al Sur, `deck-seat-1` al Este, `deck-seat-2` al Norte y `deck-seat-3` al Oeste).
  - Adaptación responsiva tanto en escritorio como en dispositivos móviles, asegurando que la muestra siempre asome orientada hacia el centro del paño.
- **Corrección de Revancha en Solitario (1 vs 1)**:
  - Se solucionó el bloqueo visual donde al aceptar "otra partida" tras terminar un partido se mostraba el paño vacío sin menú de acciones ni reparto. Ahora `iniciarSolo()` resetea los estados y despliega limpiamente las cartas y el panel de voces.
- **Indicador de Pensamiento del Bot (`typing-indicator`)**:
  - Visualización del estado de pensamiento del bot para todos los asientos en 1v1 y 2v2 (asientos 1, 2 y 3).
  - Limpieza automática del indicador al finalizar el turno del bot o cuando le corresponde jugar al usuario en `renderJuego()`.
- **Feed y Registro de Bazas Mejorado**:
  - Notificación en el log de jugadas indicando exactamente qué carta y jugador ganó cada baza intermedia (ej. `⚔️ Rival se lleva la baza con As de Espadas`).

### 📦 Calidad de Código y Arquitectura
- **Constantes de Jerarquía y Documentación JSDoc**:
  - Extracción de la matriz de poder estándar a la constante tipada y exportada `PODER_ESTANDAR`.
  - Cobertura completa de JSDoc en todos los métodos públicos del motor (`Carta`, `GameStateManager`, `calcularPuntosEnvidoFlor`, `evaluarMesa`, `jugarCarta`).

### 🧪 Suite de Pruebas Automatizadas Expandida
- **41 Pruebas Unitarias en `test/truco.test.js`** (+12 nuevos tests) cubriendo IA táctica, evaluación de poder, perfil de rival, validación de jugadas, nombres criollos tradicionales, casos borde de falta envido y snapshot de estado.
- **6 Pruebas E2E en Navegador (`test/browser.test.js`)** con Playwright, aislamiento de red con `page.route` y verificación de modales de señas, reglamento y configuración.

---

## [v2.4.0] - 2026-08-18

### 🛡️ Resiliencia de Inicio y Tests E2E Pre-Deploy
- **Corrección de Bloqueo al Iniciar Partidas (1v1 y 2v2)**:
  - Inicialización resiliente de Firebase: si la conexión es lenta o falla el CDN de Firebase, el juego en solitario continúa funcionando de manera 100% aislada e ininterrumpida.
  - Protección de `SoundManager`: manejo seguro de Web Audio y síntesis vocal sin arrojar excepciones en navegadores con autoplay bloqueado.
  - Bloque `try...finally` en `animarReparto()` e `iniciarSolo()` para garantizar que la interfaz nunca quede bloqueada en estado `isAnimatingDeal`.
  - Soporte de Flor por equipos en `resolverFlorSingleplayer` para partidas de 4 jugadores.
- **Aislamiento de Pantalla de Inicio**:
  - `#pantalla-inicio` fijada con `position: fixed` y `z-index: 999999` para evitar que el menú de voces o paneles de juego se solapen sobre la selección de partida.
  - Ocultación garantizada de `#actions-panel` y elementos de juego antes de iniciar cualquier partida.
  - `checkExistingSession()` ajustado para no secuestrar al usuario en salas viejas al ingresar a la raíz del sitio.

---

## [v2.3.0] - 2026-08-14

### 👥 Modo 4 Jugadores (2 vs 2 / Parejas)
- **Motor Universal Multijugador (`GameStateManager`)**:
  - Arquitectura orientada a N jugadores (`players: [ { id, seat, team, name, hand, initialHand, isBot } ]`) con soporte nativo de 2 y 4 participantes.
  - Asignación de equipos (`Team 0`: Nosotros / `Team 1`: Ellos).
  - Rotación cíclica de turnos (`turnoSeat`) y mano (`manoSeat`) a través de las 4 posiciones de la mesa.
  - Mesa de 4 ranuras (`mesaSlots: [c0, c1, c2, c3]`).
  - Evaluación de bazas por equipos: gana el equipo con la carta de mayor poder en la mesa y el jugador individual que la jugó sale mano en la siguiente baza.
  - Manejo de empate cooperativo: si compañeros de equipo empatan en la carta más alta, su equipo gana limpiamente sin generar parda.
  - Compatibilidad regresiva 100% con modo 1v1 mediante getters/setters sincronizados (`manoJugador`, `manoOponente`, `mesa`, `turno`).

### 🤖 Inteligencia Artificial Cooperativa y Adaptativa
- **IA para Parejas**:
  - Soporte para compañeros y rivales bots en asientos 1, 2 y 3.
  - Estrategia de asistencia en el compañero (Asiento 2): no gasta cartas altas ni piezas si el jugador (Asiento 0) ya tiene la baza ganada.
  - Lectura de mesa y selección de mejor respuesta (`obtenerMejorRespuesta`).

### 🎨 Tablero y UI de 4 Asientos y Optimización Móvil
- **Diseño del Paño**:
  - Posicionamiento responsive de 4 manos: Jugador (Sur), Rival 1 (Este), Compañero (Norte), Rival 2 (Oeste).
  - Animación de reparto de 12 cartas distribuidas secuencialmente desde el Asiento Mano.
  - Mesa central con cuadrante cardinal de 4 cartas.
  - Nuevas opciones de menú en inicio: **🤖 1 vs 1** y **👥 2 vs 2**.
- **📱 Optimización Móvil y Vista Vertical**:
  - Cartas dinámicas y agrandadas para pantallas táctiles (`clamp(105px, 29.5vw, 135px)`), permitiendo una lectura nítida de números, palos y etiquetas de Pieza sin forzar la vista.
  - Centro de mesa agrandado y destacado, eliminando escalados que miniaturizaban las cartas jugadas.
  - Muestra y mazo reposicionados con escala legible (`scale(0.82)`) a los laterales.
  - Barra de acciones táctil fija al fondo con soporte de Safe Area (`env(safe-area-inset-bottom)`).
  - Ocultación de elementos decorativos flotantes no esenciales (como el mate de adorno) en pantallas móviles para evitar solapamientos.

### 🔒 Reglas de Seguridad de Base de Datos (`database.rules.json`)
- **Esquema de Validación Firebase**:
  - Restricción de escritura a salas activas y validación de tipos de datos.
  - Permisos de solo lectura para el estado maestro de la sala por parte de invitados.
  - Esquema estricto para canales de acciones (`acciones_host`, `acciones_in`, `presencia`, `chat`).

### 🧪 Expansión de Tests Automatizados
- 29 pruebas unitarias completas en `test/truco.test.js` (100% de éxito).

---

## [v2.2.0] - 2026-08-14

### 🛡️ Seguridad y Sanitización
- **Protección contra Stored XSS en Salas Públicas**: Implementación de `window.escapeHTML` para sanear los nombres de creadores de sala (`creadorName`) y claves antes de su inyección en el DOM.
- **Sanitización de Modales y Mensajes de Red**: Integración de `window.sanitizeHTML` en `UI._show()` para filtrar etiquetas y atributos peligrosos (`<script>`, `<iframe>`, `onerror`, `onload`, `javascript:`) en mensajes de red y alertas de decisión.
- **Validación de Códigos de Sala**: Restricción estricta de códigos a formato alfanumérico `^[A-Z0-9]{1,12}$` para evitar excepciones en rutas de Firebase Realtime Database con caracteres reservados (`.`, `#`, `$`, `[`, `]`, `/`).
- **Control de Longitud y Flood en Chat**: Limitación de mensajes de chat a 120 caracteres y sanitización antes de su retransmisión por Firebase.
- **Límites en Entradas de Usuario**: Adición de `maxlength` en entradas de nombre de jugador (20 caracteres), nombre de bot (20 caracteres), chat (120 caracteres) y código de sala (12 caracteres).

### 🐛 Corrección de Bugs y Estabilidad
- **Blindaje de Secuencia de Red**: Validación numérica estricta en el control de secuencias (`window.expectedRivalSeq` y `accion.seq`) para prevenir desincronizaciones o bloqueos por valores indefinidos o `NaN`.
- **Regla del Alcahuete y Jerarquía**: Verificación y blindaje del cálculo dinámico del Rey (12) cuando sustituye a una pieza base (2, 4, 5, 11 o 10).
- **Cálculo de Envido y Flor**: Consistencia completa en todos los tipos de mano (Flor común, Flor con piezas, Envido con piezas, Envido común y Envido ciego).
- **Resolución de Empates (Pardas)**: Verificación de las reglas de desempate del Truco Uruguayo (Parda en 1ª, 2ª o 3ª baza, y victoria del Mano en caso de Triple Parda).
- **Compatibilidad con Node.js**: Exportación modular (`module.exports`) en `gamestatemanager.js` para ejecución de pruebas automatizadas y soporte de entornos headless.

### 🧪 Suite de Pruebas Automatizadas
- Creación de la suite de tests en `test/truco.test.js` con 24 casos de prueba cubriendo:
  - Generación y distribución de mazo (40 cartas españolas).
  - Jerarquía de Matas y Cartas Comunes.
  - Regla del Alcahuete con todos los valores de muestra.
  - Cálculo de Envidos y Flores.
  - Resolución de bazas y rondas.
  - Cálculo de Falta Envido.
  - Funciones de seguridad y validaciones.

---

## [v2.1.0] - 2026-04-04

### 🎙️ Voces Neurales y Audio
- Integración de 14 pistas de audio sintetizadas con acento uruguayo (`es-UY-MateoNeural`) para todos los cantos del juego: Truco, Retruco, Vale 4, Envido, Real Envido, Falta Envido, Flor, Contra Flor, Quiero, No Quiero, Son Buenas y Mazo.
- Corrección en la clave de audio `no_quiero` en `SoundManager` para evitar lecturas erróneas de síntesis por defecto.
- Implementación de retardos aleatorios (`botDelay`) para que las respuestas del bot tengan un ritmo de juego natural y humano.

### 🃏 Jerarquía de Cartas y Manual
- Incorporación del modal interactivo de **Jerarquía de Cartas** accesible desde el botón de Señas.
- Integración de los nuevos activos visuales en alta resolución para el mazo Tatu (`assets/cards_tatu/`).

---

## [v2.0.0] - 2026-03-28

### 🌐 Infraestructura Multijugador
- Sistema de salas públicas y privadas con Firebase Realtime Database.
- Sincronización de estado maestro (Host/Guest) con protección anti-trampas (ocultamiento de cartas del rival en memoria).
- Sistema de presencia en tiempo real (Heartbeat y Ping) con detección de desconexión y opción de victoria por abandono.
- Chat rápido integrado con notificaciones visuales y badge de mensajes no leídos.
