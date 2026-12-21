#!/usr/bin/env python3
"""
mini_miner.py — Mini-minero educativo de Bitcoin (solo librería estándar).

Modos:
    python3 mini_miner.py --verificar             # reconstruye bloques reales y valida el hash
    python3 mini_miner.py --zeros 5               # mina con 5 ceros hex al inicio
    python3 mini_miner.py --demo-avalancha        # efecto avalancha con nonces consecutivos
    python3 mini_miner.py --benchmark             # 3, 4, 5 y 6 ceros + tabla comparativa
    python3 mini_miner.py --estimar --hashrate 1.2e6   # solo la estimación vs. red real

Sin argumentos: verifica el bloque génesis, mina con 4 ceros y estima.
Ver README.md para la explicación de cada concepto.
"""

from __future__ import annotations

import argparse
import hashlib
import math
import os
import struct
import sys
import time
from dataclasses import dataclass, replace

# ---------------------------------------------------------------------------
# Constantes y supuestos (¡revisalos!)
# ---------------------------------------------------------------------------

# Dificultad de la red. VALOR APROXIMADO: no lo pude consultar en vivo desde acá.
# Buscá el valor actual en https://mempool.space/graphs/mining/hashrate-difficulty
# (o `bitcoin-cli getdifficulty`) y pasalo con --dificultad-red.
DIFICULTAD_RED_APROX = 1.5e14  # ~150 T

# Hashrate de un Bitaxe. Depende del modelo y del overclock:
#   Bitaxe Ultra (BM1366) ~0.5 TH/s · Supra (BM1368) ~0.6-0.7 TH/s · Gamma (BM1370) ~1.2 TH/s
BITAXE_THS_DEFAULT = 1.2

SEGUNDOS_POR_ANIO = 365.25 * 24 * 3600
EDAD_UNIVERSO_ANIOS = 13.8e9

# Target de "dificultad 1": el más fácil que permite el protocolo (bits = 0x1d00ffff).
# La dificultad de un bloque se define como DIFF1_TARGET / target_del_bloque.
DIFF1_BITS = 0x1D00FFFF

# Si la terminal soporta colores, resaltamos los ceros iniciales de los hashes.
TTY = sys.stdout.isatty()
VERDE = "\x1b[32;1m" if TTY else ""
GRIS = "\x1b[90m" if TTY else ""
RESET = "\x1b[0m" if TTY else ""


# ---------------------------------------------------------------------------
# Primitivas criptográficas y de formato
# ---------------------------------------------------------------------------

def sha256d(data: bytes) -> bytes:
    """Doble SHA-256: SHA256(SHA256(data)). Es la función de hash de Bitcoin.

    Devuelve los 32 bytes en el orden "interno" (el que sale de hashlib).
    """
    return hashlib.sha256(hashlib.sha256(data).digest()).digest()


def interno_a_display(h: bytes) -> str:
    """Bitcoin interpreta los 32 bytes del hash como un entero little-endian.
    Los exploradores muestran ese entero en big-endian (más significativo primero),
    por eso el hex que ves en mempool.space es el digest con los bytes invertidos."""
    return h[::-1].hex()


def display_a_interno(hex_display: str) -> bytes:
    """Inverso de interno_a_display: del hex de un explorador a bytes para el header."""
    b = bytes.fromhex(hex_display)
    if len(b) != 32:
        raise ValueError("un hash de Bitcoin tiene 32 bytes (64 caracteres hex)")
    return b[::-1]


def hash_como_entero(h: bytes) -> int:
    """El valor numérico que se compara contra el target."""
    return int.from_bytes(h, "little")


def bits_a_target(bits: int) -> int:
    """Decodifica el formato compacto 'bits' (nBits) a un target de 256 bits.

    bits = 0xEEMMMMMM  ->  target = MMMMMM * 256^(EE - 3)
    (un "float" casero: 1 byte de exponente en base 256 y 3 bytes de mantisa).
    """
    exponente = bits >> 24
    mantisa = bits & 0x007FFFFF  # el bit 0x00800000 sería "signo": nunca se usa
    if exponente <= 3:
        return mantisa >> (8 * (3 - exponente))
    return mantisa << (8 * (exponente - 3))


