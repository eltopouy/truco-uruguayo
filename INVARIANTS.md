# Invariantes Formales, Contraejemplos y Propiedades — Truco Uruguayo v2.10.0

Este documento recoge todos los **invariantes implícitos** del motor, la capa de red/sincronización y la interfaz de Truco Uruguayo, sus **demostraciones formales y exhaustivas** (`test/invariants.test.js`), todos los **contraejemplos reales encontrados y corregidos (`CE-1..CE-24`)**, y el mapeo **error → test basado en propiedades** (`test/properties.test.js`).

---

## 1. Teoremas Demostrados Formalmente (Verificación Exhaustiva en Dominio Finito)

Ejecutables mediante `npm run test:invariants` (`node test/invariants.test.js`), sin muestreo: cubren el 100% del espacio de estados finito de las reglas uruguayas y el protocolo de red/serialización.

| # | Teorema / Invariante | Dominio Verificado | Resultado |
|---|---|---|---|
| **T1** | **Partición estricta de jerarquía:** $\forall (m, c) \in D \times D$, $\text{Piezas} \subset [96, 100] > \text{Matas} \subset [17, 20] > \text{Comunes} \subset [7, 16]$, y $\text{Piezas} \cap \text{Matas} = \emptyset$. | Todos los $40 \times 40 = 1{,}600$ pares $(m, c)$ | ✅ Demostrado (0 violaciones) |
| **T2** | **Sustitución exacta del Alcahuete:** Para cada muestra $m$, existen exactamente 5 piezas jugables distintas en $D \setminus \{m\}$ con poderes $\{100, 99, 98, 97, 96\}$. Si $m \in \{2,4,5,11,10\}$, el Rey $12$ de ese palo ocupa su ranura y puntaje de envido. | Todos los $40$ valores de Muestra | ✅ Demostrado (0 violaciones) |
| **T3** | **Inmunidad de la Muestra:** La propia carta Muestra nunca es Pieza ($\text{muestra.esPieza} \equiv \text{false}$). | Todas las $40$ Muestras | ✅ Demostrado (0 violaciones) |
| **T4** | **Conteo combinatorio exacto de Flor:** Sobre las $40 \times \binom{39}{3} = 365{,}560$ ternas legales `(mano, muestra)`, el número exacto de manos con Flor es $40 \times 1{,}419 = 56{,}760$ ($15.5269\%$). | Todas las $365{,}560$ manos legales | ✅ Demostrado (`56,760 / 365,560`) |
| **T5** | **Acotación y oráculo de Envido/Flor:** Toda mano legal con Flor cumple $\text{puntos} \in [20, 47]$; sin Flor cumple $\text{puntos} \in [0, 37]$; coincide bit-a-bit con la especificación formal uruguaya. | Todas las $365{,}560$ manos legales | ✅ Demostrado (0 violaciones) |
| **T6** | **Invarianza ante permutaciones:** Para toda mano de 3 cartas y toda permutación $\pi \in S_3$, `calcularPuntosEnvidoFlor` retorna idéntico `(tieneFlor, puntos, tipo)`. | Todas las $365{,}560$ manos legales | ✅ Demostrado (0 violaciones) |
| **T7 & T10** | **Terminación y resolución de Bazas (2P y 4P):** Todo árbol de resultados $\in \{J, O, E\}^3 \times \{\text{mano}\}$ termina en 2 o 3 bazas, resuelve parda 1ª/2ª/3ª/triple parda según reglamento charrúa y vuelve `evaluarMesa()` un no-op tras `rondaTerminada === true`. | Todos los $54$ árboles 2P + $108$ árboles 4P | ✅ Demostrado (0 violaciones) |
| **T8** | **Simetría de desempate entre compañeros en 2v2:** Si dos compañeros empatan con la carta más alta en 4P, gana su equipo sin parda y sale el compañero que jugó primero desde `bazaStarterSeat`. | Los $4$ asientos iniciales | ✅ Demostrado (0 violaciones) |
| **T9** | **Biyección de nomenclatura criolla:** $\forall (m, c) \in D \times D$, `c.getNombreCriollo` retorna título de Pieza si y solo si `c.esPieza === true` (y `'¡El Alcahuete! 👑'` cuando $c=12$ sustituye la muestra), sin cadenas vacías ni `undefined`. | Todos los $1{,}600$ pares $(m, c)$ | ✅ Demostrado (0 violaciones) |
| **T11** | **Neutralidad de cartas ocultas y manos parciales:** Las cartas con `oculto: true` jamás forjan Flor ni puntaje $> 0$; todos los singletones ($40$) y pares ($780$) bajo muestra producen puntajes finitos $\in [0, 39]$. | Cartas ocultas + $40$ singletones + $780$ pares | ✅ Demostrado (0 violaciones) |
| **T12** | **Aislamiento anti-cheat e involución de perspectiva:** Para toda configuración $(m, \text{manoSeat}, \text{turnoSeat})$, `serializarParaInvitado` oculta 100% de cartas del Host y del mazo, conserva `lastSeq`/`timerStartTime` y `aislarManoParaInvitado` es involución exacta. | $40 \times 2 \times 2 = 160$ estados de red | ✅ Demostrado (0 violaciones) |
| **T13** | **Reinicio total de ronda e independencia del pool LUT:** Tras cualquier salida de ronda (incluyendo 0 cartas jugadas: rechazo de Truco, Envido o Mazo), `iniciarRonda()` restaura todas las invariantes de inicio; mutar una instancia jamás afecta el LUT ni otra instancia. | Todas las salidas de ronda en 2P y 4P | ✅ Demostrado (0 violaciones) |

