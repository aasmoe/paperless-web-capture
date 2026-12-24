
let statusTimeout;

document.addEventListener('DOMContentLoaded', async () => {
  const captureBtn = document.getElementById('captureBtn');
  const captureSection = document.getElementById('captureSection');
  const settingsPanel = document.getElementById('settingsPanel');
  const serverUrlInput = document.getElementById('serverUrl');
  const apiTokenInput = document.getElementById('apiToken');
  const authMethodInputs = document.querySelectorAll('input[name="authMethod"]');
  const tokenFields = document.getElementById('tokenFields');
  const passwordFields = document.getElementById('passwordFields');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const codeField = document.getElementById('codeField');
  const codeInput = document.getElementById('code');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const toggleSettingsLink = document.getElementById('toggleSettingsLink');
  const gearIcon = document.getElementById('gearIcon');
  const backIcon = document.getElementById('backIcon');
  const serverUrlDisplay = document.getElementById('serverUrlDisplay');
  const instantModeCheckbox = document.getElementById('instantModeCheckbox');
  const captureBtnText = document.getElementById('captureBtnText');
  let captureBtnResetTimeout;

  const handleEnterToSave = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveSettingsBtn.click();
    }
  };

  [serverUrlInput, apiTokenInput, usernameInput, passwordInput, codeInput].forEach((input) => {
    input.addEventListener('keydown', handleEnterToSave);
    input.addEventListener('input', () => updateConnectBtnState());
  });

  // The code belongs to one account: ask again when the server or the credentials change
  [serverUrlInput, usernameInput, passwordInput].forEach((input) => {
    input.addEventListener('input', () => {
      showCodeField(false);
      updateConnectBtnState();
    });
  });

  authMethodInputs.forEach((input) => {
    input.addEventListener('change', () => setAuthMethod(input.value));
  });

  let currentSettings = await loadSettings();

  const hasSettings = () => Boolean(currentSettings.serverUrl && currentSettings.apiToken);

  const usesPassword = () => document.querySelector('input[name="authMethod"]:checked').value === 'password';

  const showCodeField = (visible) => {
    codeField.classList.toggle('hidden', !visible);
    codeInput.value = '';
  };

  const setAuthMethod = (method) => {
    authMethodInputs.forEach((input) => { input.checked = input.value === method; });
    tokenFields.classList.toggle('hidden', method !== 'token');
    passwordFields.classList.toggle('hidden', method !== 'password');
    updateConnectBtnState();
  };

  // Connections from before Paperless-AI support have no stored type: they are Paperless-ngx
  const captureText = () =>
    `Send Page to ${currentSettings.serverType === 'paperless-ai' ? 'Paperless-AI' : 'Paperless-ngx'}`;

  const updateConnectBtnState = () => {
    const serverUrl = serverUrlInput.value.trim();
    if (usesPassword()) {
      const codeMissing = !codeField.classList.contains('hidden') && !codeInput.value.trim();
      saveSettingsBtn.disabled = !serverUrl || !usernameInput.value.trim() || !passwordInput.value || codeMissing;
      return;
    }
    const apiToken = apiTokenInput.value.trim();
    const unchanged = serverUrl === (currentSettings.serverUrl || '') && apiToken === (currentSettings.apiToken || '');
    saveSettingsBtn.disabled = !serverUrl || !apiToken || unchanged;
  };

  const setMode = (mode) => {
    if (mode === 'settings') {
      settingsPanel.classList.remove('hidden');
      captureSection.classList.add('hidden');
      gearIcon.classList.add('hidden');
      backIcon.classList.remove('hidden');
      serverUrlInput.value = currentSettings.serverUrl || '';
      apiTokenInput.value = currentSettings.apiToken || '';
      instantModeCheckbox.checked = Boolean(currentSettings.instantMode);
      passwordInput.value = '';
      showCodeField(false);
      setAuthMethod('token');
      captureBtn.disabled = true;
    } else {
      settingsPanel.classList.add('hidden');
      if (hasSettings()) {
        captureSection.classList.remove('hidden');
        captureBtn.disabled = false;
        captureBtnText.textContent = captureText();
        serverUrlDisplay.textContent = currentSettings.serverUrl;
      } else {
        captureSection.classList.add('hidden');
        captureBtn.disabled = true;
      }
      gearIcon.classList.remove('hidden');
      backIcon.classList.add('hidden');
    }
  };

  const updateUI = () => {
    if (hasSettings()) {
      setMode('capture');
    } else {
      setMode('settings');
    }
  };

  const resetCaptureBtn = () => {
    captureBtnText.textContent = captureText();
    captureBtn.disabled = false;
  };

  const sendPage = async () => {
    clearTimeout(captureBtnResetTimeout);
    captureBtn.disabled = true;
    captureBtnText.textContent = 'Sending...';

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      chrome.runtime.sendMessage(
        { action: 'capturePage', tabId: tab.id },
        (response) => {
          if (response && response.success) {
            captureBtnText.textContent = response.duplicate ? 'Already in archive' : 'Successfully sent!';
            captureBtnResetTimeout = setTimeout(resetCaptureBtn, 2000);
          } else {
            const message = response?.message || 'Unknown error';
            showStatus(`Error: ${message}`, 'error');
            resetCaptureBtn();
          }
        }
      );
    } catch (error) {
      showStatus(`Error: ${error.message}`, 'error');
      resetCaptureBtn();
    }
  };

  updateUI();

  if (hasSettings() && currentSettings.instantMode) {
    sendPage();
  }

  captureBtn.addEventListener('click', sendPage);

  instantModeCheckbox.addEventListener('change', () => {
    currentSettings.instantMode = instantModeCheckbox.checked;
    chrome.storage.sync.set({ instantMode: instantModeCheckbox.checked });
  });

  toggleSettingsLink.addEventListener('click', (e) => {
    e.preventDefault();
    if (settingsPanel.classList.contains('hidden')) {
      setMode('settings');
    } else if (hasSettings()) {
      setMode('capture');
    }
  });

  saveSettingsBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    const serverUrl = serverUrlInput.value.trim();
    const request = usesPassword()
      ? {
          action: 'login',
          serverUrl,
          username: usernameInput.value.trim(),
          password: passwordInput.value,
          code: codeInput.value.trim()
        }
      : { action: 'testConnection', serverUrl, apiToken: apiTokenInput.value.trim() };

    try {
      new URL(serverUrl);
    } catch (_) {
      showStatus('Invalid server URL format', 'error');
      return;
    }

    saveSettingsBtn.disabled = true;
    showStatus(usesPassword() ? 'Signing in...' : 'Testing connection...', 'info');

    chrome.runtime.sendMessage(request, async (response) => {
      updateConnectBtnState();

      if (chrome.runtime.lastError) {
        showStatus('Connection failed', 'error');
        return;
      }

      if (response && response.codeRequired) {
        showCodeField(true);
        updateConnectBtnState();
        codeInput.focus();
        showStatus('Enter the code of your authenticator app', 'info');
        return;
      }

      if (response && response.success) {
        const { serverType } = response;
        const apiToken = response.apiToken || request.apiToken;
        await saveConnection({ serverUrl, apiToken, serverType });
        currentSettings = { ...currentSettings, serverUrl, apiToken, serverType };
        passwordInput.value = '';
        setMode('capture');
        showStatus('Succesfully connected', 'success');
      } else {
        showStatus(response?.message || 'Connection failed', 'error');
      }
    });
  });
});

function showStatus(message, type) {
  const statusDiv = document.getElementById('status');
  statusDiv.textContent = message;
  statusDiv.className = `status ${type}`;
  statusDiv.style.display = 'block';
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => {
    statusDiv.style.display = 'none';
    statusDiv.textContent = '';
    statusDiv.className = 'status';
  }, 8000);
}
