/*!
 * Mirul CSS — small progressive-enhancement script.
 * Handles theme preference, reading mode, and native <dialog> helpers.
 * No dependencies. Safe to load in <head> so the saved theme applies before paint.
 */
(() => {
  "use strict";

  const root = document.documentElement;
  const THEME_KEY = "mirul-theme";
  const READING_KEY = "mirul-reading";
  const THEMES = new Set(["auto", "light", "dark"]);
  const darkQuery = window.matchMedia?.("(prefers-color-scheme: dark)");

  const read = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  const write = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage can be unavailable in private modes */
    }
  };

  const normalizeTheme = (theme) => (THEMES.has(theme) ? theme : "auto");

  const getTheme = () => normalizeTheme(root.dataset.theme);

  const getEffectiveTheme = () =>
    getTheme() === "auto" ? (darkQuery?.matches ? "dark" : "light") : getTheme();

  const isReading = () => root.hasAttribute("data-reading");

  const emit = (name, detail) => {
    document.dispatchEvent(new CustomEvent(`mirul:${name}`, { detail }));
  };

  const setTheme = (theme, persist = true) => {
    const next = normalizeTheme(theme);

    if (next === "auto") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = next;
    }

    root.dataset.effectiveTheme = getEffectiveTheme();

    if (persist) write(THEME_KEY, next);
    syncControls();
    emit("themechange", {
      theme: next,
      effective: getEffectiveTheme(),
    });
  };

  const cycleTheme = () => {
    setTheme(getEffectiveTheme() === "dark" ? "light" : "dark");
  };

  const setReading = (on, persist = true) => {
    root.toggleAttribute("data-reading", Boolean(on));

    if (persist) write(READING_KEY, String(Boolean(on)));
    syncControls();
    emit("readingchange", { reading: isReading() });
  };

  const toggleReading = () => setReading(!isReading());

  const closeDropdowns = () => {
    document.querySelectorAll("details.dropdown[open]").forEach((details) => {
      details.open = false;
    });
  };

  const resolveDialog = (target) => {
    if (typeof HTMLDialogElement !== "undefined" && target instanceof HTMLDialogElement)
      return target;
    if (typeof target !== "string") return null;
    return document.querySelector(target.startsWith("#") ? target : `#${target}`);
  };

  const openDialog = (target) => {
    const dialog = resolveDialog(target);
    if (!dialog || dialog.open) return Boolean(dialog);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return true;
  };

  const closeDialog = (target) => {
    const dialog = resolveDialog(target);
    if (!dialog) return false;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    return true;
  };

  function syncControls() {
    const theme = getTheme();
    const reading = isReading();

    document.querySelectorAll("[data-theme-select]").forEach((control) => {
      if (control.value !== theme) control.value = theme;
    });

    document.querySelectorAll("[data-theme-toggle]").forEach((control) => {
      control.setAttribute("aria-pressed", String(getEffectiveTheme() === "dark"));
      control.dataset.themeState = theme;
    });

    document.querySelectorAll("[data-reading-toggle]").forEach((control) => {
      control.setAttribute("aria-pressed", String(reading));
    });
  }

  function onClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const themeToggle = target.closest("[data-theme-toggle]");
    if (themeToggle) {
      event.preventDefault();
      closeDropdowns();
      cycleTheme();
      return;
    }

    const themeSetter = target.closest("[data-theme-set]");
    if (themeSetter) {
      event.preventDefault();
      closeDropdowns();
      setTheme(themeSetter.dataset.themeSet);
      return;
    }

    const readingToggle = target.closest("[data-reading-toggle]");
    if (readingToggle) {
      event.preventDefault();
      closeDropdowns();
      toggleReading();
      return;
    }

    const opener = target.closest("[data-dialog-open]");
    if (opener) {
      event.preventDefault();
      closeDropdowns();
      openDialog(opener.dataset.dialogOpen);
      return;
    }

    const closer = target.closest("[data-dialog-close]");
    if (closer) {
      const dialog = closer.closest("dialog");
      if (dialog) {
        event.preventDefault();
        closeDropdowns();
        closeDialog(dialog);
      }
      return;
    }

    const dialog = target.closest("dialog[open]");
    if (dialog && dialog.getAttribute("closedby") === "any" && event.detail > 0) {
      const rect = dialog.getBoundingClientRect();
      const outside =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;

      if (outside) {
        event.preventDefault();
        closeDropdowns();
        closeDialog(dialog);
        return;
      }
    }

    document.querySelectorAll("details.dropdown[open]").forEach((details) => {
      if (target === details || !details.contains(target) || target.closest("a")) {
        details.open = false;
      }
    });
  }

  function onKeydown(event) {
    if (event.key !== "Escape") return;
    closeDropdowns();
  }

  function onChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;
    if (target.matches("[data-theme-select]")) setTheme(target.value);
  }

  function init() {
    syncControls();
    document.addEventListener("click", onClick);
    document.addEventListener("change", onChange);
    document.addEventListener("keydown", onKeydown);

    darkQuery?.addEventListener?.("change", () => {
      if (getTheme() === "auto") {
        root.dataset.effectiveTheme = getEffectiveTheme();
        syncControls();
        emit("themechange", {
          theme: "auto",
          effective: getEffectiveTheme(),
        });
      }
    });
  }

  // Restore before first paint. The script is safe to load from <head>.
  const storedTheme = read(THEME_KEY);
  if (storedTheme) setTheme(storedTheme, false);
  else root.dataset.effectiveTheme = getEffectiveTheme();

  if (read(READING_KEY) === "true") setReading(true, false);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.Mirul = Object.freeze({
    theme: Object.freeze({
      get: getTheme,
      effective: getEffectiveTheme,
      set: (theme) => setTheme(theme),
      toggle: cycleTheme,
      auto: () => setTheme("auto"),
    }),
    reading: Object.freeze({
      get: isReading,
      set: (on) => setReading(on),
      toggle: toggleReading,
    }),
    dialog: Object.freeze({
      open: openDialog,
      close: closeDialog,
    }),
    refresh: syncControls,
  });
})();
