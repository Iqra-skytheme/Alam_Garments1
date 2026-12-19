# Alam Garments implementation and QA

18 December 2026 · Local Windows build · Node 22 · MongoDB · Chrome

## Reference and decisions

[DigiKhata’s published workflows](https://digikhata.pk/features) show name-and-mobile registration, customer and supplier accounts, bill references, reminder dates and shareable PDF reports. Its [business card and attachment overview](https://digikhata.pk/blogs/an-essential-business-management-app-for-small-businesses-in-2021) also describes choosing a card design and attaching evidence to transactions. This comparison used public material. No private DigiKhata account or assets were used.

| Initial gap | Change in Alam Garments |
| --- | --- |
| Separate customer and supplier signup flows allowed duplicate identities. | One registration form, normalized numbers, duplicate links and a second role on the same party ID. |
| Filtered supplier reports started their arithmetic inside the window. | One chronological calculation per ledger. The preview, Excel workbook, CSV and PDF share the date window and balances. |
| Limited party follow-up and attachment controls. | Editable due date, overdue view, payment history, partial and full settlement, custom WhatsApp and SMS drafts, optional bill images. |
| Deleting a party erased linked transactions. | Archive and recycle bin retain the documents. Both roles follow the party into the archive or bin. Deleted entries can be restored. |
| No card studio. | Ten original card designs with contact QR, profile defaults, save and edit, PDF, print and high-resolution PNG/JPEG. |

## Daily use

Open [the local app](http://localhost:5173/). The server is bound to the local computer. After a backend signing-key change, sign in again. Change the initial PIN in Settings before storing real accounts.

- Open Customers or Suppliers and choose Add. Name and a valid mobile number are required. Optional fields include an opening balance and due date. To use an existing party in the other ledger, open their profile and add the second role.
- Choose Delete on a directory row, or Delete Customer or Delete Supplier beside Edit profile. Confirm the name and phone. For a party with both roles, this moves both roles to the recycle bin. Choose Recycle bin → Restore to recover the profile, transactions and bills.
- Use YOU GAVE and YOU GOT to record transactions. Open an entry for its receipt, bill, edit, delete and audit controls. Use the Payments filter for collection history. Settle balance pre-fills the outstanding amount and can be edited for a partial payment.
- For a customer, Gave increases receivables and Got reduces them. For a supplier, Got increases payables and Gave reduces them. A purchase can include both a goods amount and a payment. Negative balances show credit. Existing stored transaction labels remain compatible.
- Date filters use inclusive calendar dates and a Monday start for the week. Today is calculated in Pakistan time. A dated opening amount on the first report day is brought forward. An opening amount dated later in the period is included on that date. Earlier activity contributes to the opening balance without appearing as in-period transactions.
- Reports accepts registered parties only. A blank search with All selected shows the corresponding whole ledger. Select a single day by setting both dates equal. The preview refreshes if its source changes before export. Use **Invoice / Statement** on a profile or select one account in Reports. Download Excel produces a styled .xlsx workbook with formulas. Download PDF, Print and WhatsApp use the same invoice details. The reference identifies a ledger export for that party and period. Original bill numbers remain on each line. All accounts together produce a summary. Excel and PDF on the customer and supplier lists export the filtered directory. CSV remains available for data exchange.
- For party import, use CSV headers `name,phone`. Optional columns are `email,address,city,business,notes`. Keep phone numbers as text to preserve leading zeroes. Review skipped rows. The directory import does not import financial balances.
- Add a logo under Settings → Shop & Business. Cards can have their own branding. Statements and receipts use the requested Alam Garments name and the saved business contact details. Test logos and parties exist only in QA samples.
- File-capable devices offer a system share sheet. Choose WhatsApp there. Otherwise the app downloads the file and opens a WhatsApp draft. Attach the downloaded file before sending. SMS and WhatsApp drafts require the owner to send them.

## Storage and deployment

The local configuration in the ignored Backend/.env uses the existing alam_garments_dev database and a generated signing key. It contains a secret. Do not publish it. Restart with `npm.cmd start` inside Backend and `npm.cmd run dev` inside Frontend if either process stops.

The running database had zero customer, supplier and transaction rows at review. No existing financial records were merged or deleted. No remote data was inspected. Startup creates the per-business unique index on (userId, number) in PartyPhone and reserves valid existing numbers. Matching legacy identities are flagged for manual review. Contact changes update the reservation. Party and entry IDs are retained. Bill content is excluded from bulk results and fetched through the authenticated party and transaction path. Cards belong to the authenticated owner.

MongoDB replica sets use Mongoose transactions. The installed standalone instance uses one write queue per owner within the current process and compensating writes on errors. This cannot ensure crash recovery or cross-process atomicity. Use and test a replica set, backups and restore procedures before multi-process production use. No production migration or deployment was performed.

## Verification

Final local run passed lint, production build, API integration and Chrome workflows with no failing automated assertions. The table records test coverage. Device and delivery limits are listed below.

From the extracted project root, with local MongoDB, Chrome, Node and dependencies installed, run

```powershell
Set-Location Frontend
npm.cmd run lint
npm.cmd run build
Set-Location ..
node Backend/test/ledger.mjs --browser
```

The suite uses a newly named alam_qa database, removes only that generated database when finished and serves the browser build on local port 5174. The browser uses real HTTP requests to the test API. Web Share, WhatsApp opening and the print dialog are intercepted to avoid sending messages or printing. Chrome generates actual print-layout PDFs. Samples are under Frontend/test/output.

| Requested checks | Result and scope |
| --- | --- |
| 1–2 | Both party types saved with only name and mobile through the API and UI. |
| 3–6 | Customer, supplier and cross-role duplicates rejected, including the five Pakistani formats, an edit collision and simultaneous requests. Dual-role access tested. |
| 7–9 | Gave and Got accept a bill or no bill. Authorized image retrieval, UI preview, zoom and removal tested. Invalid images rejected. |
| 10 | Both roles tested for editing, deleting and restoring entries, recalculated balances and purchase inventory reversal. |
| 11–17 | Calendar selection, historical single day, both roles, invalid party, empty periods, earlier activity and invalid date order tested. Leap month, Monday and year boundaries checked. |
| 18–20 | Generated and inspected customer and supplier statement PDFs, receipts and Chrome print output. Verified logo and Alam Garments branding. Checked WhatsApp drafts, downloaded file fallback and native share payload via a test double. |
| 21 | Selected all ten templates. Saved, updated and downloaded a card with business profile data. Decoded the PNG QR and inspected the PDF and print output. |
| 22 | Overdue filter, reminder drafting, partial amounts and full settlement tested. |
| 23 | Search, balance sort selection, overdue filter and CSV duplicate handling exercised. |
| 24 | Chrome layout checks at 390, 820 and 1360 pixels on directories, profiles, reports, cards and transactions. |
| 25 | Regression checks include login, settings logo, purchase edits, stock, recycle bin, archive, duplicate bill references, second-business isolation and navigation. |

Sample figures for 5 January 2024 were Rs. 100 opening and Rs. 150 closing for both roles. The customer had Rs. 70 Gave and Rs. 20 Got. The supplier had Rs. 20 Gave and Rs. 70 Got. Neither earlier nor later rows appeared in the selected day.

### Limits

No physical printer, mobile camera, phone contact picker, external delivery, live SMS gateway, SMTP or EmailJS send was tested. Browser widths emulate layouts only. Automatic scheduled messaging was not added. No external credentials are required for the manual draft workflow. Large-scale migration, production failover and replica-set behavior remain unverified.

## Files changed

- Backend/src — server.js, config/db.js, models/{Customer,CustomerTransaction,Supplier,SupplierTransaction,ShopSettings,ledgerFields}.js, routes/{api,ledger}.js, utils/{atomic,normalize,mail}.js.
- Frontend — index.html, package.json, package-lock.json, src/App.jsx, src/book.css, src/components/{BookUI,DeleteParty,Header,Invoice,Sidebar,RecordPurchaseModal,SupplierModal}.jsx, src/pages/{Dashboard,Login,Settings,Customers,CustomerDetails,Suppliers,SupplierDetails,Transactions,Reports,Cards}.jsx, src/services/{api,emailService,exportService,invoice,invoiceExcel,invoicePdf}.js and src/utils/ledger.js.
- Verification and configuration — Backend/test/ledger.mjs, Frontend/test/ui.mjs, .gitignore, local Backend/.env and this document.
