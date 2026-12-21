# Parte 2 — Un minero Stratum real en tu Mac Studio, paso a paso

Python 3.9+ y solo la librería estándar. Usa todos los núcleos, habla Stratum v1 con un pool
real y **verifica antes de minar cada trabajo que la recompensa vaya a tu dirección**.

> Expectativa honesta: Python en un Mac Studio hace del orden de decenas de MH/s. Un bloque real
> en solitario tardaría en promedio cientos de millones de años (ver paso 6). El objetivo es
> entender cómo funciona por dentro, no ganar plata. Pero si la lotería sale, cobrás vos.

```
parte2/
  stratum_lib.py      la librería: Stratum, coinbase, merkle, header, worker, verificación de pago
  pool_local.py       pool solo de juguete para practicar sin internet
  paso1_conectar.py   ver el protocolo crudo
  paso2_trabajo.py    decodificar un trabajo y armar el header a mano
  paso3_verificar.py  comprobar el armado contra bloques reales (génesis, bloque 170)
  paso4_minar.py      el minero completo
```

---

## Paso 0 — Preparar el Mac

```bash
python3 --version                       # 3.9+ (si no lo tenés: xcode-select --install, o brew install python)
sysctl -n machdep.cpu.brand_string      # ej. "Apple M2 Ultra"
sysctl -n hw.perflevel0.physicalcpu     # núcleos de rendimiento (P-cores)
sysctl -n hw.perflevel1.physicalcpu     # núcleos de eficiencia (E-cores)
git clone … && cd bitcoin-mining-lab/parte2
```

**Tu dirección.** Necesitás una dirección de recepción de una wallet **que controles vos**
(Sparrow, BlueWallet, una hardware wallet…). Para minar solo se usa la **dirección**: nunca
escribas la seed ni claves privadas en ningún lado. Evitá direcciones de depósito de exchanges:
algunas cambian, y algunos exchanges no acreditan pagos que vengan directo de una coinbase.

---

## Paso 1 — Hablar con un pool (Stratum)

**Stratum** es el protocolo entre minero y pool: JSON-RPC, un JSON por línea, sobre TCP.
Practicá primero contra el pool local (dos terminales):

```bash
# Terminal A
python3 pool_local.py
# Terminal B
python3 paso1_conectar.py --usuario TU_DIRECCION.macstudio
```

Vas a ver:
- `mining.subscribe`: el pool te asigna un **extranonce1**, bytes únicos de tu conexión, para que
  dos mineros nunca repitan trabajo.
- `mining.authorize`: tu usuario. **En un pool "solo" el usuario ES tu dirección** (`DIRECCION.worker`).
- `mining.set_difficulty`: la **dificultad de share**. Una *share* es un hash que cumple un
  target mucho más fácil que el de la red. Le sirve al pool para medir tu trabajo y a vos para
  comprobar que todo funciona.
- `mining.notify`: el **trabajo**, o sea los datos para armar un bloque candidato.

## Paso 2 — Del trabajo al header

```bash
python3 paso2_trabajo.py --usuario TU_DIRECCION.macstudio
```

1. **Coinbase** = `coinb1 | extranonce1 | extranonce2 | coinb2`. La coinbase es la primera
   transacción del bloque: crea los BTC nuevos (el **subsidio**, hoy 3,125 BTC) y cobra las
   comisiones de las demás transacciones. El pool la parte justo donde van los extranonces, y
   `extranonce2` lo variamos nosotros.
2. **¿A quién le paga?** El script decodifica los *outputs* de la coinbase y marca cuál es tu dirección.
3. **Merkle root**: `txid(coinbase)` combinado con la **rama de Merkle**, los hashes "hermanos"
   que manda el pool. No necesitás las miles de transacciones del bloque: con ~12 hashes alcanza.
4. **Header**: version, ntime y nbits llegan en hex big-endian y en el header van invertidos. El
   prevhash llega con cada palabra de 4 bytes invertida, una rareza histórica de Stratum.

## Paso 3 — Verificar contra bloques reales

```bash
python3 paso3_verificar.py
```

