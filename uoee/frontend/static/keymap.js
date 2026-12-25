/* Раскладка клавиатуры и карта горячих клавиш (§26.4): данные, а не текст интерфейса. */
(function () {
  "use strict";
  // Физическое соответствие клавиш: русская буква -> латинская на той же клавише.
  const CYRILLIC = {
    "й": "q", "ц": "w", "у": "e", "к": "r", "е": "t", "н": "y", "г": "u", "ш": "i",
    "щ": "o", "з": "p", "х": "[", "ъ": "]", "ф": "a", "ы": "s", "в": "d", "а": "f",
    "п": "g", "р": "h", "о": "j", "л": "k", "д": "l", "ж": ";", "э": "'", "я": "z",
    "ч": "x", "с": "c", "м": "v", "и": "b", "т": "n", "ь": "m", "б": ",", "ю": ".",
  };

  const SCREENS = ["dashboard", "catalog", "import", "graph", "element", "extraction",
    "validation", "matching", "composition"];

  const ACTIONS = {
    "ctrl+k": "palette.open", "ctrl+z": "operation.undo", "ctrl+shift+z": "operation.redo",
    "f1": "help.context", "ctrl+enter": "import.start", "esc": "palette.close",
    "ctrl+f": "search.focus", "ctrl+0": "screen.settings", "ctrl+shift+e": "screen.export",
    "ctrl+shift+d": "screen.diff", "ctrl+shift+a": "screen.ai",
  };
  SCREENS.forEach(function (name, index) {
    ACTIONS["ctrl+" + (index + 1)] = "screen." + name;
  });

  function normalize(key) {
    const lower = String(key || "").toLowerCase();
    return CYRILLIC[lower] || lower;
  }

  function combo(event) {
    const parts = [];
    if (event.ctrlKey || event.metaKey) { parts.push("ctrl"); }
    if (event.altKey) { parts.push("alt"); }
    if (event.shiftKey) { parts.push("shift"); }
    parts.push(normalize(event.key));
    return parts.join("+");
  }

  window.KEYMAP = { actions: ACTIONS, combo: combo, normalize: normalize,
    screens: SCREENS, cyrillic: CYRILLIC, count: Object.keys(ACTIONS).length };
})();
