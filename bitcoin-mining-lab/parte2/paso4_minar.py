#!/usr/bin/env python3
"""
PASO 4 — El minero completo: todos los núcleos, shares al pool, pago verificado.

    python3 paso4_minar.py --usuario TU_DIRECCION.macstudio                    # pool local
    caffeinate -i python3 paso4_minar.py --pool solo.ckpool.org:3333 --usuario TU_DIRECCION.macstudio

Antes de minar CADA trabajo verifica que la coinbase le pague a tu dirección al
menos --pago-minimo (default 95%). Si no, no lo mina.
"""

import multiprocessing as mp
import os
import queue
import time

import comun
import stratum_lib as s


def main():
    ap = comun.parser("Paso 4: minero Stratum multi-núcleo")
    ap.add_argument("--workers", type=int, default=os.cpu_count(), help="procesos (default: todos los núcleos)")
    ap.add_argument("--pago-minimo", type=float, default=95.0,
                    help="%% mínimo de la coinbase que debe ir a tu dirección (default 95)")
    ap.add_argument("--sin-verificar-pago", action="store_true",
                    help="no verificar (solo para pools NO-solo, donde el usuario no es una dirección)")
    ap.add_argument("--crudo", action="store_true", help="mostrar JSON crudo")
    a = ap.parse_args()

    mi_dir = comun.direccion_de_usuario(a.usuario)
    mi_script = None
    if not a.sin_verificar_pago:
        try:
            mi_script = s.direccion_a_script(mi_dir)
        except Exception as e:
            raise SystemExit(f"'{mi_dir}' no es una dirección Bitcoin válida ({e}). "
                             "El usuario tiene que ser TU_DIRECCION.nombre_worker")

    host, port = comun.host_port(a.pool)
    print(f"Pool {host}:{port} · usuario {a.usuario} · {a.workers} workers")
    c = s.ClienteStratum(host, port, mostrar_crudo=a.crudo)
    c.conectar()
    en1, en2_size = c.suscribir()
    if a.sugerir_dificultad:
        try:
            c.llamar("mining.suggest_difficulty", [a.sugerir_dificultad])
        except s.ErrorStratum as e:
            print(f"(suggest_difficulty no soportado: {e})")
    if not c.autorizar(a.usuario, a.password):
        raise SystemExit("el pool rechazó el usuario")
    print(f"Suscripto: extranonce1={en1} extranonce2_size={en2_size}\n")

    # --- arrancar un proceso por núcleo ---
    ctx = mp.get_context("spawn")  # lo que usa macOS por defecto; explícito para que sea igual en Linux
    parar = ctx.Event()
    cola_shares = ctx.Queue()
    contadores = ctx.Array("Q", a.workers, lock=False)
    colas = [ctx.Queue() for _ in range(a.workers)]
    procs = [ctx.Process(target=s.worker, args=(i, a.workers, colas[i], cola_shares, contadores, parar),
                         daemon=True) for i in range(a.workers)]
    for p in procs:
        p.start()

    dif = 1.0
    job: s.Trabajo | None = None
    trabajos: dict[str, s.Trabajo] = {}
    st = {"ok": 0, "mal": 0, "bloques": 0}
    t0 = ultimo_reporte = time.time()
    ultimos_hashes = 0

    def repartir(j: s.Trabajo | None):
        for q in colas:
            while True:  # descartar trabajo viejo no leído
                try:
                    q.get_nowait()
                except queue.Empty:
                    break
            if j is not None:
                q.put(j)

    try:
        while True:
            # 1) mensajes del pool
            try:
                metodo, p = c.notificaciones.get(timeout=0.2)
            except queue.Empty:
                metodo = None
            if metodo == "mining.set_difficulty":
                dif = float(p[0])
                print(f"[pool] dificultad de share = {dif:g} (~{dif * 2**32:,.0f} hashes por share)")
            elif metodo == "mining.notify":
                nuevo = s.Trabajo.desde_notify(p, en1, en2_size, s.dificultad_a_target(dif))
                if mi_script is not None:
                    ok, frac, outs = s.verificar_pago(nuevo, mi_script, a.pago_minimo / 100)
                    if not ok:
                        print(f"[pago] ❌ job {nuevo.job_id}: solo {frac:.2%} va a {mi_dir}. NO LO MINO.")
                        for v, sc in outs:
                            if v:
                                print(f"         {v / 1e8:.8f} BTC → {s.describir_script(sc)} {sc.hex()}")
                        job = None
                        repartir(None)
                        continue
                # Siempre pasamos al trabajo más nuevo (suele incluir más comisiones).
                # Si clean_jobs=False, las shares de trabajos anteriores siguen valiendo.
                pago = f"{frac:.2%} de la coinbase a tu dirección ✅" if mi_script is not None else "pago sin verificar"
                print(f"[job] {nuevo.job_id} · {pago} · {len(nuevo.merkle_branch)} niveles de Merkle "
                      f"· clean={nuevo.clean_jobs}")
                if nuevo.clean_jobs:
                    trabajos.clear()
                trabajos[nuevo.job_id] = nuevo
                job = nuevo
                repartir(job)
            elif metodo == "_desconectado":
                print("[pool] desconectado. Fin.")
                break
            elif metodo:
                print(f"[pool] {metodo} {p} (ignorado)")

            # 2) shares encontradas por los workers
            while True:
                try:
                    sh = cola_shares.get_nowait()
                except queue.Empty:
                    break
                j = trabajos.get(sh["job_id"])
                if j is None:
                    continue  # trabajo viejo: ya no sirve
                en2 = bytes.fromhex(sh["extranonce2"])
                # verificación local antes de enviar (por si algo se rompió)
                assert s.a_display(s.sha256d(j.header(en2, sh["nonce"]))) == sh["hash"]
                try:
                    c.llamar("mining.submit", s.parametros_submit(a.usuario, j, en2, sh["nonce"]))
                    st["ok"] += 1
                    print(f"[share] ✓ aceptada #{st['ok']} (worker {sh['worker']}) {sh['hash']}")
                    if sh["es_bloque"]:
                        st["bloques"] += 1
                        print("\n" + "🎉" * 20 + "\n¡¡¡ESTA SHARE ES UN BLOQUE VÁLIDO!!! Paga a tu dirección.\n"
                              + "🎉" * 20 + "\n")
                except s.ErrorStratum as e:
                    st["mal"] += 1
                    print(f"[share] ✗ rechazada: {e}")

            # 3) estadísticas cada 10 s
            ahora = time.time()
            if ahora - ultimo_reporte >= 10:
                total = sum(contadores)
                hs = (total - ultimos_hashes) / (ahora - ultimo_reporte)
                ultimos_hashes, ultimo_reporte = total, ahora
                por_share = dif * 2**32 / hs if hs else float("inf")
                linea = (f"[stats] {s.fmt_hs(hs)} · {total:,} hashes · shares ok {st['ok']} / mal {st['mal']} "
                         f"· ~{s.fmt_seg(por_share)} por share")
                if job is not None:
                    por_bloque = s.target_a_dificultad(job.target_red()) * 2**32 / hs if hs else float("inf")
                    linea += f" · ~{s.fmt_seg(por_bloque)} por bloque"
                print(linea)
    except KeyboardInterrupt:
        print("\nParando…")
    finally:
        parar.set()
        for p in procs:
            p.join(timeout=2)
        c.cerrar()
        dur = time.time() - t0
        print(f"Total: {sum(contadores):,} hashes en {s.fmt_seg(dur)} "
              f"({s.fmt_hs(sum(contadores) / dur)}) · shares ok {st['ok']} / mal {st['mal']} · bloques {st['bloques']}")


if __name__ == "__main__":
    main()
