# Stellar Transport Website

[Live website](https://stellartrans.co.za/) · [Development history](CHANGELOG.md)

A corporate website and quotation workflow for a Southern African specialist in dangerous goods and bulk transport. The project brings services, safety standards, fleet photographs, depot locations and recruitment information together in a responsive React site.

## Project highlights

- React and Vite front end with a filterable fleet gallery and enlarged image views.
- Quotation workflow with server-side validation, reference numbers and generated PDF enquiries.
- Express development server and a PHP quotation endpoint for the shared-hosting deployment.
- Configurable mail delivery and Cloudflare Turnstile integration on the PHP deployment.

## Run locally

With Node.js 24 LTS, run from the repository root:

~~~sh
npm ci
npm ci --prefix client
npm ci --prefix server
npm run check
npm run dev
~~~

Open [localhost:5173](http://localhost:5173). The Vite client proxies local API requests to Express. The [React entry point](client/src/App.jsx) and [Express API](server/index.js) show the main application paths.

The portfolio source includes the recovered final production, hero and Turnstile updates. Express syntax checks and the Vite production build passed. The live fleet hero is included as a web-optimised JPEG. For PHP hosting, supply your own configuration using the [Turnstile template](client/public/api/turnstile-secrets.php.example).

[Earlier GitHub copy](https://github.com/ST10434057/Stellar_Transport_Website_Main)
