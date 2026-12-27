# Backend transactional SMS

PujaConnect uses MSG91's Flow API as the recommended India-oriented transactional SMS provider. Its backend adapter sends only notifications for verified Indian mobile numbers. The in-app notification is stored independently, so an SMS provider outage does not undo a successful committee action.

## Configuration

Keep provider credentials in the backend environment only:

```text
SMS_PROVIDER=msg91
MSG91_AUTH_KEY=<server-side MSG91 auth key>
MSG91_NOTIFICATION_FLOW_ID=<approved transactional notification Flow ID>
PUBLIC_WEBSITE_URL=https://puja-connect-two.vercel.app
```

With `SMS_PROVIDER=disabled` (the default), no SMS is attempted or reported as sent. Restart the backend after changing provider configuration.

Before enabling delivery, register the organization/entity and sender/header with the applicable Indian DLT platform, obtain approval for the transactional template, and configure the MSG91 Flow with fields for notification identity/title, short activity description, and the full PujaConnect action link. The template must make the PujaConnect identity clear and preserve the supplied link. Use a separate approved OTP Flow when mobile verification is implemented.

The configured action links point to the PujaConnect website. Provider credentials and approved template identifiers must never be placed in frontend environment variables.

## Delivery behavior

Only users whose account has `phoneVerified: true` and a valid Indian mobile number are eligible. SMS delivery is queued once per in-app notification, claimed atomically by the backend worker, and retried up to three times with increasing delay. Replayed notification events do not create duplicate queue entries. A process crash after provider acceptance but before recording the provider response can still cause a retry; delivery is therefore at-least-once in that narrow failure window.

The provider's API integration follows the [MSG91 Send SMS documentation](https://docs.msg91.com/sms/send-sms). No SMS is sent until the account, DLT registration, approved template, and backend credentials are supplied by the operator.

## Email verification

Set `EMAIL_PROVIDER=gmail`, `GMAIL_SMTP_USER`, `GMAIL_SMTP_APP_PASSWORD`, and `EMAIL_FROM_ADDRESS` in the backend environment to enable optional email verification and transactional email delivery. PujaConnect connects to `smtp.gmail.com:587` with required STARTTLS. Use a Google App Password (with 2-Step Verification enabled), not the account password; `EMAIL_FROM_ADDRESS` must be the Gmail account or an authorized sender alias. Keep these values in Render's backend environment only.

Verification links expire after 30 minutes and resend is limited to one request per minute with a five-request rolling 15-minute limit. Email addresses remain unverified until the verification link succeeds. A Gmail SMTP failure is logged without credentials or recipient details and does not undo the email change; the address remains pending verification and can be resent later. With `EMAIL_PROVIDER=disabled`, email verification is not sent and mobile OTP registration remains available.

## Persistent media storage

Render's local filesystem is ephemeral. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` for persistent gallery and profile uploads. Uploads are signed by the backend; the API secret is never returned to the frontend. In production, uploads are rejected when these credentials are not configured; local files are used only for development/test. The API key and secret are also used for signed media deletion.

## Safe existing-login removal

Email-only existing login accounts must be removed explicitly by an administrator. The repository provides no startup or deployment deletion:

```text
npm run migration:remove-login-accounts -- --confirm --emails=old1@example.com,old2@example.com
npm run migration:remove-login-accounts -- --confirm --phones=+9198xxxxxxxx,+9197xxxxxxxx
```

The command refuses to remove any ADMIN account and any operation if no active ADMIN remains. It unlinks matching Member records instead of deleting them, preserving committee, donation, expense, task, audit, and other historical data.
