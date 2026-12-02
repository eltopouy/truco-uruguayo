# Invariantes Formales, Contraejemplos y Propiedades — Truco Uruguayo v2.9.0

Este documento recoge todos los **invariantes implícitos** del motor y la interfaz de Truco Uruguayo, sus **demostraciones formales y exhaustivas** (`test/invariants.test.js`), los **14 contraejemplos reales encontrados sobre el baseline v2.8.9** (ahora corregidos), y el mapeo **error histórico → test basado en propiedades** (`test/properties.test.js`).

---

## 1. Teoremas Demostrados Formalmente (Verificación Exhaustiva en Dominio Finito)

Ejecutables mediante `npm run test:invariants` (`node test/invariants.test.js`), sin muestreo: cubren el 100% del espacio de estados finito de las reglas uruguayas.

| # | Teorema / Invariante | Dominio Verificado | Resultado |
|---|---|---|---|
| **T1** | **Partición estricta de jerarquía:** $\forall (m, c) \in D \times D$, $\text{Piezas} \subset [96, 100] > \text{Matas} \subset [17, 20] > \text{Comunes} \subset [7, 16]$, y $\text{Piezas} \cap \text{Matas} = \emptyset$. | Todos los $40 \times 40 = 1{,}600$ pares $(m, c)$ | ✅ Demostrado (0 violaciones) |
| **T2** | **Sustitución exacta del Alcahuete:** Para cada muestra $m$, existen exactamente 5 piezas jugables distintas en $D \setminus \{m\}$ con poderes estrictamente distintos $\{100, 99, 98, 97, 96\}$. Si $m \in \{2,4,5,11,10\}$ de su palo, el Rey $12$ de ese palo ocupa exactamente su ranura y puntaje de envido ($30, 29, 28, 27, 27$). | Todos los $40$ valores posibles de Muestra | ✅ Demostrado (0 violaciones) |
| **T3** | **Inmunidad de la Muestra:** La propia carta Muestra nunca es Pieza ($\text{muestra.esPieza} \equiv \text{false}$). | Todas las $40$ Muestras | ✅ Demostrado (0 violaciones) |
| **T4** | **Conteo combinatorio exacto de Flor:** Sobre las $40 \times \binom{39}{3} = 365{,}560$ ternas legales `(mano, muestra)`, el número exacto de manos con Flor es: $$40 \times \left(\binom{5}{3} + \binom{5}{2}\cdot 34 + 5\cdot\left(\binom{4}{2} + 3\binom{10}{2}\right) + \left(\binom{4}{3} + 3\binom{10}{3}\right)\right) = 40 \times 1{,}419 = 56{,}760\quad (15.5269\%)$$ | Todas las $365{,}560$ manos legales | ✅ Demostrado (`56,760 / 365,560`) |
| **T5** | **Acotación y oráculo de Envido/Flor:** Toda mano legal con Flor satisface $\text{puntos} \in [20, 47]$; toda mano sin Flor satisface $\text{puntos} \in [0, 37]$; y coincide bit-a-bit con la definición formal independiente de reglas uruguayas. | Todas las $365{,}560$ manos legales | ✅ Demostrado (0 violaciones) |
| **T6** | **Invarianza ante permutaciones:** Para toda mano de 3 cartas $[c_0, c_1, c_2]$ y toda permutación $\pi \in S_3$, `calcularPuntosEnvidoFlor` retorna exactamente el mismo `(tieneFlor, puntos, tipo)`. | Todas las $365{,}560$ manos legales | ✅ Demostrado (0 violaciones) |
| **T7** | **Terminación y resolución de Bazas (Truco):** Todo árbol de resultados $\in \{J, O, E\}^3 \times \{\text{mano } 0, 1\}$ termina en 2 o 3 bazas, nunca queda bloqueado ni otorga victoria contradictoria, y resuelve parda en 1ª / 2ª / 3ª / triple parda según reglamento charrúa. | Todos los $27 \times 2 = 54$ árboles de bazas | ✅ Demostrado (0 violaciones) |
| **T8** | **Simetría de desempate entre compañeros en 2v2:** Si dos compañeros de equipo empatan con la carta más alta en una baza de 4 jugadores, gana su equipo sin parda y sale primero en la baza siguiente el compañero que jugó primero en orden cíclico desde `bazaStarterSeat`. | Los 4 asientos iniciales posibles (`0, 1, 2, 3`) | ✅ Demostrado (0 violaciones) |

---

## 2. Contraejemplos Reales Encontrados sobre el Baseline v2.8.9 (y sus Correcciones)

