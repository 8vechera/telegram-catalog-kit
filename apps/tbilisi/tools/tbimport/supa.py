"""Supabase access for the import tools: secrets, psql, REST/Storage HTTP.

Secrets live ONLY in ``~/.secrets/tbilisi.env`` (override: env ``TBILISI_SECRETS``) and are never
printed: the DB password goes to psql via ``PG*`` environment variables (not argv), HTTP keys only into headers,
every error message passes through :func:`Supa.redact`. Only the new key model is accepted (``sb_publishable_`` /
``sb_secret_``); legacy JWT anon/service_role keys are refused.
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

DEFAULT_SECRETS = Path.home() / ".secrets" / "tbilisi.env"
SECRETS_ENV_VAR = "TBILISI_SECRETS"
KEYS = ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_DB_URL")
PSQL_CANDIDATES = (
    Path(r"C:\Program Files\PostgreSQL\18\bin\psql.exe"),
    Path(r"C:\Program Files\PostgreSQL\17\bin\psql.exe"),
)


class SupaError(RuntimeError):
    pass


def secrets_path() -> Path:
    return Path(os.environ.get(SECRETS_ENV_VAR) or DEFAULT_SECRETS)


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


def _placeholder(value: str) -> bool:
    v = value.strip()
    up = v.upper()
    return not v or "[YOUR-" in up or up.startswith("YOUR") or v.startswith("<") or v in {"...", "…", "changeme"}


@dataclass(frozen=True, slots=True)
class Supa:
    url: str
    publishable_key: str
    secret_key: str
    db_url: str

    @classmethod
    def from_secrets(cls, path: Path | None = None) -> Supa:
        p = path or secrets_path()
        if not p.is_file():
            raise SupaError(f"нет файла секретов {p} (нужны ключи {', '.join(KEYS)}; проект Supabase создаётся вручную в Dashboard)")
        env = load_env_file(p)
        missing = [k for k in KEYS if _placeholder(env.get(k, ""))]
        if missing:
            raise SupaError(f"в {p.name} не заполнено: {', '.join(missing)}")
        url = env["SUPABASE_URL"].rstrip("/")
        if not url.startswith("https://"):
            raise SupaError("SUPABASE_URL должен начинаться с https://")
        if not env["SUPABASE_PUBLISHABLE_KEY"].startswith("sb_publishable_"):
            raise SupaError("SUPABASE_PUBLISHABLE_KEY не в новом формате sb_publishable_… (старые anon-ключи не берём)")
        if not env["SUPABASE_SECRET_KEY"].startswith("sb_secret_"):
            raise SupaError("SUPABASE_SECRET_KEY не в новом формате sb_secret_… (старый service_role не берём)")
        if not env["SUPABASE_DB_URL"].startswith(("postgresql://", "postgres://")):
            raise SupaError("SUPABASE_DB_URL должен быть строкой postgresql://… (Session pooler)")
        return cls(url, env["SUPABASE_PUBLISHABLE_KEY"], env["SUPABASE_SECRET_KEY"], env["SUPABASE_DB_URL"])

    # --- secrets hygiene ---------------------------------------------------------------------------------------
    def redact(self, text: str) -> str:
        raw_pw = urllib.parse.urlsplit(self.db_url).password or ""  # as written (may be %-encoded)
        pw = urllib.parse.unquote(raw_pw)
        for s in (self.secret_key, self.publishable_key, self.db_url, raw_pw, pw, urllib.parse.quote(pw, safe="")):
            if s:
                text = text.replace(s, "***")
        return text

    def describe(self) -> dict[str, str]:
        """Shape checks only — no values."""
        parts = urllib.parse.urlsplit(self.db_url)
        host = parts.hostname or ""
        return {
            "url": "ok" if self.url.endswith(".supabase.co") else "необычный адрес",
            "db_host": "pooler" if "pooler.supabase.com" in host else "НЕ pooler (прямой адрес только IPv6)",
            "db_port": str(parts.port or 5432),
            "db_password": "есть" if parts.password else "НЕТ",
        }

    # --- psql --------------------------------------------------------------------------------------------------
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
            "PGAPPNAME": "tbilisi-import",
            "LC_MESSAGES": "C",
        })
        return env

    def psql(self, *args: str, sql: str | None = None, check: bool = True) -> str:
        if any(not a.isascii() for a in args):
            # Windows passes argv in the ANSI code page → psql: «invalid byte sequence for encoding UTF8»
            raise SupaError("не-ASCII текст в аргументах psql: передайте SQL через sql=… (stdin, UTF-8)")
        exe = next((p for p in PSQL_CANDIDATES if p.is_file()), None)
        if exe is None:
            raise SupaError("psql не найден (PostgreSQL 18 для Windows: C:\\Program Files\\PostgreSQL\\18\\bin)")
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
        req = urllib.request.Request(self.url + path, data=body, method=method, headers={"apikey": k, **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
        except urllib.error.URLError as e:
            raise SupaError(self.redact(f"{method} {path}: {e.reason}")) from None

    def rest_json(self, method: str, path: str, payload: Any = None, *, key: str = "secret") -> Any:
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        status, data = self.request(method, path, key=key, body=body, headers=headers)
        if status >= 300:
            raise SupaError(self.redact(f"{method} {path} → {status}: {data[:400].decode('utf-8', 'replace')}"))
        return json.loads(data) if data else None
