"""
stratum_lib.py — Todo lo que necesita un minero real, en un solo archivo (stdlib only).

Secciones (en el orden en que las usa un minero):
  A. Utilidades de bytes / hashing / targets
  B. Cliente Stratum v1 (JSON-RPC sobre TCP)
  C. El "trabajo" (mining.notify) → coinbase → merkle root → header
  D. El worker de minería (un proceso por núcleo)

Los scripts paso1..paso4 usan esto de a poco. Ver PASO_A_PASO.md.
"""

from __future__ import annotations

import hashlib
import json
import queue
import socket
import struct
import threading
import time
from dataclasses import dataclass, field

# ===========================================================================
# A. Utilidades
# ===========================================================================

# Target de "dificultad 1" que usan los pools para las shares (el del génesis, bits 0x1d00ffff).
DIFF1_TARGET = 0xFFFF << 208  # 0x00000000FFFF0000000000...

U32 = struct.Struct("<I")


def sha256d(b: bytes) -> bytes:
    return hashlib.sha256(hashlib.sha256(b).digest()).digest()


def a_display(h: bytes) -> str:
    """Bytes internos de un hash → hex como lo muestran los exploradores."""
    return h[::-1].hex()


def de_display(hx: str) -> bytes:
    return bytes.fromhex(hx)[::-1]


def invertir_palabras32(b: bytes) -> bytes:
    """Invierte los bytes DENTRO de cada palabra de 4 bytes (no el orden de las palabras).
    Es la rareza histórica de Stratum con el prevhash (ver Trabajo.prevhash_interno)."""
    return b"".join(b[i:i + 4][::-1] for i in range(0, len(b), 4))


def bits_a_target(bits: int) -> int:
    exp, mant = bits >> 24, bits & 0x007FFFFF
    return mant >> (8 * (3 - exp)) if exp <= 3 else mant << (8 * (exp - 3))


def target_a_bits(target: int) -> int:
    tam = (target.bit_length() + 7) // 8
    mant = target << (8 * (3 - tam)) if tam <= 3 else target >> (8 * (tam - 3))
    if mant & 0x00800000:
        mant >>= 8
        tam += 1
    return (tam << 24) | mant


def dificultad_a_target(dif: float) -> int:
    """Dificultad de share del pool → target. Dif 1 = ~2^32 hashes por share."""
    return int(DIFF1_TARGET / dif)


def target_a_dificultad(target: int) -> float:
    return DIFF1_TARGET / target if target else float("inf")


def fmt_hs(hs: float) -> str:
    for u in ["H/s", "kH/s", "MH/s", "GH/s", "TH/s", "PH/s", "EH/s"]:
        if hs < 1000:
            return f"{hs:,.2f} {u}"
        hs /= 1000
    return f"{hs:,.2f} ZH/s"


def fmt_seg(s: float) -> str:
    if s < 120:
        return f"{s:.1f} s"
    if s < 7200:
        return f"{s / 60:.1f} min"
    if s < 3 * 86400:
        return f"{s / 3600:.1f} h"
    if s < 365.25 * 86400:
        return f"{s / 86400:.1f} días"
    return f"{s / (365.25 * 86400):.3g} años"


# ===========================================================================
# B. Cliente Stratum v1
# ===========================================================================
#
# Stratum = JSON-RPC, un mensaje JSON por línea, sobre TCP plano.
#   cliente → pool : {"id": 1, "method": "mining.subscribe", "params": [...]}
#   pool → cliente : {"id": 1, "result": ..., "error": null}            (respuesta)
#   pool → cliente : {"id": null, "method": "mining.notify", "params": [...]}  (notificación)
#
# Un hilo lector separa respuestas (se entregan a quien hizo la llamada) de
# notificaciones (van a la cola `notificaciones`).


class ErrorStratum(Exception):
    pass


