# Alam Garments

Alam Garments is a shop ledger for tracking what customers owe, what the shop owes suppliers, and how purchases and returns affect stock. The owner can review balances on the dashboard, open a party's transaction history, and export statements for a selected date range.

- Record **Gave** and **Got** entries, opening balances, payments, and settlements.
- Attach bill images, correct transactions, and restore deleted entries.
- Manage supplier purchases, returns, and inventory.
- Export PDF and Excel reports and optionally send transaction notifications by email or SMS.

The [frontend](Frontend) uses React and Vite. The [backend](Backend) runs an Express API with MongoDB, Mongoose, JWT authentication, and bcrypt PIN hashing.

## Run locally

Use Node.js 22.13 or later in the 22.x series, npm, and either a local MongoDB server or a MongoDB Atlas database. The following commands use PowerShell.

### 1. Clone and install

```powershell
git clone https://github.com/Iqra-skytheme/Alam_Garments1.git
Set-Location Alam_Garments1
npm ci --prefix Backend
npm ci --prefix Frontend
if (-not (Test-Path Backend/.env)) { Copy-Item Backend/.env.example Backend/.env }
if (-not (Test-Path Frontend/.env)) { Copy-Item Frontend/.env.example Frontend/.env }
```

### 2. Configure the owner and database

Edit `Backend/.env` before starting the API. Generate a random value for `JWT_SECRET` with this command and paste the output into the file.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

| Backend setting | What to enter |
| --- | --- |
| `MONGODB_URI` | Leave the local URL if MongoDB is running on port 27017, or supply your Atlas URI with a database name. |
| `MONGODB_DIRECT_URI` | Leave blank unless you need to override `MONGODB_URI`. |
| `DEFAULT_OWNER_PHONE` | Your phone number including the country code. Use the same digits and punctuation at login. |
| `DEFAULT_OWNER_PIN` | A private four-digit PIN. Leaving it blank activates the built-in demo PIN. |
| `DEFAULT_OWNER_NAME`, `DEFAULT_SHOP_NAME`, `DEFAULT_OWNER_EMAIL` | Your shop profile. Email is optional. |
| `CLIENT_ORIGIN` | The frontend origin, normally `http://localhost:5173`. |

Keep secrets in the backend. Values prefixed with `VITE_` are visible in the browser. The [frontend example](Frontend/.env.example) already points to `http://localhost:5000/api`.

### 3. Start both services

Run each command in a separate terminal from the repository root.

```powershell
npm run dev --prefix Backend
```

```powershell
npm run dev --prefix Frontend
```

Check [API health](http://localhost:5000/api/health), then open [Alam Garments](http://localhost:5173). If Vite chooses another port, update `CLIENT_ORIGIN` and restart the backend.

Select the country code and enter the remaining phone number and PIN you configured. The backend creates the owner only when no owner exists. Changing the environment variables later will not reset the account. Use **Settings** to change the PIN.

## Checks

Run these commands from the repository root with MongoDB listening on `127.0.0.1:27017`.

```powershell
npm run lint --prefix Frontend
npm run build --prefix Frontend
node Backend/test/ledger.mjs
```

The ledger suite creates a temporary local database, checks customer and supplier records, balances, stock, and SMS handling, then removes the database. It simulates SMS requests without sending messages. To include browser and export checks, install Google Chrome, build the frontend, and run `node Backend/test/ledger.mjs --browser`.

## Optional notifications

### Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM` in the backend. Use a verified sender and set `MAIL_REPLY_TO` if replies should go to a different address. See the [deployment checklist](DEPLOYMENT_CHECKLIST.md) for sender authentication and the [EmailJS template](Frontend/EMAILJS_TEMPLATE.txt) for the optional frontend fallback.

### TextBee SMS


1. Follow the [TextBee setup guide](https://textbee.dev/docs/getting-started/setting-up-textbee). Verify the account, install the Android app on the owner's phone, connect it and grant permission to send SMS. Leave it online with an active SIM. For a dual-SIM phone, set the desired default SMS SIM in Android.
2. Open the [TextBee dashboard](https://app.textbee.dev/). Generate a key under API Keys and copy the linked phone's ID under Devices. This installation uses one sending account and phone.
3. Fill in the existing lines in `Backend/.env` or set the corresponding secrets in your backend hosting environment. Keep these values out of the frontend, version control, screenshots and chat. Preserve your database and login settings.

```dotenv
TEXTBEE_API_KEY=
TEXTBEE_DEVICE_ID=
```

4. Restart the backend after changing environment variables. On this Windows setup, `node --watch-path=.env src/server.js` from Backend reloads the file automatically. Start only one backend process on port 5000.
5. The next new Gave or Got entry with **Send SMS Notification** checked will request one SMS using the registered Pakistani mobile. Uncheck it for entries you do not want to share. Use a consenting recipient and a legitimate entry for live verification. Check Messaging → History in TextBee and the receiving handset. The SIM's SMS rates and TextBee account limits apply.

#### How to interpret the notification

The app saves the ledger before contacting TextBee. New Gave and Got entries, including settlements, can send SMS. Editing, deleting, restoring, changing opening balances, purchases and purchase returns do not send another SMS. Past entries are never sent automatically. The overdue reminder preference is separate.

The backend sends the recipient's number and the message with their name, amount, date and resulting balance to TextBee. A [queued message](https://textbee.dev/docs/sending-sms/sending-sms) is waiting on the Android phone. The app checks the [batch status](https://textbee.dev/docs/sending-sms/delivery-status) up to three times while the page is open. Sent means the carrier accepted the SMS. Delivered requires a delivery report. For an unknown or pending result, check TextBee history before taking further action. Do not re-enter the transaction to retry a message. Failures never reverse the entry.

## Deploy on Vercel

Use two projects from this repository.

| Project root | Configuration |
| --- | --- |
| `Backend` | Use the included [Vercel configuration](Backend/vercel.json). Set the database URI, JWT secret, initial owner values, and any notification credentials in the hosting environment. Set `CLIENT_ORIGIN` to the deployed frontend origin. |
| `Frontend` | Use Vite with build command `npm run build` and output directory `dist`. Set `VITE_API_URL` to the deployed backend URL ending in `/api` before building. |

Use a MongoDB replica set for production transactions. Check `/api/health` on the deployed backend and sign in through the frontend to verify database access. The health endpoint alone does not query MongoDB.

Keep real `.env` files and credentials out of Git. Share the application URL and deliver the owner's login details privately.
