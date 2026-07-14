const SIDEBAR_FOLDER_NAME = 'Sidebar';

async function setupBookmarks() {
  const folders = await chrome.bookmarks.search({ title: SIDEBAR_FOLDER_NAME });
  let folderId;
  
  if (folders.length === 0) {
    const newFolder = await chrome.bookmarks.create({ title: SIDEBAR_FOLDER_NAME });
    folderId = newFolder.id;
    
    const defaults = [
      { title: 'Google', url: 'https://www.google.com' },
      { title: 'YouTube', url: 'https://www.youtube.com' },
      { title: 'Instagram', url: 'https://www.instagram.com' },
      { title: 'ChatGPT', url: 'https://chatgpt.com' },
      { title: 'Gemini', url: 'https://gemini.google.com/app' }
    ];
    for (const item of defaults) {
      await chrome.bookmarks.create({ parentId: folderId, title: item.title, url: item.url });
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'getSidebarBookmarks') {
    chrome.bookmarks.search({ title: SIDEBAR_FOLDER_NAME }, (folders) => {
      if (folders.length > 0) {
        chrome.bookmarks.getChildren(folders[0].id, (children) => {
          sendResponse(children);
        });
      } else {
        sendResponse([]);
      }
    });
    return true; // Keep the message channel open for async response
  }
  
  if (message.action === 'openLoginTab' && message.loginUrl) {
    chrome.tabs.create({ url: message.loginUrl, active: true }, (tab) => {
      const loginTabId = tab.id;
      const targetUrl = message.targetUrl;
      
      const LOGIN_KEYWORDS = ['login', 'accounts', 'auth', 'checkpoint', 'session', 'signup', 'recover'];
      
      // Detect if this is the WhatsApp QR code page (needs scan, not yet logged in)
      let whatsappQrDetected = false;
      
      function isLoginUrl(url) {
        try {
          const parsed = new URL(url);
          // WhatsApp: treat the initial QR landing page as a "login" page
          if (parsed.hostname === 'web.whatsapp.com') {
            // After QR scan, WhatsApp navigates within the same domain but loads chats
            // We use whatsappQrDetected flag to track state instead
            return false; // Let the WhatsApp-specific logic below handle it
          }
          return LOGIN_KEYWORDS.some(k =>
            parsed.pathname.includes(k) || parsed.hostname.includes('accounts')
          );
        } catch(e) { return false; }
      }

      function completeLogin() {
        chrome.tabs.onUpdated.removeListener(onTabUpdated);
        chrome.tabs.onRemoved.removeListener(onTabRemoved);
        // Give cookies time to settle before loading in iframe
        setTimeout(() => {
          chrome.tabs.remove(loginTabId, () => {
            chrome.runtime.sendMessage({ action: 'loginComplete', targetUrl });
          });
        }, 2000);
      }

      function onTabRemoved(tabId) {
        // User manually closed the login tab - treat as complete
        if (tabId === loginTabId) {
          chrome.tabs.onUpdated.removeListener(onTabUpdated);
          chrome.tabs.onRemoved.removeListener(onTabRemoved);
          chrome.runtime.sendMessage({ action: 'loginComplete', targetUrl });
        }
      }
      
      let isFirstLoad = true;
      let hasSeenLoginPage = false;

      function onTabUpdated(tabId, changeInfo, tabInfo) {
        if (tabId !== loginTabId) return;
        if (changeInfo.status !== 'complete') return;
        if (!tabInfo.url) return;

        try {
          const parsed = new URL(tabInfo.url);
          const isWhatsApp = parsed.hostname === 'web.whatsapp.com';

          if (isFirstLoad) {
            isFirstLoad = false;
            setTimeout(() => {
              chrome.tabs.get(loginTabId, (currentTab) => {
                if (!currentTab) return;
                if (isWhatsApp) {
                  // WhatsApp: always mark as "login page" on first load (QR scan required)
                  // The user closes the tab manually to signal they're done
                  hasSeenLoginPage = true;
                } else if (isLoginUrl(currentTab.url)) {
                  hasSeenLoginPage = true;
                } else {
                  // Already logged in — complete immediately
                  completeLogin();
                }
              });
            }, 2500);
            return;
          }

          // After first load
          if (isLoginUrl(tabInfo.url)) {
            hasSeenLoginPage = true;
          } else if (hasSeenLoginPage && !isWhatsApp) {
            completeLogin();
          }
          // WhatsApp: user closes tab manually to complete (handled by onTabRemoved)
        } catch(e) {}
      }
      
      chrome.tabs.onUpdated.addListener(onTabUpdated);
      chrome.tabs.onRemoved.addListener(onTabRemoved);
    });
    return true;
  }
  
  if (message.action === 'openUrlInSidePanel' && message.url) {
    if (sender.tab && sender.tab.windowId) {
      // Open the side panel synchronously to preserve the user gesture token
      chrome.sidePanel.open({ windowId: sender.tab.windowId });
      chrome.storage.session.set({ [`sidePanelUrl_${sender.tab.windowId}`]: message.url });
    } else {
      // Save URL to storage globally if windowId is unknown
      chrome.storage.session.set({ sidePanelUrl: message.url });
    }
  }
});

// Optional: Open the side panel if the extension icon is clicked
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Setup Context Menu
chrome.runtime.onInstalled.addListener(() => {
  setupBookmarks();
  
  chrome.contextMenus.create({
    id: 'open-in-side-panel',
    title: '在側邊欄開啟 (Open in Side Panel)',
    contexts: ['link']
  });
  
  chrome.contextMenus.create({
    id: 'search-in-side-panel',
    title: '在側邊欄 Google 搜尋 "%s"',
    contexts: ['selection']
  });
  
  chrome.contextMenus.create({
    id: 'ask-gemini-in-side-panel',
    title: '在側邊欄用 Gemini 詢問 "%s"',
    contexts: ['selection']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const allowedMenus = ['open-in-side-panel', 'search-in-side-panel', 'ask-gemini-in-side-panel'];
  if (allowedMenus.includes(info.menuItemId)) {
    // Open the side panel synchronously to preserve the user gesture
    if (tab && tab.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId });
    }
    const storageKey = (tab && tab.windowId) ? `sidePanelUrl_${tab.windowId}` : 'sidePanelUrl';
    
    if (info.menuItemId === 'open-in-side-panel') {
      if (info.linkUrl) {
        chrome.storage.session.set({ [storageKey]: info.linkUrl });
      } else if (info.bookmarkId) {
        chrome.bookmarks.get(info.bookmarkId, (bookmarks) => {
          if (bookmarks && bookmarks.length > 0 && bookmarks[0].url) {
            chrome.storage.session.set({ [storageKey]: bookmarks[0].url });
          }
        });
      }
    } 
    else if (info.menuItemId === 'search-in-side-panel' && info.selectionText) {
      const searchUrl = 'https://www.google.com/search?q=' + encodeURIComponent(info.selectionText);
      chrome.storage.session.set({ [storageKey]: searchUrl });
    }
    else if (info.menuItemId === 'ask-gemini-in-side-panel' && info.selectionText) {
      // Pass the prompt via a custom hash parameter
      const geminiUrl = 'https://gemini.google.com/app#sidebar_prompt=' + encodeURIComponent(info.selectionText);
      chrome.storage.session.set({ [storageKey]: geminiUrl });
    }
  }
});
