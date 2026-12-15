# Smart Queue & Token Management System (SQTMS)

Final-year Capstone project, International Open University (IOU).

SQTMS replaces paper tickets and crowded waiting areas at a service branch
(e.g. a bank or credit union). Customers take a printed token at a kiosk or join
from their phone by scanning a QR code; staff call, skip, recall and complete
tokens from an operator console; a display screen announces who is being
served; and an admin dashboard shows the branch's numbers.

| Page | Address | Who uses it |
|---|---|---|
| Operator console (login) | `/` | Counter staff |
| Admin dashboard | `/dashboard` | Admin |
| Waiting-area display | `/display` | TV screen in the hall |
| Ticket kiosk | `/kiosk` | Ticket dispenser at the door |
| Join by QR | `/qr` and `/join` | Customers' phones (branch Wi-Fi) |

**Tech stack:** React 19 (frontend) · Node.js + Express 5 (API) · MySQL 8 (database)

## Project structure

```
smart-queue-system/
├── backend/            Express API server
│   ├── server.js
│   ├── scripts/create-admin.js
│   ├── tests/api.test.js    26 automated API tests
│   └── .env.example         copy to .env
├── frontend/           React app (operator, display, kiosk, phone, dashboard)
│   └── src/
├── database/
│   └── schema.sql      tables + list of services (no real data)
└── package.json        shortcut scripts
```

## Setup (first time)

You need **Node.js 18+** and **MySQL 8**.

1. **Install the packages**
   ```bash
   npm run install:all
   ```
2. **Create the database** (asks for your MySQL password)
   ```bash
   mysql -u root -p < database/schema.sql
   ```
3. **Add your settings** – copy `backend/.env.example` to `backend/.env` and
   put your own MySQL password in `DB_PASSWORD`.
4. **Create the first admin account**
   ```bash
   cd backend
   npm run create-admin -- admin YourStrongPassword
   cd ..
   ```

## Running

Open two terminals:

```bash
npm run backend     # API on http://localhost:5000
npm run frontend    # app on http://localhost:3000
```

Log in at http://localhost:3000 with the admin account, then add operator
accounts from the dashboard.

**Phones on the branch Wi-Fi:** open the display or `/qr` page from the
server computer; the QR code points phones to the computer's Wi-Fi address, so
no internet connection is needed.

**Ticket kiosk:** on the dispenser, start Chrome with
`chrome --kiosk --kiosk-printing http://<server-ip>:3000/kiosk` to print tickets
straight to the receipt printer. Add `?print=off` to test without a printer.

## Tests

With the backend running, against a **test copy** of the database:

```bash
npm test
```

## Versions

- **Capstone 2** (this version, branch `main`): self-service ticket kiosk with
  printed QR tickets, QR join on branch Wi-Fi, operator console with counters,
  live display, admin dashboard, automated tests.
- **Capstone 1**: earlier prototype, kept in git under the tag `capstone-1`.
