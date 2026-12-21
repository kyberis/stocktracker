#!/usr/bin/env python3
"""
PASO 3 — Verificar offline que armamos el header EXACTAMENTE como un pool.

Simulamos el mining.notify que un pool habría mandado para bloques reales y
comprobamos que coinbase → merkle root → header → doble SHA-256 da el hash oficial.
Si esto pasa, cada share que mandemos a un pool real va a ser válida.
"""

import sys

import stratum_lib as s

ok_total = True


def check(nombre: str, cond: bool, detalle: str = "") -> None:
    global ok_total
    ok_total &= cond
    print(f"  {'✅' if cond else '❌'} {nombre}{(' — ' + detalle) if detalle else ''}")


def a_stratum_prevhash(hash_display: str) -> str:
    """Lo que hace el pool: orden interno con los bytes de cada palabra invertidos."""
    return s.invertir_palabras32(s.de_display(hash_display)).hex()


print("\n▶ 1. Bloque génesis armado vía Stratum (coinbase real, partida con extranonces)")
# La coinbase real del génesis (incluye el titular del Times del 3/ene/2009).
GENESIS_CB = (
    "01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff"
    "4d04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72"
    "206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73ffffffff"
    "0100f2052a01000000434104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f"
    "61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac00000000"
)
cb = bytes.fromhex(GENESIS_CB)
# Partimos la coinbase como lo haría un pool: 4 bytes de extranonce1 + 4 de extranonce2
# en el medio del scriptSig ("The Times 03/Jan/2009..." → los usamos como "extranonces").
corte = 60
job = s.Trabajo(
    job_id="genesis", prevhash="00" * 32,
    coinb1=cb[:corte].hex(), coinb2=cb[corte + 8:].hex(), merkle_branch=[],
    version="00000001", nbits="1d00ffff", ntime=f"{1231006505:08x}", clean_jobs=True,
    extranonce1=cb[corte:corte + 4].hex(), extranonce2_size=4,
    share_target=s.dificultad_a_target(1),
)
en2 = cb[corte + 4:corte + 8]
txid = s.sha256d(job.coinbase(en2))
check("coinbase reensamblada == original", job.coinbase(en2) == cb)
check("txid coinbase == merkle root oficial", s.a_display(job.merkle_root(en2)) ==
      "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b", s.a_display(txid))
h = s.a_display(s.sha256d(job.header(en2, 2083236893)))
check("hash del header == hash oficial", h ==
      "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f", h)
outs = s.outputs_coinbase(cb)
check("coinbase paga 50 BTC", outs[0][0] == 50 * 10**8, f"{outs[0][0] / 1e8} BTC a un script {len(outs[0][1])} bytes (P2PK)")

print("\n▶ 2. Bloque 170 (primera transacción entre personas): merkle branch + prevhash Stratum")
job170 = s.Trabajo(
    job_id="170",
    prevhash=a_stratum_prevhash("000000002a22cfee1f2c846adbd12b3e183d4f97683f85dad08a79780a84bd55"),
    coinb1="", coinb2="", extranonce1="", extranonce2_size=0,
    merkle_branch=[s.de_display("f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16").hex()],
    version="00000001", nbits="1d00ffff", ntime=f"{1231731025:08x}", clean_jobs=True,
    share_target=s.dificultad_a_target(1),
)
# Sin la coinbase cruda, inyectamos su txid directamente para probar la rama de Merkle:
txid170 = s.de_display("b1fea52486ce0c62bb442b530a3f0132b826c74e473d1f2c220bfa78111c5082")
raiz = s.sha256d(txid170 + bytes.fromhex(job170.merkle_branch[0]))
check("merkle root == oficial", s.a_display(raiz) ==
      "7dac2c5666815c17a3b36427de37bb9d2e2c5ccec3f8633eb91a4205cb4c10ff", s.a_display(raiz))
header = (bytes.fromhex(job170.version)[::-1] + job170.prevhash_interno() + raiz
          + bytes.fromhex(job170.ntime)[::-1] + bytes.fromhex(job170.nbits)[::-1]
          + s.U32.pack(1889418792))
h = s.a_display(s.sha256d(header))
check("hash del header == oficial", h ==
      "00000000d1145790a8694403d4063f323d499e655c83426834d4ce2f8dd4a2ee", h)
print(f"     prevhash en formato Stratum: {job170.prevhash}")

print("\n▶ 3. Direcciones → scriptPubKey (vectores de BIP173 / BIP350)")
vectores = {
    "BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4": "0014751e76e8199196d454941c45d1b3a323f1433bd6",
    "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0":
        "512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798",
    "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa": "76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac",
}
for addr, esperado in vectores.items():
    check(addr[:20] + "…", s.direccion_a_script(addr).hex() == esperado)
try:
    s.direccion_a_script("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5")  # último char cambiado
    check("detecta checksum inválido", False)
except ValueError:
    check("detecta checksum inválido (un typo en tu dirección NO pasa)", True)

print("\n▶ 4. Targets de share")
check("dificultad 1 → 0x00000000ffff0000…", s.dificultad_a_target(1) == s.bits_a_target(0x1D00FFFF))
check("dificultad 1024 = target/1024", s.dificultad_a_target(1024) == s.DIFF1_TARGET // 1024)

print("\n" + ("TODO OK ✅" if ok_total else "HAY ERRORES ❌"))
sys.exit(0 if ok_total else 1)
