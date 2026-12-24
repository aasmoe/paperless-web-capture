importScripts('settings.js');

const SERVER_TYPE_NGX = 'paperless-ngx';
const SERVER_TYPE_AI = 'paperless-ai';
const MIN_PAPERLESS_AI_MAJOR = 4;
const PAPERLESS_AI_KEY_NAME = 'Paperless Web Capture';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'capturePage') {
    capturePage(request.tabId)
      .then(result => sendResponse({ success: true, ...result }))
      .catch(error => sendResponse({ success: false, message: error.message }));
    return true;
  }
  
  if (request.action === 'testConnection') {
    const settings = request.serverUrl && request.apiToken 
      ? { serverUrl: request.serverUrl, apiToken: request.apiToken }
      : undefined;
    testConnection(settings)
      .then(serverType => sendResponse({ success: true, serverType }))
      .catch(error => sendResponse({ success: false, message: error.message }));
    return true;
  }

  if (request.action === 'login') {
    login(request)
      .then(result => sendResponse({ success: true, ...result }))
      .catch(error => sendResponse({ success: false, message: error.message }));
    return true;
  }
});

async function capturePage(tabId) {
  const settings = await loadSettings();
  
  if (!settings.serverUrl || !settings.apiToken) {
    throw new Error('Please configure Paperless server settings first');
  }
  
  const tab = await chrome.tabs.get(tabId);
  const pageTitle = tab.title || 'Untitled';
  
  const isPdf = await checkIfPdf(tabId);
  
  const pdfBytes = isPdf 
    ? await fetchPdfBytesFromTab(tabId, tab.url)
    : await printHtmlToPdf(tabId);
  
  // Installations from before Paperless-AI support have no stored type: they are Paperless-ngx
  if (settings.serverType === SERVER_TYPE_AI) {
    const { status } = await uploadToPaperlessAi(pdfBytes, pageTitle, settings);
    return { duplicate: status === 'duplicate' };
  }

  await uploadToPaperless(pdfBytes, pageTitle, settings);
  return { duplicate: false };
}

async function checkIfPdf(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => document.contentType === 'application/pdf'
    });
    return result?.result === true;
  } catch (e) {
    return false;
  }
}

async function printHtmlToPdf(tabId) {
  let attached = false;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    attached = true;
    
    const result = await chrome.debugger.sendCommand({ tabId }, 'Page.printToPDF', {
      landscape: false,
      displayHeaderFooter: false,
      printBackground: true,
      preferCSSPageSize: true,
      paperWidth: 8.27,
      paperHeight: 11.69,
      marginTop: 0.4,
      marginBottom: 0.4,
      marginLeft: 0.4,
      marginRight: 0.4
    });
    
    await chrome.debugger.detach({ tabId });
    attached = false;
    
    return Uint8Array.from(atob(result.data), c => c.charCodeAt(0));
    
  } catch (error) {
    if (attached) {
      try {
        await chrome.debugger.detach({ tabId });
      } catch (e) {}
    }
    throw error;
  }
}

async function fetchPdfBytesFromTab(tabId, tabUrl) {
  try {
    const resp = await fetch(tabUrl);
    if (!resp.ok) {
      throw new Error(`Failed to fetch PDF: ${resp.status}`);
    }
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  } catch (e) {
    throw new Error(`Could not fetch PDF: ${e.message}`);
  }
}

async function uploadToPaperless(pdfData, title, settings) {
  const formData = new FormData();

  const blob = new Blob([pdfData], { type: 'application/pdf' });
  const filename = sanitizeFilename(title) + '.pdf';
  formData.append('document', blob, filename);
  formData.append('title', title);

  const serverUrl = settings.serverUrl.replace(/\/$/, '');
  const uploadUrl = `${serverUrl}/api/documents/post_document/`;
  
  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Token ${settings.apiToken}`
    },
    body: formData
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Upload failed: ${response.status} - ${errorText}`);
  }
  
  return await response.json();
}

