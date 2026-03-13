# Family Tree App (Personal v1)

This repo is split into:
- `app/` React + Vite frontend
- `api/` Azure Functions backend (TypeScript)

## Local dev
1. `cd app`
2. `npm install`
3. `npm run dev`

In a separate terminal:
1. `cd api`
2. `npm install`
3. `npm run build`
4. Run Functions locally with Azure Functions Core Tools if desired (`func start`).

## Environment variables (api)
Set these in Azure Functions settings or `api/local.settings.json` for local use:
- `COSMOS_CONNECTION`
- `COSMOS_DB_NAME`
- `COSMOS_PEOPLE_CONTAINER`
- `COSMOS_RELATIONSHIPS_CONTAINER`
- `BLOB_CONNECTION`
- `BLOB_CONTAINER`
- `DEV_USER_ID` (optional for local development)