Todos estos contraejemplos fueron reproducidos en vivo contra el código original v2.8.9 antes de refactorizar y quedaron protegidos por tests permanentes en `test/properties.test.js` y `test/invariants.test.js`:

1. **CE-1 (`jugarCarta` índices negativos, `NaN` o asiento string malicioso):** `jugarCarta(0, -1)` jugaba la última carta vía `splice(-1, 1)`; `jugarCarta(0, NaN)` jugaba índice `0`; `jugarCarta('hacker', 0)` caía al asiento `0`. → **Corregido:** validación estricta de asiento entero $[0, n)$ o `'jugador'`/`'oponente'` y entero finito `0 <= idx < hand.length`.
2. **CE-2 (`jugarCarta` sobrescritura silenciosa de `mesaSlots`):** Llamar dos veces a `jugarCarta` sin `evaluarMesa` sobrescribía y destruía la carta ya jugada en `mesaSlots[seat]`. → **Corregido:** guardia `if (this.mesaSlots[seat] !== null) return false`.
3. **CE-3 (`calcularMejorEnvidoEquipo` equipo con 0 puntos):** Una mano de 3 figuras de palos distintos (`10E, 11B, 12C`, 0 pts) devolvía `{ puntos: 0, mejorSeat: null, jugador: null }` porque inicializaba `max = 0` con comparación estricta `>`. → **Corregido:** inicialización en `-1`.
4. **CE-4 (`evaluarMesa` 2v2 rompía simetría de orden de baza):** Cuando `bazaStarterSeat = 2` y Asiento 2 y Asiento 0 empataban con un 3, el bucle fijo `0..3` entregaba la salida al Asiento `0` en lugar de `2`. → **Corregido:** iteración cíclica `(starter + k) & 3` (demostrado en T8).
5. **CE-5 (`evaluarMesa` tras `rondaTerminada === true`):** Faltaba guardia temprana, permitiendo mutar `registroBazas` y `manosGanadas` con la ronda ya finalizada. → **Corregido:** `if (this.rondaTerminada) return null`.
6. **CE-6 (`exportarEstado`/`importarEstado` snapshot incompleto y aliasing):** Eliminaba completamente `mazo` (`len=0`), omitía `muestra.puntosEnvido`, copiaba superficialmente `memoriaRival.cartasJugadasRival` (mutar el original mutaba el snapshot) y fijaba `mostrarAyuda: true` contradiciendo el constructor (`false`). → **Corregido:** serialización completa y copia profunda.
7. **CE-7 (`calcularPuntosEnvidoFlor` fragilidad ante `null`):** `[null, c2, c3]` lanzaba `TypeError`; `[null]` devolvía `puntos: -Infinity`. → **Corregido:** filtrado seguro y retorno neutral `0`.
8. **CE-8 (`sincronizarEstadoMotor` pérdida de getters de prototipo):** `JSON.parse(JSON.stringify(game))` descartaba los getters `manoJugador`, `manoOponente`, `turno`, `manoDelPartido`, rompiendo el saneo anti-cheat en Host y desincronizando `turno` vs `turnoSeat` en Invitado. → **Corregido:** serializador anti-cheat explícito `serializarParaInvitado()` (~106–115x más rápido) y `aislarManoParaInvitado()` involutivo.
9. **CE-9 (`sanitizeHTML` bypasses XSS y falta de idempotencia):** Vectores como `<img/onerror=alert(1) src=x>`, `<scr<script></script>ipt>alert(1)</script>`, `<embed src=javascript:alert(1)>` y `<svg/onload=alert(1)>` evadían las regex de una sola pasada. → **Corregido:** bucle de punto fijo idempotente hasta convergencia.
10. **CE-10 (`UI._cleanupPending` resolución truthy peligrosa):** Abrir `UI.options` (default `"cancel"`) mientras había un `UI.confirm` pendiente resolvía el confirm con `"cancel"` (`Boolean("cancel") === true`, aceptando Truco/Mazo por error). → **Corregido:** cada modal almacena su propio `_currentDefault` tipado (`false`, `undefined`, o valor seguro de opción).
11. **CE-11 (`btn-truco` Vale 4 hacía ir al mazo al bot con mano monstruosa):** Cuando el jugador cantaba Vale 4 y el bot tenía `poderMano > 80`, `decidirTruco` devolvía `'voto'`, fallaba `sigNivel !== 'vale4'`, fallaba `=== 'si'` y caía al `else` (¡el bot se achicaba con las piezas!). → **Corregido:** `GameStateManager.resolverRespuestaTruco('voto', 'vale4') === 'si'`.
12. **CE-12 (Contra Flor al Resto negativo al bajar límite):** `limitePuntos - lider` podía ser negativo si se cambiaba `limitePuntos` de 40 a 30 con `lider = 35`. → **Corregido:** uso centralizado de `game.calcPuntosFalta() >= 1`.
13. **CE-13 (`calcularMejorEnvidoEquipo` mezcla de Flor y Envido en 2v2):** Si Asiento 0 tenía Flor de 20 pts y Asiento 2 Envido de 33 pts, devolvía `{ tieneFlor: true, puntos: 33, jugador: Asiento 2 }`. → **Corregido:** seguimiento separado de mejor Flor y mejor Envido; si hay Flor en el equipo, prevalece estrictamente la mayor Flor.
14. **CE-14 (Múltiples fallos de reglas/concurrencia en flujo 1v1, 2v2 y Red):**
    - En Red (`firebasemanager.js`), subir Truco→Retruco no actualizaba `apuestaTruco.valor = 2`, haciendo que rechazar Retruco pagara 1 pt en vez de 2 → corregido a `Math.max(1, sigValor - 1)`.
    - En 2v2 (`app.js`), `debeAsegurarBaza` consultaba `manosGanadas.jugador === 1` fijo (invertido para el Compañero Asiento 2) → movido a `game.elegirCartaBot(seat)` simétrico por equipo.
    - En `jugarBot()`, un `await botDelay()` podía jugar una carta de la ronda siguiente si el usuario reiniciaba o se iba al mazo → protegido con `roundId === game.idRonda`.
    - En `btn-mazo`, irse al mazo con 3 cartas después de cantar Envido cobraba 2 pts en vez de 1 → centralizado en `GameStateManager.calcularCastigoMazo()`.

