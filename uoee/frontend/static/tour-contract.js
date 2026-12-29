/* Сгенерировано tools/gen_tour.py из contracts/tour.json.
   Тур §26.4: восемь шагов на демо-данных. Не редактировать вручную. */
window.TOUR = {
 "version": "1.1",
 "comment": "Тур §26.4: импорт → каталог → граф → паспорт → выделение → извлечение → валидация → экспорт.",
 "steps": [
  {
   "id": "import",
   "screen": "import",
   "target": "ui.import.drop.zone",
   "act": "",
   "title_ru": "Импорт файла",
   "body_ru": "Перетащите файл в зону импорта или нажмите «Добавить файлы». Формат определяется по содержимому, а профиль и уверенность показываются до применения.",
   "title_en": "Import a file",
   "body_en": "Drop a file into the import zone or press Add files. The format is detected from content, and the profile with confidence is shown before you apply."
  },
  {
   "id": "catalog",
   "screen": "catalog",
   "target": "ui.catalog.tree.sections",
   "act": "",
   "title_ru": "Каталог",
   "body_ru": "Каталог хранит рабочие области, модели, источники и ревизии. Здесь видно, откуда пришла каждая ревизия и сколько в ней объектов.",
   "title_en": "Catalog",
   "body_en": "The catalog keeps workspaces, models, sources and revisions. You can see where each revision came from and how many objects it holds."
  },
  {
   "id": "graph",
   "screen": "workbench",
   "target": "ui.wb.tab.views",
   "act": "",
   "title_ru": "Граф",
   "body_ru": "Один и тот же граф показывается в разных линзах: онтологической, логической и данных. Переключение линзы не меняет модель.",
   "title_en": "Graph",
   "body_en": "The same graph appears in different lenses: ontology, logic and data. Switching a lens never changes the model."
  },
  {
   "id": "passport",
   "screen": "passport",
   "target": "ui.pp.tab.blocks",
   "act": "",
   "title_ru": "Паспорт элемента",
   "body_ru": "Паспорт собирает всё об элементе: определение, связи, происхождение, ограничения и ИИ-функции. Это рабочее место для правки одного понятия.",
   "title_en": "Element passport",
   "body_en": "The passport gathers everything about one element: definition, relations, provenance, constraints and AI functions. It is the workspace for editing a single concept.",
   "prepare": "select_first"
  },
  {
   "id": "selection",
   "screen": "workbench",
   "target": "ui.wb.tool.lasso",
   "act": "",
   "title_ru": "Выделение лассо",
   "body_ru": "Инструмент «Лассо» обводит группу элементов прямо на графе. Выделение становится входом для извлечения модуля.",
   "title_en": "Lasso selection",
   "body_en": "The lasso tool outlines a group of elements right on the graph. The selection becomes the input for module extraction."
  },
  {
   "id": "extraction",
   "screen": "extraction",
   "target": "ui.ex.btn.preview",
   "act": "",
   "title_ru": "Извлечение с замыканием",
   "body_ru": "Выделение превращается в модуль вместе с обязательными зависимостями. Предпросмотр показывает счётчики, гарантию и отчёт о потерях до применения.",
   "title_en": "Extraction with closure",
   "body_en": "The selection becomes a module together with its mandatory dependencies. Preview shows counters, guarantee and the loss report before you apply."
  },
  {
   "id": "validation",
   "screen": "validation",
   "target": "ui.val.btn.run_all",
   "act": "",
   "title_ru": "Валидация: четыре бейджа",
   "body_ru": "Четыре механизма проверяют модель по уровням L0–L11. У каждой находки есть код, элемент и кнопка «Почему?» со статьёй объяснителя.",
   "title_en": "Validation: four badges",
   "body_en": "Four mechanisms check the model across levels L0–L11. Every finding has a code, an element and a Why? button that opens the explainer article."
  },
  {
   "id": "export",
   "screen": "diff",
   "target": "ui.diff.btn.export",
   "act": "",
   "title_ru": "Экспорт",
   "body_ru": "Экспорт кладёт рядом результат, отчёт о потерях и контрольные суммы. Diff перед экспортом показывает, что изменилось между ревизиями.",
   "title_en": "Export",
   "body_en": "Export writes the result together with the loss report and checksums. Before that, diff shows what changed between revisions."
  }
 ]
};
