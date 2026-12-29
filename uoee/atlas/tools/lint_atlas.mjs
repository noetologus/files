/* Линтеры UOEE Atlas: архитектура ядра, запреты, реестр действий, i18n, размеры. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const problems = [];
const stats = {};

function fail(rule, message) {
  problems.push({ rule, message });
}

const files = readdirSync(SRC).sort();
const code = {};
for (const name of files) {
  const path = join(SRC, name);
  code[name] = readFileSync(path, "utf-8");
  stats[name] = statSync(path).size;
}

const CORE = ["10_core.js", "20_rdf.js", "30_model.js", "40_layout.js", "60_validate.js", "70_diff.js", "75_search.js", "80_i18n.js"];
const FORBIDDEN_IN_CORE = [
  [/\bdocument\b/, "DOM (document)"],
  [/\bwindow\b/, "DOM (window)"],
  [/\blocalStorage\b/, "хранилище"],
  [/\bindexedDB\b/, "хранилище"],
  [/\bfetch\s*\(/, "сеть"],
  [/\bperformance\.now\b/, "часы"],
  [/\bDate\.now\b/, "часы"],
  [/\bsetTimeout\b/, "таймеры"],
  [/\brequestAnimationFrame\b/, "кадры"],
];
for (const name of CORE) {
  for (const [pattern, label] of FORBIDDEN_IN_CORE) {
    if (pattern.test(code[name])) fail("архитектура", `${name}: ядро не должно использовать ${label}`);
  }
}

for (const name of files) {
  if (/\bprompt\s*\(|\balert\s*\(|\bconfirm\s*\(/.test(code[name])) fail("анти-стаб", `${name}: системный ввод вместо своего интерфейса`);
  if (/\beval\s*\(|new Function\s*\(/.test(code[name])) fail("безопасность", `${name}: eval/new Function запрещены`);
  if (/fetch\s*\(\s*["'`]https?:|XMLHttpRequest|src\s*=\s*["']https?:|import\s*\(\s*["']https?:/.test(code[name])) {
    fail("офлайн", `${name}: сетевой доступ в статической сборке`);
  }
}

const actsDeclared = new Set();
for (const name of files) {
  for (const match of code[name].matchAll(/data-act="([a-z0-9._]+)"/g)) actsDeclared.add(match[1]);
}
const actsHandled = new Set();
for (const name of files) {
  for (const match of code[name].matchAll(/\w*ACTS\["([a-z0-9._]+)"\]\s*=/g)) actsHandled.add(match[1]);
  const blocks = /(?:export\s+const\s+\w*ACTS\s*=\s*\{|Object\.assign\(\s*\w*ACTS\s*,\s*\{)([\s\S]*?)\n\}\)?;/g;
  for (const block of code[name].matchAll(blocks)) {
    for (const entry of block[1].matchAll(/^\s*"?([a-z0-9._]+)"?\s*\(/gm)) actsHandled.add(entry[1]);
  }
}
for (const act of actsDeclared) if (!actsHandled.has(act)) fail("реестр", `действие без обработчика: ${act}`);
stats.acts = actsDeclared.size;

const { DICT, HELP } = await import(join(SRC, "80_i18n.js"));
const ru = new Set(Object.keys(DICT.ru));
const en = new Set(Object.keys(DICT.en));
for (const key of ru) if (!en.has(key)) fail("i18n", `ключ без английского перевода: ${key}`);
for (const key of en) if (!ru.has(key)) fail("i18n", `ключ без русского перевода: ${key}`);

const usedKeys = new Set();
for (const name of files) {
  for (const match of code[name].matchAll(/\.t\("([a-z0-9._]+)"/g)) usedKeys.add(match[1]);
  for (const match of code[name].matchAll(/\bt\("([a-z0-9._]+)"/g)) usedKeys.add(match[1]);
}
for (const key of usedKeys) {
  if (key.endsWith(".")) continue;
  if (!ru.has(key)) fail("i18n", `ключ используется, но не объявлен: ${key}`);
}
stats.i18nKeys = ru.size;
stats.i18nUsed = usedKeys.size;

const screens = ["home", "library", "import", "workbench", "extraction", "mapping", "validation", "diff", "export", "settings", "help", "know", "registry"];
for (const screen of screens) {
  if (!ru.has(`screen.${screen}`)) fail("i18n", `нет названия экрана ${screen}`);
  if (!HELP.some((topic) => topic.screen === screen)) fail("справка", `нет темы справки для экрана ${screen}`);
}
if (HELP.length < 25) fail("справка", `тем справки ${HELP.length} < 25`);
for (const topic of HELP) {
  if (!topic.ru.title || !topic.ru.body || !topic.en.title || !topic.en.body) fail("справка", `${topic.id}: неполный текст`);
}

const jsBytes = Object.values(stats).filter((value) => typeof value === "number").reduce((sum, value) => sum + value, 0);
stats.jsBytes = jsBytes;
const buildPath = join(ROOT, "dist", "uoee-atlas.html");
let buildBytes = 0;
try {
  const html = readFileSync(buildPath, "utf-8");
  buildBytes = Buffer.byteLength(html);
  const scripts = (html.match(/<\/script/gi) || []).length;
  if (scripts !== 4) fail("сборка", `блоков script ${scripts}, ожидалось 4 (библиотека, источники, данные атласа, код)`);
  if ((html.match(/<script type="application\/json" id="know-data">/g) || []).length !== 1) {
    fail("сборка", "нет ровно одного JSON-блока данных атласа");
  }
  if (/<script[^>]+src=/.test(html)) fail("сборка", "внешний script нарушает офлайн");
  if (!html.includes("window.__LIBRARY=")) fail("сборка", "библиотека не встроена — сборка не офлайн");
  if (!html.includes("u3ve.knowledge/1.0")) fail("сборка", "атлас знаний не встроен");
  if (!html.includes("uoee-atlas")) fail("сборка", "нет метки продукта");
} catch (error) {
  fail("сборка", "нет dist/uoee-atlas.html — запустите tools/build_atlas.py");
}
stats.buildBytes = buildBytes;
if (buildBytes > 16 * 1024 * 1024) fail("размер", `сборка ${(buildBytes / 1e6).toFixed(2)} МБ > 16 МБ`);

const report = {
  schema: "uoee.atlas.lint/2.0",
  ok: problems.length === 0,
  problems,
  stats: { ...stats, coreFiles: CORE.length, screens: screens.length, helpTopics: HELP.length },
};
console.log(JSON.stringify(report, null, 1));
process.exit(report.ok ? 0 : 1);
