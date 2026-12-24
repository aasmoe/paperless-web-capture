# Paperless Web Capture
[Install from Chrome Web Store](https://chromewebstore.google.com/detail/dkaokmnnioohgamnfjdkhhkhddielkbl?utm_source=item-share-cb).

A Chrome extension that captures web pages and PDFs directly to your [Paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) or [Paperless-AI](https://github.com/clusterzx/paperless-ai) server.

## Connecting

Enter the server URL in the settings and sign in with an API token or with your username and password. The type of server is detected when you connect.

- **Paperless-ngx:** the API token is in "My Profile".
- **Paperless-AI** (4.x with the built-in archive): create a key in "Settings → API keys" with the permission "Upload documents". Documents go to the default library of the key. If your Paperless-AI uses Paperless-ngx as its archive, connect to Paperless-ngx instead.

With username and password the extension requests a token from the server and stores only that token, never the password. Two-factor codes are supported. Paperless-AI creates a separate API key for this, which can only upload documents and can be revoked in "Settings → API keys". Accounts that only use single sign-on need an API token.

The API token is stored only in the browser where you connect and is not synced to your other browsers.

## How it works

Uses Chrome DevTools Protocol's `Page.printToPDF` to render pages as PDFs

Detects when you're viewing a PDF (via `document.contentType`) and fetches the original file bytes directly.

## Translations

The extension uses the language of the browser. English and German are included. To add a language, copy `_locales/en/messages.json` to `_locales/<language>/messages.json` and translate the `message` values. `languageCode` is the code of the language, and `$1` stands for a value that is filled in.