---

## 2. Contraejemplos Reales Encontrados y Corregidos

### Baseline v2.8.9 (`CE-1` a `CE-14`)
1. **CE-1 (`jugarCarta` índices negativos, `NaN` o asiento string):** Corregido con validación estricta de asiento entero y rango `0 <= idx < hand.length`.
2. **CE-2 (`jugarCarta` sobrescritura de `mesaSlots`):** Guardia `if (this.mesaSlots[seat] !== null) return false`.
3. **CE-3 (`calcularMejorEnvidoEquipo` equipo con 0 puntos):** Inicialización `max = -1`.
4. **CE-4 (`evaluarMesa` 2v2 orden de empate entre compañeros):** Iteración cíclica `(starter + k) & 3`.
5. **CE-5 (`evaluarMesa` tras `rondaTerminada === true`):** Guardia temprana `if (this.rondaTerminada) return null`.
6. **CE-6 (`exportarEstado`/`importarEstado` snapshot incompleto y aliasing):** Copia profunda con `mazo` y `muestra.puntosEnvido`.
7. **CE-7 (`calcularPuntosEnvidoFlor` fragilidad ante `null`):** Filtrado seguro y retorno neutral `0`.
8. **CE-8 (`sincronizarEstadoMotor` pérdida de getters):** Serializador directo `serializarParaInvitado()` e involución `aislarManoParaInvitado()`.
9. **CE-9 (`sanitizeHTML` bypasses XSS de una sola pasada):** Bucle de punto fijo idempotente.
10. **CE-10 (`UI._cleanupPending` resolución truthy):** Default tipado por modal.
11. **CE-11 (`btn-truco` Vale 4 doblando mano monstruosa):** `GameStateManager.resolverRespuestaTruco('voto', 'vale4') === 'si'`.
12. **CE-12 (Contra Flor al Resto negativo):** Uso de `game.calcPuntosFalta() >= 1`.
13. **CE-13 (`calcularMejorEnvidoEquipo` mezcla Flor/Envido en 2v2):** Seguimiento separado dando prioridad absoluta a Flor.
14. **CE-14 (Payout Retruco, `debeAsegurarBaza` 2v2, `jugarBot` async leak, castigo Mazo):** Centralizados y protegidos por `idRonda`.

### Auditoría v2.9.0 → v2.9.1 (`CE-15` a `CE-24`)
15. **CE-15 (`iniciarRonda()` saltaba reinicio tras fin de ronda sin cartas jugadas):** Si una mano terminaba por rechazo de Truco o Mazo antes de tirar una carta, `_bazaDirty` permanecía `false`, dejando `rondaTerminada === true`, `envidoCantado === true` y `apuestaTruco` sucio en la ronda siguiente. → **Corregido:** reinicio incondicional de todo el estado de ronda en `iniciarRonda()`.
16. **CE-16 (`POOL_BY_CFG` aliasing mutable entre instancias):** `iniciarRonda()` repartía referencias directas al singleton `POOL_BY_CFG[cfg]`; llamar `actualizarMatrizDePoder` en una partida mutaba los poderes y `_json` de otras partidas y futuras rondas. → **Corregido:** congelado `Object.freeze()` de las plantillas LUT y clonado rápido `FastCard` por reparto.
17. **CE-17 (`#overlay-sync` / `.sync-locked` colgados y oscureciendo toda la pantalla):**
    - `.sync-locked` aplicaba `opacity: .6; filter: grayscale(50%) blur(1px)` sobre todo `.table`, oscureciendo el tablero.
    - `desbloquearSyncLocal(false)` y `startSyncTimeout()` omitían limpiar `.sync-locked` cuando `isAnimatingDeal === true` (`renderJuego()` retornaba antes de actualizarlo).
    - `sincronizarEstadoMotor` carecía de `.catch()`, y cantos humanos (`canto`, `canto_subida`, `canta_flor`) dejaban `SINCRONIZANDO...` encendido durante esperas humanas; además `UI._show` oscurecía todo el fondo en alertas de espera (`title === 'Atención'`). → **Corregido:** `.sync-locked` no oscurece ni desenfoca (solo bloquea puntero en cartas/acciones), `desbloquearSyncLocal` actualiza DOM siempre, `#overlay-sync` se oculta al ACK de escritura Firebase para cantos humanos y en `.catch()`, los handlers de cantos entrantes desbloquean antes de abrir opciones, y las alertas dentro de partida mantienen fondo transparente.
