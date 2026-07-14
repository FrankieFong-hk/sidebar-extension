

// Detect dragging links from the webpage to notify the side panel
let isInternalDrag = false;

document.addEventListener('dragstart', (event) => {
  isInternalDrag = true;
  const link = event.target.closest('a');
  if (link && link.href) {
    chrome.runtime.sendMessage({ action: 'dragStart' });
  }
});

document.addEventListener('dragend', (event) => {
  isInternalDrag = false;
  chrome.runtime.sendMessage({ action: 'dragEnd' });
});

// --- Main Page Drag and Drop Overlay (Reverse Drag) ---
if (window.top === window.self) {
  const dropOverlay = document.createElement('div');
  dropOverlay.id = 'extension-main-page-drop-overlay';
  dropOverlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background-color: rgba(26, 115, 232, 0.2);
    border: 4px dashed #1a73e8;
    box-sizing: border-box;
    z-index: 2147483647;
    display: none;
    pointer-events: none;
    justify-content: center;
    align-items: center;
    flex-direction: column;
  `;

  const overlayText = document.createElement('div');
  overlayText.style.cssText = `
    color: #1a73e8;
    font-size: 32px;
    font-weight: bold;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    text-shadow: 2px 2px 4px rgba(255,255,255,0.8);
    background: rgba(255,255,255,0.9);
    padding: 20px 40px;
    border-radius: 12px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.1);
  `;
  overlayText.innerText = "Drop to open in this tab";

  dropOverlay.appendChild(overlayText);
  // Append when DOM is ready
  if (document.body) {
    document.documentElement.appendChild(dropOverlay);
  } else {
    document.addEventListener('DOMContentLoaded', () => document.documentElement.appendChild(dropOverlay));
  }

  let mainDragCounter = 0;

  document.addEventListener('dragenter', (event) => {
    if (isInternalDrag) return;
    
    const types = event.dataTransfer.types;
    if (!types) return;
    
    const typesArray = Array.from(types);
    // Ignore file uploads
    if (typesArray.includes('Files')) return;
    
    // Only trigger for links
    if (typesArray.includes('text/uri-list')) {
      event.preventDefault();
      mainDragCounter++;
      dropOverlay.style.display = 'flex';
      dropOverlay.style.pointerEvents = 'auto';
    }
  });

  document.addEventListener('dragleave', (event) => {
    if (dropOverlay.style.display === 'flex') {
      event.preventDefault();
      mainDragCounter--;
      if (mainDragCounter <= 0) {
        mainDragCounter = 0;
        dropOverlay.style.display = 'none';
        dropOverlay.style.pointerEvents = 'none';
      }
    }
  });

  document.addEventListener('dragover', (event) => {
    if (dropOverlay.style.display === 'flex') {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'link';
    }
  });

  document.addEventListener('drop', (event) => {
    if (dropOverlay.style.display === 'flex') {
      event.preventDefault();
      mainDragCounter = 0;
      dropOverlay.style.display = 'none';
      dropOverlay.style.pointerEvents = 'none';
      
      let url = event.dataTransfer.getData('text/uri-list');
      if (!url) {
        url = event.dataTransfer.getData('text/plain');
      } else {
        const lines = url.split('\\n');
        for (let line of lines) {
          line = line.trim();
          if (line && !line.startsWith('#')) {
            url = line;
            break;
          }
        }
      }
      
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
        window.location.href = url;
      }
    }
  });

  const floatingContainer = document.createElement('div');
  floatingContainer.id = 'extension-floating-bar-container';
  floatingContainer.style.cssText = `
    position: fixed;
    right: 0;
    top: 0;
    width: 0;
    height: 100vh;
    z-index: 2147483647;
    pointer-events: none;
  `;
  
  const shadowRoot = floatingContainer.attachShadow({ mode: 'closed' });
  
  // Ask background script for Sidebar bookmarks
  chrome.runtime.sendMessage({ action: 'getSidebarBookmarks' }, (bookmarks) => {
    if (!bookmarks || bookmarks.length === 0) return;
    
    let buttonsHTML = '';
    for (const b of bookmarks) {
      if (b.url) {
        let hostname = '';
        try {
          hostname = new URL(b.url).hostname;
        } catch(e) {}
        
        let contentHtml = b.title.charAt(0).toUpperCase();
        if (hostname) {
          const faviconUrl = `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
          contentHtml = `<img src="${faviconUrl}" style="width: 24px; height: 24px; border-radius: 6px; pointer-events: none;">`;
        }

        buttonsHTML += `<button class="quick-btn" data-url="${b.url}" title="${b.title}">${contentHtml}</button>`;
      }
    }

    const barUI = document.createElement('div');
    barUI.innerHTML = `
      <style>
        .hit-zone {
          position: absolute;
          right: 0;
          top: 0;
          width: 30px; /* Increased from 15px to 30px so it's not fully covered by scrollbar */
          height: 100vh;
          z-index: 1;
          pointer-events: auto;
        }
        .quick-bar {
          position: absolute;
          right: 0;
          top: 0;
          height: 100vh;
          box-sizing: border-box;
          background-color: rgba(30, 30, 30, 0.75);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border-left: 1px solid rgba(255, 255, 255, 0.15);
          padding: 16px 8px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
          pointer-events: auto;
          box-shadow: -2px 0px 16px rgba(0,0,0,0.2);
          transition: opacity 0.3s ease, transform 0.3s ease;
          opacity: 0;
          transform: translateX(100%);
          z-index: 2;
          overflow-y: auto;
          overflow-x: hidden;
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .quick-bar::-webkit-scrollbar {
          width: 0 !important;
          height: 0 !important;
          display: none !important;
        }
        .hit-zone:hover + .quick-bar,
        .quick-bar:hover {
          opacity: 1;
          transform: translateX(0);
          transition-delay: 0.3s; /* Adjusted delay to 0.3s */
        }
        .quick-bar.pinned {
          opacity: 1;
          transform: translateX(0);
          transition-delay: 0s;
        }
        .pin-btn {
          background: transparent;
          border: none;
          color: white;
          font-size: 20px;
          cursor: pointer;
          padding: 6px;
          border-radius: 50%;
          transition: all 0.2s;
          opacity: 0.5;
          margin-bottom: 8px;
          display: flex;
          justify-content: center;
          align-items: center;
        }
        .pin-btn:hover {
          background-color: rgba(255, 255, 255, 0.1);
          opacity: 1;
        }
        .quick-bar.pinned .pin-btn {
          background-color: rgba(255, 255, 255, 0.2);
          opacity: 1;
          transform: rotate(45deg);
        }
        .divider {
          width: 24px;
          height: 1px;
          background-color: rgba(255, 255, 255, 0.2);
          margin-bottom: 8px;
        }
        .quick-btn {
          background: transparent;
          border: none;
          color: white;
          font-size: 22px;
          cursor: pointer;
          padding: 6px;
          border-radius: 8px;
          transition: background-color 0.2s, transform 0.1s;
          display: flex;
          justify-content: center;
          align-items: center;
          line-height: 1;
          width: 36px;
          height: 36px;
        }
        .quick-btn:hover {
          background-color: rgba(255, 255, 255, 0.2);
          transform: scale(1.15);
        }
        .quick-btn:active {
          transform: scale(0.95);
        }
      </style>
      <div class="hit-zone"></div>
      <div class="quick-bar" id="quick-bar">
        <button class="pin-btn" id="pin-btn" title="釘選快捷列">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="12" y1="17" x2="12" y2="22"></line>
            <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.68V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3v4.68a2 2 0 0 1-1.11 1.87l-1.78.9A2 2 0 0 0 5 15.24Z"></path>
          </svg>
        </button>
        <div class="divider"></div>
        ${buttonsHTML}
      </div>
    `;
    shadowRoot.appendChild(barUI);
    
    const quickBar = shadowRoot.getElementById('quick-bar');
    const pinBtn = shadowRoot.getElementById('pin-btn');
    
    const BAR_WIDTH = 52; // px — must match quick-bar's total width (8px padding * 2 + 36px button)
    const PIN_STYLE_ID = '__ext_pin_style__';

    function applyPinnedLayout(pinned) {
      const existing = document.getElementById(PIN_STYLE_ID);
      if (pinned) {
        floatingContainer.style.width = BAR_WIDTH + 'px';
        if (!existing) {
          const style = document.createElement('style');
          style.id = PIN_STYLE_ID;

          // Site-specific overrides for apps that ignore html/body sizing
          let siteCSS = '';
          const host = window.location.hostname;
          if (host.includes('youtube.com')) {
            siteCSS = `
              ytd-app {
                width: calc(100vw - ${BAR_WIDTH}px) !important;
                max-width: calc(100vw - ${BAR_WIDTH}px) !important;
                overflow-x: hidden !important;
              }
              #masthead-container {
                right: ${BAR_WIDTH}px !important;
              }
              ytd-page-manager,
              #page-manager,
              ytd-browse,
              ytd-two-column-browse-results-renderer,
              ytd-rich-grid-renderer,
              ytd-watch-flexy {
                max-width: 100% !important;
                box-sizing: border-box !important;
              }
            `;
          }

          style.textContent = `
            html {
              padding-right: ${BAR_WIDTH}px !important;
              box-sizing: border-box !important;
              overflow-x: hidden !important;
            }
            body {
              margin-right: 0 !important;
              box-sizing: border-box !important;
              max-width: 100% !important;
            }
            ${siteCSS}
          `;
          (document.head || document.documentElement).appendChild(style);
        }
      } else {
        floatingContainer.style.width = '0';
        if (existing) existing.remove();
      }
    }

    // Load pin state
    chrome.storage.local.get(['sidebarPinned'], (result) => {
      if (result.sidebarPinned) {
        quickBar.classList.add('pinned');
        applyPinnedLayout(true);
      }
    });

    // Toggle pin state
    pinBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isPinned = quickBar.classList.toggle('pinned');
      chrome.storage.local.set({ sidebarPinned: isPinned });
      applyPinnedLayout(isPinned);
    });
    
    const buttons = shadowRoot.querySelectorAll('.quick-btn');
    buttons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const url = btn.getAttribute('data-url');
        if (url) {
          chrome.runtime.sendMessage({
            action: 'openUrlInSidePanel',
            url: url
          });
        }
      });
    });

    if (document.body) {
      document.documentElement.appendChild(floatingContainer);
    } else {
      document.addEventListener('DOMContentLoaded', () => document.documentElement.appendChild(floatingContainer));
    }
  });
}

