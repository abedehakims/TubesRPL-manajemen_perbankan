This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## DanaAlir setup

1. Keep the existing `.env` and add private values from `.env.example`: `MANAGER_REGISTRATION_CODE` and `OJKBI_ADMIN_REGISTRATION_CODE`. Do not commit these codes.
2. Existing-account activation, mobile password reset, PIN verification, and outbound email require Gmail SMTP values: `EMAIL_USER`, a Google `EMAIL_APP_PASSWORD`, and `EMAIL_FROM`. Without them, in-app notifications still work, but email-code flows are disabled.
3. Back up `dev.db`, then apply the additive account/report migration:

   ```bash
   npm exec prisma -- migrate deploy
   ```

4. Start the server:

   ```bash
   npm run dev -- --hostname 0.0.0.0
   ```

5. Register a manager at `/` with the manager code. Open `/administrator` to register an OJK/BI demo administrator with the separate admin code.

The mobile app must point `EXPO_PUBLIC_API_URL` at this same server. Reports are stored in an internal demo queue; no official OJK/BI gateway or external bank payment rail is configured. Do not use this local SQLite prototype for real customer funds or production credentials.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
