# Laboratorio de minería de Bitcoin — Parte 1: mini-minero educativo

Python 3.8+ y solo la librería estándar (`hashlib`, `struct`, `argparse`). Sin dependencias.

```bash
python3 mini_miner.py                    # verifica el génesis, mina con 4 ceros y estima
python3 mini_miner.py --verificar        # reconstruye 2 bloques reales y compara el hash
python3 mini_miner.py --zeros 6          # mina con 6 ceros hex (~16 M intentos)
python3 mini_miner.py --demo-avalancha   # nonces 1000, 1001, 1002... uno al lado del otro
python3 mini_miner.py --benchmark --repeticiones 3
python3 mini_miner.py --estimar --dificultad-red <valor actual> --bitaxe-ths 1.2
```

> ⚠️ **Dificultad de la red:** el valor por defecto (`1.5e14`, ~150 T) es **aproximado**:
> no lo pude consultar en vivo. Mirá el valor actual en mempool.space (Mining → Difficulty)
> o con `bitcoin-cli getdifficulty` y pasalo con `--dificultad-red`.
> El Bitaxe por defecto es un **Gamma de ~1.2 TH/s**; cambialo con `--bitaxe-ths` (Ultra ≈ 0.5, Supra ≈ 0.65).

---

## Los conceptos, en el orden en que aparecen

**Bloque.** Bitcoin es una lista enlazada de bloques. Cada bloque = un **header** de 80 bytes
+ una lista de transacciones. Solo el header se hashea para la minería; las transacciones
entran al header de forma indirecta a través del *merkle root*.

**Hash / SHA-256.** Función que lleva cualquier entrada a 32 bytes, determinística, imposible de
invertir y sin correlación visible entre entradas parecidas. Bitcoin usa **doble SHA-256**
(`SHA256(SHA256(x))`), originalmente como defensa contra ataques de extensión de longitud.

**Los 6 campos del header** (todos little-endian):

| offset | bytes | campo | qué es |
|---:|---:|---|---|
| 0 | 4 | `version` | versión del bloque; hoy sus bits se usan para señalizar soft-forks (BIP9), por eso vale `0x20000000`. |
| 4 | 32 | `prev_block_hash` | hash del bloque anterior. Es lo que **encadena** los bloques: cambiar un bloque viejo cambia su hash y rompe todos los siguientes. |
| 36 | 32 | `merkle_root` | raíz del **árbol de Merkle**: se hashean las transacciones de a pares, hasta quedar un solo hash. Un cambio en cualquier transacción cambia la raíz. |
| 68 | 4 | `timestamp` | segundos Unix. La red lo acepta con cierta tolerancia (> mediana de los últimos 11 bloques, < 2 h en el futuro). |
| 72 | 4 | `bits` | el **target** en formato compacto (ver abajo). |
| 76 | 4 | `nonce` | "number used once": el número de 32 bits que el minero varía. |

**Byte order invertido de los hashes.** El hash se interpreta como un entero de 256 bits
*little-endian*. Los exploradores lo muestran como número (big-endian), así que el hex de
mempool.space es el digest con los bytes al revés. Por eso los ceros del hash del génesis
(`000000000019d6...`) aparecen **al final** del digest crudo (`...6190000000000`).
El mismo criterio aplica a `prev_block_hash` y `merkle_root` dentro del header: se escriben al revés
de cómo los ves en un explorador. `--verificar` muestra los bytes exactos de cada campo.

**Target y Proof of Work.** Un bloque es válido si `SHA256d(header) <= target`, comparados como
enteros. Como el hash es impredecible, la única forma de lograrlo es probar y probar:
eso es la **prueba de trabajo** (*proof of work*). Quien la presenta demuestra que gastó, en
promedio, `2^256 / target` hashes. Verificarla, en cambio, cuesta un solo hash.

**`bits` (formato compacto).** `0xEEMMMMMM` → `target = MMMMMM × 256^(EE−3)`. Un "float" casero de
4 bytes. Ejemplo: génesis `0x1d00ffff` → `0x00000000ffff0000...`.

**Dificultad.** `dificultad = target_dificultad_1 / target_actual`, donde la dificultad 1 es la del
génesis. Hashes esperados por bloque ≈ `dificultad × 2^32`. Cada 2016 bloques (~2 semanas) la
red ajusta el target para que, con el hashrate que haya, salga **un bloque cada ~10 minutos**.

**"N ceros hex" (nuestra dificultad de juguete).** Pedir N ceros iniciales = `hash < 16^(64−N)`.
Cada cero son 4 bits → cada cero extra divide el target por 16 → **multiplica por 16 el trabajo
esperado**. Es una simplificación: la red real ajusta el target con granularidad fina, no de a ×16.

**Hashrate.** Hashes por segundo (H/s, kH/s, MH/s, GH/s, TH/s, PH/s, EH/s, ZH/s).

**Midstate.** SHA-256 procesa en bloques de 64 bytes. Los primeros 64 bytes del header no cambian
al mover el nonce, así que se hashean una vez y se reutiliza el estado interno
(`hashlib.sha256(...).copy()`). Los ASICs hacen exactamente esto; acá da ~30% más velocidad.

**Extranonce y coinbase.** El nonce solo tiene 2^32 ≈ 4.300 millones de valores, que un Bitaxe
agota en milisegundos. Para seguir, el minero cambia el **extranonce**: bytes libres dentro de la
**transacción coinbase** (la primera transacción del bloque, la que le paga la recompensa al
minero) → cambia el merkle root → nuevo espacio de 2^32 nonces. Este programa, por simplicidad,
incrementa el timestamp cuando el nonce da la vuelta.

**Efecto avalancha.** Cambiar 1 bit de la entrada cambia ~50% de los bits del hash (~128 de 256).
No existe "estar cerca": el nonce 1001 no se parece en nada al 1000. Eso hace que la minería sea
pura fuerza bruta y que la cantidad de intentos siga una **distribución geométrica** (su desvío
estándar es del orden de la media: por eso el benchmark a veces da ×5 y a veces ×90).

**Minería solo vs. pool.** Encontrar un bloque es un proceso de Poisson: tu probabilidad por bloque
es `tu_hashrate / hashrate_de_la_red`. Los pools reparten la recompensa entre muchos mineros según
cuántos "shares" (hashes que cumplen un target más fácil) aportó cada uno, para que el ingreso sea
regular en lugar de una lotería.

---

## Resultados de referencia (contenedor Linux de 4 núcleos, Python 3.13)

- Verificación: génesis y bloque 125552 dan exactamente el hash oficial.
- Hashrate: **~0.8–1.1 MH/s** por núcleo.
- Benchmark de una corrida: 3 ceros 3 ms · 4 ceros 0.28 s · 5 ceros 1.5 s · 6 ceros 30 s.
- Con dificultad ~150 T: tu Python tardaría en promedio **~2×10¹⁰ años** (más que la edad del
  universo); un Bitaxe de 1.2 TH/s, **~17.000 años** (≈ 6×10⁻⁵ de probabilidad por año).

---

## Parte 2 — Minero Stratum real (multi-núcleo, pago verificado)

Ver [`parte2/PASO_A_PASO.md`](parte2/PASO_A_PASO.md): conexión a un pool por Stratum, armado de
coinbase → merkle root → header, minería con todos los núcleos, y verificación de que la
recompensa le paga a tu dirección antes de minar cada trabajo.
