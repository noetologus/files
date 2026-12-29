/* Сгенерировано tools/gen_ir_types.py из contracts/ir-types.json.
   Справка §26.8: 32 канонических типа IR. Не редактировать вручную. */
window.IR_TYPES = {
 "schema": "uoee.ir-types/1.0",
 "source": "contracts/ir.schema.json#/$defs/CanonicalType",
 "types": [
  {
   "type": "Model",
   "title_ru": "Модель",
   "title_en": "Model",
   "what_ru": "Вершина иерархии: одна предметная область со своими ревизиями и модулями."
  },
  {
   "type": "Namespace",
   "title_ru": "Пространство имён",
   "title_en": "Namespace",
   "what_ru": "Префикс и базовый IRI, по которому разворачиваются локальные имена."
  },
  {
   "type": "Module",
   "title_ru": "Модуль",
   "title_en": "Module",
   "what_ru": "Самостоятельная часть модели, извлечённая с замыканием зависимостей."
  },
  {
   "type": "ImportDependency",
   "title_ru": "Зависимость импорта",
   "title_en": "ImportDependency",
   "what_ru": "Ссылка на внешний онтологический ресурс, без которой модуль неполон."
  },
  {
   "type": "Class",
   "title_ru": "Класс",
   "title_en": "Class",
   "what_ru": "Множество объектов с общими признаками; основа таксономии."
  },
  {
   "type": "Individual",
   "title_ru": "Индивид",
   "title_en": "Individual",
   "what_ru": "Конкретный объект предметной области, экземпляр класса."
  },
  {
   "type": "Concept",
   "title_ru": "Понятие",
   "title_en": "Concept",
   "what_ru": "Термин словаря или тезауруса без формальной аксиоматики."
  },
  {
   "type": "ObjectProperty",
   "title_ru": "Объектное свойство",
   "title_en": "ObjectProperty",
   "what_ru": "Связь между двумя индивидами: домен и диапазон."
  },
  {
   "type": "DataProperty",
   "title_ru": "Свойство-данные",
   "title_en": "DataProperty",
   "what_ru": "Атрибут индивида со значением простого типа."
  },
  {
   "type": "AnnotationProperty",
   "title_ru": "Свойство-аннотация",
   "title_en": "AnnotationProperty",
   "what_ru": "Метаданные элемента: подпись, комментарий, источник."
  },
  {
   "type": "Relation",
   "title_ru": "Отношение",
   "title_en": "Relation",
   "what_ru": "Именованная связь модели, не сводимая к объектному свойству."
  },
  {
   "type": "Statement",
   "title_ru": "Утверждение",
   "title_en": "Statement",
   "what_ru": "Тройка субъект — предикат — объект или её эквивалент."
  },
  {
   "type": "Axiom",
   "title_ru": "Аксиома",
   "title_en": "Axiom",
   "what_ru": "Логическое утверждение, ограничивающее интерпретацию модели."
  },
  {
   "type": "Constraint",
   "title_ru": "Ограничение",
   "title_en": "Constraint",
   "what_ru": "Условие целостности, которое данные обязаны выполнять."
  },
  {
   "type": "Rule",
   "title_ru": "Правило",
   "title_en": "Rule",
   "what_ru": "Выводимое утверждение вида «если — то»."
  },
  {
   "type": "Shape",
   "title_ru": "Форма",
   "title_en": "Shape",
   "what_ru": "Профиль проверки набора данных (SHACL-подобный)."
  },
  {
   "type": "AnnotationAssertion",
   "title_ru": "Аннотационное утверждение",
   "title_en": "AnnotationAssertion",
   "what_ru": "Присвоение значения свойству-аннотации."
  },
  {
   "type": "Event",
   "title_ru": "Событие",
   "title_en": "Event",
   "what_ru": "Точечное изменение состояния во времени."
  },
  {
   "type": "Process",
   "title_ru": "Процесс",
   "title_en": "Process",
   "what_ru": "Последовательность действий с входами и выходами."
  },
  {
   "type": "State",
   "title_ru": "Состояние",
   "title_en": "State",
   "what_ru": "Параметры системы в фиксированный момент."
  },
  {
   "type": "Function",
   "title_ru": "Функция",
   "title_en": "Function",
   "what_ru": "Отображение входов в выход по формуле или таблице."
  },
  {
   "type": "Action",
   "title_ru": "Действие",
   "title_en": "Action",
   "what_ru": "Операция, изменяющая модель или данные."
  },
  {
   "type": "DataBinding",
   "title_ru": "Привязка данных",
   "title_en": "DataBinding",
   "what_ru": "Связь элемента модели с колонкой, полем или ячейкой источника."
  },
  {
   "type": "Mapping",
   "title_ru": "Сопоставление",
   "title_en": "Mapping",
   "what_ru": "Соответствие между элементами двух моделей с уверенностью и доказательством."
  },
  {
   "type": "Evidence",
   "title_ru": "Доказательство",
   "title_en": "Evidence",
   "what_ru": "Ссылка на фрагмент источника, подтверждающий утверждение."
  },
  {
   "type": "ProvenanceRecord",
   "title_ru": "Запись происхождения",
   "title_en": "ProvenanceRecord",
   "what_ru": "След операции: кто, когда и чем изменил элемент."
  },
  {
   "type": "Diagnostic",
   "title_ru": "Диагностика",
   "title_en": "Diagnostic",
   "what_ru": "Находка валидации с кодом, уровнем и русским сообщением."
  },
  {
   "type": "ValidationRun",
   "title_ru": "Прогон валидации",
   "title_en": "ValidationRun",
   "what_ru": "Запуск проверок с фиксированным набором уровней и итогом."
  },
  {
   "type": "ChangeSet",
   "title_ru": "Набор изменений",
   "title_en": "ChangeSet",
   "what_ru": "Список правок одной операции, пригодный для отката."
  },
  {
   "type": "Operation",
   "title_ru": "Операция",
   "title_en": "Operation",
   "what_ru": "Запись журнала: тип, параметры, результат, обратимость."
  },
  {
   "type": "Test",
   "title_ru": "Тест",
   "title_en": "Test",
   "what_ru": "Сгенерированная или ручная проверка поведения модели."
  },
  {
   "type": "ControlQuery",
   "title_ru": "Контрольный запрос",
   "title_en": "ControlQuery",
   "what_ru": "Запрос, которым пользователь проверяет ожидаемый результат."
  }
 ]
};
