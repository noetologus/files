from __future__ import annotations

import pytest

from s2m_atlas.eval.regression import run_regression

REPORT = run_regression()
ROWS = {row["defect"]: row for row in REPORT["rows"]}


def _row(defect: str) -> dict:
    return ROWS[defect]


def test_d28_01():
    assert _row("D28-01")["green_passed_on_v28"]


def test_d28_02():
    assert _row("D28-02")["green_passed_on_v28"]


def test_d28_03():
    assert _row("D28-03")["green_passed_on_v28"]


def test_d28_05():
    assert _row("D28-05")["green_passed_on_v28"]


def test_d28_06():
    assert _row("D28-06")["green_passed_on_v28"]


def test_d28_07():
    assert _row("D28-07")["green_passed_on_v28"]


def test_d28_08():
    assert _row("D28-08")["green_passed_on_v28"]


def test_d28_09():
    assert _row("D28-09")["green_passed_on_v28"]


def test_d28_10():
    assert _row("D28-10")["green_passed_on_v28"]


def test_d28_11():
    assert _row("D28-11")["green_passed_on_v28"]


def test_d28_12():
    assert _row("D28-12")["green_passed_on_v28"]


def test_d28_13():
    assert _row("D28-13")["green_passed_on_v28"]


def test_d28_14():
    assert _row("D28-14")["green_passed_on_v28"]


def test_d28_15():
    assert _row("D28-15")["green_passed_on_v28"]


def test_d28_16():
    assert _row("D28-16")["green_passed_on_v28"]


def test_d28_17():
    assert _row("D28-17")["green_passed_on_v28"]


def test_d28_18():
    assert _row("D28-18")["green_passed_on_v28"]


def test_d28_19():
    assert _row("D28-19")["green_passed_on_v28"]


def test_d28_20():
    assert _row("D28-20")["green_passed_on_v28"]
