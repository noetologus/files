#!/usr/bin/env python3
"""Build the canonical atlas.ftp/1.0 registry (PB/2.0 side B).

The source of truth is this script: JSON is generated deterministically so the
schema, the Python engine and the browser mirror cannot drift by hand.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "ftp"
DATA = ROOT / "data" / "ftp"

# One atom is deliberately a derived output in the source table: the source
# table has 77 lines while the contract says 76 atoms.  forecast_error_metric is
# a metric *provided* by FORECAST.POINT, not a primary input, so it is kept in
# `derived_atoms` and is not counted as a primary atom.
ATOMS = [
    # A. Ряды (7)
    ("load_series_kW", "series", "kW", "min15", "Есть ряд нагрузки, за какой период, с каким шагом?", "series"),
    ("pv_series_kW", "series", "kW", "min15", "Есть ряд генерации PV?", "series"),
    ("price_series_EUR_MWh", "series", "EUR/MWh", "min15", "Есть ряд цен и по какому рынку (DA/ID/небаланс)?", "series"),
    ("flex_request_series_kW", "series", "kW", "min15", "Есть ряд запросов гибкости от оператора?", "series"),
    ("soc_series_pct", "series", "1", "min", "Есть ряд SOC по каждому активу?", "series"),
    ("unit_error_series", "series", "1", "h", "Есть ряд ошибок по отдельным объектам, не по портфелю?", "series"),
    ("input_output_series", "set", "-", "min15", "Есть синхронные ряды входов и выходов объекта?", "series"),
    # B. Качество и метрология (8)
    ("history_depth_months", "scalar", "mo", "static", "За сколько месяцев есть данные?", "quality"),
    ("gap_mask", "mask", "1", "min15", "Есть маска пропусков по времени и по объектам?", "quality"),
    ("error_corr_rho", "scalar", "1", "static", "Какова корреляция ошибок/пропусков между объектами одного шлюза?", "quality"),
    ("outlier_rule", "doc", "-", "static", "Каким правилом отсеиваются выбросы?", "quality"),
    ("clock_sync_error_s", "scalar", "s", "static", "Какова рассинхронизация меток времени?", "quality"),
    ("telemetry_latency_s", "scalar", "s", "static", "Какова задержка доставки телеметрии?", "quality"),
    ("metering_class", "enum", "-", "static", "Какой класс учёта у портфеля?", "quality"),
    ("measurement_accuracy", "scalar", "1", "static", "Какова погрешность измерений?", "quality"),
    # C. Сеть и активы (8)
    ("topology_graph", "graph", "-", "static", "Есть схема соединений с ID элементов?", "network"),
    ("measurement_map", "set", "-", "static", "Какие измерения в каких точках стоят?", "network"),
    ("pmu_available", "bool", "-", "static", "Есть синхрофазорные измерения?", "network"),
    ("thermal_limit_kW", "scalar", "kW", "static", "Каковы тепловые пределы элементов?", "network"),
    ("voltage_limits_pu", "set", "1", "static", "Каковы допустимые пределы напряжения?", "network"),
    ("injection_series_kW", "series", "kW", "min15", "Есть ряды инъекций по узлам?", "network"),
    ("portfolio_size_n", "scalar", "1", "static", "Сколько объектов в портфеле?", "network"),
    ("budget_EUR", "scalar", "EUR", "static", "Каков бюджет на измерения?", "network"),
    # D. Накопители и управляемость (9)
    ("capacity_kWh", "scalar", "kWh", "static", "Какова ёмкость активов?", "storage"),
    ("power_kW", "scalar", "kW", "static", "Какова мощность активов?", "storage"),
    ("round_trip_eff", "scalar", "1", "static", "Каков КПД полного цикла?", "storage"),
    ("degradation_cost_EUR_kWh", "scalar", "EUR/kWh", "static", "Какова стоимость деградации на кВт·ч оборота?", "storage"),
    ("availability_mask", "mask", "1", "min15", "Есть маска доступности активов по времени?", "storage"),
    ("activation_latency_s", "scalar", "s", "static", "За сколько секунд актив исполняет команду?", "storage"),
    ("authority_per_asset", "doc", "-", "static", "Есть ли полномочие управлять каждым активом?", "storage"),
    ("activation_chain", "set", "-", "static", "Замкнута ли цепочка полномочие→протокол→устройство→подтверждение?", "storage"),
    ("accuracy_target", "scalar", "1", "static", "Какая целевая полнота наблюдения?", "storage"),
    # E. Протоколы (4)
    ("protocol_set", "set", "-", "static", "Какие протоколы используются?", "protocol"),
    ("device_model_matrix", "set", "-", "static", "Какие модели устройств и версии прошивок в парке?", "protocol"),
    ("conformance_test_suite", "doc", "-", "static", "Каким набором тестов проверяется соответствие?", "protocol"),
    ("protocol_conformance_result", "doc", "-", "static", "Каковы результаты conformance по каждому устройству?", "protocol"),
    # F. Рынок и нормы (8)
    ("market_rulebook_version", "doc", "-", "static", "Какая версия правил рынка применима?", "market"),
    ("reserve_product_spec", "doc", "-", "static", "Каковы требования продукта резерва?", "market"),
    ("min_bid_kW", "scalar", "kW", "static", "Каков минимальный объём заявки?", "market"),
    ("portfolio_capacity_kW", "scalar", "kW", "static", "Какова подтверждаемая мощность портфеля?", "market"),
    ("prequalification_test_result", "doc", "-", "static", "Пройдена ли преквалификация?", "market"),
    ("legal_entity_status", "doc", "-", "static", "Каков юридический статус участника?", "market"),
    ("price_or_reserve_signal", "series", "EUR/MWh", "min15", "Есть сигнал цены/резерва для планирования?", "market"),
    ("settlement_rule", "doc", "-", "static", "Как считается расчёт и штраф за небаланс?", "market"),
    # G. Цели, нормы, решения (12)
    ("norm_ref", "norm", "-", "static", "Относительно какой нормы, допуск, чей владелец, конститутивная/регулятивная?", "decision"),
    ("measured_fact", "claim", "-", "static", "Каким фактом измеряется соблюдение?", "decision"),
    ("test_procedure", "doc", "-", "static", "Каким тестом проверяется соответствие?", "decision"),
    ("objective_ref", "doc", "-", "static", "Что именно оптимизируется и кто утвердил?", "decision"),
    ("criteria_set", "set", "-", "static", "Какие критерии выбора?", "decision"),
    ("objective_weights", "set", "-", "static", "Каковы веса критериев и кем утверждены?", "decision"),
    ("alternative_set", "set", "-", "static", "Какие альтернативы рассматриваются?", "decision"),
    ("decision_owner", "doc", "-", "static", "Кто полномочен решать при конфликте критериев?", "decision"),
    ("value_model", "doc", "-", "static", "Есть финансовая модель выручки/затрат?", "decision"),
    ("constraint_set", "set", "-", "static", "Какие ограничения допустимости?", "decision"),
    ("resource_pool", "set", "-", "static", "Каков пул распределяемого ресурса?", "decision"),
    ("demand_set", "set", "-", "static", "Какие заявки на ресурс?", "decision"),
    # H. Модели, проверка, динамика (12 primary; forecast_error_metric is derived)
    ("base_forecast_model", "model", "-", "min15", "Есть базовая модель прогноза?", "model"),
    ("calibration_set", "set", "-", "h", "Есть отдельный калибровочный набор?", "model"),
    ("holdout_split", "doc", "-", "static", "Как разделены обучение/калибровка/тест?", "model"),
    ("calendar_features", "set", "-", "day", "Какие календарные признаки используются?", "model"),
    ("regime_labels", "set", "-", "h", "Есть метки режимов (сезон, тип дня, аномалия)?", "model"),
    ("model_equations", "model", "-", "static", "Записаны ли уравнения объекта?", "model"),
    ("param_prior", "set", "-", "static", "Есть априорные оценки параметров?", "model"),
    ("excitation_check", "doc", "-", "static", "Достаточно ли возбуждения в данных для идентификации?", "model"),
    ("state_transition_model", "model", "-", "min15", "Есть модель переходов состояний?", "model"),
    ("threshold_ref", "doc", "-", "static", "Где порог смены режима и чем подтверждён?", "model"),
    ("disturbance_set", "set", "-", "static", "Какие сценарии возмущений рассматриваются?", "model"),
    # I. Наблюдение инцидентов и потоки (9)
    ("alarm_labels", "set", "-", "h", "Есть размеченные инциденты?", "incident"),
    ("detection_threshold", "scalar", "1", "static", "Каков порог срабатывания?", "incident"),
    ("arrival_rate_1_h", "scalar", "1/h", "h", "Какова интенсивность поступления заявок/команд?", "incident"),
    ("service_rate_1_h", "scalar", "1/h", "h", "Какова скорость обработки?", "incident"),
    ("sla_deadline_s", "scalar", "s", "static", "Каков дедлайн по SLA?", "incident"),
    ("counterparty_set", "set", "-", "static", "Кто стороны взаимодействия?", "incident"),
    ("incentive_scheme", "doc", "-", "static", "Как устроены стимулы сторон?", "incident"),
    ("private_objective_set", "set", "-", "static", "Каковы частные цели сторон?", "incident"),
    ("information_structure", "doc", "-", "static", "Кто что знает и когда?", "incident"),
]

DERIVED = [
    {
        "id": "forecast_error_metric",
        "type": "scalar",
        "unit": "1",
        "scale": "static",
        "q": "Какая метрика ошибки и на каком периоде?",
        "derived_from": "point_forecast+holdout_split",
        "src": "output of FP.FORECAST.POINT",
    }
]

OPERATORS = [
    ("DECOMPOSE", "объект составной", "части с типами и границами"),
    ("COMPOSE", "порты согласованы", "связная структура"),
    ("PROJECT", "задан аспект", "проекция без потери единиц"),
    ("AGGREGATE", "известна корреляция", "агрегат + оценка ошибки агрегации"),
    ("IDENTIFY", "есть возбуждение", "параметры с интервалами"),
    ("ESTIMATE", "есть модель измерений", "оценка состояния + остаток"),
    ("PREDICT", "есть история и holdout", "прогноз + метрика"),
    ("OPTIMIZE", "одна цель, непустое множество", "допустимый план"),
    ("CONTROL", "полномочие + латентность", "исполнимая команда"),
    ("VERIFY", "есть критерий и тест", "вердикт с основанием"),
    ("SIMULATE", "есть модель переходов", "траектории сценариев"),
    ("INFER", "есть посылки и правила", "вывод со статусом"),
]

TARGET_OPTIONS = ["load_series_kW", "pv_series_kW", "price_series_EUR_MWh"]


def atom(aid: str, type_: str, unit: str, scale: str, q: str, group: str) -> dict:
    return {"id": aid, "type": type_, "unit": unit, "scale": scale, "q": q, "group": group}


def p(*, pid, label, lens, requires, provides, premises, vetoes, operators,
      ports, composable_with=(), optional=(), variants=(), bind=None,
      limitations="", atlas_hint=None, status="std") -> dict:
    x = {
        "id": pid, "l": label, "lens": list(lens), "requires": list(requires),
        "optional": list(optional), "provides": list(provides),
        "premises": [premises], "vetoes": vetoes, "variants": list(variants),
        "operators": list(operators), "ports": ports,
        "composable_with": list(composable_with), "limitations": limitations,
        "atlas_hint": atlas_hint or {}, "status": status,
    }
    if bind:
        x["bind"] = bind
    return x


def port(name, unit, scale, role, atom_id=None):
    x = {"name": name, "unit": unit, "scale": scale, "role": role}
    if atom_id:
        x["atom"] = atom_id
    return x


PATTERNS = [
    p(pid="FP.FORECAST.POINT", label="Точечный прогноз", lens=["LOOP"],
      bind={"target": TARGET_OPTIONS},
      requires=["bind.target", "history_depth_months", "gap_mask", "calendar_features", "holdout_split"],
      optional=["regime_labels", "base_forecast_model"],
      provides=["point_forecast", "error_metric"],
      premises="≥2 сезонных цикла либо сезонность не используется",
      vetoes=[{"id": "V.FPOINT.SEASON", "when": "has(history_depth_months) && history_depth_months<24 && uses_season", "alt": ["variant:no_season"]}],
      variants=["seasonal", "no_season"], operators=["ESTIMATE", "PREDICT", "VERIFY"],
      ports=[port("history", "mo", "static", "in", "history_depth_months"),
             port("forecast", "kW", "min15", "out"), port("error", "1", "static", "out")],
      composable_with=["FP.FORECAST.INTERVAL", "FP.STORAGE.SCHEDULE", "FP.AGGREGATION.CORRELATED"],
      limitations="точечный прогноз не даёт гарантии покрытия; сезонность требует истории",
      atlas_hint={"tags": ["прогноз", "нагрузка"]}),
    p(pid="FP.FORECAST.INTERVAL", label="Интервальный прогноз с гарантией покрытия", lens=["LOOP"],
      requires=["base_forecast_model", "calibration_set", "gap_mask", "regime_labels"],
      optional=["holdout_split"], provides=["prediction_interval", "coverage_guarantee"],
      premises="для variant=exchangeable: обменяемость калибровки и теста",
      vetoes=[{"id": "V.FINT.EXCH", "when": "has(regime_labels) && claim(regime_shift_confirmed) && variant=='exchangeable'", "alt": ["variant:weighted", "variant:adaptive", "variant:block_bootstrap"]}],
      variants=["exchangeable", "weighted", "adaptive", "block_bootstrap"],
      operators=["ESTIMATE", "PREDICT", "VERIFY"],
      ports=[port("point_forecast", "kW", "min15", "in"), port("interval", "kW", "min15", "out"),
             port("coverage", "1", "static", "out")],
      composable_with=["FP.FORECAST.POINT", "FP.STORAGE.SCHEDULE", "FP.RESOURCE.ALLOCATION", "FP.AGGREGATION.CORRELATED"],
      limitations="гарантия покрытия marginal, не условная по режиму; при сдвиге режима нужен weighted/adaptive",
      atlas_hint={"tags": ["прогноз", "неопределённость", "conformal"]}),
    p(pid="FP.STATE.ESTIMATION", label="Оценка состояния", lens=["LOOP"],
      requires=["topology_graph", "measurement_map", "measurement_accuracy", "model_equations"],
      optional=["state_transition_model", "pmu_available"], provides=["state_estimate", "residual"],
      premises="измерения связывают состояния",
      vetoes=[{"id": "V.STATE.RANK", "when": "has(measurement_map) && claim(observable_rank_is_deficient)", "alt": ["FP.OBSERVABILITY.ANALYSIS", "FP.SENSOR.PLACEMENT"]}],
      operators=["IDENTIFY", "ESTIMATE", "VERIFY"],
      ports=[port("topology", "-", "static", "in", "topology_graph"), port("state", "1", "min15", "out")],
      composable_with=["FP.OBSERVABILITY.ANALYSIS", "FP.SENSOR.PLACEMENT", "FP.STORAGE.SCHEDULE"],
      limitations="наблюдаемость и модель измерений обязательны; оценка не заменяет физическую модель",
      atlas_hint={"tags": ["state estimation", "наблюдаемость"]}),
    p(pid="FP.OBSERVABILITY.ANALYSIS", label="Наблюдаемость", lens=["LOOP"],
      requires=["topology_graph", "measurement_map"], optional=["measurement_accuracy"],
      provides=["observable_islands", "rank_deficit"], premises="топология стационарна на горизонте",
      vetoes=[{"id": "V.OBS.STALE", "when": "has(topology_graph) && claim(topology_stale)", "alt": ["FP.PARAM.IDENTIFY"]}],
      operators=["DECOMPOSE", "INFER"],
      ports=[port("topology", "-", "static", "in", "topology_graph"), port("islands", "1", "static", "out")],
      composable_with=["FP.STATE.ESTIMATION", "FP.SENSOR.PLACEMENT"],
      limitations="ранг считается по модели измерений; статическая топология — предпосылка",
      atlas_hint={"tags": ["наблюдаемость", "топология"]}),
    p(pid="FP.SENSOR.PLACEMENT", label="Размещение измерений", lens=["LOOP"],
      requires=["topology_graph", "measurement_map", "budget_EUR", "accuracy_target"],
      optional=["pmu_available"], provides=["placement_plan"], premises="бюджет положителен",
      vetoes=[{"id": "V.SENSOR.BUDGET", "when": "has(budget_EUR) && budget_EUR<=0", "alt": ["FP.OBSERVABILITY.ANALYSIS"]}],
      operators=["OPTIMIZE", "VERIFY"],
      ports=[port("budget", "EUR", "static", "in", "budget_EUR"), port("placement", "1", "static", "out")],
      composable_with=["FP.OBSERVABILITY.ANALYSIS", "FP.STATE.ESTIMATION"],
      limitations="план не гарантирует наблюдаемость без проверки ранга",
      atlas_hint={"tags": ["измерения", "оптимизация"]}),
    p(pid="FP.DATA.QUALITY", label="Качество данных и пропуски", lens=["LOOP"],
      requires=["gap_mask", "outlier_rule", "clock_sync_error_s", "telemetry_latency_s"],
      optional=["measurement_accuracy"], provides=["clean_series", "quality_report"],
      premises="пропуски различимы по объектам",
      vetoes=[{"id": "V.DATA.AGG", "when": "has(gap_mask) && gap_mask.resolution=='aggregate_only'", "alt": ["FP.AGGREGATION.CORRELATED"]}],
      operators=["DECOMPOSE", "ESTIMATE", "VERIFY"],
      ports=[port("gaps", "1", "min15", "in", "gap_mask"), port("clean", "kW", "min15", "out")],
      composable_with=["FP.FORECAST.POINT", "FP.FORECAST.INTERVAL", "FP.AGGREGATION.CORRELATED", "FP.ANOMALY.DETECT"],
      limitations="агрегированная маска не позволяет разделить объекты",
      atlas_hint={"tags": ["данные", "пропуски", "качество"]}),
    p(pid="FP.NETWORK.FLOW", label="Потоки и пропускная способность", lens=["FLOW"],
      requires=["topology_graph", "thermal_limit_kW", "voltage_limits_pu", "injection_series_kW"],
      optional=["measurement_map"], provides=["hosting_capacity_kW", "bottleneck"],
      premises="пределы в тех же единицах и той же топологии",
      vetoes=[{"id": "V.FLOW.UNIT", "when": "claim(unit_mismatch_thermal_injection) || claim(topology_id_mismatch)", "alt": ["FP.PARAM.IDENTIFY"]}],
      operators=["COMPOSE", "OPTIMIZE", "VERIFY"],
      ports=[port("thermal", "kW", "static", "in", "thermal_limit_kW"), port("hosting", "kW", "static", "out")],
      composable_with=["FP.STATE.ESTIMATION", "FP.SENSOR.PLACEMENT", "FP.STABILITY.THRESHOLD"],
      limitations="статические пределы не описывают динамику; единицы должны совпадать",
      atlas_hint={"tags": ["сеть", "потоки", "hosting capacity"]}),
    p(pid="FP.STORAGE.SCHEDULE", label="Планирование заряда/разряда накопителей", lens=["LOOP", "FLOW"],
      requires=["soc_series_pct", "capacity_kWh", "power_kW", "round_trip_eff",
                "degradation_cost_EUR_kWh", "price_or_reserve_signal",
                "availability_mask", "activation_latency_s", "accuracy_target"],
      optional=["reserve_product_spec", "min_bid_kW"],
      provides=["charge_schedule_kW", "expected_revenue_EUR", "available_flex_kW"],
      premises="каждый актив в границе управляем: полномочие + протокол + подтверждение",
      vetoes=[
          {"id": "V.STORAGE.AUTH", "when": "claim(authority_missing_within_boundary)", "alt": ["FP.RESOURCE.ALLOCATION", "FP.INTEROP.CONFORMANCE"]},
          {"id": "V.STORAGE.CONF", "when": "has(protocol_conformance_result) && claim(conformance_fail_share>0) && claim(shares_asset_population)", "alt": ["FP.INTEROP.CONFORMANCE"]},
      ],
      operators=["IDENTIFY", "ESTIMATE", "PREDICT", "OPTIMIZE", "CONTROL", "VERIFY"],
      ports=[port("power", "kW", "min15", "out"), port("energy", "kWh", "min15", "in"),
             port("price", "EUR/MWh", "min15", "in", "price_or_reserve_signal"),
             port("availability", "1", "min15", "in", "availability_mask")],
      composable_with=["FP.FORECAST.POINT", "FP.FORECAST.INTERVAL", "FP.ELIGIBILITY.CHECK", "FP.AGGREGATION.CORRELATED", "FP.SCHEDULE.ALIGN"],
      limitations="не доказывает экономическую оптимальность без модели деградации; потенциал ≤ min по цепочке активации",
      atlas_hint={"tags": ["батарея", "накопление", "FCR"]}),
    p(pid="FP.RESOURCE.ALLOCATION", label="Распределение ограниченного ресурса", lens=["FLOW"],
      requires=["resource_pool", "demand_set", "objective_ref", "constraint_set"],
      optional=["objective_weights"], provides=["allocation_plan"],
      premises="одна цель, непустое допустимое множество",
      vetoes=[{"id": "V.ALLOC.MULTI", "when": "claim(feasible_empty) || (claim(criteria_count>1) && !has(objective_weights))", "alt": ["FP.MULTICRITERIA.CHOICE"]}],
      operators=["OPTIMIZE", "VERIFY"],
      ports=[port("pool", "-", "static", "in", "resource_pool"), port("allocation", "-", "static", "out")],
      composable_with=["FP.MULTICRITERIA.CHOICE", "FP.STORAGE.SCHEDULE", "FP.SCHEDULE.ALIGN"],
      limitations="пустое допустимое множество не оптимизируется; несколько критериев требуют весов",
      atlas_hint={"tags": ["распределение", "оптимизация"]}),
    p(pid="FP.ELIGIBILITY.CHECK", label="Квалификация / допуск", lens=["CONTRACT"],
      requires=["market_rulebook_version", "portfolio_capacity_kW", "metering_class", "prequalification_test_result", "legal_entity_status"],
      provides=["eligible", "blocking"], premises="норма конститутивная",
      vetoes=[{"id": "V.ELIG.REG", "when": "has(norm_ref) && claim(norm_type_is_regulative)", "alt": ["FP.COMPLIANCE.CHECK"]}],
      operators=["INFER", "VERIFY"],
      ports=[port("rulebook", "-", "static", "in", "market_rulebook_version"), port("eligible", "1", "static", "out")],
      composable_with=["FP.COMPLIANCE.CHECK", "FP.STORAGE.SCHEDULE"],
      limitations="допуск зависит от версии правил и подтверждённой мощности",
      atlas_hint={"tags": ["FCR", "квалификация", "рынок"]}),
    p(pid="FP.COMPLIANCE.CHECK", label="Соответствие норме", lens=["CONTRACT"],
      requires=["norm_ref", "measured_fact", "test_procedure"], provides=["compliant", "deviation"],
      premises="норма регулятивная",
      vetoes=[{"id": "V.COMP.CONS", "when": "has(norm_ref) && claim(norm_type_is_constitutive)", "alt": ["FP.ELIGIBILITY.CHECK"]}],
      operators=["VERIFY"],
      ports=[port("norm", "-", "static", "in", "norm_ref"), port("compliant", "1", "static", "out")],
      composable_with=["FP.ELIGIBILITY.CHECK", "FP.MULTICRITERIA.CHOICE"],
      limitations="без измеряемого факта и теста соответствие не проверяется",
      atlas_hint={"tags": ["норма", "соответствие"]}),
    p(pid="FP.MULTICRITERIA.CHOICE", label="Многокритериальный выбор", lens=["ACTOR"],
      requires=["criteria_set", "objective_weights", "alternative_set", "decision_owner"],
      optional=["value_model"], provides=["pareto_set", "choice_record"],
      premises="владелец полномочен по всем критериям",
      vetoes=[{"id": "V.MULTI.OWNER", "when": "has(decision_owner) && claim(owner_scope_disjoint_from_criteria)", "alt": ["FP.INCENTIVE.CONFLICT"]}],
      operators=["PROJECT", "OPTIMIZE", "INFER"],
      ports=[port("criteria", "-", "static", "in", "criteria_set"), port("choice", "-", "static", "out")],
      composable_with=["FP.RESOURCE.ALLOCATION", "FP.INCENTIVE.CONFLICT", "FP.COMPLIANCE.CHECK"],
      limitations="выбор весов — политическое решение, не свойство модели",
      atlas_hint={"tags": ["решение", "критерии", "Pareto"]}),
    p(pid="FP.ANOMALY.DETECT", label="Обнаружение аномалий", lens=["LOOP"],
      bind={"target": TARGET_OPTIONS},
      requires=["bind.target", "alarm_labels", "detection_threshold"],
      optional=["gap_mask"], provides=["alerts", "precision_recall"],
      premises="разметка непротиворечива",
      vetoes=[{"id": "V.ANOM.LABEL", "when": "has(alarm_labels) && claim(label_quality_is_contradictory)", "alt": ["FP.DATA.QUALITY", "variant:unsupervised"]}],
      operators=["ESTIMATE", "VERIFY"],
      ports=[port("alarms", "-", "h", "in", "alarm_labels"), port("alerts", "-", "h", "out")],
      composable_with=["FP.DATA.QUALITY", "FP.FORECAST.POINT"],
      limitations="разметка и порог задают качество; аномалия не равна причине",
      atlas_hint={"tags": ["аномалии", "инциденты"]}),
    p(pid="FP.PARAM.IDENTIFY", label="Идентификация параметров", lens=["LOOP"],
      requires=["model_equations", "input_output_series", "excitation_check", "param_prior"],
      provides=["params", "identifiability"], premises="возбуждение ≥ числа параметров",
      vetoes=[{"id": "V.PARAM.EXCITE", "when": "has(excitation_check) && claim(excitation_rank_deficient)", "alt": ["FP.SENSOR.PLACEMENT", "variant:design_of_experiment"]}],
      operators=["IDENTIFY", "VERIFY"],
      ports=[port("equations", "-", "static", "in", "model_equations"), port("params", "-", "static", "out")],
      composable_with=["FP.STATE.ESTIMATION", "FP.SENSOR.PLACEMENT", "FP.STABILITY.THRESHOLD"],
      limitations="параметры с интервалами; без возбуждения идентификация невалидна",
      atlas_hint={"tags": ["идентификация", "параметры"]}),
    p(pid="FP.STABILITY.THRESHOLD", label="Устойчивость и пороги", lens=["FLOW"],
      requires=["state_transition_model", "disturbance_set", "threshold_ref"],
      optional=["model_equations"], provides=["critical_conditions", "margin"],
      premises="порог внутри области модели",
      vetoes=[{"id": "V.STAB.DOMAIN", "when": "has(threshold_ref) && claim(threshold_outside_model_domain)", "alt": ["variant:regime", "FP.STABILITY.THRESHOLD"]}],
      operators=["SIMULATE", "INFER"],
      ports=[port("transition", "-", "min15", "in", "state_transition_model"), port("margin", "1", "static", "out")],
      composable_with=["FP.NETWORK.FLOW", "FP.PARAM.IDENTIFY"],
      limitations="порог вне области модели не доказывает устойчивость",
      atlas_hint={"tags": ["устойчивость", "порог"]}),
    p(pid="FP.QUEUE.LATENCY", label="Очереди и задержки", lens=["FLOW"],
      requires=["arrival_rate_1_h", "service_rate_1_h", "sla_deadline_s"],
      optional=["counterparty_set"], provides=["wait_time", "rho", "capacity_need"],
      premises="стационарность, ρ<1",
      vetoes=[{"id": "V.QUEUE.RHO", "when": "has(arrival_rate_1_h) && has(service_rate_1_h) && claim(arrival_ge_service)", "alt": ["FP.STABILITY.THRESHOLD"]}],
      operators=["ESTIMATE", "VERIFY"],
      ports=[port("arrival", "1/h", "h", "in", "arrival_rate_1_h"), port("wait", "h", "h", "out")],
      composable_with=["FP.STABILITY.THRESHOLD", "FP.SCHEDULE.ALIGN"],
      limitations="ρ≥1 означает нестационарную очередь; требуется изменение мощности",
      atlas_hint={"tags": ["очередь", "latency", "SLA"]}),
    p(pid="FP.SCHEDULE.ALIGN", label="Согласование расписаний", lens=["ACTOR", "FLOW"],
      requires=["counterparty_set", "flex_request_series_kW", "settlement_rule", "activation_chain"],
      provides=["agreed_schedule"], premises="цепочка активации замкнута",
      vetoes=[{"id": "V.SCHED.CHAIN", "when": "has(activation_chain) && claim(chain_open)", "alt": ["FP.INTEROP.CONFORMANCE", "FP.INCENTIVE.CONFLICT"]}],
      operators=["COMPOSE", "OPTIMIZE", "VERIFY"],
      ports=[port("requests", "kW", "min15", "in", "flex_request_series_kW"), port("schedule", "-", "min15", "out")],
      composable_with=["FP.STORAGE.SCHEDULE", "FP.RESOURCE.ALLOCATION", "FP.INTEROP.CONFORMANCE"],
      limitations="согласование не делает физически недоступный ресурс доступным",
      atlas_hint={"tags": ["расписание", "гибкость", "контракт"]}),
    p(pid="FP.INCENTIVE.CONFLICT", label="Конфликт стимулов", lens=["ACTOR"],
      requires=["counterparty_set", "incentive_scheme", "private_objective_set", "information_structure"],
      provides=["equilibrium", "redesign"], premises="цели сторон действительно расходятся",
      vetoes=[{"id": "V.INC.COMPAT", "when": "has(private_objective_set) && claim(objectives_compatible)", "alt": ["FP.SCHEDULE.ALIGN"]}],
      operators=["INFER", "OPTIMIZE"],
      ports=[port("incentives", "-", "static", "in", "incentive_scheme"), port("equilibrium", "-", "static", "out")],
      composable_with=["FP.MULTICRITERIA.CHOICE", "FP.SCHEDULE.ALIGN"],
      limitations="равновесие зависит от информационной структуры и модели поведения",
      atlas_hint={"tags": ["стимулы", "агенты", "конфликт"]}),
    p(pid="FP.AGGREGATION.CORRELATED", label="Агрегация с корреляцией", lens=["FLOW"],
      requires=["portfolio_size_n", "unit_error_series", "error_corr_rho"],
      provides=["portfolio_error", "aggregation_gain"],
      premises="ошибки измерены по единицам",
      vetoes=[{"id": "V.AGG.ONLY", "when": "has(unit_error_series) && claim(series_aggregate_only)", "alt": ["FP.DATA.QUALITY"]}],
      operators=["AGGREGATE", "VERIFY"],
      ports=[port("units", "1", "h", "in", "unit_error_series"), port("portfolio", "1", "h", "out")],
      composable_with=["FP.FORECAST.POINT", "FP.FORECAST.INTERVAL", "FP.STORAGE.SCHEDULE", "FP.DATA.QUALITY"],
      limitations="σ_port=σ·sqrt((1+(n−1)ρ)/n); при ρ=0.01 ошибка не ниже 10% индивидуальной",
      atlas_hint={"tags": ["агрегация", "корреляция", "портфель"]}),
    p(pid="FP.INTEROP.CONFORMANCE", label="Конформность / интероперабельность", lens=["CONTRACT", "LOOP"],
      requires=["protocol_set", "device_model_matrix", "conformance_test_suite", "protocol_conformance_result"],
      provides=["conformance_matrix", "blockers"], premises="набор тестов покрывает версии прошивок",
      vetoes=[{"id": "V.INTEROP.SUITE", "when": "has(conformance_test_suite) && claim(test_suite_version_not_in_firmware)", "alt": ["update-suite"]}],
      operators=["DECOMPOSE", "VERIFY"],
      ports=[port("protocols", "-", "static", "in", "protocol_set"), port("conformance", "-", "static", "out")],
      composable_with=["FP.STORAGE.SCHEDULE", "FP.ELIGIBILITY.CHECK", "FP.SCHEDULE.ALIGN"],
      limitations="матрица conformance не гарантирует управляемость без цепочки активации",
      atlas_hint={"tags": ["протокол", "интероперабельность", "HEMS"]}),
]




def yaml_scalar(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, (int, float)):
        return str(v)
    return json.dumps(str(v), ensure_ascii=False)


def yaml_lines(value, level=0):
    pad = "  " * level
    if isinstance(value, dict):
        if not value:
            return [pad + "{}"]
        out = []
        for key, val in value.items():
            if isinstance(val, (dict, list)) and val:
                out.append(pad + str(key) + ":")
                out.extend(yaml_lines(val, level + 1))
            elif isinstance(val, dict):
                out.append(pad + str(key) + ": {}")
            elif isinstance(val, list):
                out.append(pad + str(key) + ": []")
            else:
                out.append(pad + str(key) + ": " + yaml_scalar(val))
        return out
    if isinstance(value, list):
        if not value:
            return [pad + "[]"]
        out = []
        for item in value:
            if isinstance(item, (dict, list)):
                out.append(pad + "-")
                out.extend(yaml_lines(item, level + 1))
            else:
                out.append(pad + "- " + yaml_scalar(item))
        return out
    return [pad + yaml_scalar(value)]


def main() -> int:
    assert len(ATOMS) == 76, len(ATOMS)
    assert len(PATTERNS) == 20, len(PATTERNS)
    assert len(OPERATORS) == 12
    registry = {
        "schema": "atlas.ftp/1.0",
        "version": "FTP/1.0",
        "basis": "PB/2.0",
        "meta": {
            "title": "FTP — формальные паспорта, атомы и операторы",
            "atom_count": len(ATOMS),
            "pattern_count": len(PATTERNS),
            "operator_count": len(OPERATORS),
            "derived_count": len(DERIVED),
            "note": "76 primary atoms; forecast_error_metric is a derived output of FP.FORECAST.POINT. The source table has 77 lines.",
        },
        "atoms": [atom(*a) for a in ATOMS],
        "derived_atoms": DERIVED,
        "patterns": PATTERNS,
        "operators": [{"id": i, "pre": pre, "post": post} for i, pre, post in OPERATORS],
    }
    # Symmetric composition is an invariant, not a hand-maintained convention.
    by_id = {x["id"]: x for x in PATTERNS}
    for x in PATTERNS:
        for other in list(x["composable_with"]):
            if other in by_id and x["id"] not in by_id[other]["composable_with"]:
                by_id[other]["composable_with"].append(x["id"])
                by_id[other]["composable_with"].sort()
        x["composable_with"].sort()
    OUT.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    for name, payload in (("atoms.json", registry["atoms"]), ("derived_atoms.json", DERIVED),
                          ("patterns.json", PATTERNS), ("operators.json", registry["operators"])):
        (OUT / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (OUT / name.replace(".json", ".yaml")).write_text("\n".join(yaml_lines(payload)) + "\n", encoding="utf-8")
    (OUT / "atlas.ftp-1.0.json").write_text(json.dumps(registry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (DATA / "atlas.ftp-1.0.json").write_text(json.dumps(registry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    schema = {
        "$id": "atlas.ftp/1.0",
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "required": ["schema", "version", "atoms", "patterns", "operators"],
        "properties": {
            "schema": {"const": "atlas.ftp/1.0"}, "version": {"const": "FTP/1.0"},
            "basis": {"const": "PB/2.0"},
            "atoms": {"type": "array", "items": {"$ref": "#/$defs/Atom"}},
            "derived_atoms": {"type": "array", "items": {"$ref": "#/$defs/Atom"}},
            "patterns": {"type": "array", "items": {"$ref": "#/$defs/Pattern"}},
            "operators": {"type": "array", "items": {"$ref": "#/$defs/Operator"}},
        },
        "$defs": {
            "Scale": {"enum": ["static", "ms", "s", "min", "min15", "h", "day", "week", "season", "year"]},
            "Atom": {"required": ["id", "type", "unit", "scale", "q"], "properties": {
                "id": {"type": "string", "pattern": "^[a-z0-9_]+$"},
                "type": {"enum": ["series", "scalar", "set", "mask", "enum", "bool", "doc", "model", "graph", "norm", "goal", "claim", "mechanism", "boundary"]},
                "unit": {"type": "string"}, "scale": {"$ref": "#/$defs/Scale"},
                "q": {"type": "string"}, "src": {"type": "string"}, "derived_from": {"type": "string"}}},
            "Pattern": {"required": ["id", "l", "lens", "requires", "provides", "premises", "vetoes", "operators", "ports", "status"],
                "properties": {
                    "id": {"type": "string", "pattern": "^FP\\.[A-Z_]+\\.[A-Z_]+$"},
                    "lens": {"type": "array", "items": {"enum": ["LOOP", "FLOW", "CONTRACT", "ACTOR"]}},
                    "bind": {"type": "object"}, "requires": {"type": "array", "items": {"type": "string"}},
                    "optional": {"type": "array", "items": {"type": "string"}},
                    "provides": {"type": "array", "items": {"type": "string"}},
                    "premises": {"type": "array", "items": {"type": "string"}},
                    "vetoes": {"type": "array", "items": {"$ref": "#/$defs/Veto"}},
                    "variants": {"type": "array", "items": {"type": "string"}},
                    "operators": {"type": "array", "items": {"type": "string"}},
                    "ports": {"type": "array", "items": {"$ref": "#/$defs/Port"}},
                    "composable_with": {"type": "array", "items": {"type": "string"}},
                    "limitations": {"type": "string"}, "atlas_hint": {"type": "object"},
                    "status": {"enum": ["std", "hypo"]}}},
            "Veto": {"required": ["id", "when", "alt"], "properties": {
                "id": {"type": "string"}, "when": {"type": "string"},
                "alt": {"type": "array", "items": {"type": "string"}}}},
            "Port": {"required": ["name", "unit", "scale", "role"], "properties": {
                "name": {"type": "string"}, "unit": {"type": "string"},
                "scale": {"$ref": "#/$defs/Scale"}, "role": {"enum": ["in", "out"]},
                "atom": {"type": "string"}}},
            "Operator": {"required": ["id", "pre", "post"], "properties": {
                "id": {"type": "string"}, "pre": {"type": "string"}, "post": {"type": "string"}}},
        },
    }
    (OUT / "schema").mkdir(exist_ok=True)
    (OUT / "schema" / "atlas.ftp-1.0.json").write_text(json.dumps(schema, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote ftp/atlas.ftp-1.0.json", len(registry["atoms"]), "atoms", len(PATTERNS), "patterns")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
