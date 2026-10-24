"""Architecture tests enforcing ADR 0001 (modular monolith, hexagonal layers).

Every ``.py`` file under ``src/lending`` is parsed with :mod:`ast`; every import
(module level, inside functions, inside ``TYPE_CHECKING`` blocks, relative or
absolute, plus ``importlib.import_module("...")`` / ``__import__("...")`` calls
with a literal argument) is checked against the rules below.

Do not weaken these rules to make a change pass. Changing them requires a new ADR.
"""

from __future__ import annotations

import ast
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import pytest

ROOT_PACKAGE = "lending"
SRC_ROOT = Path(__file__).resolve().parents[2] / "src"
PACKAGE_ROOT = SRC_ROOT / ROOT_PACKAGE

LAYERS = ("domain", "application", "infrastructure", "presentation")
SHARED_CONTEXT = "shared"
COMPOSITION_ROOT = f"{ROOT_PACKAGE}.main"

ALLOWED_LAYER_IMPORTS: dict[str, frozenset[str]] = {
    "domain": frozenset({"domain"}),
    "application": frozenset({"domain", "application"}),
    "infrastructure": frozenset({"domain", "application", "infrastructure"}),
    "presentation": frozenset({"domain", "application", "presentation"}),
}

# Frameworks / adapters the application layer must stay ignorant of.
APPLICATION_FORBIDDEN_THIRD_PARTY = frozenset(
    {"fastapi", "starlette", "pydantic", "sqlalchemy", "httpx"}
)

STDLIB = frozenset(sys.stdlib_module_names)


# --------------------------------------------------------------------------- #
# Pure checker
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class ImportRef:
    target: str
    lineno: int


def _resolve_relative(module_name: str, is_package: bool, level: int, module: str | None) -> str:
    """Resolve ``from <.. level><module> import ...`` to an absolute module name."""
    package_parts = module_name.split(".") if is_package else module_name.split(".")[:-1]
    if level - 1 > len(package_parts) - 1:
        raise ValueError(f"relative import beyond top-level package in {module_name}")
    base_parts = package_parts[: len(package_parts) - (level - 1)]
    if module:
        base_parts = [*base_parts, *module.split(".")]
    return ".".join(base_parts)


def _literal_dynamic_import(node: ast.Call) -> str | None:
    func = node.func
    is_dynamic = (isinstance(func, ast.Name) and func.id in {"__import__", "import_module"}) or (
        isinstance(func, ast.Attribute) and func.attr == "import_module"
    )
    if not is_dynamic or not node.args:
        return None
    first = node.args[0]
    if isinstance(first, ast.Constant) and isinstance(first.value, str):
        return first.value
    return None


