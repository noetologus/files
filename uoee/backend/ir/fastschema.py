"""Быстрый валидатор подмножества JSON Schema 2020-12 для горячего пути импорта.

`jsonschema` остаётся эталоном (`validate_object_dict_reference`), но на каждый
объект IR он тратит ~1 ms: 20 000 объектов превращают импорт 10k триплетов в
17 s при бюджете §15.2 в 3 s. Схема компилируется в дерево замыканий один раз,
`$ref` разворачиваются на этапе компиляции; поддерживаются только те ключевые
слова, которые реально использует `contracts/ir.schema.json`. Эквивалентность
эталону закреплена дифференциальным тестом `tests/unit/test_fastschema.py`.

`format` намеренно игнорируется: эталонный валидатор создан без
`format_checker`, поэтому аннотация `format` не проверяется и там.
"""
from __future__ import annotations

import re
from typing import Any, Callable

Checker = Callable[[Any, str, list[str]], None]

_TYPE_CHECKS = {
    "string": lambda value: isinstance(value, str),
    "number": lambda value: isinstance(value, (int, float)) and not isinstance(value, bool),
    "integer": lambda value: isinstance(value, int) and not isinstance(value, bool),
    "boolean": lambda value: isinstance(value, bool),
    "object": lambda value: isinstance(value, dict),
    "array": lambda value: isinstance(value, list),
    "null": lambda value: value is None,
}