18. **CE-18 (`autoAlert` bloqueaba 10s y cerraba modales posteriores):** `.finally(() => setTimeout(..., 3000))` esperaba 10s a que cerrara la alerta y 3s después cerraba el siguiente modal. → **Corregido:** `UI.autoAlert(msg, ms)` ligado a `_modalToken` único, y actualización de estado/sync en Host ejecutada *antes* del `await` visual.
19. **CE-19 (Desfase de relojes y acciones de rondas pasadas en Firebase):** `startAt(Date.now())` descartaba silenciosamente todas las acciones del rival si los relojes locales diferían $\ge 1\text{s}$; `jugar_carta` sin `roundId` podía aplicarse a la baza siguiente si llegaba retrasada; `lastSeq` no se incluía dentro de `estado_maestro`. → **Corregido:** eliminación de `startAt` local, validación por `seq` monótona + `roundId`, `lastSeq` y `timerStartTime` ajustado por `serverTimeOffset` en `estado_maestro`, y restauración de `estado_maestro` y `expectedRivalSeq` en `checkExistingSession`.
20. **CE-20 (`iniciarHeartbeat` ciego a caídas silenciosas, revancha preemtada y `abandonarSala` sin limpiar sesión):** `rRef.on('value')` deja de disparar cuando el rival pierde conexión, por lo que `diff > 8s` / `> 45s` nunca se evaluaban; `pedir_revancha` preemtaba el modal local devolviendo `false` y recargando la página rechazando la revancha; `abandonarSala` y `ganar_por_abandono` recargaban sin `borrarSesionLocal()`. → **Corregido:** evaluación periódica en `heartbeatInterval`, bandera `_rematchPreempted`, reinicio de heartbeat/estado en `reiniciarPartidoLocal()` y limpieza garantizada de sesión antes de `location.reload()`.
21. **CE-21 (`Escape` dejaba Promesas de modales colgadas para siempre):** Pulsar `Escape` llamaba `UI._hide()` sin `_cleanupPending()`, dejando `display: 'none'` (impidiendo también el timeout de 25s). → **Corregido:** `UI._hide()` siempre resuelve promesas pendientes con su valor seguro por defecto.
22. **CE-22 (`sanitizeHTML` bypasses con comillas pegadas, entidades numéricas y `<details>`):** `<img src="x"onerror=alert(1)>`, `<a href="&#106;avascript:alert(1)">` y `<details open ontoggle=alert(1)>` evadían el filtro. → **Corregido:** regex de atributos tras `[\s\/"']`, decodificador numérico en URLs y bloqueo de `details|meta|link|base|template|...`.
23. **CE-23 (`serializarParaInvitado` y `renderJuego` caché incompleta y cartas ocultas en Envido):**
    - `serializarParaInvitado` solo observaba `initialHand[0]`, fallaba si `puntosPartido < 0` o `> 64`, omitía `extra.lastSeq` y no invalidaba `_json` tras `actualizarMatrizDePoder`.
    - `_evalHandFast` evaluaba 3 cartas `Reverso` (`oculto: true`) como Flor de 20 pts.
    - `renderJuego` no recalculaba Envido/Flor al cambiar `muestra`/`piezasActivas` sin reemplazar objetos de mano, ni deshabilitaba botones de canto al terminar la ronda. → **Corregido.**
24. **CE-24 (Concurrencia de cantos durante `botDelay()` y sinergia 2v2):** Doble clic en `#btn-truco` durante `botDelay()` apilaba decisiones; en 2v2, el compañero gastaba una mata/as para superar a su propio compañero que ya ganaba con un 7 de Oro (`>= 17`) o cuando todos los rivales ya habían tirado. → **Corregido:** lock `window.isResolvingCanto` + `canCantoAction()`, y regla de descarte cooperativo en `elegirCartaBot`.

