# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:


## React Compiler

# LinkFlow AI

LinkFlow AI is a React dashboard for generating LinkedIn drafts through n8n, reviewing and editing them, and requesting confirmed publish or schedule actions. Posts and webhook settings are stored in this browser's local storage; use a backend data store for multi-user or durable history.

## Run locally

```sh
npm install
npm run dev
```

Open Settings in the app and add the active n8n webhook URLs. The UI reports a connection as active only after an optional health-check webhook responds.

## n8n integration

See [N8N_SETUP.md](N8N_SETUP.md) for request and response contracts, CORS notes, and the required approval gate. The generator returns a draft and must not publish. Publishing and scheduling require separate backend validation and an explicit approval record.
