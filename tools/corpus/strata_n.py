"""Stratum 18: Dutch documents (v29).

Dutch is a target language, so it needs its own measured stratum rather than a
claim.  The documents mirror the English stratum: the same situations are
phrased in Dutch, and the ground truth is authored per document (TZ111 §10).
Where the pipeline and this ground truth disagree, the disagreement is a
defect, not a licence to rewrite the expectation.
"""
from __future__ import annotations

from .model import I, stratum

nl_basic = stratum("nl_basic", "Нидерландские документы")([
    I("nl", "De pomp levert 40 m3/h water.", ["pomp", "water"],
      [("flow", 40, "m3/h")]),
    I("nl", "De tank bevat 12 m3 water.", ["tank", "water"],
      [("volume", 12, "m3")]),
    I("nl", "De lijn produceert 340 stuks per ploeg.", ["lijn"],
      [("count", 340, "pieces")]),
    I("nl", "De omzet in januari was 4,2 miljoen euro.", ["omzet"],
      [("revenue", 4200000, "EUR")]),
    I("nl", "Het filter verwijdert 95 % van de deeltjes uit het water.",
      ["filter", "water"], [("ratio", 95, "%")]),
    I("nl", "De temperatuur is 22 graden en de druk is 6 bar.",
      ["temperatuur", "druk"],
      [("temperature", 22, "degC"), ("pressure", 6, "bar")]),
    I("nl", "De compressor levert lucht aan het pneumatische systeem.",
      ["compressor", "lucht", "systeem"]),
    I("nl", "De sensor meet de vochtigheid van de lucht.", ["sensor", "lucht"]),
    I("nl", "De turbine drijft de generator aan.", ["turbine", "generator"]),
    I("nl", "De monteur controleert het lager.", ["monteur", "lager"]),
    I("nl", "De afstand is gelijk aan snelheid maal tijd.",
      ["afstand", "snelheid", "tijd"]),
    I("nl", "De diameter van de leiding is 108 mm.", ["leiding"],
      [("diameter", 108, "mm")]),
    I("nl", "Het debiet is 30 m3/h en de opvoerhoogte is 28 m.",
      ["debiet", "opvoerhoogte"],
      [("flow", 30, "m3/h"), ("head", 28, "m")]),
    I("nl", "De kosten van de levering bedragen 1200 euro per pallet.",
      ["levering"], [("cost", 1200, "EUR")]),
    I("nl", "De kosten van het bedrijf bedragen 32 miljoen euro.", ["bedrijf"],
      [("cost", 32000000, "EUR")]),
    I("nl", "De druk stijgt met de temperatuur.", ["druk", "temperatuur"]),
    I("nl", "De cyclus herhaalt zich elke 24 uur.", ["cyclus"],
      [("time", 24, "h")]),
    I("nl", "Het magazijn ontvangt goederen van de leverancier.",
      ["magazijn", "goederen", "leverancier"]),
    I("nl", "Het team onderhoudt het pompstation.", ["team", "pompstation"]),
    I("nl", "Het programma berekent de baan van de beweging.",
      ["programma", "baan", "beweging"]),
    I("nl", "De ketel verwarmt de koelvloeistof in het verwarmingssysteem.",
      ["ketel", "koelvloeistof", "systeem"]),
    I("nl", "De manager stemt de voorwaarden van de levering af.",
      ["manager", "levering"]),
    I("nl", "De chauffeur brengt de goederen naar het magazijn.",
      ["chauffeur", "goederen", "magazijn"]),
    I("nl", "De server verwerkt 500 verzoeken per minuut.",
      ["server", "verzoek"], [("rate", 500, "1/min")]),
    I("nl", "De accountant controleert de rapportage van het bedrijf.",
      ["accountant", "rapportage", "bedrijf"]),
])