def target_a_bits(target: int) -> int:
    """Codifica un target en formato compacto (pierde precisión: redondea hacia abajo)."""
    tam = (target.bit_length() + 7) // 8
    if tam <= 3:
        mantisa = target << (8 * (3 - tam))
    else:
        mantisa = target >> (8 * (tam - 3))
    if mantisa & 0x00800000:  # evitar que la mantisa se lea como negativa
        mantisa >>= 8
        tam += 1
    return (tam << 24) | mantisa


def ceros_a_target(ceros: int) -> int:
    """'N ceros hex al inicio' == hash < 16^(64-N) == hash <= 2^(256-4N) - 1.
    Cada cero hex son 4 bits, así que cada cero extra divide el target por 16."""
    if not 1 <= ceros <= 63:
        raise ValueError("--zeros debe estar entre 1 y 63")
    return (1 << (256 - 4 * ceros)) - 1


def dificultad_de_target(target: int) -> float:
    return bits_a_target(DIFF1_BITS) / target


def resaltar_ceros(hex_display: str) -> str:
    sin_ceros = hex_display.lstrip("0")
    n = len(hex_display) - len(sin_ceros)
    return f"{VERDE}{'0' * n}{RESET}{sin_ceros}"


def fmt_hashrate(hs: float) -> str:
    for unidad in ["H/s", "kH/s", "MH/s", "GH/s", "TH/s", "PH/s", "EH/s", "ZH/s"]:
        if abs(hs) < 1000:
            return f"{hs:,.2f} {unidad}"
        hs /= 1000
    return f"{hs:,.2f} YH/s"


def fmt_duracion(seg: float) -> str:
    if seg < 1:
        return f"{seg * 1000:.1f} ms"
    if seg < 120:
        return f"{seg:.2f} s"
    if seg < 7200:
        return f"{seg / 60:.1f} min"
    if seg < 3 * 86400:
        return f"{seg / 3600:.1f} h"
    if seg < SEGUNDOS_POR_ANIO:
        return f"{seg / 86400:.1f} días"
    anios = seg / SEGUNDOS_POR_ANIO
    if anios < 1e6:
        return f"{anios:,.1f} años"
    texto = f"{anios:.3g} años"
    if anios > EDAD_UNIVERSO_ANIOS / 100:
        texto += f" (≈ {anios / EDAD_UNIVERSO_ANIOS:.3g} × la edad del universo)"
    return texto


def fmt_cientifico(n: float) -> str:
    return f"{n:,.0f}" if n < 1e12 else f"{n:.3e}"


# ---------------------------------------------------------------------------
# El header de bloque (80 bytes)
# ---------------------------------------------------------------------------

# Layout: version(4) | prev_block_hash(32) | merkle_root(32) | timestamp(4) | bits(4) | nonce(4)
# '<' = little-endian sin padding. Los hashes van como 32 bytes crudos en orden interno.
HEADER_STRUCT = struct.Struct("<I32s32sIII")
assert HEADER_STRUCT.size == 80


@dataclass
class BlockHeader:
    version: int            # versión / señalización de soft-forks (BIP9)
    prev_block_hash: str    # hash del bloque anterior, en formato "explorador"
    merkle_root: str        # raíz del árbol de Merkle de las transacciones
    timestamp: int          # segundos Unix (uint32)
    bits: int               # target codificado en formato compacto
    nonce: int              # el número que el minero va variando (uint32)

    def serializar(self) -> bytes:
        return HEADER_STRUCT.pack(
            self.version,
            display_a_interno(self.prev_block_hash),
            display_a_interno(self.merkle_root),
            self.timestamp,
            self.bits,
            self.nonce,
        )

    @classmethod
    def deserializar(cls, raw: bytes) -> "BlockHeader":
        v, prev, merkle, ts, bits, nonce = HEADER_STRUCT.unpack(raw)
        return cls(v, interno_a_display(prev), interno_a_display(merkle), ts, bits, nonce)

    def hash_display(self) -> str:
        return interno_a_display(sha256d(self.serializar()))

    def target(self) -> int:
        return bits_a_target(self.bits)

    def imprimir_campos(self) -> None:
        raw = self.serializar()
        filas = [
            ("version", 0, 4, f"{self.version} (0x{self.version:08x})"),
            ("prev_block_hash", 4, 32, self.prev_block_hash),
            ("merkle_root", 36, 32, self.merkle_root),
            ("timestamp", 68, 4,
             f"{self.timestamp} = {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime(self.timestamp))}"),
            ("bits", 72, 4, f"0x{self.bits:08x}"),
            ("nonce", 76, 4, f"{self.nonce} (0x{self.nonce:08x})"),
        ]
        print(f"  {'campo':<16} {'offset':>6} {'bytes':>5}  valor  →  bytes en el header (hex)")
        for nombre, off, tam, valor in filas:
            print(f"  {nombre:<16} {off:>6} {tam:>5}  {valor}")
            print(f"  {'':<16} {'':>6} {'':>5}  {GRIS}→ {raw[off:off + tam].hex()}{RESET}")


