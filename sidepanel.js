const contentContainer = document.getElementById('content-container');
const iframes = {};
let currentIframe = document.getElementById('content-frame');

function switchToIframe(url) {
  if (currentIframe) currentIframe.style.display = 'none';
  if (!url) {
    currentIframe = document.getElementById('content-frame');
    if (currentIframe) currentIframe.style.display = 'none';
    return;
  }
  if (!iframes[url]) {
    const iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.style.display = 'none';
    contentContainer.appendChild(iframe);
    iframes[url] = iframe;
  }
  currentIframe = iframes[url];
  currentIframe.style.display = 'block';
}

function hideIframe() {
  if (currentIframe) currentIframe.style.display = 'none';
}
const placeholder = document.getElementById('placeholder');
const urlBar = document.getElementById('url-bar');
const btnHome = document.getElementById('btn-home');
const btnRefresh = document.getElementById('btn-refresh');
const permScreen = document.getElementById('permission-screen');
const permIcon = document.getElementById('perm-icon');
const permSiteName = document.getElementById('perm-site-name');
const permAllow = document.getElementById('perm-allow');
const permDeny = document.getElementById('perm-deny');
const permButtons = document.getElementById('perm-buttons');
const permLoading = document.getElementById('perm-loading');

let currentUrl = '';
let pendingRestrictedUrl = '';

// Domains that require the login permission flow
const RESTRICTED_DOMAINS = {
  'facebook.com': { name: 'Facebook', loginUrl: 'https://www.facebook.com/' },
  'www.facebook.com': { name: 'Facebook', loginUrl: 'https://www.facebook.com/' },
  'threads.com': { name: 'Threads', loginUrl: 'https://www.threads.com/' },
  'www.threads.com': { name: 'Threads', loginUrl: 'https://www.threads.com/' },
  'threads.net': { name: 'Threads', loginUrl: 'https://www.threads.com/' },
  'www.threads.net': { name: 'Threads', loginUrl: 'https://www.threads.com/' },
  'web.whatsapp.com': { name: 'WhatsApp', loginUrl: 'https://web.whatsapp.com/' },
};

function getHostname(url) {
  try { return new URL(url).hostname; } catch(e) { return ''; }
}

function isRestricted(url) {
  const hostname = getHostname(url);
  return RESTRICTED_DOMAINS[hostname] || null;
}

