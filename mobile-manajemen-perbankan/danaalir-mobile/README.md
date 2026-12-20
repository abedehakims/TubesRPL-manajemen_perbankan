# DanaAlir Mobile

Expo Go mobile client for customer registration, account balances, activity history, and basic transactions. It uses the same Next.js API and database as the web manager portal.

## Run with Expo Go

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL`.
   - Physical phone: use the computer's LAN IP, for example `http://192.168.1.10:3000`.
   - Android emulator: use `http://10.0.2.2:3000`.
   - iOS simulator: use `http://localhost:3000`.

3. Start the web server so the phone can reach it:

   ```bash
   cd ../../web-manajemen-perbankan
   npm run dev -- --hostname 0.0.0.0
   ```

4. Start Expo in another terminal:

   ```bash
   cd ../mobile-manajemen-perbankan/danaalir-mobile
   npx expo start
   ```

Open the QR code in Expo Go. A physical phone and the computer must share a network. Do not expose a development server or SQLite database to the public internet.

## Data and limits

- Mobile and web requests use the same API. A registration or transaction is visible to the manager portal after the next refresh.
- Transfers are limited to active DanaAlir accounts in this development database. No external bank payment rail is configured.
- Transactions of IDR 20,000,000 or more remain pending and reserve outgoing funds until an administrator reviews them.
- Existing accounts are linked with a one-time code sent to the email already stored on the server; customers do not re-enter their name, NIK, phone, or email.
- Customers set a six-digit transaction PIN after first login. Email OTP is required for setup or reset; mobile transactions require the PIN.
- The OJK/BI workflow is an internal demo queue, not an official regulator submission.
- Existing-account verification, PIN OTP, password reset, and outbound email require Gmail SMTP configuration. If the stored email is inaccessible, contact Call Center 140507.
- No alternative call-center numbers were supplied; the app does not invent one.
