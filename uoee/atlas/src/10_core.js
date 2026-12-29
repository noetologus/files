/* UOEE Atlas v2.0 — ядро: константы, утилиты, коды ошибок. Без DOM. */
export const VERSION = "3.0.0";
export const SCHEMA = "uoee.atlas/2.0";

export const KINDS = ["class", "objectProperty", "datatypeProperty", "annotationProperty",
  "individual", "datatype"];

export const KIND_TITLE = {
  class: "класс", objectProperty: "свойство", datatypeProperty: "свойство-данные",
  annotationProperty: "аннотация", individual: "индивид", datatype: "тип данных",
};
export const KIND_COLOR = {
  class: "var(--c-class)", objectProperty: "var(--c-objectProperty)",
  datatypeProperty: "var(--c-datatypeProperty)", annotationProperty: "var(--c-annotationProperty)",
  individual: "var(--c-individual)", datatype: "var(--c-datatype)",
};

export const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
export const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
export const RDFS_COMMENT = "http://www.w3.org/2000/01/rdf-schema#comment";
export const RDFS_DOMAIN = "http://www.w3.org/2000/01/rdf-schema#domain";
export const RDFS_RANGE = "http://www.w3.org/2000/01/rdf-schema#range";
export const RDFS_SUBCLASS = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
export const RDFS_SUBPROPERTY = "http://www.w3.org/2000/01/rdf-schema#subPropertyOf";
export const OWL_CLASS = "http://www.w3.org/2002/07/owl#Class";
export const OWL_OBJECT_PROPERTY = "http://www.w3.org/2002/07/owl#ObjectProperty";
export const OWL_DATATYPE_PROPERTY = "http://www.w3.org/2002/07/owl#DatatypeProperty";
export const OWL_ANNOTATION_PROPERTY = "http://www.w3.org/2002/07/owl#AnnotationProperty";
export const OWL_NAMED_INDIVIDUAL = "http://www.w3.org/2002/07/owl#NamedIndividual";
export const OWL_DISJOINT = "http://www.w3.org/2002/07/owl#disjointWith";
export const OWL_INVERSE = "http://www.w3.org/2002/07/owl#inverseOf";
export const OWL_EQUIVALENT_CLASS = "http://www.w3.org/2002/07/owl#equivalentClass";
export const SKOS_PREF = "http://www.w3.org/2004/02/skos/core#prefLabel";
export const SKOS_DEF = "http://www.w3.org/2004/02/skos/core#definition";

export const XSD = "http://www.w3.org/2001/XMLSchema#";
export const XSD_STRING = XSD + "string";

export const ERRORS = {
  "P-SYNTAX": "Синтаксическая ошибка RDF: строка указана, документ не изменён.",
  "P-UNSUPPORTED": "Конструкция RDF не поддерживается статической сборкой. Термин пропущен, отчёт о потерях обновлён.",
  "P-EMPTY": "В документе не найдено ни одного триплета.",
  "P-FORMAT": "Формат не распознан. Поддержаны Turtle, N-Triples, JSON-LD.",
  "M-DUP": "Такой термин уже есть в модели.",
  "M-NOENT": "Термина нет в модели: возможно, он был удалён другой операцией.",
  "M-CYCLE": "Операция создала бы цикл в иерархии; связь отклонена.",
  "M-DETACH": "Связь ссылается на отсутствующий термин; она будет создана вместе с термином.",
  "V-S01": "Класс без метки: человек не может отличить его от соседа.",
  "V-S02": "Свойство без домена или диапазона: область применения не зафиксирована.",
  "V-S03": "Две сущности одного вида носят одну метку: различение неоднозначно.",
  "V-S04": "Диапазон свойства указывает не на тип данных.",
  "V-S05": "Индивид без типа: неясно, экземпляром чего он является.",
  "V-L01": "Цикл в иерархии подклассов.",
  "V-L02": "Цикл в иерархии подсвойств.",
  "V-L03": "Класс наследует два дизъюнктных класса.",
  "V-L04": "inverseOf несимметричен: обратная связь не объявлена.",
  "V-C01": "Субъект связи не входит в домен свойства.",
  "V-C02": "Объект связи не входит в диапазон свойства.",
  "V-D01": "Индивид имеет типы из дизъюнктных классов.",
  "V-D02": "Литерал не соответствует объявленному типу данных.",
  "X-FORMAT": "Формат экспорта неизвестен.",
  "X-LOSS": "Обратный импорт потерял часть модели; отчёт о потерях показывает что.",
  "D-QUOTA": "Хранилище браузера заполнено; сделайте снапшот и выгрузите проект в файл.",
  "D-CORRUPT": "Сохранённое состояние повреждено и не прочитано; модель осталась в памяти.",
  "U-ACT": "У элемента интерфейса нет обработчика — это дефект сборки.",
  "U-STATE": "Действие недоступно в текущем состоянии.",
};

export function errText(code) {
  return ERRORS[code] || code;
}

/** Короткое имя IRI для подписи. */
export function shortIri(iri) {
  if (!iri) return "";
  const hash = iri.lastIndexOf("#");
  const slash = iri.lastIndexOf("/");
  const cut = Math.max(hash, slash);
  return cut >= 0 ? iri.slice(cut + 1) : iri;
}

export function nsOf(iri) {
  if (!iri) return "";
  const hash = iri.lastIndexOf("#");
  const slash = iri.lastIndexOf("/");
  const cut = Math.max(hash, slash);
  return cut >= 0 ? iri.slice(0, cut + 1) : "";
}

export function esc(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Нормализация для поиска: регистр, ё→е, дефисы, лишние пробелы. */
export function norm(text) {
  return String(text == null ? "" : text).toLowerCase()
    .replace(/ё/g, "е").replace(/[‐‑–—]/g, "-")
    .replace(/[«»"'`]/g, "").replace(/\s+/g, " ").trim();
}

const TRANSLIT = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
export function translit(text) {
  return String(text || "").toLowerCase().split("").map((ch) => TRANSLIT[ch] ?? ch).join("");
}

export function trigrams(text) {
  const value = norm(text);
  const grams = new Set();
  const padded = `  ${value} `;
  for (let i = 0; i < padded.length - 2; i += 1) grams.add(padded.slice(i, i + 3));
  return grams;
}

export function similarity(a, b) {
  const left = trigrams(a);
  const right = trigrams(b);
  if (!left.size || !right.size) return 0;
  let hit = 0;
  for (const gram of left) if (right.has(gram)) hit += 1;
  return (2 * hit) / (left.size + right.size);
}

/** Детерминированный ГПСЧ (LCG) — раскладка воспроизводима. */
export function rng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function hash32(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function uniq(list) {
  return [...new Set(list)];
}

export function pick(obj, key, fallback) {
  return obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : fallback;
}

/** Локализованное значение: ru → en → что есть. */
export function loc(value, lang) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (value[lang]) return value[lang];
  for (const key of ["ru", "en"]) if (value[key]) return value[key];
  const keys = Object.keys(value);
  return keys.length ? value[keys[0]] : "";
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function nowIso(clk) {
  const date = clk ? new Date(clk()) : new Date(0);
  return date.toISOString();
}

export function fmtNum(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
}

export function pct(part, total) {
  if (!total) return "0 %";
  return `${Math.round((part / total) * 100)} %`;
}

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function percentile(values, share) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return sorted[index];
}