# ---------------------------------------------------------------------------
# PARTE 1.2 — Verificación contra bloques reales
# ---------------------------------------------------------------------------

BLOQUES_CONOCIDOS = [
    {
        "nombre": "Bloque génesis (altura 0, 3-ene-2009)",
        "header": BlockHeader(
            version=1,
            prev_block_hash="00" * 32,  # no tiene bloque anterior
            merkle_root="4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
            timestamp=1231006505,
            bits=0x1D00FFFF,
            nonce=2083236893,
        ),
        "hash_oficial": "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
    },
    {
        "nombre": "Bloque 125552 (ejemplo clásico de la wiki de Bitcoin)",
        "header": BlockHeader(
            version=1,
            prev_block_hash="00000000000008a3a41b85b8b29ad444def299fee21793cd8b9e567eab02cd81",
            merkle_root="2b12fcf1b09288fcaff797d71e950e71ae42b91e8bdb2304758dfcffc2b620e3",
            timestamp=1305998791,
            bits=0x1A44B9F2,
            nonce=2504433986,
        ),
        "hash_oficial": "00000000000000001e8d6829a8a21adc5d38d0a473b144b6765798e61f98bd1d",
    },
]


def verificar(todos: bool = True) -> bool:
    print("=" * 78)
    print("VERIFICACIÓN: reconstruimos headers reales y comparamos con el hash oficial")
    print("=" * 78)
    ok_global = True
    bloques = BLOQUES_CONOCIDOS if todos else BLOQUES_CONOCIDOS[:1]
    for b in bloques:
        h: BlockHeader = b["header"]
        raw = h.serializar()
        primer = hashlib.sha256(raw).digest()
        segundo = hashlib.sha256(primer).digest()
        calculado = interno_a_display(segundo)
        ok = calculado == b["hash_oficial"]
        ok_global &= ok

        print(f"\n▶ {b['nombre']}")
        h.imprimir_campos()
        print(f"\n  header (80 bytes):\n  {GRIS}{raw.hex()}{RESET}")
        print(f"  SHA-256 #1           : {primer.hex()}")
        print(f"  SHA-256 #2 (interno) : {segundo.hex()}")
        print(f"  invertido (display)  : {resaltar_ceros(calculado)}")
        print(f"  hash oficial         : {resaltar_ceros(b['hash_oficial'])}")
        print(f"  ¿coinciden?          : {'✅ SÍ' if ok else '❌ NO'}")

        target = h.target()
        valor = hash_como_entero(segundo)
        print(f"  target (de bits)     : {target:064x}")
        print(f"  ¿hash <= target?     : {'✅ prueba de trabajo válida' if valor <= target else '❌'}"
              f"  (dificultad del bloque: {dificultad_de_target(target):,.2f})")
        # ida y vuelta: deserializar debe devolver exactamente el mismo header
        assert BlockHeader.deserializar(raw) == h
    print()
    return ok_global


# ---------------------------------------------------------------------------
# PARTE 1.3/1.4/1.5 — Bucle de minería
# ---------------------------------------------------------------------------

def header_de_prueba(ceros: int, sal: str = "") -> BlockHeader:
    """Un header 'de juguete' encima del génesis. El merkle_root lo inventamos
    hasheando un texto (en un bloque real sale de las transacciones)."""
    merkle = interno_a_display(sha256d(f"mini-miner educativo {sal} {time.time_ns()}".encode()))
    return BlockHeader(
        version=0x20000000,  # versión típica actual (bits de señalización BIP9)
        prev_block_hash=BLOQUES_CONOCIDOS[0]["hash_oficial"],
        merkle_root=merkle,
        timestamp=int(time.time()),
        bits=target_a_bits(ceros_a_target(ceros)),
        nonce=0,
    )


