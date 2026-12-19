/* Model-level presentation metadata.
   Kept separate from the mathematical definition so an Atlas node can import
   the same model without inheriting a page-specific caption. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = U.Catalog;
  if (!C) return;

  var BASIS = ["line", "stacked", "radar", "bar", "scatter", "heatmap", "histogram"];
  var MAP = {
    "sim-energy-day": {
      title: "Суточный энергобаланс",
      metric: "gas",
      param: "cloud",
      caption: "Газовая подпитка как функция времени суток и облачности. Спрос покрывается солнцем и ветром; остаток закрывает газ.",
      analysis: "Анализируется дефицит мощности: чем ниже солнце и ветер, тем выше газ, цена и CO₂. Срез на текущем t показывает фактический баланс узла.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Облачность", unit: "p.u.", field: "cloud" },
        z: { label: "Газ", unit: "GW", field: "gas" }
      },
      chartBasis: BASIS
    },
    "sim-energy-storage": {
      title: "Накопитель и арбитраж",
      metric: "value",
      param: "dischargePower",
      caption: "Стоимость арбитража как функция времени и мощности разряда. КПД цикла анимируется и меняет заряд, разряд и итоговую стоимость.",
      analysis: "Анализируется, когда накопитель зарабатывает на разнице цен и как КПД цикла ограничивает арбитраж.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Мощность разряда", unit: "GW", field: "dischargePower" },
        z: { label: "Арбитраж", unit: "€", field: "value" }
      },
      chartBasis: BASIS
    },
    "sim-energy-mix": {
      title: "Структура генерации",
      metric: "renewableShare",
      param: "cloud",
      caption: "Доля ВИЭ в покрытии спроса как функция времени и облачности. Газ показан как остаточная компонента.",
      analysis: "Анализируется структура покрытия: рост облачности снижает солнце, увеличивает газ и ископаемую долю.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Облачность", unit: "p.u.", field: "cloud" },
        z: { label: "Доля ВИЭ", unit: "%", field: "renewableShare" }
      },
      chartBasis: BASIS
    },
    "sim-mobility-day": {
      title: "Суточная мобильность",
      metric: "congestion",
      param: "evShare",
      caption: "Загрузка транспортной сети как функция времени и доли EV. Поездки распределяются между общественным транспортом, EV и автомобилем.",
      analysis: "Анализируется пиковая загрузка и вклад EV: рост доли EV снижает автомобильный поток, но добавляет зарядную нагрузку.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Доля EV", unit: "p.u.", field: "evShare" },
        z: { label: "Загрузка сети", unit: "p.u.", field: "congestion" }
      },
      chartBasis: BASIS
    },
    "sim-mobility-ev": {
      title: "Загрузка сети от EV",
      metric: "totalLoad",
      param: "chargePower",
      caption: "Суммарная нагрузка сети как функция времени и мощности зарядки. Базовая нагрузка складывается с зарядным профилем EV.",
      analysis: "Анализируется, при какой мощности зарядки суммарная нагрузка выходит за пропускную способность и начинает влиять на цену.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Мощность зарядки", unit: "GW/к", field: "chargePower" },
        z: { label: "Суммарная нагрузка", unit: "GW", field: "totalLoad" }
      },
      chartBasis: BASIS
    },
    "sim-heat-day": {
      title: "Тепловой баланс",
      metric: "co2",
      param: "outdoorTemp",
      caption: "Выбросы CO₂ как функция времени и температуры улицы. Тепловой насос покрывает базу, котёл — пик.",
      analysis: "Анализируется, когда теплового насоса не хватает: рост спроса и падение температуры увеличивают работу котла и выбросы.",
      axes: {
        x: { label: "Время суток", unit: "ч", field: "t" },
        y: { label: "Температура улицы", unit: "°C", field: "outdoorTemp" },
        z: { label: "CO₂", unit: "t/h", field: "co2" }
      },
      chartBasis: BASIS
    }
  };

  Object.keys(MAP).forEach(function (id) {
    if (C.byId[id]) C.byId[id].presentation = MAP[id];
  });
})(window);
