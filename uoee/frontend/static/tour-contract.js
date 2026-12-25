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
   "body_ru": "Это рабочая область UOEE: слева экраны, сверху глобальный поиск и язык, справа справка. Тур ведёт по восьми шагам и ничего не меняет в модели.",
   "title_en": "Welcome",
   "body_en": "This is the UOEE workspace: screens on the left, global search and language on top, help on the right. The tour walks eight steps and never changes the model."
  },
  {
   "id": "import",
   "screen": "import",
   "target": "ui.import.btn.start",
   "act": "import.open",
   "title_ru": "Импорт",
   "body_ru": "Начните с файла: мастер импорта определит формат по содержимому и покажет профиль с уверенностью до применения.",
   "title_en": "Import",
   "body_en": "Start from a file: the import wizard detects the format by content and shows the profile with confidence before you apply it."
  },
  {
   "id": "catalog",
   "screen": "catalog",
   "target": "ui.catalog.tree.sections",
   "act": "",
   "title_ru": "Каталог",
   "body_ru": "Каталог хранит модели, источники и ревизии. Здесь видно, откуда пришла каждая ревизия и сколько в ней объектов.",
   "title_en": "Catalog",
   "body_en": "The catalog keeps models, sources and revisions. You can see where each revision came from and how many objects it holds."
  },
  {
   "id": "graph",
   "screen": "graph",
   "target": "ui.wb.sel.lens",
   "act": "",
   "title_ru": "Граф",
   "body_ru": "Один и тот же граф показывается в разных линзах: онтологической, логической, данных. Переключение линзы не меняет модель.",
   "title_en": "Graph",
   "body_en": "The same graph is shown in different lenses: ontology, logic and data. Switching a lens never changes the model."
  },
  {
   "id": "extraction",
   "screen": "extraction",
   "target": "ui.ex.btn.preview",
   "act": "extraction.preview",
   "title_ru": "Извлечение",
   "body_ru": "Выделение превращается в модуль с замыканием зависимостей. Предпросмотр показывает счётчики и отчёт о потерях до применения.",
   "title_en": "Extraction",
   "body_en": "A selection becomes a module with dependency closure. Preview shows counters and the loss report before you apply."
  },
  {
   "id": "validation",
   "screen": "validation",
   "target": "ui.val.btn.run_all",
   "act": "validation.run_all",
   "title_ru": "Валидация",
   "body_ru": "Четыре механизма проверяют модель по уровням L0–L11. У каждой находки есть код, элемент и кнопка «Почему?» со статьёй.",
   "title_en": "Validation",
   "body_en": "Four mechanisms check the model across levels L0–L11. Every finding carries a code, an element and a Why? article."
  },
  {
   "id": "diff",
   "screen": "diff",
   "target": "ui.diff.btn.export",
   "act": "diff.view",
   "title_ru": "Сравнение и экспорт",
   "body_ru": "Diff показывает изменения между ревизиями, а экспорт кладёт рядом отчёт о потерях и контрольные суммы.",
   "title_en": "Diff and export",
   "body_en": "Diff shows changes between revisions, and export puts the loss report and checksums next to the result."
  },
  {
   "id": "finish",
   "screen": "dashboard",
   "target": "ui.shell.top.btn.help",
   "act": "help.context",
   "title_ru": "Справка и горячие клавиши",
   "body_ru": "Help Center содержит девять разделов, объяснитель ошибок и 20 горячих клавиш. F1 открывает справку, Ctrl+K — палитру команд.",
   "title_en": "Help and shortcuts",
   "body_en": "The Help Center has nine sections, the error explainer and 20 shortcuts. F1 opens help, Ctrl+K opens the command palette."
  }
 ]
};
