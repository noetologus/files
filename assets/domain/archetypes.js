/* Unit-economics roles and period harmonisation (TZ v21 §5.4.2).
   Role names are a fixed ordered catalogue: "unit cost" wins over "cost". */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var ROLES = [
    { id: "distance", re: /(расстояни|дистанц|distance|separation)/iu, unit: "km" },
    { id: "path", re: /(путь|пути|пробег|пройден|path|route|leg)/iu, unit: "km" },
    { id: "speed", re: /(скорост|speed|velocity)/iu, unit: "km/h" },
    { id: "time", re: /(время|времени|длительност|duration|time|hour|час)/iu, unit: "h" },
    { id: "power", re: /(мощност|power|capacity\s*of\s*plant)/iu, unit: "MW" },
    { id: "energy", re: /(энерги|energy|generation|выработк)/iu, unit: "MWh" },
    { id: "temperature", re: /(температур|temperature)/iu, unit: "K" },
    { id: "voltage", re: /(напряжени|voltage)/iu, unit: "V" },
    { id: "mass", re: /(масса|mass|вес|weight)/iu, unit: "kg" },
    { id: "unit_cost", re: /(себестоимост|unit\s*cost|cost\s*per\s*unit)/iu, unit: "CUR/unit" },
    { id: "revenue", re: /(выручк|revenue|оборот|sales)/iu, unit: "CUR/year" },
    { id: "price", re: /(цена|цен|price|стоимост|тариф)/iu, unit: "CUR/unit" },
    { id: "volume", re: /(выпуск|объ[её]м|volume|продаж|производств|generation)/iu, unit: "unit/year" },
    { id: "capacity", re: /(мощност|пропускн|capacity|лимит)/iu, unit: "unit/year" },
    { id: "cost", re: /(затрат|издержк|себестоимост|cost|расход|opex)/iu, unit: "CUR/year" },
    { id: "margin", re: /(маржа|марж|прибыл|profit|ebitda)/iu, unit: "CUR/year" },
    { id: "demand", re: /(спрос|demand|потреблен)/iu, unit: "unit/year" },
    { id: "headcount", re: /(численност|персонал|employee|headcount)/iu, unit: "person" }
  ];
  var ROLE_UNITS = ROLES.reduce(function (o, r) { o[r.id] = r.unit; return o; }, {});

  function roleOf(name) {
    var s = String(name == null ? "" : name);
    for (var i = 0; i < ROLES.length; i++) if (ROLES[i].re.test(s)) return ROLES[i].id;
    return "variable";
  }
  function expectedUnit(name) { return ROLE_UNITS[roleOf(name)] || ""; }

  function harmonize(value, unit, role, targetUnit) {
    var out = { value: Number(value), unit: unit || "", role: role || "variable", assumptions: [] };
    if (!isFinite(out.value)) { out.value = null; out.assumptions.push("value is not finite"); return out; }
    var scale = /^month|месяц/i.test(String(unit)) ? 12 : /^week|недел/i.test(String(unit)) ? 52 : /^day|день|сут/i.test(String(unit)) ? 365 : 1;
    if (scale !== 1) {
      out.value *= scale;
      out.assumptions.push("period harmonised to year ×" + scale);
      out.unit = String(unit).replace(/month|месяц|week|недел|day|день|сут/gi, "year");
    }
    if (targetUnit && out.unit && targetUnit !== out.unit) {
      out.assumptions.push("unit of " + role + " harmonised to " + targetUnit + " by role");
    }
    return out;
  }

  U.Archetypes = { ROLES: ROLES, ROLE_UNITS: ROLE_UNITS, roleOf: roleOf, expectedUnit: expectedUnit, harmonize: harmonize };
})(typeof window !== "undefined" ? window : globalThis);
