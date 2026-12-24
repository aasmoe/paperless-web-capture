// Shared by the popup and the background worker.
//
// The connection (server URL, token, server type) stays on this device in storage.local. It is kept
// together so that a token is never sent to a server address synced from another browser.
// storage.sync only has the server URL, to prefill it in other browsers, and the instant mode.

async function loadSettings() {
  await moveConnectionToLocal();
  const { instantMode, serverUrl: syncedServerUrl } = await chrome.storage.sync.get(['instantMode', 'serverUrl']);
  const connection = await chrome.storage.local.get(['serverUrl', 'apiToken', 'serverType']);
  return { serverUrl: syncedServerUrl, ...connection, instantMode };
}

async function saveConnection({ serverUrl, apiToken, serverType }) {
  await chrome.storage.local.set({ serverUrl, apiToken, serverType });
  await chrome.storage.sync.set({ serverUrl });
}

// Up to version 1.2.0 the token was in storage.sync
async function moveConnectionToLocal() {
  const synced = await chrome.storage.sync.get(['serverUrl', 'apiToken', 'serverType']);
  if (synced.apiToken === undefined) return;

  const local = await chrome.storage.local.get('apiToken');
  if (!local.apiToken) {
    await chrome.storage.local.set(synced);
  }
  await chrome.storage.sync.remove(['apiToken', 'serverType']);
}
