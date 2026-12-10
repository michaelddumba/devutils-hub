function enableSidePanelDefault() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
      // Fallback gracefully on browsers without setPanelBehavior support
    });
  }
}

// Ensure side panel is the default click behavior on install and browser startup
enableSidePanelDefault();

chrome.runtime.onInstalled.addListener(() => {
  enableSidePanelDefault();

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'airsync-qr-selection',
      title: 'AirSync: QR Code for Selection / Link',
      contexts: ['selection', 'link']
    });

    chrome.contextMenus.create({
      id: 'airsync-qr-page',
      title: 'AirSync: QR Code for This Page',
      contexts: ['page']
    });

    chrome.contextMenus.create({
      id: 'airsync-open-popup',
      title: 'AirSync: Open as Floating Popup',
      contexts: ['action']
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'airsync-open-popup') {
    chrome.windows.create({
      url: chrome.runtime.getURL('popup.html?view=popup'),
      type: 'popup',
      width: 400,
      height: 620
    });
    return;
  }

  let payload = '';
  if (info.menuItemId === 'airsync-qr-selection') {
    payload = info.linkUrl || info.selectionText || '';
  } else if (info.menuItemId === 'airsync-qr-page') {
    payload = info.pageUrl || tab?.url || '';
  }

  if (!payload) return;

  const targetUrl = chrome.runtime.getURL(
    `popup.html?mode=tab-qr&payload=${encodeURIComponent(payload)}`
  );

  chrome.tabs.create({ url: targetUrl });
});


// chrome.runtime.onInstalled.addListener(() => {
//   chrome.contextMenus.create({
//     id: 'airsync-qr-selection',
//     title: 'AirSync: QR Code for Selection / Link',
//     contexts: ['selection', 'link']
//   });

//   chrome.contextMenus.create({
//     id: 'airsync-qr-page',
//     title: 'AirSync: QR Code for This Page',
//     contexts: ['page']
//   });
// });

// chrome.contextMenus.onClicked.addListener((info, tab) => {
//   let payload = '';

//   if (info.menuItemId === 'airsync-qr-selection') {
//     payload = info.linkUrl || info.selectionText || '';
//   } else if (info.menuItemId === 'airsync-qr-page') {
//     payload = info.pageUrl || tab?.url || '';
//   }

//   if (!payload) return;

//   const targetUrl = chrome.runtime.getURL(
//     `popup.html?mode=tab-qr&payload=${encodeURIComponent(payload)}`
//   );

//   chrome.tabs.create({ url: targetUrl });
// });