async function uploadToPaperlessAi(pdfData, title, settings) {
  const formData = new FormData();
  const blob = new Blob([pdfData], { type: 'application/pdf' });
  formData.append('title', title);
  formData.append('file', blob, sanitizeFilename(title) + '.pdf');

  const serverUrl = settings.serverUrl.replace(/\/$/, '');
  const response = await fetch(`${serverUrl}/api/documents/upload`, {
    method: 'POST',
    headers: {
      'Authorization': `Token ${settings.apiToken}`
    },
    credentials: 'omit',
    body: formData
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Upload failed: ${response.status} - ${body?.error || response.statusText}`);
  }

  // Refused files are also answered with HTTP 200, the outcome is in the status of the file
  const result = body?.results?.[0];
  if (result?.status !== 'stored' && result?.status !== 'duplicate') {
    throw new Error(`Upload failed: ${result?.reason || result?.status || 'unexpected server response'}`);
  }
  return result;
}

// Returns the detected server type, throws if the server cannot be used
async function testConnection(overrideSettings) {
  let settings = overrideSettings;
  if (!settings) {
    settings = await loadSettings();
  }
  
  if (!settings.serverUrl || !settings.apiToken) {
    throw new Error('Please configure server URL and API token');
  }
  
  const serverUrl = settings.serverUrl.replace(/\/$/, '');

  const session = await fetchPaperlessAiSession(serverUrl, settings.apiToken);
  if (session) {
    assertUsablePaperlessAi(session);
    if (!session.authenticated) {
      throw new Error('Invalid Paperless-AI API key');
    }
    return SERVER_TYPE_AI;
  }

  const testUrl = `${serverUrl}/api/`;
  
  const response = await fetch(testUrl, {
    method: 'GET',
    headers: {
      'Authorization': `Token ${settings.apiToken}`
    }
  });
  
  if (!response.ok) {
    throw new Error(`Connection failed: ${response.status}`);
  }
  
  return SERVER_TYPE_NGX;
}

// Exchanges username and password for a token. Returns { serverType, apiToken }, or
// { codeRequired: true } if the account needs a two-factor code.
async function login({ serverUrl, username, password, code }) {
  serverUrl = serverUrl.replace(/\/$/, '');
  const credentials = { username, password, ...(code ? { code } : {}) };

  const session = await fetchPaperlessAiSession(serverUrl);
  if (session) {
    assertUsablePaperlessAi(session);
    const { ok, status, body } = await postJson(`${serverUrl}/api/auth/token`, {
      ...credentials,
      deviceName: PAPERLESS_AI_KEY_NAME,
      scopes: ['upload']
    });
    if (ok && body?.twoFactor) return { codeRequired: true };
    if (!ok || !body?.token) throw loginError(status, body?.error);
    return { serverType: SERVER_TYPE_AI, apiToken: body.token };
  }

  const { ok, status, body } = await postJson(`${serverUrl}/api/token/`, credentials);
  const reason = body?.non_field_errors?.[0];
  if (!code && reason === 'MFA code is required') return { codeRequired: true };
  if (!ok || !body?.token) throw loginError(status, reason || body?.detail);
  return { serverType: SERVER_TYPE_NGX, apiToken: body.token };
}

function loginError(status, reason) {
  return new Error(`Login failed: ${reason || status}`);
}

async function postJson(url, data) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'omit',
    body: JSON.stringify(data)
  });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body };
}

// Session info of a Paperless-AI server, or null if the server is something else
async function fetchPaperlessAiSession(serverUrl, apiToken) {
  const response = await fetch(`${serverUrl}/api/session`, {
    headers: apiToken ? { 'Authorization': `Token ${apiToken}` } : {},
    // A browser login on the server must not hide an invalid API key
    credentials: 'omit'
  });
  const body = response.ok ? await response.json().catch(() => null) : null;
  return typeof body?.authenticated === 'boolean' ? body : null;
}

function assertUsablePaperlessAi(session) {
  if (!(parseInt(session.version, 10) >= MIN_PAPERLESS_AI_MAJOR)) {
    throw new Error(`Paperless-AI ${MIN_PAPERLESS_AI_MAJOR}.x or newer is required`);
  }
  if (!session.archive) {
    throw new Error('Paperless-AI is not set up yet');
  }
  if (session.archive.mode !== 'builtin') {
    throw new Error('This Paperless-AI uses Paperless-ngx as its archive. Please enter the URL and API token of your Paperless-ngx server instead.');
  }
}

function sanitizeFilename(filename) {
  return filename
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 100);
}