@dataclass
class Resultado:
    header: BlockHeader
    hash_hex: str
    intentos: int
    segundos: float

    @property
    def hashrate(self) -> float:
        return self.intentos / self.segundos if self.segundos > 0 else 0.0


class PanelEnVivo:
    """Dibuja el estado de la minería. En una terminal reescribe las mismas líneas;
    si la salida va a un archivo, imprime una línea cada pocos segundos."""

    LINEAS = 5

    def __init__(self, ceros: int, activo: bool):
        self.ceros = ceros
        self.activo = activo
        self.dibujado = False
        self.ultimo_plano = 0.0

    def actualizar(self, nonce, ts, hash_actual, intentos, transcurrido, mejor_hash, mejor_nonce):
        if not self.activo:
            return
        hs = intentos / transcurrido if transcurrido > 0 else 0
        if TTY:
            if self.dibujado:
                sys.stdout.write(f"\x1b[{self.LINEAS}F")  # volver N líneas arriba
            lineas = [
                f"  nonce actual : {nonce:>12,}   timestamp: {ts}",
                f"  hash actual  : {resaltar_ceros(hash_actual)}",
                f"  mejor hash   : {resaltar_ceros(mejor_hash)}  (nonce {mejor_nonce:,})",
                f"  hashrate     : {fmt_hashrate(hs):>14}   intentos: {intentos:,}",
                f"  transcurrido : {transcurrido:8.2f} s   objetivo: {self.ceros} ceros "
                f"(esperado ~{16 ** self.ceros:,} intentos)",
            ]
            sys.stdout.write("".join(f"\x1b[2K{l}\n" for l in lineas))
            sys.stdout.flush()
            self.dibujado = True
        elif transcurrido - self.ultimo_plano >= 2:
            self.ultimo_plano = transcurrido
            print(f"  nonce={nonce:,} hash={hash_actual} {fmt_hashrate(hs)} mejor={mejor_hash}", flush=True)


def minar(header: BlockHeader, ceros: int, en_vivo: bool = True, refresco: float = 0.25) -> Resultado:
    """Prueba nonces hasta que SHA256d(header) <= target.

    Optimización 'midstate' (la misma que usan los ASICs): SHA-256 procesa la entrada
    en bloques de 64 bytes. Los primeros 64 bytes del header (version, prev hash y
    28 bytes del merkle root) NO cambian al variar el nonce, así que hasheamos ese
    bloque una sola vez y por cada nonce solo procesamos los 16 bytes restantes.
    """
    target = ceros_a_target(ceros)
    raw = header.serializar()
    midstate = hashlib.sha256(raw[:64])
    cola_fija = raw[64:72]  # últimos 4 bytes del merkle root + timestamp
    bits_bytes = raw[72:76]
    sha256 = hashlib.sha256
    pack_u32 = struct.Struct("<I").pack
    from_bytes = int.from_bytes

    nonce = header.nonce
    timestamp = header.timestamp
    intentos = 0
    mejor = 1 << 256
    mejor_digest = b"\xff" * 32
    mejor_nonce = 0
    ultimo_digest = mejor_digest

    panel = PanelEnVivo(ceros, en_vivo)
    t0 = time.perf_counter()
    proximo_refresco = t0
    prefijo_cola = cola_fija + bits_bytes

    while True:
        h = midstate.copy()
        h.update(prefijo_cola + pack_u32(nonce))
        digest = sha256(h.digest()).digest()
        intentos += 1
        valor = from_bytes(digest, "little")
        if valor < mejor:
            mejor, mejor_digest, mejor_nonce = valor, digest, nonce
            if valor <= target:
                break

        nonce += 1
        if nonce > 0xFFFFFFFF:
            # Se agotaron los 2^32 nonces. En la vida real el minero cambia el
            # "extranonce" de la coinbase (=> nuevo merkle root) o el timestamp.
            nonce = 0
            timestamp += 1
            cola_fija = raw[64:68] + pack_u32(timestamp)
            prefijo_cola = cola_fija + bits_bytes

        if (intentos & 0x1FFF) == 0:  # mirar el reloj cada 8192 hashes, no en cada uno
            ahora = time.perf_counter()
            if ahora >= proximo_refresco:
                proximo_refresco = ahora + refresco
                ultimo_digest = digest
                panel.actualizar(nonce, timestamp, interno_a_display(ultimo_digest), intentos,
                                 ahora - t0, interno_a_display(mejor_digest), mejor_nonce)

    segundos = time.perf_counter() - t0
    hash_hex = interno_a_display(digest)
    panel.actualizar(nonce, timestamp, hash_hex, intentos, segundos, hash_hex, nonce)

    ganador = replace(header, nonce=nonce, timestamp=timestamp)
    # Verificación independiente: recalcular desde cero, sin midstate.
    assert ganador.hash_display() == hash_hex, "el midstate y el cálculo completo no coinciden"
    return Resultado(ganador, hash_hex, intentos, segundos)