// --- Gemini Auto-Fill Script ---
if (window.location.hostname === 'gemini.google.com' && window.location.hash.includes('sidebar_prompt=')) {
  const hashParams = new URLSearchParams(window.location.hash.substring(1));
  const prompt = hashParams.get('sidebar_prompt');
  
  if (prompt) {
    let filled = false;
    const observer = new MutationObserver((mutations, obs) => {
      if (filled) return;
      // Broad selector for the input area
      const editor = document.querySelector('div[contenteditable="true"], textarea');
      // Ensure the element is visible
      if (editor && editor.offsetParent !== null) {
        filled = true;
        
        // Focus the editor first
        editor.focus();
        
        // Using execCommand simulates real user typing, which correctly triggers React/Angular event listeners
        document.execCommand('insertText', false, prompt);
        
        // Try to submit after a short delay
        setTimeout(() => {
          // Broad selectors for the send button, including localized labels
          const sendBtn = document.querySelector('button[aria-label*="Send"], button[aria-label*="傳送"], button[aria-label*="送出"], button[mattooltip*="Send"]');
          if (sendBtn && !sendBtn.disabled) {
            sendBtn.click();
          } else {
            // Fallback: Dispatch an Enter keydown event
            const enterEvent = new KeyboardEvent('keydown', {
              bubbles: true, cancelable: true, keyCode: 13, key: 'Enter'
            });
            editor.dispatchEvent(enterEvent);
          }
        }, 800);
        
        obs.disconnect(); // Stop observing once we've filled it
      }
    });
    
    // Start observing the DOM for the editor
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