class ClienteStratum:
    def __init__(self, host: str, port: int, log=print, mostrar_crudo: bool = False):
        self.host, self.port = host, port
        self.log = log
        self.mostrar_crudo = mostrar_crudo
        self.notificaciones: "queue.Queue[tuple[str, list]]" = queue.Queue()
        self._pendientes: dict[int, "queue.Queue[dict]"] = {}
        self._lock = threading.Lock()
        self._proximo_id = 1
        self.sock: socket.socket | None = None

    def conectar(self, timeout: float = 15) -> None:
        self.sock = socket.create_connection((self.host, self.port), timeout=timeout)
        self.sock.settimeout(None)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        threading.Thread(target=self._leer, daemon=True, name="stratum-lector").start()

    def cerrar(self) -> None:
        if self.sock:
            try:
                self.sock.close()
            except OSError:
                pass

    def _enviar(self, msg: dict) -> None:
        linea = json.dumps(msg, separators=(",", ":"))
        if self.mostrar_crudo:
            self.log(f"  → {linea}")
        assert self.sock is not None
        self.sock.sendall(linea.encode() + b"\n")

    def llamar(self, metodo: str, params: list, timeout: float = 20):
        with self._lock:
            mid = self._proximo_id
            self._proximo_id += 1
            q: "queue.Queue[dict]" = queue.Queue(maxsize=1)
            self._pendientes[mid] = q
        self._enviar({"id": mid, "method": metodo, "params": params})
        try:
            resp = q.get(timeout=timeout)
        except queue.Empty:
            raise ErrorStratum(f"sin respuesta a {metodo} en {timeout}s")
        finally:
            self._pendientes.pop(mid, None)
        if resp.get("error"):
            raise ErrorStratum(f"{metodo}: {resp['error']}")
        return resp.get("result")

    def _leer(self) -> None:
        buf = b""
        try:
            while True:
                datos = self.sock.recv(65536)  # type: ignore[union-attr]
                if not datos:
                    break
                buf += datos
                while b"\n" in buf:
                    linea, buf = buf.split(b"\n", 1)
                    if not linea.strip():
                        continue
                    if self.mostrar_crudo:
                        self.log(f"  ← {linea.decode(errors='replace')}")
                    try:
                        msg = json.loads(linea)
                    except json.JSONDecodeError:
                        self.log(f"  (línea no-JSON ignorada: {linea[:80]!r})")
                        continue
                    if msg.get("method"):
                        self.notificaciones.put((msg["method"], msg.get("params") or []))
                    else:
                        q = self._pendientes.get(msg.get("id"))
                        if q:
                            q.put(msg)
        except OSError:
            pass
        self.notificaciones.put(("_desconectado", []))

    # --- el saludo estándar ---------------------------------------------------

    def suscribir(self, agente: str = "mini-miner-educativo/0.2") -> tuple[str, int]:
        """mining.subscribe → (extranonce1, extranonce2_size).
        extranonce1: bytes que el pool asigna a ESTA conexión (así dos mineros nunca
        hacen el mismo trabajo). extranonce2: bytes que elegimos nosotros."""
        res = self.llamar("mining.subscribe", [agente])
        return res[1], int(res[2])

    def autorizar(self, usuario: str, password: str = "x") -> bool:
        return bool(self.llamar("mining.authorize", [usuario, password]))


# ===========================================================================
# C. Trabajo → coinbase → merkle root → header
# ===========================================================================


