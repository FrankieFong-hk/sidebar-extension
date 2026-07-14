// inject.js
// Inject into the MAIN world to override client-side checks
try {
  Object.defineProperty(navigator, 'userAgent', {
    get: function() { return "Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36"; }
  });
  Object.defineProperty(navigator, 'platform', {
    get: function() { return "Android"; }
  });
  Object.defineProperty(navigator, 'userAgentData', {
    get: function() {
      return {
        brands: [{brand: "Chromium", version: "112"}, {brand: "Google Chrome", version: "112"}],
        mobile: true,
        platform: "Android"
      };
    }
  });
} catch (e) {}

// Force unhide body if framebusting hides it
document.addEventListener('DOMContentLoaded', () => {
  const observer = new MutationObserver(() => {
    if (document.body && (document.body.style.display === 'none' || getComputedStyle(document.body).display === 'none')) {
      document.body.style.display = 'block';
      document.body.style.visibility = 'visible';
    }
  });
  if (document.body) {
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });
  } else {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
});
