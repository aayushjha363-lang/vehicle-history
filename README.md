# Vehicle History Blockchain — Complete Setup Guide

## Folder structure
```
vehicle-history-blockchain/
├── contracts/VehicleHistory.sol      # Smart contract (all roles, checks, modules)
├── scripts/deploy.js                  # Deploys contract to Ganache
├── database/schema.sql                # MySQL tables (optional feature)
├── hardhat.config.js
├── package.json
├── backend/
│   ├── server.js
│   ├── blockchain.js
│   ├── contractABI.json
│   ├── db.js
│   ├── routes/vehicleRoutes.js
│   ├── package.json
│   └── .env.example
└── frontend/
    ├── index.html
    ├── style.css
    └── script.js
```

## 1. Prerequisites
- Node.js (v18+)
- Ganache (desktop app) — use a **saved Workspace**, not Quickstart, so your data
  survives closing/reopening Ganache.
- MySQL + MySQL Workbench (optional — only needed for the Database module features:
  color/photo/notes, dealer/mechanic contacts, dashboard stats)

## 2. Start Ganache
Open Ganache → "NEW WORKSPACE" (not Quickstart) → give it a name → SAVE.
Note the RPC Server URL shown (usually `http://127.0.0.1:7545`).

**Important:** every time you reopen Ganache, open this SAME saved workspace —
never click Quickstart again, or you'll get a brand-new empty chain and lose
everything you registered.

## 3. Compile & deploy the smart contract
In the project root:
```bash
npm install
npx hardhat compile
npx hardhat run scripts/deploy.js --network ganache
```
Copy the printed contract address — you'll need it in step 4.

## 4. Set up the backend
```bash
cd backend
npm install
cp .env.example .env
```
Edit `.env`:
- `CONTRACT_ADDRESS` → the address from step 3
- `PRIVATE_KEY` → in Ganache, click the key icon next to the FIRST account and
  copy its private key (this account becomes the Admin)
- `RPC_URL` → the RPC Server URL from Ganache
- `DB_*` → only needed if you're using MySQL (see step 6)

Start the server:
```bash
npm start
```
You should see `Server running on http://localhost:5000`.

## 5. Run the frontend
Any static file server works. Simplest option if VS Code's Live Server extension
misbehaves on your machine:
```bash
npx http-server frontend -p 8000
```
Then open `http://127.0.0.1:8000` in your browser.

(Live Server extension also works fine on most machines — right-click
`frontend/index.html` → "Open with Live Server".)

## 6. MySQL setup (optional but recommended)
1. Install MySQL + MySQL Workbench.
2. Open `database/schema.sql` in Workbench (File → Open SQL Script).
3. Select all (Ctrl+A) and Execute (Ctrl+Shift+Enter) — this runs the whole
   script at once and creates all 5 tables.
4. Fill in `DB_PASSWORD` etc. in `backend/.env`, restart the backend.

Without MySQL, everything still works — you just won't see the color/photo/
notes fields, dealer/mechanic contact info, or the Dashboard's numbers.

## Roles (Admin / Dealer / Mechanic / Buyer)
- **Admin** — the wallet that deployed the contract. Can authorize/revoke
  dealers and mechanics, and can also register vehicles / add records itself.
- **Dealer** — can register vehicles. Cannot also be a mechanic (one role per
  address) and cannot be added twice.
- **Mechanic** — can add service & accident records. Same one-role-per-address
  rule applies.
- **Buyer/Customer** — anyone. Reading history is open to everyone.

Checking Admin's own address under "Check a wallet's role" shows only "Admin" —
it does not automatically show Dealer/Mechanic too, even though Admin can still
perform those actions (the permission check and the display are separate).

## Key contract rules
- A vehicle ID can only be registered once.
- A dealer/mechanic address can't be added twice, and can't hold both roles.
- A wallet can only own ONE vehicle at a time — transferring a second vehicle
  to an address that already owns one will fail until they transfer their
  current one away first.
- You can't "transfer" a vehicle to its current owner (no-op transfers blocked).

## Frontend features
- **Admin** — add/remove dealers & mechanics (with name/contact, 10-digit phone
  or email validation, duplicate-contact check), check any wallet's role, view
  registered users list.
- **Dashboard** — live counts of vehicles, dealers, mechanics, service records,
  accidents, and transfers (needs MySQL).
- **Registration** — register a vehicle + optional color/photo/notes.
- **Service & Repair / Accident History** — mechanic-only record logging.
- **Ownership Transfer** — with a confirmation prompt before submitting.
- **Buyer Look-Up** — search a vehicle, see a combined chronological timeline
  of service/accident/transfer events, plus "Recently Viewed" quick-access
  chips and address autocomplete from your search history.

## Notes
- Every write to the blockchain also best-effort mirrors into MySQL (if it's
  set up) so you can browse the same data in MySQL Workbench. If MySQL isn't
  configured, the blockchain-only functionality still works fine — those
  writes just silently skip.
- All transactions are currently signed by one backend wallet (whichever
  role is calling). A production version would have each user connect their
  own wallet (e.g. MetaMask) and sign their own transactions — this was kept
  out of scope here to keep setup manageable for a college project.