@dataclass
class Trabajo:
    """Un mining.notify más los datos de la sesión necesarios para minarlo.

    params de mining.notify:
      [job_id, prevhash, coinb1, coinb2, merkle_branch, version, nbits, ntime, clean_jobs]
    """

    job_id: str
    prevhash: str            # 32 bytes, formato Stratum (ver prevhash_interno)
    coinb1: str              # primera mitad de la transacción coinbase (hex)
    coinb2: str              # segunda mitad
    merkle_branch: list[str]  # hashes hermanos para subir del coinbase a la raíz
    version: str             # uint32 en hex big-endian, ej "20000000"
    nbits: str               # uint32 hex big-endian, ej "17034219"
    ntime: str               # uint32 hex big-endian
    clean_jobs: bool         # True = descartá todo lo anterior (cambió el bloque previo)
    extranonce1: str
    extranonce2_size: int
    share_target: int        # target derivado de mining.set_difficulty
    recibido: float = field(default_factory=time.time)

    @classmethod
    def desde_notify(cls, p: list, extranonce1: str, en2_size: int, share_target: int) -> "Trabajo":
        return cls(p[0], p[1], p[2], p[3], list(p[4]), p[5], p[6], p[7], bool(p[8]),
                   extranonce1, en2_size, share_target)

    # -- paso C1: la transacción coinbase ------------------------------------
    def extranonce2_bytes(self, n: int) -> bytes:
        return n.to_bytes(self.extranonce2_size, "big")

    def coinbase(self, en2: bytes) -> bytes:
        """coinbase = coinb1 | extranonce1 | extranonce2 | coinb2.
        El pool parte la tx en dos justo donde van los extranonces (dentro del scriptSig
        de la coinbase), así nosotros podemos variar extranonce2 sin entender el resto."""
        return bytes.fromhex(self.coinb1) + bytes.fromhex(self.extranonce1) + en2 + bytes.fromhex(self.coinb2)

    # -- paso C2: merkle root -------------------------------------------------
    def merkle_root(self, en2: bytes) -> bytes:
        """No necesitamos las otras transacciones: el pool nos da la 'rama' (los
        hermanos en el camino desde la hoja 0 a la raíz). Como la coinbase siempre
        es la hoja de la izquierda, en cada nivel: h = SHA256d(h || hermano)."""
        h = sha256d(self.coinbase(en2))  # txid de la coinbase (orden interno)
        for hermano in self.merkle_branch:
            h = sha256d(h + bytes.fromhex(hermano))
        return h

    # -- paso C3: el header de 80 bytes ----------------------------------------
    def prevhash_interno(self) -> bytes:
        """Stratum manda el prevhash como 8 palabras de 4 bytes con los bytes de cada
        palabra invertidos respecto del orden interno (herencia del primer código de
        pools). Desinvertimos cada palabra y queda en el orden que va en el header."""
        return invertir_palabras32(bytes.fromhex(self.prevhash))

    def header_sin_nonce(self, en2: bytes) -> bytes:
        """76 bytes: todo menos el nonce. version/ntime/nbits llegan como hex
        big-endian, y en el header van little-endian → invertimos sus 4 bytes."""
        return (bytes.fromhex(self.version)[::-1]
                + self.prevhash_interno()
                + self.merkle_root(en2)
                + bytes.fromhex(self.ntime)[::-1]
                + bytes.fromhex(self.nbits)[::-1])

    def header(self, en2: bytes, nonce: int) -> bytes:
        return self.header_sin_nonce(en2) + U32.pack(nonce)

    def target_red(self) -> int:
        return bits_a_target(int(self.nbits, 16))

    def dificultad_share(self) -> float:
        return target_a_dificultad(self.share_target)


def parametros_submit(usuario: str, job: Trabajo, en2: bytes, nonce: int) -> list:
    """mining.submit params: [usuario, job_id, extranonce2, ntime, nonce].
    ntime se devuelve tal cual llegó; el nonce va como hex del entero (big-endian)."""
    return [usuario, job.job_id, en2.hex(), job.ntime, f"{nonce:08x}"]


# ===========================================================================
# D. Worker de minería (corre en su propio proceso: uno por núcleo)
# ===========================================================================
#
# Python tiene GIL: los hilos no paralelizan cálculo de CPU. Por eso usamos
# multiprocessing: N procesos independientes, cada uno en un núcleo.
#
# Reparto del trabajo: el worker i usa extranonce2 = i, i+N, i+2N, ... y para
# cada uno recorre los 2^32 nonces. Así nunca dos workers hashean lo mismo, y es
# exactamente el mecanismo que usan los mineros reales cuando se acaba el nonce.

BLOQUE_NONCES = 1 << 16  # cada cuántos hashes el worker reporta y revisa si hay trabajo nuevo


def worker(idx: int, n_workers: int, cola_trabajos, cola_shares, contadores, parar) -> None:
    try:
        _worker(idx, n_workers, cola_trabajos, cola_shares, contadores, parar)
    except KeyboardInterrupt:
        pass  # Ctrl-C llega a todos los procesos; el principal se encarga de cerrar