def modo_minar(ceros: int) -> Resultado:
    target = ceros_a_target(ceros)
    header = header_de_prueba(ceros)
    print("=" * 78)
    print(f"MINANDO con {ceros} ceros hex al inicio")
    print("=" * 78)
    print(f"  target          : {target:064x}")
    print(f"  bits (compacto) : 0x{header.bits:08x}  → dificultad equivalente {dificultad_de_target(target):.3e}")
    print(f"  probabilidad por intento: 1/{16 ** ceros:,}\n")
    print("  Header de partida:")
    header.imprimir_campos()
    print()

    r = minar(header, ceros)

    print("\n🎉 ¡Bloque encontrado!")
    print(f"  nonce ganador : {r.header.nonce:,} (0x{r.header.nonce:08x})")
    print(f"  hash          : {resaltar_ceros(r.hash_hex)}")
    print(f"  intentos      : {r.intentos:,}  (esperado en promedio: {16 ** ceros:,})")
    print(f"  tiempo total  : {fmt_duracion(r.segundos)}")
    print(f"  hashrate medio: {fmt_hashrate(r.hashrate)}")
    print(f"  header final  : {GRIS}{r.header.serializar().hex()}{RESET}")
    print("  (verificado: el doble SHA-256 del header completo da exactamente ese hash)\n")
    return r


# ---------------------------------------------------------------------------
# PARTE 1.6 — Efecto avalancha
# ---------------------------------------------------------------------------

def bits_distintos(a: bytes, b: bytes) -> int:
    return bin(int.from_bytes(a, "big") ^ int.from_bytes(b, "big")).count("1")


def modo_avalancha(desde: int, cantidad: int) -> None:
    print("=" * 78)
    print("EFECTO AVALANCHA: mismo header, solo cambia el nonce")
    print("=" * 78)
    base = header_de_prueba(4, sal="avalancha")
    previo_raw = previo_hash = None
    print(f"  {'nonce':>8}  {'nonce en el header':<18}  {'Δbits in':>8}  "
          f"{'hash (display)':<64}  {'Δbits out':>9}  {'Δhex':>4}")
    for n in range(desde, desde + cantidad):
        raw = replace(base, nonce=n).serializar()
        d = sha256d(raw)
        hx = interno_a_display(d)
        if previo_raw is None:
            din = dout = dhex = "-"
        else:
            din = bits_distintos(raw, previo_raw)
            dout = bits_distintos(d, previo_hash)
            ph = interno_a_display(previo_hash)
            dhex = sum(1 for x, y in zip(hx, ph) if x != y)
        print(f"  {n:>8}  {raw[76:].hex():<18}  {din!s:>8}  {hx}  {dout!s:>9}  {dhex!s:>4}")
        previo_raw, previo_hash = raw, d
    print("\n  Δbits in : bits que cambiaron en los 80 bytes de entrada respecto a la fila anterior")
    print("  Δbits out: bits que cambiaron en los 256 bits del hash (lo esperable es ~128, o sea 50%)")
    print("  Δhex     : caracteres hex distintos de 64 (lo esperable es ~60, porque cada uno")
    print("             coincide por azar con probabilidad 1/16)")
    print("  → No hay forma de 'acercarse' al target: cada nonce es una tirada de dados nueva.\n")


# ---------------------------------------------------------------------------
# PARTE 1.7 — Benchmark
# ---------------------------------------------------------------------------

