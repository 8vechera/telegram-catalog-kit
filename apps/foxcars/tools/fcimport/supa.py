"""Supabase access for the import tools: secrets, psql, REST, Storage.

Secrets live ONLY in ``~/.secrets/foxcars.env`` (override: env ``FOXCARS_SECRETS``) and are never
printed: the DB password goes to psql via ``PG*`` environment variables (not argv), HTTP keys only into headers,
and every error message passes through :func:`redact`.
"""

from __future__ import annotations

import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_SECRETS = Path.home() / ".secrets" / "foxcars.env"
PSQL_CANDIDATES = (
    Path(r"C:\Program Files\PostgreSQL\18\bin\psql.exe"),
    Path(r"C:\Program Files\PostgreSQL\17\bin\psql.exe"),
)


class SupaError(RuntimeError):
    pass


def load_env_file(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        out[key.strip()] = value
    return out


@dataclass(frozen=True, slots=True)
class Supa:
    url: str
    publishable_key: str
    secret_key: str
    db_url: str

    @classmethod
    def from_secrets(cls, path: Path | None = None) -> Supa:
        p = path or Path(os.environ.get("FOXCARS_SECRETS", DEFAULT_SECRETS))
        if not p.is_file():
            raise SupaError(f"нет файла секретов {p}")
        env = load_env_file(p)
        missing = [k for k in ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_DB_URL")
                   if not env.get(k)]
        if missing:
            raise SupaError(f"в {p.name} не заполнено: {', '.join(missing)}")
        return cls(env["SUPABASE_URL"].rstrip("/"), env["SUPABASE_PUBLISHABLE_KEY"], env["SUPABASE_SECRET_KEY"],
                   env["SUPABASE_DB_URL"])

    # --- secrets hygiene -------------------------------------------------------------------------------
    def redact(self, text: str) -> str:
        raw_pw = urllib.parse.urlsplit(self.db_url).password or ""  # как в строке (может быть %-кодирован)
        pw = urllib.parse.unquote(raw_pw)
        for s in (self.secret_key, self.publishable_key, self.db_url, raw_pw, pw, urllib.parse.quote(pw, safe="")):
            if s:
                text = text.replace(s, "***")
        return text

    def describe(self) -> dict[str, str]:
        """Shape checks only — no values."""
        parts = urllib.parse.urlsplit(self.db_url)
        return {
            "url": "ok" if self.url.startswith("https://") and self.url.endswith(".supabase.co") else "необычный адрес",
            "publishable": "sb_publishable_" if self.publishable_key.startswith("sb_publishable_") else "старый формат",
            "secret": "sb_secret_" if self.secret_key.startswith("sb_secret_") else "старый формат",
            "db_host": "pooler" if "pooler.supabase.com" in (parts.hostname or "") else (parts.hostname or "?").split(".")[0][:2] + "…",
            "db_port": str(parts.port or 5432),
            "db_password": "есть" if parts.password and "YOUR-PASSWORD" not in parts.password else "НЕТ (шаблон?)",
        }

    # --- psql ------------------------------------------------------------------------------------------------
    def pg_env(self) -> dict[str, str]:
        parts = urllib.parse.urlsplit(self.db_url)
        env = dict(os.environ)
        env.update({
            "PGHOST": parts.hostname or "",
            "PGPORT": str(parts.port or 5432),
            "PGUSER": urllib.parse.unquote(parts.username or "postgres"),
            "PGPASSWORD": urllib.parse.unquote(parts.password or ""),
            "PGDATABASE": (parts.path or "/postgres").lstrip("/") or "postgres",
            "PGSSLMODE": "require",
            "PGCONNECT_TIMEOUT": "15",
            "PGCLIENTENCODING": "UTF8",
            "PGAPPNAME": "foxcars-import",
        })
        return env

    def psql(self, *args: str, sql: str | None = None, check: bool = True) -> str:
        if any(not a.isascii() for a in args):
            # Windows отдаёт argv в ANSI-кодировке → psql: «invalid byte sequence for encoding UTF8»
            raise SupaError("не-ASCII текст в аргументах psql: передайте SQL через sql=… (stdin, UTF-8)")
        exe = next((p for p in PSQL_CANDIDATES if p.is_file()), None)
        if exe is None:
            raise SupaError("psql не найден (PostgreSQL 18 для Windows)")
        cmd = [str(exe), "-X", "-v", "ON_ERROR_STOP=1", "-q", *args]
        res = subprocess.run(cmd, input=sql, env=self.pg_env(), capture_output=True, text=True, encoding="utf-8",
                             errors="replace")
        out = self.redact((res.stdout or "") + (res.stderr or ""))
        if check and res.returncode != 0:
            raise SupaError(f"psql ({res.returncode}): {out.strip()}")
        return out

    # --- HTTP --------------------------------------------------------------------------------------------------
    def request(self, method: str, path: str, *, key: str = "secret", body: bytes | None = None,
                headers: dict[str, str] | None = None, timeout: float = 60) -> tuple[int, bytes]:
        k = self.secret_key if key == "secret" else self.publishable_key
        h = {"apikey": k, **(headers or {})}
        if k.startswith("eyJ"):  # legacy JWT keys also need Authorization
            h["Authorization"] = f"Bearer {k}"
        req = urllib.request.Request(self.url + path, data=body, method=method, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
        except urllib.error.URLError as e:
            raise SupaError(self.redact(f"{method} {path}: {e.reason}")) from None

    def rest_json(self, method: str, path: str, payload: Any = None, *, key: str = "secret",
                  prefer: str | None = None) -> Any:
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        status, data = self.request(method, path, key=key, body=body, headers=headers)
        if status >= 300:
            raise SupaError(self.redact(f"{method} {path} → {status}: {data[:400].decode('utf-8', 'replace')}"))
        return json.loads(data) if data else None
