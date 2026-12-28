# Business-Logic-Security-Labs
**Intentionally vulnerable.** Local use only; never expose it to a network. All data is synthetic and payments are simulated.

## Run
Node 22.13+: `npm ci && npm start`, then open http://localhost:3000
Docker: `docker compose up --build` (clean up: `docker compose down --rmi local`)
Tests: `npm test`

## Challenges (v1.0)
| ID | Application | Category | Difficulty |
|---|---|---|---|
| BL-ECOM-001 | E-commerce | Price and Transaction Logic | Easy |
| BL-ECOM-002 | E-commerce | Coupon and Discount Logic | Medium |
| BL-ECOM-003 | E-commerce | Workflow and State Machine | Hard |
| BL-ECOM-004 | E-commerce | Race Conditions | Expert |
| BL-BANK-001 | Banking | Price and Transaction Logic | Easy |
| BL-BANK-002 | Banking | Approval and Authorization Workflows | Medium |
| BL-BANK-003 | Banking | Race Conditions | Hard |
| BL-WAL-001 | Digital wallet | Multi-Feature Logic Chains | Expert |
| BL-SUB-001 | Subscription SaaS | Account and Subscription Logic | Medium |
| BL-BOOK-001 | Ticket booking | Inventory and Reservation Logic | Medium |
| BL-REF-001 | Referral rewards | Referral and Reward Systems | Medium |
| BL-EXP-001 | Expense portal | Approval and Authorization Workflows | Hard |
| BL-INV-001 | Inventory | Inventory and Reservation Logic | Easy |
| BL-MKT-001 | Marketplace | Business Logic Information Exposure | Easy |
| BL-APR-001 | Enterprise approvals | Approval and Authorization Workflows | Hard |
| BL-PAY-001 | Payments | Payment Workflow Logic | Medium |
| BL-PAY-002 | Payments | Payment Workflow Logic | Hard |
| BL-BOOK-002 | Ticket booking | Multi-Feature Logic Chains | Expert |
| BL-FUL-001 | Order fulfilment | Multi-service chain | Expert |
| BL-HOTEL-001 | Hotel booking | Workflow and State Machine | Hard |
| BL-STORE-101 | E-commerce | Price and Transaction Logic | Easy |
| BL-STORE-102 | E-commerce | Price and Transaction Logic | Medium |
| BL-STORE-103 | E-commerce | Coupon and Discount Logic | Medium |
| BL-STORE-104 | E-commerce | Coupon and Discount Logic | Medium |
| BL-BANK-105 | Banking | Price and Transaction Logic | Medium |
| BL-STORE-106 | E-commerce | Payment Workflow Logic | Easy |
| BL-STORE-107 | E-commerce | Payment Workflow Logic | Easy |
| BL-STORE-108 | E-commerce | Payment Workflow Logic | Medium |
| BL-BANK-109 | Banking | Payment Workflow Logic | Medium |
| BL-STORE-110 | E-commerce | Workflow and State Machine | Easy |
| BL-STORE-111 | E-commerce | Workflow and State Machine | Medium |
| BL-MARKET-112 | Marketplace | Workflow and State Machine | Hard |
| BL-WALLET-113 | Digital wallet | Race Conditions | Hard |
| BL-BANK-114 | Banking | Race Conditions | Hard |
| BL-INVENTORY-115 | Inventory | Race Conditions | Hard |
| BL-REWARDS-116 | Referral rewards | Race Conditions | Hard |
| BL-SAAS-117 | Subscription SaaS | Account and Subscription Logic | Medium |
| BL-SAAS-118 | Subscription SaaS | Account and Subscription Logic | Hard |
| BL-SAAS-119 | Subscription SaaS | Account and Subscription Logic | Medium |
| BL-SAAS-120 | Subscription SaaS | Account and Subscription Logic | Hard |
| BL-SAAS-121 | Subscription SaaS | Account and Subscription Logic | Hard |
| BL-STORE-122 | E-commerce | Account and Subscription Logic | Hard |
| BL-INVENTORY-123 | Inventory | Inventory and Reservation Logic | Easy |
| BL-STORE-124 | E-commerce | Price and Transaction Logic | Medium |
| BL-REWARDS-125 | Referral rewards | Referral and Reward Systems | Medium |
| BL-REWARDS-126 | Referral rewards | Referral and Reward Systems | Medium |
| BL-APPROVALS-127 | Enterprise approvals | Approval and Authorization Workflows | Medium |
| BL-APPROVALS-128 | Enterprise approvals | Approval and Authorization Workflows | Medium |
| BL-EXPENSE-129 | Expense portal | Approval and Authorization Workflows | Easy |
| BL-MARKET-130 | Marketplace | Business Logic Information Exposure | Medium |
| BL-SAAS-131 | Subscription SaaS | Multi-Feature Logic Chains | Expert |
| BL-REWARDS-132 | Referral rewards | Multi-Feature Logic Chains | Expert |

Launch from the dashboard. Reset with the dashboard button or `POST /api/challenges/<ID>/reset`; restarting resets all.

## Screenshots
![Dashboard](docs/dashboard.png)
![Store](docs/store.png)
![Mobile, dark](docs/mobile-dark.png)

Race challenges need concurrent requests: use a Burp Repeater group or parallel curl.

## Architecture
Express serves a static dashboard and storefront. `src/shop.js` creates one isolated in-memory SQLite database per challenge, with only that challenge's flaw enabled. `src/challenges.js` holds the inventory.

## Scope
Full application screens: Voltkart (`shop.js`, `store.js`), Harbor Bank, Pocket wallet, CloudDesk, PerkClub and order fulfilment. The other challenges share one generic screen (`apps.js`, `packs.js`). React/TypeScript is not used. The Docker image has not been built or tested yet.

## Maintainers
Reference solutions are in `test/challenges.test.js` (spoilers).

## Troubleshooting
`node:sqlite` errors: upgrade Node. Port busy: `PORT=3001 npm start`. HTTP 429: wait 10 seconds.

## Contributing
Each new challenge needs one isolated flaw, reset, a state-based success check and an exploit test with negative controls.

## License
MIT
