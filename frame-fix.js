// frame-fix.js — Runs at document_start to patch frame detection before page JS executes
(function () {
  // Only run in iframes (not top-level pages)
  if (window.top === window.self) return;

  try {
    // Override window.top to point to itself — tricks frame-detection checks
    Object.defineProperty(window, "top", {
      get: function () {
        return window;
      },
      configurable: true,
    });
    Object.defineProperty(window, "parent", {
      get: function () {
        return window;
      },
      configurable: true,
    });
    // Make frameElement return null so site thinks it's not embedded
    Object.defineProperty(window, "frameElement", {
      get: function () {
        return null;
      },
      configurable: true,
    });
  } catch (e) {}
})();
