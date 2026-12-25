/* Сгенерировано tools/gen_tour.py из contracts/tour.json.
   Тур §26.4: восемь шагов на демо-данных. Не редактировать вручную. */
window.TOUR = {
 "version": "1.0",
 "comment": "Тур §26.4 / DoD-36 п.36: восемь шагов на демо-данных. Шаг ведёт экран, цель подсветки (id из ui-registry.json) и действие. tools/gen_tour.py собирает frontend/static/tour-contract.js; tools/tour_check.py и tools/tour_e2e.py проверяют проходимость end-to-end.",
 "steps": [
  {
   "id": "welcome",
   "screen": "dashboard",
   "target": "ui.shell.top.btn.help",
   "act": "",
   "title_ru": "Знакомство",
   "body_ru": "Это рабочая область UOEE: слева экраны, сверху глобальный поиск и язык, справа справка. Тур ведёт по восьми шагам и ничего не меняет в модели."
  },
  {
   "id": "import",
   "screen": "import",
   "target": "ui.import.btn.start",
   "act": "import.open",
   "title_ru": "Импорт",
   "body_ru": "Начните с файла: мастер импорта определит формат по содержимому и покажет профиль с уверенностью до применения."
  },
  {
   "id": "catalog",
   "screen": "catalog",
   "target": "ui.catalog.tree.sections",
   "act": "",
   "title_ru": "Каталог",
   "body_ru": "Каталог хранит модели, источники и ревизии. Здесь видно, откуда пришла каждая ревизия и сколько в ней объектов."
  },
  {
   "id": "graph",
   "screen": "graph",
   "target": "ui.wb.sel.lens",
   "act": "",
   "title_ru": "Граф",
   "body_ru": "Один и тот же граф показывается в разных линзах: онтологической, логической, данных. Переключение линзы не меняет модель."
  },
  {
   "id": "extraction",
   "screen": "extraction",
   "target": "ui.ex.btn.preview",
   "act": "extraction.preview",
   "title_ru": "Извлечение",
   "body_ru": "Выделение превращается в модуль с замыканием зависимостей. Предпросмотр показывает счётчики и отчёт о потерях до применения."
  },
  {
   "id": "validation",
   "screen": "validation",
   "target": "ui.val.btn.run_all",
   "act": "validation.run_all",
   "title_ru": "Валидация",
   "body_ru": "Четыре механизма проверяют модель по уровням L0–L11. У каждой находки есть код, элемент и кнопка «Почему?» со статьёй."
  },
  {
   "id": "diff",
   "screen": "diff",
   "target": "ui.diff.btn.export",
   "act": "diff.view",
   "title_ru": "Сравнение и экспорт",
   "body_ru": "Diff показывает изменения между ревизиями, а экспорт кладёт рядом отчёт о потерях и контрольные суммы."
  },
  {
   "id": "finish",
   "screen": "dashboard",
   "target": "ui.shell.top.btn.help",
   "act": "help.context",
   "title_ru": "Справка и горячие клавиши",
   "body_ru": "Help Center содержит девять разделов, объяснитель ошибок и 20 горячих клавиш. F1 открывает справку, Ctrl+K — палитру команд."
  }
 ]
};