---

## 3. Trazabilidad: Errores Históricos (Git / CHANGELOG) → Tests Basados en Propiedades

Suite generativa con PRNG determinístico (`Mulberry32`) y *shrinking* automático en `test/properties.test.js` (**13 propiedades, 5,550 casos generados**):

| Propiedad | Bugs Históricos y Contraejemplos Cubiertos |
|---|---|
| `P1-ALCAHUETE` | `Carta.puntosEnvido` por defecto (`valor >= 10 ? 0 : valor`), sustitución Alcahuete, jerarquía estricta |
| `P2-ENVIDO-FLOR` | Cálculo uruguayo con 0/1/2/3 piezas, invarianza ante permutaciones, cotas y seguridad `null` (CE-7) |
| `P3-ENVIDO-CHAINS` | Falta Envido $\ge 1$ (CE-12), cadenas Envido/Real/Falta aceptadas y rechazadas, monotonicidad IA |
| `P4-PARDA-TRICKS` | Conservación de `bazaStarterSeat` tras parda (v2.6.0), simetría empate compañeros 2v2 (CE-4), oráculo de terminación |
| `P5-TEAM-4P` | Mapeo `manoDelPartido` en 4P, rotación cíclica del repartidor, reinicio de revancha en `manoSeat=0`, Flor/Envido sin mezcla en 2v2 (CE-3, CE-13) |
| `P6-NET-ANTICHEAT-INVERSION` | Anti-cheat Host oculta cartas Host y mazo (CE-8), `aislarManoParaInvitado` es involución consistente |
| `P7-ROOM-SEQ` | Validación de código de sala Firebase (sin `.#$[]/`), guardia de secuencia monótona y segura ante `NaN` |
| `P8-XSS-MODALS` / `P8b` | `escapeHTML` y `sanitizeHTML` idempotentes frente a XSS (CE-9), preempción segura de modales (CE-10) |
| `P9-AI-TRUCO-MAZO` | Optimalidad de `obtenerMejorRespuesta`, Vale 4 nunca dobla mano monstruosa (CE-11), pago de Retruco/Vale 4 y castigo de Mazo (CE-14) |
| `P10-SNAPSHOT-GUARDS` | Round-trip completo de `exportarEstado`/`importarEstado` con `mazo` y copia profunda (CE-6), guardias de `jugarCarta` (CE-1, CE-2, CE-5) y botón Repartir |
| `P11-SOUND` | Claves de voz (incluyendo `no_quiero`), persistencia de mute y ausencia de TTS en `chat-message` |
| `P12-BOT-2V2` | Selección táctica simétrica de cartas en 2v2 para asientos 1, 2 y 3 (CE-14) |
