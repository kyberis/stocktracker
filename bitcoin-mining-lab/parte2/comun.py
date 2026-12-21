"""Argumentos comunes a los pasos 1, 2 y 4."""

import argparse


def parser(descripcion: str) -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description=descripcion)
    ap.add_argument("--pool", default="127.0.0.1:3333",
                    help="host:puerto del pool (acepta prefijo stratum+tcp://). Default: pool local")
    ap.add_argument("--usuario", required=True,
                    help="en pools solo: TU_DIRECCION_BTC.nombre_worker (ej. bc1q....macstudio)")
    ap.add_argument("--password", default="x")
    ap.add_argument("--sugerir-dificultad", type=float, default=None,
                    help="pedirle al pool esta dificultad de share (mining.suggest_difficulty)")
    return ap


def host_port(pool: str) -> tuple[str, int]:
    pool = pool.split("://", 1)[-1]
    host, _, port = pool.rpartition(":")
    return host, int(port)


def direccion_de_usuario(usuario: str) -> str:
    return usuario.split(".", 1)[0]