def modo_benchmark(niveles: list[int], repeticiones: int) -> float:
    print("=" * 78)
    print(f"BENCHMARK: niveles {niveles}, {repeticiones} repetición(es) por nivel")
    print("=" * 78)
    filas = []
    total_intentos = 0
    total_seg = 0.0
    for ceros in niveles:
        intentos = 0
        seg = 0.0
        for rep in range(repeticiones):
            print(f"\n▶ {ceros} ceros — corrida {rep + 1}/{repeticiones}")
            r = minar(header_de_prueba(ceros, sal=f"bench{ceros}-{rep}"), ceros)
            print(f"  ✔ nonce {r.header.nonce:,} · {r.intentos:,} intentos · {fmt_duracion(r.segundos)}")
            intentos += r.intentos
            seg += r.segundos
        filas.append((ceros, intentos / repeticiones, seg / repeticiones))
        total_intentos += intentos
        total_seg += seg

    print("\n" + "-" * 78)
    print(f"  {'ceros':>5} {'esperado':>14} {'intentos reales':>16} {'tiempo':>12} "
          f"{'×tiempo vs ant.':>15} {'×intentos vs ant.':>17}")
    previo = None
    for ceros, intentos, seg in filas:
        if previo:
            xt = f"×{seg / previo[2]:.1f}" if previo[2] > 0 else "-"
            xi = f"×{intentos / previo[1]:.1f}" if previo[1] > 0 else "-"
        else:
            xt = xi = "-"
        print(f"  {ceros:>5} {16 ** ceros:>14,} {intentos:>16,.0f} {fmt_duracion(seg):>12} {xt:>15} {xi:>17}")
        previo = (ceros, intentos, seg)
    print("-" * 78)
    print("  Teoría: cada cero extra multiplica el trabajo ESPERADO por 16.")
    print("  En la práctica cada corrida es aleatoria (distribución geométrica, desvío ≈ media),")
    print("  así que con una sola corrida los ratios pueden salir ×3 o ×40. Usá --repeticiones 5")
    print("  para que el promedio se acerque a ×16.")
    hs = total_intentos / total_seg
    print(f"  Hashrate medido en todo el benchmark: {fmt_hashrate(hs)}\n")
    return hs


# ---------------------------------------------------------------------------
# PARTE 1.8 — ¿Cuánto tardaría con la red real?
# ---------------------------------------------------------------------------

