"""Turn read-model dataclasses into JSON-ready primitives and back.

Read models are frozen dataclasses of str/int/bool, nested dataclasses, tuples and optionals.
Idempotency replays store them as JSON and must rebuild the identical object, and HTTP must render
some optional fields as absent rather than null (`omit_if_none`).
"""

from __future__ import annotations

import types
from dataclasses import MISSING, field, fields, is_dataclass
from typing import Any, Union, cast, get_args, get_origin, get_type_hints

OMIT_IF_NONE = "omit_if_none"


def omit_if_none() -> Any:
    """A dataclass field defaulting to None that is left out of the primitive form when None."""
    return field(default=None, metadata={OMIT_IF_NONE: True})


def to_primitive(value: object) -> Any:
    if is_dataclass(value) and not isinstance(value, type):
        result: dict[str, Any] = {}
        for f in fields(value):
            item = getattr(value, f.name)
            if item is None and f.metadata.get(OMIT_IF_NONE):
                continue
            result[f.name] = to_primitive(item)
        return result
    if isinstance(value, list | tuple):
        return [to_primitive(item) for item in value]
    if isinstance(value, dict):
        return {str(key): to_primitive(item) for key, item in value.items()}
    if value is None or isinstance(value, str | int | bool):
        return value
    raise TypeError(f"cannot serialise {type(value).__name__}; read models hold primitives only")


def from_primitive[T](cls: type[T], data: Any) -> T:
    return cast(T, _build(cls, data))


def _build(tp: Any, data: Any) -> Any:
    origin = get_origin(tp)
    if origin in (Union, types.UnionType):
        options = [arg for arg in get_args(tp) if arg is not type(None)]
        if data is None:
            return None
        if len(options) != 1:
            raise TypeError(f"unsupported union {tp}")
        return _build(options[0], data)
    if origin in (tuple, list):
        item_type = get_args(tp)[0]
        items = [_build(item_type, item) for item in data]
        return tuple(items) if origin is tuple else items
    if isinstance(tp, type) and is_dataclass(tp):
        hints = get_type_hints(tp)
        kwargs: dict[str, Any] = {}
        for f in fields(tp):
            if f.name in data:
                kwargs[f.name] = _build(hints[f.name], data[f.name])
            elif f.default is MISSING and f.default_factory is MISSING:
                raise KeyError(f"{tp.__name__}.{f.name} is missing")
        return tp(**kwargs)
    return data