def _json_type(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object"


def _freeze(value: Any) -> Any:
    if isinstance(value, dict):
        return tuple(sorted((key, _freeze(item)) for key, item in value.items()))
    if isinstance(value, list):
        return tuple(_freeze(item) for item in value)
    return value


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _noop(instance: Any, path: str, errors: list[str]) -> None:
    """Схема без ограничений."""


def _always_fails(instance: Any, path: str, errors: list[str]) -> None:
    errors.append(f"{path}: схема запрещает любое значение")


def _extra_forbidden(instance: Any, path: str, errors: list[str]) -> None:
    errors.append(f"{path}: лишнее поле")


def _chain(checks: list[Checker]) -> Checker:
    if not checks:
        return _noop
    if len(checks) == 1:
        return checks[0]

    def run(instance: Any, path: str, errors: list[str]) -> None:
        for check in checks:
            check(instance, path, errors)

    return run


class _Compiler:
    """Компилирует схему в замыкания; $ref разворачивается один раз."""

    def __init__(self, root: dict[str, Any]) -> None:
        self.root = root
        self._memo: dict[int, Checker] = {}

    def compile(self, schema: Any) -> Checker:
        if schema is True or schema == {}:
            return _noop
        if schema is False:
            return _always_fails
        key = id(schema)
        cached = self._memo.get(key)
        if cached is not None:
            return cached
        slot: list[Checker] = []

        def deferred(instance: Any, path: str, errors: list[str]) -> None:
            slot[0](instance, path, errors)

        self._memo[key] = deferred
        slot.append(self._build(schema))
        self._memo[key] = slot[0]
        return slot[0]

    def _build(self, schema: dict[str, Any]) -> Checker:
        checks: list[Checker] = []
        if "$ref" in schema:
            checks.append(self.compile(self._resolve(schema["$ref"])))
        declared = schema.get("type")
        if declared is not None:
            allowed = tuple(declared) if isinstance(declared, list) else (declared,)
            expected = "/".join(allowed)

            def check_type(instance: Any, path: str, errors: list[str],
                           allowed: tuple[str, ...] = allowed, expected: str = expected) -> None:
                for name in allowed:
                    if _TYPE_CHECKS[name](instance):
                        return
                errors.append(f"{path}: ожидался тип {expected}, получен {_json_type(instance)}")

            checks.append(check_type)
        if "const" in schema:
            const = schema["const"]

            def check_const(instance: Any, path: str, errors: list[str], const: Any = const) -> None:
                if instance != const:
                    errors.append(f"{path}: значение должно быть {const!r}")

            checks.append(check_const)
        if "enum" in schema:
            allowed_values = schema["enum"]

            def check_enum(instance: Any, path: str, errors: list[str],
                           allowed_values: list[Any] = allowed_values) -> None:
                if instance not in allowed_values:
                    errors.append(f"{path}: значение не входит в перечисление")

            checks.append(check_enum)
        checks.extend(self._scalar_checks(schema))
        checks.extend(self._array_checks(schema))
        checks.extend(self._object_checks(schema))
        checks.extend(self._combinator_checks(schema))
        return _chain(checks)

    def _scalar_checks(self, schema: dict[str, Any]) -> list[Checker]:
        checks: list[Checker] = []
        if "minLength" in schema:
            limit = schema["minLength"]

            def check_min_length(instance: Any, path: str, errors: list[str], limit: int = limit) -> None:
                if isinstance(instance, str) and len(instance) < limit:
                    errors.append(f"{path}: длина {len(instance)} меньше {limit}")

            checks.append(check_min_length)
        if "maxLength" in schema:
            limit = schema["maxLength"]

            def check_max_length(instance: Any, path: str, errors: list[str], limit: int = limit) -> None:
                if isinstance(instance, str) and len(instance) > limit:
                    errors.append(f"{path}: длина {len(instance)} больше {limit}")

            checks.append(check_max_length)
        if "pattern" in schema:
            pattern = re.compile(schema["pattern"])

            def check_pattern(instance: Any, path: str, errors: list[str],
                              pattern: re.Pattern[str] = pattern) -> None:
                if isinstance(instance, str) and not pattern.search(instance):
                    errors.append(f"{path}: не соответствует шаблону {pattern.pattern}")

            checks.append(check_pattern)
        for keyword, compare, message in (
            ("minimum", lambda value, limit: value < limit, "меньше минимума"),
            ("maximum", lambda value, limit: value > limit, "больше максимума"),
            ("exclusiveMinimum", lambda value, limit: value <= limit, "не больше"),
            ("exclusiveMaximum", lambda value, limit: value >= limit, "не меньше"),
        ):
            if keyword in schema:
                limit = schema[keyword]

                def check_range(instance: Any, path: str, errors: list[str], limit: Any = limit,
                                compare: Callable[[Any, Any], bool] = compare,
                                message: str = message) -> None:
                    if _is_number(instance) and compare(instance, limit):
                        errors.append(f"{path}: {message} {limit}")

                checks.append(check_range)
        if schema.get("multipleOf"):
            divisor = schema["multipleOf"]

            def check_multiple(instance: Any, path: str, errors: list[str], divisor: Any = divisor) -> None:
                if _is_number(instance) and instance % divisor:
                    errors.append(f"{path}: не кратно {divisor}")

            checks.append(check_multiple)
        return checks

    def _array_checks(self, schema: dict[str, Any]) -> list[Checker]:
        checks: list[Checker] = []
        if "minItems" in schema:
            limit = schema["minItems"]

            def check_min_items(instance: Any, path: str, errors: list[str], limit: int = limit) -> None:
                if isinstance(instance, list) and len(instance) < limit:
                    errors.append(f"{path}: элементов {len(instance)} меньше {limit}")

            checks.append(check_min_items)
        if "maxItems" in schema:
            limit = schema["maxItems"]

            def check_max_items(instance: Any, path: str, errors: list[str], limit: int = limit) -> None:
                if isinstance(instance, list) and len(instance) > limit:
                    errors.append(f"{path}: элементов {len(instance)} больше {limit}")

            checks.append(check_max_items)
        if schema.get("uniqueItems"):
            def check_unique(instance: Any, path: str, errors: list[str]) -> None:
                if isinstance(instance, list) and len({_freeze(item) for item in instance}) != len(instance):
                    errors.append(f"{path}: элементы должны быть уникальны")

            checks.append(check_unique)
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            item_check = self.compile(item_schema)

            def check_items(instance: Any, path: str, errors: list[str],
                            item_check: Checker = item_check) -> None:
                if isinstance(instance, list):
                    for index, item in enumerate(instance):
                        item_check(item, f"{path}/{index}" if path else str(index), errors)

            checks.append(check_items)
        if "contains" in schema:
            contains = self.compile(schema["contains"])

            def check_contains(instance: Any, path: str, errors: list[str],
                               contains: Checker = contains) -> None:
                if not isinstance(instance, list):
                    return
                for index, item in enumerate(instance):
                    local: list[str] = []
                    contains(item, f"{path}/{index}" if path else str(index), local)
                    if not local:
                        return
                errors.append(f"{path}: нет элемента, удовлетворяющего contains")

            checks.append(check_contains)
        return checks

    def _object_checks(self, schema: dict[str, Any]) -> list[Checker]:
        checks: list[Checker] = []
        required = tuple(schema.get("required", ()))
        if required:
            def check_required(instance: Any, path: str, errors: list[str],
                               required: tuple[str, ...] = required) -> None:
                if not isinstance(instance, dict):
                    return
                for key in required:
                    if key not in instance:
                        errors.append(f"{path}: отсутствует обязательное поле {key}")

            checks.append(check_required)
        properties = {key: self.compile(value) for key, value in schema.get("properties", {}).items()}
        patterns = [(re.compile(pattern), self.compile(sub))
                    for pattern, sub in schema.get("patternProperties", {}).items()]
        extra = schema.get("additionalProperties", True)
        extra_check: Checker | None
        if extra is True:
            extra_check = None
        elif isinstance(extra, dict):
            extra_check = self.compile(extra)
        else:
            extra_check = _extra_forbidden
        if properties or patterns or extra_check is not None:
            def check_properties(instance: Any, path: str, errors: list[str],
                                 properties: dict[str, Checker] = properties,
                                 patterns: list[tuple[re.Pattern[str], Checker]] = patterns,
                                 extra_check: Checker | None = extra_check) -> None:
                if not isinstance(instance, dict):
                    return
                for key, value in instance.items():
                    child = f"{path}/{key}" if path else str(key)
                    checker = properties.get(key)
                    if checker is not None:
                        checker(value, child, errors)
                        continue
                    matched = False
                    for pattern, sub in patterns:
                        if pattern.search(key):
                            sub(value, child, errors)
                            matched = True
                    if matched:
                        continue
                    if extra_check is not None:
                        extra_check(value, child, errors)

            checks.append(check_properties)
        for keyword, compare in (("minProperties", lambda size, limit: size < limit),
                                 ("maxProperties", lambda size, limit: size > limit)):
            if keyword in schema:
                limit = schema[keyword]

                def check_size(instance: Any, path: str, errors: list[str], limit: int = limit,
                               compare: Callable[[int, int], bool] = compare,
                               keyword: str = keyword) -> None:
                    if isinstance(instance, dict) and compare(len(instance), limit):
                        errors.append(f"{path}: {keyword} {limit} не выполнено")

                checks.append(check_size)
        for key, needed in schema.get("dependentRequired", {}).items():
            def check_dependent(instance: Any, path: str, errors: list[str],
                                key: str = key, needed: tuple[str, ...] = tuple(needed)) -> None:
                if isinstance(instance, dict) and key in instance:
                    missing = [name for name in needed if name not in instance]
                    if missing:
                        errors.append(f"{path}: при наличии {key} нужны {missing}")

            checks.append(check_dependent)
        return checks

    def _combinator_checks(self, schema: dict[str, Any]) -> list[Checker]:
        checks: list[Checker] = [self.compile(branch) for branch in schema.get("allOf", [])]
        if "anyOf" in schema:
            branches = [self.compile(branch) for branch in schema["anyOf"]]

            def check_any_of(instance: Any, path: str, errors: list[str],
                             branches: list[Checker] = branches) -> None:
                for branch in branches:
                    local: list[str] = []
                    branch(instance, path, local)
                    if not local:
                        return
                errors.append(f"{path}: не выполнена ни одна ветвь anyOf")

            checks.append(check_any_of)
        if "oneOf" in schema:
            branches = [self.compile(branch) for branch in schema["oneOf"]]

            def check_one_of(instance: Any, path: str, errors: list[str],
                             branches: list[Checker] = branches) -> None:
                matches = 0
                for branch in branches:
                    local: list[str] = []
                    branch(instance, path, local)
                    if not local:
                        matches += 1
                if matches != 1:
                    errors.append(f"{path}: oneOf требует ровно одно совпадение, найдено {matches}")

            checks.append(check_one_of)
        if "not" in schema:
            forbidden = self.compile(schema["not"])

            def check_not(instance: Any, path: str, errors: list[str],
                          forbidden: Checker = forbidden) -> None:
                local: list[str] = []
                forbidden(instance, path, local)
                if not local:
                    errors.append(f"{path}: сработал запрет not")

            checks.append(check_not)
        if "if" in schema:
            condition = self.compile(schema["if"])
            then_check = self.compile(schema["then"]) if "then" in schema else None
            else_check = self.compile(schema["else"]) if "else" in schema else None

            def check_if(instance: Any, path: str, errors: list[str], condition: Checker = condition,
                         then_check: Checker | None = then_check,
                         else_check: Checker | None = else_check) -> None:
                local: list[str] = []
                condition(instance, path, local)
                branch = then_check if not local else else_check
                if branch is not None:
                    branch(instance, path, errors)

            checks.append(check_if)
        return checks

    def _resolve(self, reference: str) -> Any:
        if not reference.startswith("#/"):
            raise ValueError(f"внешние $ref не поддерживаются: {reference}")
        node: Any = self.root
        for part in reference[2:].split("/"):
            node = node[part]
        return node


_COMPILED: dict[int, tuple[dict[str, Any], Checker]] = {}


def _compiled(identity: int, schema: dict[str, Any]) -> Checker:
    cached = _COMPILED.get(identity)
    if cached is not None and cached[0] is schema:
        return cached[1]
    checker = _Compiler(schema).compile(schema)
    _COMPILED[identity] = (schema, checker)
    return checker


def compile_schema(schema: dict[str, Any]) -> Checker:
    """Компилирует схему; кэш привязан к идентичности объекта схемы."""
    return _compiled(id(schema), schema)


def validate(schema: dict[str, Any], instance: Any, *, path: str = "") -> list[str]:
    """Возвращает список сообщений об ошибках (пусто = валидно)."""
    errors: list[str] = []
    compile_schema(schema)(instance, path, errors)
    return errors