def collect_imports(module_name: str, source: str, *, is_package: bool = False) -> list[ImportRef]:
    """Return every imported module referenced anywhere in ``source``."""
    tree = ast.parse(source)
    refs: list[ImportRef] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            refs.extend(ImportRef(alias.name, node.lineno) for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                base = _resolve_relative(module_name, is_package, node.level, node.module)
            else:
                base = node.module or ""
            refs.append(ImportRef(base, node.lineno))
            # ``from lending.x import domain`` may import a submodule: when the base is
            # above layer depth, treat each imported name as a potential submodule.
            base_parts = base.split(".")
            if base_parts[0] == ROOT_PACKAGE and len(base_parts) < 3:
                refs.extend(
                    ImportRef(f"{base}.{alias.name}", node.lineno)
                    for alias in node.names
                    if alias.name != "*"
                )
        elif isinstance(node, ast.Call):
            target = _literal_dynamic_import(node)
            if target is not None:
                refs.append(ImportRef(target, node.lineno))
    return refs


def _is_exempt(parts: list[str], is_package: bool) -> bool:
    """``lending.main`` and package roots at ``lending`` / ``lending.<context>`` level."""
    name = ".".join(parts)
    if name == COMPOSITION_ROOT:
        return True
    return is_package and len(parts) <= 2


def violations(module_name: str, source: str, *, is_package: bool = False) -> list[str]:
    """Return human-readable ADR 0001 violations for one module. Empty means clean."""
    parts = module_name.split(".")
    if parts[0] != ROOT_PACKAGE:
        return [f"{module_name}: not inside the '{ROOT_PACKAGE}' package"]
    if module_name == COMPOSITION_ROOT:
        return []

    problems: list[str] = []
    exempt = _is_exempt(parts, is_package)

    context = parts[1] if len(parts) > 1 else None
    layer: str | None = None
    if not exempt:
        if len(parts) < 3:
            return [
                f"{module_name}: module path must be "
                f"'{ROOT_PACKAGE}.<context>.<layer>[...]' with layer in {LAYERS}"
            ]
        layer = parts[2]
        if layer not in LAYERS:
            return [f"{module_name}: unknown layer '{layer}' (expected one of {LAYERS})"]

    for ref in collect_imports(module_name, source, is_package=is_package):
        where = f"{module_name}:{ref.lineno} imports '{ref.target}'"
        target_parts = ref.target.split(".")
        top = target_parts[0]

        if top == ROOT_PACKAGE:
            if ref.target == COMPOSITION_ROOT or ref.target.startswith(COMPOSITION_ROOT + "."):
                problems.append(f"{where}: only the composition root may reference lending.main")
                continue
            if len(target_parts) < 2:
                problems.append(f"{where}: import a concrete context module, not the root package")
                continue
            target_context = target_parts[1]
            if context is not None and target_context not in {context, SHARED_CONTEXT}:
                problems.append(
                    f"{where}: context '{context}' may import only itself and "
                    f"'{ROOT_PACKAGE}.{SHARED_CONTEXT}'"
                )
            if context == SHARED_CONTEXT and target_context != SHARED_CONTEXT:
                problems.append(f"{where}: '{ROOT_PACKAGE}.shared' must not import other contexts")
            if layer is None:
                continue
            if len(target_parts) < 3:
                problems.append(
                    f"{where}: layer module must import a concrete layer, "
                    f"not the context package '{ROOT_PACKAGE}.{target_context}'"
                )
                continue
            target_layer = target_parts[2]
            if target_layer not in ALLOWED_LAYER_IMPORTS[layer]:
                allowed = sorted(ALLOWED_LAYER_IMPORTS[layer])
                problems.append(
                    f"{where}: '{layer}' layer may import only {allowed}, not '{target_layer}'"
                )
            continue

        if layer == "domain" and top not in STDLIB:
            problems.append(f"{where}: domain may import only the standard library and lending")
        if layer == "application" and top in APPLICATION_FORBIDDEN_THIRD_PARTY:
            problems.append(f"{where}: application must not depend on framework/adapter '{top}'")

    return problems


# --------------------------------------------------------------------------- #
# Scanning the real source tree
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class SourceModule:
    name: str
    path: Path
    is_package: bool


def _discover_modules() -> list[SourceModule]:
    modules: list[SourceModule] = []
    for path in sorted(PACKAGE_ROOT.rglob("*.py")):
        rel = path.relative_to(SRC_ROOT).with_suffix("")
        parts = list(rel.parts)
        is_package = parts[-1] == "__init__"
        if is_package:
            parts = parts[:-1]
        modules.append(SourceModule(".".join(parts), path, is_package))
    return modules


MODULES = _discover_modules()


def _layer_of(module_name: str) -> str | None:
    parts = module_name.split(".")
    return parts[2] if len(parts) >= 3 and parts[2] in LAYERS else None


@pytest.mark.parametrize("module", MODULES, ids=[m.name for m in MODULES])
def test_module_respects_adr_0001(module: SourceModule) -> None:
    source = module.path.read_text(encoding="utf-8")
    found = violations(module.name, source, is_package=module.is_package)
    assert not found, f"{module.path}:\n  " + "\n  ".join(found)


def test_every_source_directory_is_a_package() -> None:
    missing = sorted(
        str(directory.relative_to(SRC_ROOT))
        for directory in {p.parent for p in PACKAGE_ROOT.rglob("*.py")}
        if not (directory / "__init__.py").exists()
    )
    assert not missing, f"directories with .py files but no __init__.py: {missing}"


def test_scan_is_not_empty_for_any_existing_layer() -> None:
    assert MODULES, f"no modules found under {PACKAGE_ROOT}"
    layer_dirs = {d.name for d in PACKAGE_ROOT.glob("*/*") if d.is_dir() and d.name in LAYERS}
    counts = Counter(layer for m in MODULES if (layer := _layer_of(m.name)) is not None)
    assert {"domain", "application"} <= layer_dirs, f"core layers missing: {layer_dirs}"
    empty = sorted(layer for layer in layer_dirs if counts[layer] == 0)
    assert not empty, f"layers present on disk but no modules scanned: {empty}"


# --------------------------------------------------------------------------- #
# Self-tests: prove the checker actually catches violations
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(
    ("module_name", "source", "expected_fragment"),
    [
        pytest.param(
            "lending.origination.domain.x",
            "import fastapi\n",
            "standard library",
            id="domain-imports-third-party",
        ),
        pytest.param(
            "lending.origination.domain.x",
            "from pydantic import BaseModel\n",
            "standard library",
            id="domain-imports-pydantic",
        ),
        pytest.param(
            "lending.origination.domain.x",
            "def f():\n    import sqlalchemy\n",
            "standard library",
            id="domain-imports-third-party-inside-function",
        ),
        pytest.param(
            "lending.origination.domain.x",
            "from typing import TYPE_CHECKING\n"
            "if TYPE_CHECKING:\n"
            "    from lending.origination.application.service import S\n",
            "'domain' layer may import only",
            id="domain-imports-application-under-type-checking",
        ),
        pytest.param(
            "lending.origination.domain.x",
            "from ..application import service\n",
            "'domain' layer may import only",
            id="domain-relative-import-of-application",
        ),
        pytest.param(
            "lending.origination.application.x",
            "from lending.origination.infrastructure.in_memory import Repo\n",
            "'application' layer may import only",
            id="application-imports-infrastructure",
        ),
        pytest.param(
            "lending.origination.application.x",
            "from lending.origination.presentation import http\n",
            "'application' layer may import only",
            id="application-imports-presentation",
        ),
        pytest.param(
            "lending.origination.application.x",
            "import fastapi\n",
            "framework/adapter 'fastapi'",
            id="application-imports-fastapi",
        ),
        pytest.param(
            "lending.origination.application.x",
            "from sqlalchemy.orm import Session\n",
            "framework/adapter 'sqlalchemy'",
            id="application-imports-sqlalchemy",
        ),
        pytest.param(
            "lending.origination.presentation.http",
            "from lending.origination.infrastructure import in_memory\n",
            "'presentation' layer may import only",
            id="presentation-imports-infrastructure",
        ),
        pytest.param(
            "lending.origination.domain.x",
            "from lending.payments.domain.payout import Payout\n",
            "may import only itself",
            id="origination-imports-payments-domain",
        ),
        pytest.param(
            "lending.origination.application.x",
            "from lending import payments\n",
            "may import only itself",
            id="origination-imports-payments-package",
        ),
        pytest.param(
            "lending.shared.domain.x",
            "from lending.origination.domain.events import E\n",
            "must not import other contexts",
            id="shared-imports-origination",
        ),
        pytest.param(
            "lending.origination.infrastructure.x",
            "from lending.main import app\n",
            "composition root",
            id="infrastructure-imports-main",
        ),
        pytest.param(
            "lending.origination.application.x",
            "import importlib\nimportlib.import_module('lending.origination.infrastructure.db')\n",
            "'application' layer may import only",
            id="dynamic-import-of-infrastructure",
        ),
        pytest.param(
            "lending.helpers",
            "",
            "module path must be",
            id="module-outside-a-layer",
        ),
        pytest.param(
            "lending.origination.adapters.x",
            "",
            "unknown layer",
            id="unknown-layer",
        ),
    ],
)
def test_checker_detects_violation(module_name: str, source: str, expected_fragment: str) -> None:
    found = violations(module_name, source)
    assert any(expected_fragment in v for v in found), found


@pytest.mark.parametrize(
    ("module_name", "source", "is_package"),
    [
        pytest.param(
            "lending.origination.domain.x",
            "from __future__ import annotations\nfrom decimal import Decimal\n"
            "from lending.shared.domain.money import Money\nfrom . import events\n",
            False,
            id="domain-stdlib-and-shared-domain",
        ),
        pytest.param(
            "lending.origination.application.x",
            "from lending.origination.domain.x import A\n"
            "from lending.shared.application import p\n",
            False,
            id="application-domain-and-application",
        ),
        pytest.param(
            "lending.origination.infrastructure.x",
            "import sqlalchemy\nfrom lending.origination.application.ports import UnitOfWork\n",
            False,
            id="infrastructure-third-party-and-application",
        ),
        pytest.param(
            "lending.origination.presentation.http",
            "from fastapi import APIRouter\nfrom lending.shared.presentation.errors import h\n",
            False,
            id="presentation-fastapi-and-shared-presentation",
        ),
        pytest.param(
            "lending.main",
            "from lending.origination.infrastructure.in_memory import Repo\nimport fastapi\n",
            False,
            id="composition-root-is-exempt",
        ),
        pytest.param("lending.origination", "", True, id="context-package-init"),
    ],
)
def test_checker_accepts_allowed_imports(module_name: str, source: str, is_package: bool) -> None:
    assert violations(module_name, source, is_package=is_package) == []


def test_relative_imports_resolve_against_package() -> None:
    refs = collect_imports("lending.origination.domain", "from .events import E\n", is_package=True)
    assert refs[0].target == "lending.origination.domain.events"
    refs = collect_imports("lending.origination.domain.x", "from ..application.s import S\n")
    assert refs[0].target == "lending.origination.application.s"
