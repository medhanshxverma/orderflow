#!/usr/bin/env python3
"""Set up, test and run an isolated loopback PostgreSQL + Django installation."""

import argparse
import hashlib
import os
from pathlib import Path
import platform
import secrets
import shutil
import subprocess
import sys
import venv

HERE = Path(__file__).resolve().parent
PG_PACKAGE_VERSION = "18.7.0-beta.19"


def execute(args, **options):
    return subprocess.run([str(v) for v in args], check=True, **options)


def setup(state, configured_bin):
    if sys.version_info < (3, 10) or sys.version_info >= (3, 15):
        raise SystemExit("Use a Django 5.2 supported Python version (3.10–3.14).")
    python = state / "venv" / "bin" / "python"
    if not python.exists():
        venv.create(state / "venv", with_pip=True)
    execute(
        [
            python,
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "-r",
            HERE / "requirements.txt",
        ]
    )
    if configured_bin:
        pg_bin = Path(configured_bin).resolve()
    elif shutil.which("initdb") and shutil.which("pg_ctl"):
        pg_bin = Path(shutil.which("initdb")).parent
    else:
        os_name = {"Darwin": "darwin", "Linux": "linux"}.get(platform.system())
        arch = {"arm64": "arm64", "aarch64": "arm64", "x86_64": "x64"}.get(
            platform.machine()
        )
        if not os_name or not arch or not shutil.which("npm"):
            raise SystemExit(
                "Supply an installed PostgreSQL bin directory with --pg-bin."
            )
        name = "@embedded-postgres/" + os_name + "-" + arch
        package = state / "postgres-tools" / "node_modules" / name
        execute(
            [
                "npm",
                "install",
                "--prefix",
                state / "postgres-tools",
                "--no-audit",
                "--no-fund",
                "--ignore-scripts",
                name + "@" + PG_PACKAGE_VERSION,
            ]
        )
        execute(["node", package / "scripts/hydrate-symlinks.js"])
        pg_bin = package / "native" / "bin"
    if not (pg_bin / "initdb").is_file() or not (pg_bin / "pg_ctl").is_file():
        raise SystemExit("initdb and pg_ctl must be present.")
    (state / "pg-bin").write_text(str(pg_bin))
    if not (state / "session-key").exists():
        (state / "session-key").write_text(secrets.token_urlsafe(56))
    if not (state / "pgdata" / "PG_VERSION").exists():
        execute(
            [
                pg_bin / "initdb",
                "-D",
                state / "pgdata",
                "-U",
                "orderflow",
                "--encoding=UTF8",
                "--no-locale",
                "--auth-local=trust",
                "--auth-host=reject",
            ]
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["setup", "start", "test", "stop"])
    parser.add_argument("--state-dir", required=True, type=Path)
    parser.add_argument(
        "--pg-bin", help="Optional bin directory containing initdb and pg_ctl."
    )
    parser.add_argument("--port", default=8765, type=int, help="HTTP loopback port.")
    args = parser.parse_args()
    if os.name != "posix" or os.getuid() == 0:
        raise SystemExit("Run as an unprivileged local macOS or Linux user.")
    state = args.state_dir.resolve()
    if state == HERE.parent or HERE.parent in state.parents:
        raise SystemExit(
            "Choose a private state directory outside the source repository."
        )
    os.umask(0o077)
    state.mkdir(mode=0o700, parents=True, exist_ok=True)

    def private(directory):
        return (
            directory.is_dir()
            and not directory.is_symlink()
            and directory.stat().st_uid == os.getuid()
            and not directory.stat().st_mode & 0o077
        )

    if not private(state):
        raise SystemExit(
            "Private state directory must be operator-owned with mode 0700."
        )
    if args.action == "setup":
        setup(state, args.pg_bin)
    pg_bin = Path((state / "pg-bin").read_text())
    ctl = [pg_bin / "pg_ctl", "-D", state / "pgdata"]
    # Unix socket paths are short on both supported OS families. Keep the containing directory owner-only.
    tag = hashlib.sha256(str(state).encode()).hexdigest()[:16]
    socket = Path("/tmp") / f"orderflow-{os.getuid()}-{tag}"
    socket.mkdir(mode=0o700, exist_ok=True)
    if not private(socket):
        raise SystemExit("Unsafe PostgreSQL socket directory.")
    running = (
        subprocess.run([*ctl, "status"], stdout=subprocess.DEVNULL).returncode == 0
    )
    if args.action == "stop":
        if running:
            execute([*ctl, "-m", "fast", "-w", "stop"])
        return
    if not running:
        execute(
            [
                *ctl,
                "-l",
                state / "postgres.log",
                "-o",
                f"-h '' -k {socket} -p 54794",
                "-w",
                "start",
            ]
        )
    # Ignore ambient settings for other databases. Child web/test processes need no broker credentials.
    allowed = (
        "PATH",
        "LANG",
        "LC_ALL",
        "TMPDIR",
        "ORDERFLOW_OLLAMA_MODEL",
        "ORDERFLOW_LLAMA_CPP_MODEL",
    )
    env = {name: os.environ[name] for name in allowed if name in os.environ}
    env.update(
        PGHOST=str(socket),
        PGPORT="54794",
        PGDATABASE="postgres",
        PGUSER="orderflow",
        ORDERFLOW_SESSION_SECRET=(state / "session-key").read_text(),
        PYTHONNOUSERSITE="1",
    )
    execute(["make", "native"], cwd=HERE.parent)
    manage = [state / "venv" / "bin" / "python", HERE / "manage.py"]
    if args.action == "test":
        execute([*manage, "test", "lab", "--verbosity", "2"], env=env, cwd=HERE)
    else:
        execute([*manage, "migrate", "--no-input"], env=env, cwd=HERE)
        execute([manage[0], HERE / "lab/db_access.py"], env=env, cwd=HERE)
        if args.action == "start":
            env["PGUSER"] = "orderflow_app"
            worker = subprocess.Popen(
                [*manage, "runjobs"], env=env, cwd=HERE, start_new_session=True
            )
            try:
                execute(
                    [*manage, "runserver", f"127.0.0.1:{args.port}", "--noreload"],
                    env=env,
                    cwd=HERE,
                )
            finally:
                worker.terminate()
                try:
                    worker.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    worker.kill()
                    worker.wait()
        else:
            execute([*manage, "check"], env=env, cwd=HERE)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Private listener stopped.")