def modo_estimar(hashrate_cpu: float, dificultad: float, bitaxe_ths: float, dificultad_es_default: bool) -> None:
    print("=" * 78)
    print("ESTIMACIÓN: minar un bloque REAL de Bitcoin en solitario")
    print("=" * 78)
    hashes_esperados = dificultad * 2 ** 32  # = 2^256 / (target+1), aprox.
    hashrate_red = hashes_esperados / 600    # la red ajusta para 1 bloque cada ~10 min
    target = bits_a_target(DIFF1_BITS) / dificultad
    ceros_equiv = 64 - math.log(target, 16)
    nucleos = os.cpu_count() or 1
    bitaxe = bitaxe_ths * 1e12

    print(f"  Dificultad de la red : {dificultad:.4e}"
          + ("  ⚠️  VALOR APROXIMADO — pasá el real con --dificultad-red" if dificultad_es_default else ""))
    print(f"  Hashes esperados por bloque = dificultad × 2^32 = {hashes_esperados:.3e}")
    print(f"  Equivale a ~{ceros_equiv:.1f} ceros hex al inicio del hash")
    print(f"  Hashrate total de la red implícito (bloque cada 600 s): {fmt_hashrate(hashrate_red)}\n")

    candidatos = [
        ("Tu CPU, Python, 1 núcleo (medido)", hashrate_cpu),
        (f"Tu CPU, Python, {nucleos} núcleos (×{nucleos}, ideal)", hashrate_cpu * nucleos),
        (f"Bitaxe (~{bitaxe_ths:g} TH/s)", bitaxe),
    ]
    print(f"  {'minero':<40} {'hashrate':>14} {'tiempo medio por bloque':>48}")
    for nombre, hs in candidatos:
        print(f"  {nombre:<40} {fmt_hashrate(hs):>14} {fmt_duracion(hashes_esperados / hs):>48}")

    print("\n  Probabilidad de encontrar AL MENOS un bloque (minería solo, proceso de Poisson):")
    print(f"  {'minero':<40} {'en 1 día':>14} {'en 1 año':>14} {'por bloque de la red':>22}")
    for nombre, hs in candidatos:
        lam_dia = hs * 86400 / hashes_esperados
        p_dia = -math.expm1(-lam_dia)
        p_anio = -math.expm1(-lam_dia * 365.25)
        p_bloque = hs / hashrate_red
        print(f"  {nombre:<40} {p_dia:>14.3e} {p_anio:>14.3e} {p_bloque:>22.3e}")

    print(f"\n  El Bitaxe es ~{bitaxe / hashrate_cpu:,.0f}× más rápido que tu Python de 1 núcleo,")
    print(f"  y aun así es el {bitaxe / hashrate_red:.2e} del hashrate de la red.")
    print("  Por eso el minero hogareño hace 'lotería' (solo mining) o se une a un pool.\n")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Mini-minero educativo de Bitcoin (stdlib only)")
    p.add_argument("--zeros", type=int, default=4, help="ceros hex requeridos al inicio del hash (default 4)")
    p.add_argument("--verificar", action="store_true", help="solo verificar headers de bloques reales")
    p.add_argument("--demo-avalancha", action="store_true", help="mostrar efecto avalancha")
    p.add_argument("--avalancha-desde", type=int, default=1000, help="primer nonce de la demo (default 1000)")
    p.add_argument("--avalancha-cantidad", type=int, default=10, help="cantidad de nonces (default 10)")
    p.add_argument("--benchmark", action="store_true", help="minar con 3,4,5,6 ceros y comparar")
    p.add_argument("--niveles", type=str, default="3,4,5,6", help="niveles del benchmark (default 3,4,5,6)")
    p.add_argument("--repeticiones", type=int, default=1, help="corridas por nivel en el benchmark")
    p.add_argument("--estimar", action="store_true", help="solo estimar contra la red real")
    p.add_argument("--hashrate", type=float, help="H/s a usar en --estimar (si no, se mide 2 s)")
    p.add_argument("--dificultad-red", type=float, default=None,
                   help=f"dificultad actual de la red (default aprox. {DIFICULTAD_RED_APROX:.3g})")
    p.add_argument("--bitaxe-ths", type=float, default=BITAXE_THS_DEFAULT,
                   help=f"hashrate del Bitaxe en TH/s (default {BITAXE_THS_DEFAULT})")
    p.add_argument("--sin-estimacion", action="store_true", help="no mostrar la estimación final")
    a = p.parse_args(argv)

    dificultad = a.dificultad_red or DIFICULTAD_RED_APROX
    es_default = a.dificultad_red is None

    if a.verificar:
        return 0 if verificar() else 1

    if a.demo_avalancha:
        modo_avalancha(a.avalancha_desde, a.avalancha_cantidad)
        return 0

    if a.estimar:
        hs = a.hashrate
        if hs is None:
            print("Midiendo el hashrate de tu CPU durante ~2 s (1 núcleo)...")
            hs = medir_hashrate(2.0)
            print(f"  → {fmt_hashrate(hs)}\n")
        modo_estimar(hs, dificultad, a.bitaxe_ths, es_default)
        return 0

    if a.benchmark:
        niveles = [int(x) for x in a.niveles.split(",") if x.strip()]
        hs = modo_benchmark(niveles, max(1, a.repeticiones))
    else:
        if not verificar(todos=False):
            print("❌ La verificación falló: el header está mal construido.")
            return 1
        hs = modo_minar(a.zeros).hashrate

    if not a.sin_estimacion:
        modo_estimar(hs, dificultad, a.bitaxe_ths, es_default)
    return 0


def medir_hashrate(segundos: float) -> float:
    """Mide H/s corriendo el mismo bucle optimizado (midstate) durante `segundos`."""
    raw = header_de_prueba(4).serializar()
    mid = hashlib.sha256(raw[:64])
    cola = raw[64:76]
    sha256 = hashlib.sha256
    pack = struct.Struct("<I").pack
    n = 0
    t0 = time.perf_counter()
    fin = t0 + segundos
    while True:
        for _ in range(8192):
            h = mid.copy()
            h.update(cola + pack(n))
            int.from_bytes(sha256(h.digest()).digest(), "little")
            n += 1
        if time.perf_counter() >= fin:
            break
    return n / (time.perf_counter() - t0)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrumpido.")
        sys.exit(130)