Arma el génesis y el bloque 170 por el mismo camino que un `mining.notify` y comprueba que dan
el hash oficial. También prueba que un error de tipeo en tu dirección se detecta por el
checksum. Si este paso da todo ✅, las shares que mandes a un pool real van a ser válidas.

## Paso 4 — Minar (primero en local)

```bash
python3 pool_local.py --comision 2                          # Terminal A
python3 paso4_minar.py --usuario TU_DIRECCION.macstudio     # Terminal B
```

- Arranca **un proceso por núcleo**. Python tiene GIL, así que los hilos no sirven para cálculo:
  se usa `multiprocessing`. Abrí el Monitor de Actividad y vas a ver N procesos `Python` al 100%.
- Cada worker usa un `extranonce2` distinto (i, i+N, i+2N…) y recorre los 2³² nonces. Así nunca
  dos núcleos hacen el mismo trabajo, que es el mismo mecanismo que usan los mineros reales.
- Antes de minar **cada** trabajo, verifica que ≥ `--pago-minimo` % (default 95) de la coinbase
  vaya a tu dirección. Si no, muestra a dónde va la plata y **no lo mina**.
- Cada share se verifica localmente antes de enviarse.

Para ver los otros casos:

```bash
python3 pool_local.py --dificultad-red 0.003   # "bloques" de juguete cada pocos segundos
python3 pool_local.py --estafa                 # el pool le paga a otro → el minero se niega
```

Probá también `--workers 1, 2, 4, …` y fijate cómo escala el hashrate. Los E-cores rinden menos
que los P-cores, así que la escala no es lineal hasta el final.

## Paso 5 — Pool solo real

```bash
caffeinate -i python3 paso4_minar.py --pool solo.ckpool.org:3333 --usuario TU_DIRECCION.macstudio
# o
caffeinate -i python3 paso4_minar.py --pool public-pool.io:21496 --usuario TU_DIRECCION.macstudio
```

(`caffeinate -i` evita que el Mac se duerma. Confirmá host y puerto en la web de cada pool: no
los pude probar desde acá.)

- **ckpool solo** se queda con un ~2% y el ~98% va a tu dirección. Con `--pago-minimo 95` pasa la
  verificación, y el minero te muestra el porcentaje exacto de cada trabajo.
- **public-pool** es open source y dice cobrar 0%.
- La dificultad de share mínima la decide el pool. Si te pone una alta, con decenas de MH/s una
  share puede tardar minutos u horas. Podés pedir una menor con `--sugerir-dificultad 1`, que
  algunos pools respetan y otros no.

### ¿Cómo sé que, si gano, los BTC van a mi wallet?

1. **Lo que garantiza la matemática.** La coinbase forma parte del merkle root, y el merkle root
   forma parte del header que hasheás. Si encontrás un hash válido, ese bloque *solo* es válido
   con esa coinbase. Nadie puede cambiar el destino del pago sin invalidar tu prueba de trabajo.
2. **Lo que verifica el minero.** Antes de hashear, comprueba que esa coinbase paga a tu
   dirección. Un pool tramposo que ponga su dirección es detectado y no se mina.
3. **Lo único que sigue dependiendo del pool.** Es él quien *publica* el bloque en la red. Un pool
   malicioso podría no publicarlo, aunque tampoco podría cobrarlo él. Para no depender de nadie,
   el paso siguiente es minar contra **tu propio nodo Bitcoin Core** con `getblocktemplate`, donde
   la coinbase la armás vos.
4. **Madurez.** La coinbase se puede gastar recién a las **100 confirmaciones** (~17 h).

## Paso 6 — Números

```bash
python3 ../mini_miner.py --estimar --hashrate <tu H/s total> --dificultad-red <dificultad actual>
```

Con dificultad ~150 T se necesitan ~6,4×10²³ hashes por bloque:

| minero | hashrate | tiempo medio por bloque |
|---|---:|---:|
| Mac Studio en Python (estimado, medilo) | ~50 MH/s | ~400 millones de años |
| Bitaxe Gamma | ~1,2 TH/s | ~17.000 años |
| Antminer S21 | ~200 TH/s | ~100 años |
| Toda la red | ~1 ZH/s | 10 minutos |

Medido en el contenedor Linux de 4 núcleos donde se probó: ~1,5 MH/s por núcleo, 6 MH/s en total.
