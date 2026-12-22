"""Prepare the mounted community directory and drop privileges before serving."""

import os
import pwd
from pathlib import Path


def start():
    user = pwd.getpwnam("web")
    if os.getenv("RAILWAY_VOLUME_MOUNT_PATH") == "/state":
        # Only the new app-specific folder changes ownership. Never chown the
        # volume root or the read-only catalog.
        folder = Path("/state/community")
        folder.mkdir(mode=0o700, exist_ok=True)
        if folder.is_symlink():
            raise RuntimeError("Invalid community storage path")
        if os.getuid() == 0:
            os.chown(folder, user.pw_uid, user.pw_gid)
        os.environ.setdefault("JU_DB_PATH", str(folder / "community.sqlite3"))
    if os.getuid() == 0:
        os.setgroups([])
        os.setgid(user.pw_gid)
        os.setuid(user.pw_uid)
        os.environ["HOME"] = user.pw_dir
    os.umask(0o077)
    os.execvp(
        "uvicorn",
        [
            "uvicorn",
            "app:app",
            "--no-access-log",
            "--host",
            "0.0.0.0",
            "--port",
            os.getenv("PORT", "8000"),
        ],
    )


if __name__ == "__main__":
    start()
