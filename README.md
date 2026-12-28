# Business-Logic-Security-Labs

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://www.buymeacoffee.com/bhaktabsharma)
[![GitHub Sponsors](https://img.shields.io/badge/GitHub_Sponsors-EA4AAA?style=for-the-badge&logo=github)](https://github.com/sponsors/bhaktabsharma)

**Intentionally vulnerable.** Local use only; never expose it to a network. All data is synthetic and payments are simulated.

## Run
- Node 22.13+: `npm ci && npm start`, then open http://localhost:3000
- Docker: `docker compose up --build` (clean up: `docker compose down --rmi local`)
- Tests: `npm test`

## Challenges
Launch from the dashboard. Challenges cover E-commerce, Banking, Digital wallet, Subscription SaaS, Ticket booking, Referral rewards, Expense portal, Inventory, Marketplace, Enterprise approvals and Payments (plus order fulfilment). Reset with the dashboard button or `POST /api/challenges/<ID>/reset`; restarting resets all. Race challenges need concurrent requests: use a Burp Repeater group or parallel curl.

## Screenshots
![Dashboard](docs/dashboard.png)
![Store](docs/store.png)
![Mobile, dark](docs/mobile-dark.png)

## Architecture
Express serves a static dashboard and storefront. `src/shop.js` creates one isolated in-memory SQLite database per challenge, with only that challenge's flaw enabled.

## Scope
Full application screens: Voltkart (`shop.js`, `store.js`), Harbor Bank, Pocket wallet, CloudDesk, PerkClub and order fulfilment. The other challenges share one generic screen (`apps.js`, `packs.js`). React/TypeScript is not used. The Docker image has not been built or tested.

## Maintainers
Reference solutions are in `test/challenges.test.js` (spoilers).

## Troubleshooting
- `node:sqlite` errors: upgrade Node
- Port busy: `PORT=3001 npm start`
- HTTP 429: wait 10 seconds

## Contributing
Each new challenge needs one isolated flaw, reset, a state-based success check and an exploit test with negative controls.

## License
MIT
