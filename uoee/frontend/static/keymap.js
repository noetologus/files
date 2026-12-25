/* Карта горячих клавиш: сгенерировано tools/gen_keymap.py из contracts/keymap.json. */
(function () {
  "use strict";
  const SHORTCUTS = [
  {
    "combo": "Ctrl+K",
    "code": "KeyK",
    "ctrl": true,
    "action": "palette.open",
    "label": "act.palette.open"
  },
  {
    "combo": "Ctrl+Z",
    "code": "KeyZ",
    "ctrl": true,
    "action": "operation.undo",
    "label": "act.operation.undo"
  },
  {
    "combo": "Ctrl+Shift+Z",
    "code": "KeyZ",
    "ctrl": true,
    "shift": true,
    "action": "operation.redo",
    "label": "act.operation.redo"
  },
  {
    "combo": "Ctrl+S",
    "code": "KeyS",
    "ctrl": true,
    "action": "snapshot.create",
    "label": "act.snapshot.create"
  },
  {
    "combo": "Ctrl+F",
    "code": "KeyF",
    "ctrl": true,
    "action": "search.focus",
    "label": "app.search"
  },
  {
    "combo": "Ctrl+Enter",
    "code": "Enter",
    "ctrl": true,
    "action": "import.start",
    "label": "act.import.start"
  },
  {
    "combo": "F1",
    "code": "F1",
    "action": "help.context",
    "label": "act.help.context"
  },
  {
    "combo": "Esc",
    "code": "Escape",
    "action": "palette.close",
    "label": "app.close"
  },
  {
    "combo": "Alt+←",
    "code": "ArrowLeft",
    "alt": true,
    "action": "history.back",
    "label": "app.back"
  },
  {
    "combo": "Alt+→",
    "code": "ArrowRight",
    "alt": true,
    "action": "history.forward",
    "label": "app.forward"
  },
  {
    "combo": "Space",
    "code": "Space",
    "action": "preview.run",
    "label": "act.preview.run"
  },
  {
    "combo": "Ctrl+1",
    "code": "Digit1",
    "ctrl": true,
    "action": "screen.dashboard",
    "label": "nav.dashboard"
  },
  {
    "combo": "Ctrl+2",
    "code": "Digit2",
    "ctrl": true,
    "action": "screen.catalog",
    "label": "nav.catalog"
  },
  {
    "combo": "Ctrl+3",
    "code": "Digit3",
    "ctrl": true,
    "action": "screen.import",
    "label": "nav.import"
  },
  {
    "combo": "Ctrl+4",
    "code": "Digit4",
    "ctrl": true,
    "action": "screen.graph",
    "label": "nav.graph"
  },
  {
    "combo": "Ctrl+5",
    "code": "Digit5",
    "ctrl": true,
    "action": "screen.element",
    "label": "nav.element"
  },
  {
    "combo": "Ctrl+6",
    "code": "Digit6",
    "ctrl": true,
    "action": "screen.extraction",
    "label": "nav.extraction"
  },
  {
    "combo": "Ctrl+7",
    "code": "Digit7",
    "ctrl": true,
    "action": "screen.validation",
    "label": "nav.validation"
  },
  {
    "combo": "Ctrl+8",
    "code": "Digit8",
    "ctrl": true,
    "action": "screen.matching",
    "label": "nav.matching"
  },
  {
    "combo": "Ctrl+9",
    "code": "Digit9",
    "ctrl": true,
    "action": "screen.composition",
    "label": "nav.composition"
  }
];

  const EDITABLE = {INPUT: 1, TEXTAREA: 1, SELECT: 1};

  function isEditable(target) {
    if (!target) { return false; }
    if (target.isContentEditable) { return true; }
    return !!EDITABLE[String(target.tagName || "").toUpperCase()];
  }

  function match(event) {
    const code = event.code || "";
    const ctrl = !!(event.ctrlKey || event.metaKey);
    return SHORTCUTS.find(function (item) {
      return item.code === code && !!item.ctrl === ctrl && !!item.shift === !!event.shiftKey
        && !!item.alt === !!event.altKey;
    }) || null;
  }

  function handle(event, act) {
    const hit = match(event);
    if (!hit) { return false; }
    // Space не должен перехватываться в полях ввода и на кнопках.
    if (hit.code === "Space" && isEditable(event.target)) { return false; }
    event.preventDefault();
    act(hit.action);
    return true;
  }

  function normalize(key) {
    return String(key || "").toLowerCase();
  }

  function combo(event) {
    const parts = [];
    if (event.ctrlKey || event.metaKey) { parts.push("ctrl"); }
    if (event.altKey) { parts.push("alt"); }
    if (event.shiftKey) { parts.push("shift"); }
    parts.push(String(event.code || event.key || "").toLowerCase());
    return parts.join("+");
  }

  window.KEYMAP = {
    shortcuts: SHORTCUTS,
    actions: SHORTCUTS.reduce(function (map, item) { map[item.combo] = item.action; return map; }, {}),
    byAction: SHORTCUTS.reduce(function (map, item) { map[item.action] = item.combo; return map; }, {}),
    match: match, handle: handle, combo: combo, normalize: normalize,
    count: SHORTCUTS.length,
  };
})();
