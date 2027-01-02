# Password recovery deployment configuration

The password recovery endpoints are implemented, but they must not be enabled in production until an SMTP sender and trusted application URL are configured. SMTP credentials are read only by the backend and must be supplied through the deployment secret manager, not committed files.

Required configuration names:

- `PUBLIC_APP_URL` — canonical public FuturePath origin. Production must use HTTPS. Reset URLs are created from this configured URL, never from request headers.
- `SMTP_HOST` — transactional provider's SMTP host. Resend's SMTP service can be used.
- `SMTP_PORT` — provider SMTP port, normally 465 or 587.
- `SMTP_SECURE` — `true` for implicit TLS (normally port 465). On port 587, production requires STARTTLS.
- `SMTP_USER` — SMTP account name.
- `SMTP_PASSWORD` — SMTP credential/API key. Keep it in a secret manager and rotate it if exposed.
- `EMAIL_FROM` — provider-verified sender address.

Optional rate-limit configuration names (defaults shown as descriptions, not deployment values):

- `PASSWORD_RESET_REQUEST_RATE_LIMIT` and `PASSWORD_RESET_REQUEST_RATE_WINDOW_MS` — default 5 requests per 15 minutes per direct peer IP.
- `PASSWORD_RESET_CONFIRM_RATE_LIMIT` and `PASSWORD_RESET_CONFIRM_RATE_WINDOW_MS` — default 10 confirmation attempts per 15 minutes per direct peer IP.
- `PASSWORD_RESET_ACCOUNT_RATE_LIMIT` and `PASSWORD_RESET_ACCOUNT_RATE_WINDOW_MS` — default 3 requests per hour per normalized email, keyed by an HMAC rather than the raw address.

The backend rejects non-HTTPS `PUBLIC_APP_URL` values in production and requires TLS 1.2 or newer. Configure sender-domain SPF, DKIM, and DMARC at the provider before sending real messages. No real email was sent as part of this implementation.

The recovery request response is deliberately the same for known and unknown addresses. SMTP delivery is dispatched asynchronously; a failed send conditionally clears only the matching reset token. This in-process dispatch is not a durable queue. Production should use a managed queue/outbox if delivery must survive process restarts.

The password-reset fields and session version require the additive migration in `prisma/migrations/20261220120000_add_password_recovery_sessions`. Do not deploy the new backend code until that migration has been reviewed and applied through the separately approved database procedure.

Rate-limit state is in process memory and is not shared between multiple backend instances. Production deployments with multiple workers should add a shared limiter or enforce equivalent request and per-account limits at a trusted edge. The application does not enable reverse-proxy trust automatically.