---

## 3. Trazabilidad Completa: Errores → Tests Basados en Propiedades

Suite generativa con PRNG determinístico (`Mulberry32`) y *shrinking* automático en `test/properties.test.js` (**23 propiedades, 8,970 comprobaciones generadas**) + verificación E2E real en Chromium (`test/browser.test.js`, **18 tests**):

| Propiedad | Bugs Históricos y Contraejemplos Cubiertos |
|---|---|
| `P1-ALCAHUETE` | `Carta.puntosEnvido`, Alcahuete, jerarquía estricta |
| `P2-ENVIDO-FLOR` | Envido/Flor 0/1/2/3 piezas, permutaciones, cotas y seguridad `null` (CE-7) |
| `P3-ENVIDO-CHAINS` | Falta Envido $\ge 1$ (CE-12), cadenas Envido/Real/Falta, monotonicidad IA |
| `P4-PARDA-TRICKS` | Conservación de `bazaStarterSeat`, simetría 2v2 (CE-4), oráculo de bazas |
| `P5-TEAM-4P` | `manoDelPartido` en 4P, rotación, revancha, Flor/Envido sin mezcla (CE-3, CE-13) |
| `P6-NET-ANTICHEAT-INVERSION` | Anti-cheat Host/mazo (CE-8), involución Invitado |
| `P7-ROOM-SEQ` | Códigos de sala Firebase, guardia de secuencia monótona y segura ante `NaN` |
| `P8-XSS-MODALS` / `P8b` | `escapeHTML` y `sanitizeHTML` frente a XSS incl. `"onerror=`, `&#106;avascript:`, `<details>` (CE-9, CE-22) y preempción segura (CE-10) |
| `P9-AI-TRUCO-MAZO` | Optimalidad IA, Vale 4 nunca dobla mano monstruosa (CE-11), castigo Mazo (CE-14) |
| `P10-SNAPSHOT-GUARDS` | Snapshot round-trip (CE-6), guardias `jugarCarta` (CE-1, CE-2, CE-5) y `btn-repartir` |
| `P11-SOUND` | Claves de voz, mute y ausencia de TTS en `chat-message` |
| `P12-BOT-2V2` | Selección simétrica 2v2 en asientos 1, 2 y 3 (CE-14) |
| `P13-ROUND-RESET-LUT-SYNERGY` | Reinicio total tras salidas sin cartas (CE-15), aislamiento `POOL_BY_CFG` (CE-16) y sinergia 2v2 compañero (CE-24) |
| `P14-WIRE-CACHE-COMPLETENESS` | Caché `serializarParaInvitado` (`initialHand`, cotas, `lastSeq`) y neutralidad de cartas ocultas (CE-23) |
| `P15-MODAL-ESCAPE-AUTOALERT` | Resolución inmediata ante `Escape` (CE-21), `autoAlert` con token seguro (CE-18) y no-oscurecimiento |
| `P16-SYNC-OVERLAY-LIVENESS` | Terminación garantizada de `#overlay-sync` / `.sync-locked`, CSS no-oscurecedor (CE-17) y filtro `roundId` (CE-19) |
| `P17-HEARTBEAT-REMATCH-ABANDON` | Detección activa de caída silenciosa en heartbeat (8s/45s) y limpieza de sesión al salir (CE-20) |
| `P18-RENDER-CACHE-EQUIVALENCE` | Equivalencia incremental de `renderJuego()` vs caché limpia y guardias de ronda/fin (CE-23, CE-24) |
| `P19-TABLE-ZOOM-INVARIANT` | Cotas de zoom `[0.65, 2.4]` en `TableZoom`, centrado con `zoom < 1`, cobertura de viewport con `zoom > 1` y restablecimiento limpio a `100%` |
| `P20-LAST-TRICK-AND-RULES` | Snapshot y reinicio de `ultimaBaza`, cadenas `Envido-Envido`, sincronización `conFlor` en red y monotonicidad de IA en 3 niveles |
| `P21-DECK-STATS-AUDIO` | Existencia en disco de barajas/dorsos, invariantes de `StatsManager` (rachas, winRate, logros únicos) y SFX 100% offline sin TTS |
| `P22-MODAL-NO-CARD-OVERLAP-DRAG` | Posicionamiento automático de `#modal-custom` por encima de `#player-hand` sin tapar cartas y límites de arrastre en viewport |
