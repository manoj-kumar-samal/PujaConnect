# Backend email verification

Public registration requires a full name, email address, and password. A mobile number is optional. New accounts remain pending until the user enters the email OTP; only then are they activated and linked to a Member record.

## Required production configuration

Configure these variables in the backend environment only:

```text
EMAIL_PROVIDER=gmail
GMAIL_SMTP_USER=<Gmail account>
GMAIL_SMTP_APP_PASSWORD=<Google App Password>
EMAIL_FROM_ADDRESS=<Gmail account or authorized alias>
OTP_HASH_SECRET=<long-random-secret>
PUBLIC_WEBSITE_URL=https://<public-frontend-host>
```

PujaConnect sends through `smtp.gmail.com:587` using STARTTLS. Create a Google App Password with 2-Step Verification enabled; do not use the account password. Production startup requires Gmail to be enabled and all SMTP values to be configured. Keep credentials and OTP hashes backend-only.

Registration codes are cryptographically generated six-digit OTPs, stored only as keyed hashes, expire after five minutes, and allow at most five incorrect attempts. Resending is limited to once per 60 seconds and five sends per rolling 15 minutes. A new code invalidates the previous one. The server rate-limits registration and OTP endpoints separately. SMTP acceptance is logged without recipient addresses or codes; it is not a guarantee of inbox delivery.

Email changes in Settings continue to use a separate single-use verification link, expiring after 30 minutes, with a 60-second resend cooldown and five-send rolling limit. Existing email verification links remain supported. An account with an unverified email cannot log in or access protected routes; the sign-in screen can request a registration verification code.

Do not set `EMAIL_PROVIDER=disabled` in production. In development, registration requires Gmail configuration to send a code; with the provider disabled, registration remains pending and the API reports the delivery configuration error. Existing users are not automatically verified or deleted. Users with an unverified account can request a code from the sign-in screen.

## Persistent media storage

Render's local filesystem is ephemeral. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` for persistent gallery and profile uploads. Uploads are signed by the backend; the API secret is never returned to the frontend. In production, uploads are rejected when these credentials are not configured; local files are used only for development/test. The API key and secret are also used for signed media deletion.

## Safe existing-login removal

Email-only existing login accounts must be removed explicitly by an administrator. The repository provides no startup or deployment deletion:

```text
npm run migration:remove-login-accounts -- --confirm --emails=old1@example.com,old2@example.com
npm run migration:remove-login-accounts -- --confirm --phones=+9198xxxxxxxx,+9197xxxxxxxx
```

The command refuses to remove any ADMIN account and any operation if no active ADMIN remains. It unlinks matching Member records instead of deleting them, preserving committee, donation, expense, task, audit, and other historical data.
