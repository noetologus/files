"""Stratum 17: English documents (R7.4).

The Russian strata measure the Russian pipeline; this stratum measures the same
pipeline on English text, which reaches it through the English branch of the
language detector, the English noun list and the English relation cues.  The
ground truth is authored per document, as in every other stratum.
"""
from __future__ import annotations

from .model import I, stratum

en_basic = stratum("en_basic", "Английские документы")([
    I("en", "The pump delivers 40 m3/h of water.", ["pump", "water"],
      [("flow", 40, "m3/h")]),
    I("en", "The tank holds 12 m3 of water.", ["tank", "water"],
      [("volume", 12, "m3")]),
    I("en", "The line produces 340 pieces per shift.", ["line"],
      [("count", 340, "pieces")]),
    I("en", "Revenue in January was 4.2 million rubles.", ["revenue"],
      [("revenue", 4200000, "RUB")]),
    I("en", "The filter removes 95 % of particles from the water.", ["filter", "water"],
      [("ratio", 95, "%")]),
    I("en", "Temperature is 22 degC and pressure is 6 bar.", ["temperature", "pressure"],
      [("temperature", 22, "degC"), ("pressure", 6, "bar")]),
    I("en", "The compressor supplies air to the pneumatic system.",
      ["compressor", "air", "system"]),
    I("en", "The sensor measures the humidity of the air.", ["sensor", "humidity", "air"]),
    I("en", "The turbine drives the generator.", ["turbine", "generator"]),
    I("en", "The engineer checks the bearing.", ["engineer", "bearing"]),
    I("en", "Distance equals speed times time.", ["distance", "speed", "time"]),
    I("en", "The pipe diameter is 108 mm.", ["pipe"], [("diameter", 108, "mm")]),
    I("en", "The flow is 30 m3/h and the head is 28 m.",
      ["flow", "head"], [("flow", 30, "m3/h"), ("head", 28, "m")]),
    I("en", "Cost of delivery is 1200 rubles per pallet.", ["delivery"],
      [("cost", 1200, "RUB")]),
    I("en", "The company cost is 32 million rubles.", ["company"],
      [("cost", 32000000, "RUB")]),
    I("en", "Pressure grows with temperature.", ["pressure", "temperature"]),
    I("en", "The cycle repeats every 24 hours.", ["cycle"], [("time", 24, "h")]),
    I("en", "The store receives goods from the supplier.", ["store", "goods", "supplier"]),
    I("en", "The team services the pump station.", ["team", "station"]),
    I("en", "The program computes the trajectory of motion.",
      ["program", "trajectory", "motion"]),
    I("en", "The boiler heats the coolant in the heating system.",
      ["boiler", "coolant", "system"]),
    I("en", "The manager agrees the terms of delivery.", ["manager", "delivery"]),
    I("en", "The driver delivers the goods to the store.", ["driver", "goods", "store"]),
    I("en", "The server processes 500 requests per minute.", ["server", "request"],
      [("rate", 500, "1/min")]),
    I("en", "The auditor checks the reporting of the company.", ["auditor", "reporting", "company"]),
])
