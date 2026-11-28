# Coding Instructor AI

## Run locally

1. Use Node.js 20.12 or newer.
2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` in `.env`.
3. Run `npm install`, then `npm start`.
4. Open <http://localhost:3000>.

The Gemini key is read only by the Node server. Do not put it in `Project/index.html`, commit `.env`, or expose it in client-side code.
To run the separate command-line example in `DSA.js`, use `npm run dsa`.

## Deploy

Deploy this project as a Node.js service that runs `npm start`, and configure `GEMINI_API_KEY` in the hosting provider's environment-variable settings. GitHub Pages serves static files only and cannot run the server-side API proxy; use a Node-capable host for the full app. Set API quotas and billing limits in Google AI Studio or Google Cloud as an additional safeguard.