def _worker(idx: int, n_workers: int, cola_trabajos, cola_shares, contadores, parar) -> None:
    sha256 = hashlib.sha256
    pack = U32.pack
    from_bytes = int.from_bytes
    trabajo: Trabajo | None = None

    while not parar.is_set():
        if trabajo is None:
            try:
                trabajo = cola_trabajos.get(timeout=0.5)
            except queue.Empty:
                continue

        job = trabajo
        target = job.share_target
        target_red = job.target_red()
        # Filtro rápido: si el target tiene k bytes altos en cero, un hash candidato
        # debe terminar (orden interno) en k bytes 0x00. Comparar bytes es mucho más
        # barato que convertir cada hash a entero. Los ASICs hacen algo similar.
        k = max(0, (256 - target.bit_length()) // 8)
        sufijo_ceros = b"\x00" * k
        en2_n = idx
        nuevo: Trabajo | None = None

        while nuevo is None and not parar.is_set():
            en2 = job.extranonce2_bytes(en2_n)
            h76 = job.header_sin_nonce(en2)
            midstate = sha256(h76[:64])  # los primeros 64 bytes no dependen del nonce
            cola = h76[64:76]

            for base in range(0, 1 << 32, BLOQUE_NONCES):
                for nonce in range(base, base + BLOQUE_NONCES):
                    h = midstate.copy()
                    h.update(cola + pack(nonce))
                    d = sha256(h.digest()).digest()
                    if d.endswith(sufijo_ceros):
                        v = from_bytes(d, "little")
                        if v <= target:
                            cola_shares.put({
                                "job_id": job.job_id, "extranonce2": en2.hex(), "nonce": nonce,
                                "hash": a_display(d), "es_bloque": v <= target_red, "worker": idx,
                            })
                contadores[idx] += BLOQUE_NONCES
                try:
                    nuevo = cola_trabajos.get_nowait()
                    break
                except queue.Empty:
                    pass
                if parar.is_set():
                    break
            else:
                en2_n += n_workers  # agotamos 2^32 nonces → siguiente extranonce2
        trabajo = nuevo


# ===========================================================================
# E. ¿A quién le paga la coinbase? (direcciones y verificación del pago)
# ===========================================================================
#
# La recompensa de un bloque (subsidio + comisiones) la cobra la PRIMERA
# transacción del bloque, la coinbase. Sus "outputs" dicen a qué script (o sea,
# a qué dirección) va cada satoshi. En Stratum la coinbase la arma el POOL,
# pero nosotros recibimos coinb1/coinb2 completos: podemos decodificarla y
# negarnos a minar si no le paga a nuestra dirección.
#
# Una dirección es solo una forma legible de escribir un scriptPubKey:
#   1...   P2PKH   → OP_DUP OP_HASH160 <20 bytes> OP_EQUALVERIFY OP_CHECKSIG
#   3...   P2SH    → OP_HASH160 <20 bytes> OP_EQUAL
#   bc1q.. P2WPKH/P2WSH (segwit v0, bech32)  → OP_0 <20 o 32 bytes>
#   bc1p.. P2TR    (taproot, segwit v1, bech32m) → OP_1 <32 bytes>
# Para minar solo necesitás la DIRECCIÓN. Nunca la seed ni claves privadas.

_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
_B32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


def _b58check_decode(s: str) -> bytes:
    n = 0
    for c in s:
        n = n * 58 + _B58.index(c)
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
    raw = b"\x00" * (len(s) - len(s.lstrip("1"))) + raw
    datos, chk = raw[:-4], raw[-4:]
    if sha256d(datos)[:4] != chk:
        raise ValueError("checksum base58 inválido")
    return datos


def _bech32_polymod(vals: list[int]) -> int:
    gen = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    chk = 1
    for v in vals:
        top = chk >> 25
        chk = (chk & 0x1FFFFFF) << 5 ^ v
        for i in range(5):
            chk ^= gen[i] if (top >> i) & 1 else 0
    return chk


def _bech32_decode(addr: str) -> tuple[str, int, bytes]:
    if addr.lower() != addr and addr.upper() != addr:
        raise ValueError("bech32 con mayúsculas y minúsculas mezcladas")
    addr = addr.lower()
    pos = addr.rfind("1")
    hrp, data = addr[:pos], [_B32.index(c) for c in addr[pos + 1:]]
    expand = [ord(c) >> 5 for c in hrp] + [0] + [ord(c) & 31 for c in hrp]
    const = _bech32_polymod(expand + data)
    version = data[0]
    if (version == 0 and const != 1) or (version > 0 and const != 0x2BC830A3):
        raise ValueError("checksum bech32/bech32m inválido")
    acc = bits = 0
    prog = bytearray()
    for v in data[1:-6]:  # convertir de grupos de 5 bits a bytes
        acc = (acc << 5) | v
        bits += 5
        if bits >= 8:
            bits -= 8
            prog.append((acc >> bits) & 0xFF)
    return hrp, version, bytes(prog)


def direccion_a_script(addr: str) -> bytes:
    """Dirección (mainnet, testnet o regtest) → scriptPubKey."""
    low = addr.lower()
    if low.startswith(("bc1", "tb1", "bcrt1")):
        _, ver, prog = _bech32_decode(addr)
        opver = 0 if ver == 0 else 0x50 + ver
        return bytes([opver, len(prog)]) + prog
    datos = _b58check_decode(addr)
    ver, h160 = datos[0], datos[1:]
    if ver in (0x00, 0x6F):  # P2PKH mainnet / testnet
        return b"\x76\xa9\x14" + h160 + b"\x88\xac"
    if ver in (0x05, 0xC4):  # P2SH mainnet / testnet
        return b"\xa9\x14" + h160 + b"\x87"
    raise ValueError(f"versión de dirección desconocida: {ver}")


def _varint(b: bytes, i: int) -> tuple[int, int]:
    n = b[i]
    if n < 0xFD:
        return n, i + 1
    tam = {0xFD: 2, 0xFE: 4, 0xFF: 8}[n]
    return int.from_bytes(b[i + 1:i + 1 + tam], "little"), i + 1 + tam


def outputs_coinbase(tx: bytes) -> list[tuple[int, bytes]]:
    """Decodifica una tx (serialización sin witness) → [(satoshis, scriptPubKey), ...]."""
    i = 4  # version
    n_in, i = _varint(tx, i)
    for _ in range(n_in):
        i += 36  # outpoint (txid + índice); en la coinbase es todo ceros + ffffffff
        tam, i = _varint(tx, i)
        i += tam + 4  # scriptSig + sequence
    n_out, i = _varint(tx, i)
    outs = []
    for _ in range(n_out):
        valor = int.from_bytes(tx[i:i + 8], "little")
        i += 8
        tam, i = _varint(tx, i)
        outs.append((valor, tx[i:i + tam]))
        i += tam
    return outs


def describir_script(s: bytes) -> str:
    if s[:1] == b"\x6a":
        return "OP_RETURN (datos, ej. compromiso witness: no cobra nada)"
    if len(s) == 25 and s[:3] == b"\x76\xa9\x14":
        return "P2PKH"
    if len(s) == 23 and s[:2] == b"\xa9\x14":
        return "P2SH"
    if s[:2] == b"\x00\x14":
        return "P2WPKH"
    if s[:2] == b"\x00\x20":
        return "P2WSH"
    if s[:2] == b"\x51\x20":
        return "P2TR"
    return "otro"


def verificar_pago(job: Trabajo, mi_script: bytes, minimo: float) -> tuple[bool, float, list]:
    """¿Qué fracción del valor de la coinbase va a mi_script? (extranonces en cero:
    no cambian los outputs). Devuelve (ok, fracción, outputs)."""
    tx = job.coinbase(b"\x00" * job.extranonce2_size)
    outs = outputs_coinbase(tx)
    total = sum(v for v, _ in outs)
    mio = sum(v for v, s in outs if s == mi_script)
    frac = mio / total if total else 0.0
    return frac >= minimo, frac, outs