function showPermissionScreen(url, siteInfo) {
  pendingRestrictedUrl = url;
  const hostname = getHostname(url);
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${hostname}&sz=128`;
  permIcon.src = faviconUrl;
  permSiteName.textContent = `${siteInfo.name} — 需要授權`;
  permButtons.style.display = 'flex';
  permLoading.classList.remove('visible');
  
  // Show permission screen, hide others
  hideIframe();
  placeholder.style.display = 'none';
  permScreen.classList.add('visible');
  urlBar.value = url;
}

function hidePermissionScreen() {
  permScreen.classList.remove('visible');
  pendingRestrictedUrl = '';
}

function loadUrl(url) {
  const siteInfo = isRestricted(url);
  if (url && siteInfo) {
    const hostname = getHostname(url);
    // Check if the user has already authorized this domain
    chrome.storage.local.get(['authorizedDomains'], (result) => {
      const authorized = result.authorizedDomains || [];
      if (authorized.includes(hostname)) {
        // Already authorized — load directly
        hidePermissionScreen();
        currentUrl = url;
        switchToIframe(url);
        placeholder.style.display = 'none';
        urlBar.value = url;
      } else {
        // First time — show permission screen
        showPermissionScreen(url, siteInfo);
      }
    });
    return;
  }

  hidePermissionScreen();
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    currentUrl = url;
    switchToIframe(url);
    placeholder.style.display = 'none';
    urlBar.value = url;
  } else {
    currentUrl = '';
    switchToIframe(null);
    placeholder.style.display = 'flex';
    urlBar.value = '';
  }
}

// ---- Permission Screen Handlers ----
permAllow.addEventListener('click', () => {
  if (!pendingRestrictedUrl) return;
  const siteInfo = isRestricted(pendingRestrictedUrl);
  if (!siteInfo) return;

  // Show loading state
  permButtons.style.display = 'none';
  permLoading.classList.add('visible');

  // Ask background to open login tab
  chrome.runtime.sendMessage({
    action: 'openLoginTab',
    loginUrl: siteInfo.loginUrl,
    targetUrl: pendingRestrictedUrl
  });
});

permDeny.addEventListener('click', () => {
  hidePermissionScreen();
  loadUrl(''); // Go back to home
});

let currentWindowId = null;

function setSidePanelUrl(url) {
  if (currentWindowId) {
    chrome.storage.session.set({ [`sidePanelUrl_${currentWindowId}`]: url });
  } else {
    chrome.storage.session.set({ sidePanelUrl: url });
  }
}

// Check on initial load
chrome.windows.getCurrent({ populate: false }, (window) => {
  if (window) currentWindowId = window.id;
  const storageKey = currentWindowId ? `sidePanelUrl_${currentWindowId}` : 'sidePanelUrl';
  
  chrome.storage.session.get([storageKey, 'sidePanelUrl'], (result) => {
    loadUrl(result[storageKey] !== undefined ? result[storageKey] : result.sidePanelUrl);
  });
});

// Listen for updates from other pages (content scripts/background)
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'session') {
    const storageKey = currentWindowId ? `sidePanelUrl_${currentWindowId}` : 'sidePanelUrl';
    if (changes[storageKey]) {
      loadUrl(changes[storageKey].newValue);
    } else if (changes.sidePanelUrl && !currentWindowId) {
      loadUrl(changes.sidePanelUrl.newValue);
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'dragStart') {
    document.body.classList.add('is-dragging');
  } else if (message.action === 'dragEnd') {
    dragCounter = 0;
    document.body.classList.remove('is-dragging');
  } else if (message.action === 'loginComplete') {
    const urlToLoad = pendingRestrictedUrl || message.targetUrl;
    hidePermissionScreen();
    if (urlToLoad) {
      // Save authorization so we skip the permission screen next time
      const hostname = getHostname(urlToLoad);
      chrome.storage.local.get(['authorizedDomains'], (result) => {
        const authorized = result.authorizedDomains || [];
        if (!authorized.includes(hostname)) {
          authorized.push(hostname);
          chrome.storage.local.set({ authorizedDomains: authorized });
        }
      });

      currentUrl = urlToLoad;
      switchToIframe(urlToLoad);
      placeholder.style.display = 'none';
      urlBar.value = urlToLoad;
    }
  }
});

// Removed duplicate listener


const btnBack = document.getElementById('btn-back');
const btnForward = document.getElementById('btn-forward');

// Navigation buttons
btnBack.addEventListener('click', () => {
  window.history.back();
});

btnForward.addEventListener('click', () => {
  window.history.forward();
});

btnHome.addEventListener('click', () => {
  setSidePanelUrl('');
});

btnRefresh.addEventListener('click', () => {
  if (currentUrl && currentIframe) {
    currentIframe.src = currentUrl; // Reassigning src triggers a reload in cross-origin iframes
  }
});

// URL bar input
urlBar.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    let input = urlBar.value.trim();
    if (input) {
      let finalUrl = input;
      
      let isUrl = false;
      if (!input.includes(' ')) {
        try {
          new URL(input.startsWith('http') ? input : 'https://' + input);
          isUrl = input.includes('.') || input.startsWith('localhost');
        } catch (e) {
          isUrl = false;
        }
      }
      if (!isUrl) {
        // It's a search query
        finalUrl = 'https://www.google.com/search?q=' + encodeURIComponent(input);
      } else if (!input.startsWith('http://') && !input.startsWith('https://')) {
        // It's a domain without a protocol
        finalUrl = 'https://' + input;
      }
      
      setSidePanelUrl(finalUrl);
    }
  }
});

// --- Robust Drag and Drop with Overlay ---
let dragCounter = 0;

document.addEventListener('dragenter', (event) => {
  event.preventDefault();
  dragCounter++;
  document.body.classList.add('is-dragging');
});

document.addEventListener('dragleave', (event) => {
  event.preventDefault();
  dragCounter--;
  if (dragCounter === 0) {
    document.body.classList.remove('is-dragging');
  }
});

document.addEventListener('dragover', (event) => {
  event.preventDefault(); // Necessary to allow dropping
  event.dataTransfer.dropEffect = 'link';
});

document.addEventListener('drop', (event) => {
  event.preventDefault();
  dragCounter = 0;
  document.body.classList.remove('is-dragging');
  
  // Try to get URL from the dropped data
  let url = event.dataTransfer.getData('text/uri-list');
  if (!url) {
    url = event.dataTransfer.getData('text/plain');
  } else {
    // text/uri-list might contain multiple lines (comments starting with #), take the first valid URL
    const lines = url.split('\n');
    for (let line of lines) {
      line = line.trim();
      if (line && !line.startsWith('#')) {
        url = line;
        break;
      }
    }
  }
  
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    setSidePanelUrl(url);
  }
});
