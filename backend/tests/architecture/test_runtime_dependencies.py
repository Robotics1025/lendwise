"""Production code imports only packages the server image installs.

A dev-only package (installed for tests) imported by application code passes every test and then
crashes the production container at start, as httpx did on 2026-11-11.
"""

from __future__ import annotations

import ast
import re
import sys
import tomllib
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
# Import name -> distribution name, where they differ.
ALIASES = {
    "jwt": "pyjwt",
    "multipart": "python-multipart",
    "yaml": "pyyaml",
    "PIL": "pillow",
    "argon2": "argon2-cffi",
    "google": "google-genai",
    "langchain_groq": "langchain-groq",
    "langchain_core": "langchain-core",
}
# Installed with a runtime dependency (fastapi brings pydantic and starlette).
TRANSITIVE = {
    "pydantic",
    "starlette",
    "sqlalchemy",
    "typing_extensions",
    "langchain_core",
    "langchain-core",
}


def runtime_distributions() -> set[str]:
    project = tomllib.loads((BACKEND / "pyproject.toml").read_text())["project"]
    return {re.split(r"[<>=\[ ;]", dep, maxsplit=1)[0].lower() for dep in project["dependencies"]}


def third_party_imports() -> set[str]:
    found: set[str] = set()
    for path in (BACKEND / "src" / "lending").rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            names = (
                [a.name for a in node.names]
                if isinstance(node, ast.Import)
                else [node.module or ""]
                if isinstance(node, ast.ImportFrom) and node.level == 0
                else []
            )
            found.update(n.split(".")[0] for n in names if n)
    return {n for n in found if n not in sys.stdlib_module_names and n not in {"lending", ""}}


def test_every_third_party_import_is_a_runtime_dependency() -> None:
    declared = runtime_distributions() | TRANSITIVE
    missing = sorted(
        name for name in third_party_imports() if ALIASES.get(name, name).lower() not in declared
    )
    assert missing == [], f"add to [project].dependencies, not a dev group: {missing}"
