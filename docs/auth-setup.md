# Authentication setup

This app uses Supabase Auth for email/password signup, email verification, password recovery, and email OTP. Supabase sends the authentication emails. The app's `SMTP_*` settings are used only by the one-message SMTP diagnostic script; setting them in Vercel does not configure Supabase Auth.

## 1. Supabase Auth URL Configuration

In the Supabase Dashboard, open **Authentication → URL Configuration**:

1. Set **Site URL** to the canonical production origin used by `NEXT_PUBLIC_SITE_URL`. Do not set it to `localhost` or a preview deployment.
2. Add these local callback patterns under **Redirect URLs**:
   - `http://localhost:3000/auth/callback**`
   - `http://127.0.0.1:3101/auth/callback**` (isolated Playwright server)
   - `http://192.168.1.23:3000/auth/callback**` (current private-LAN development address only; update it if the computer's IP changes).
3. Add the same `/auth/callback**` path for the exact production hostname assigned to the app in Vercel. Add a separate pattern for each production hostname users are allowed to visit.
4. The app uses these callback URLs:
   - Signup and email verification: `/auth/callback?next=%2Fauth%2Fverify`
   - Password recovery: `/auth/callback?next=%2Freset-password`
   The callback only accepts those internal destinations; it does not redirect to arbitrary URLs.
5. Keep **Confirm email** enabled under **Authentication → Providers → Email**. Set the minimum password length to 12 to match signup and reset validation.

The current LAN address is for private-network development only. Do not expose the dev server to public networks. The production Site URL and callback pattern must use the actual Vercel custom domain or production deployment hostname.

## 2. Signup verification and email OTP templates

In **Authentication → Emails → Templates**:

1. Keep the **Confirm signup** template enabled.
2. Include both the one-time code and the Supabase confirmation link in the message:

   ```html
   <p>Your verification code is {{ .Token }}</p>
   <p><a href="{{ .ConfirmationURL }}">Verify your email address</a></p>
   ```

3. Include both `{{ .Token }}` and `{{ .ConfirmationURL }}` in the **Reset password** template so users can either enter the six-digit recovery code or open the reset link. The app redirects that link through `/auth/callback` and then to `/reset-password`.
4. Do not change the OTP length from six digits unless the app validation and tests are updated too.

The JavaScript client version in this repo supports `signInWithOtp`, `verifyOtp`, `resend`, `resetPasswordForEmail`, and CAPTCHA tokens. Signup verification codes use the `signup` verification type, email-code sign-in uses `email`, and password-recovery codes use `recovery`. Phone/SMS authentication is not used.

## 3. Custom SMTP

Supabase's built-in sender is for development only: it is restricted to project team addresses and currently limited to two messages per hour. A custom SMTP server is required for real signup, verification, OTP, and reset emails.

### Recommended provider: Resend

Resend offers a free tier; check its current quota and acceptable-use terms before launch. It requires a verified sending domain. Resend's SMTP settings are:

| Setting | Value |
| --- | --- |
| Host | `smtp.resend.com` |
| Port | `465` (implicit TLS) or `587` (STARTTLS) |
| Username | `resend` |
| Password | A Resend API key with sending access |
| From address | An address on a domain verified in Resend |

### Domain authentication records

1. In Resend, open **Domains → Add Domain** and add a domain or a dedicated mail subdomain.
2. Open that domain's **Records** tab.
3. Add the generated DKIM TXT record and the generated SPF sending/return-path record(s) at the DNS provider authoritative for the domain. Resend may show TXT, MX, or CNAME records depending on the domain and return-path configuration.
4. Copy each record's **type, name/host, and value/target exactly** from that Records tab. The DKIM selector and public-key value and the SPF return-path values are generated for the specific domain/account; there is no safe account-independent literal value to paste here.
5. Do not create a second SPF TXT record at the same host. Merge the provider's SPF include into the existing SPF policy as directed by Resend. Do not proxy mail-authentication CNAME records through a DNS proxy.
6. Wait for Resend to verify the domain, then configure the same verified sender address in Supabase. Add DMARC using the policy and reporting address selected for the domain.

### Configure Supabase Auth SMTP

In the Supabase Dashboard, open **Authentication → Emails → SMTP Settings** (or **Authentication → SMTP Settings**, depending on the current dashboard layout):

1. Enable custom SMTP.
2. Enter the host, port, username, password, sender email, and sender name from the verified provider/domain.
3. Save and send a signup or password-reset test email.
4. Review **Authentication → Rate Limits**. Supabase applies a separate custom-SMTP sending cap (currently 30 messages per hour by default) in addition to this app's limits. Adjust only to a value permitted by the provider and appropriate for the app's expected traffic.

### Vercel environment variables

In **Vercel → Project → Settings → Environment Variables**, add these server-only variables for the SMTP diagnostic script:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASSWORD`
- `SMTP_FROM_EMAIL`
- `SMTP_FROM_NAME`

Set them only in the environments where the diagnostic script will run; mark credentials as sensitive. The app does not send Supabase Auth email directly from Vercel. Enter the same SMTP connection settings separately in the Supabase Dashboard above.

To test the SMTP connection locally, set those variables in `.env.local` and load that file explicitly:

```powershell
node --env-file=.env.local scripts/test-smtp.mjs --to your-controlled-inbox@example.com
```

Replace the example recipient with an inbox you control. The script verifies the connection and sends exactly one test email. It prints no credentials. It intentionally requires a recipient argument and does not send automatically during builds or deployments.

Gmail SMTP is not a production recommendation. If used at all, limit it to a local test with an app password, two-factor authentication enabled, and a recipient account you control. Gmail's account sending limits and anti-automation controls make it unsuitable for this app's transactional delivery.

## 4. Turnstile CAPTCHA

The app uses Cloudflare Turnstile, which has a free tier and is supported by Supabase Auth.

1. In Cloudflare, create a Turnstile widget for the production hostname. For local-only development, add `localhost` or `127.0.0.1` if needed. Cloudflare requires authorized hostnames; private LAN IP addresses such as `192.168.1.23` are not valid widget hostnames. Use `http://localhost:3000` on the development computer, or use a proper development hostname that Cloudflare can authorize.
2. Add the widget's **site key** to Vercel and local development as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. This is public and is used by the browser widget.
3. In Supabase, open **Authentication → Bot and Abuse Protection → CAPTCHA**, enable CAPTCHA, select **Turnstile**, and paste the widget's **secret key** into Supabase's secret field.
4. Track that secret in your secret manager as `SUPABASE_AUTH_CAPTCHA_SECRET`. This is a documentation/secret-manager name only: Supabase reads the value from its Dashboard field, and the app must not receive it in a `NEXT_PUBLIC_*` variable or browser bundle.
5. Save the setting. The app sends the one-use Turnstile token to Supabase Auth for signup, password login, email OTP, resend, and recovery requests. A missing site key disables auth submission rather than silently bypassing CAPTCHA.

For local development only, `NEXT_PUBLIC_LOCAL_CAPTCHA_BYPASS=true` replaces the widget with a development notice only when `NODE_ENV` is `development` and the Supabase URL host is localhost. Production builds force this path off, and production Supabase Auth must keep Turnstile verification enabled. This local flag is not an alternative to production CAPTCHA.

## 5. App rate limits

The app applies fixed 15-minute windows using a service-role-only Postgres function and stores only HMAC digests of email/IP/user identifiers:

| Operation | Per-IP limit | Per-email limit |
| --- | ---: | ---: |
| Signup | 5 | 5 |
| Password login | 10 | 10 |
| Forgot password | 5 | 5 |
| Verification resend | 5 | 5 |
| Email OTP send and verification attempts | 5 | 5 |
| Password reset | 5 | 5 |
| Application personal, education, skills, and submit mutations | 20 | 30 per user |
| Document uploads | 40 | 12 per user |
| Document deletion | 20 | 20 per user |

Resend buttons also use a 60-second UI cooldown. The server-side checks remain authoritative. The rules live in `src/lib/auth/rate-limit.ts`; Supabase Auth's own rate limits continue to apply independently.

The rate-limit table and restricted RPC are in `supabase/migrations/20261201125500_0010_auth_rate_limits_and_signup_phone.sql`. Upload and application mutation actions use that same RPC with distinct HMAC scopes.

## 6. Environment variable names

| Name | Where it is used / obtained |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical app origin; set in Vercel and local environment. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project API URL; get from Supabase Project Settings → API. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable/anon key; get from Supabase Project Settings → API. It is browser-visible and must rely on RLS. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key; get from Supabase Project Settings → API. Keep only in server environment variables. |
| `DATA_ENCRYPTION_KEY` | Existing server-only application encryption key; retain its existing secure-generation and storage process. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public Turnstile site key from the Cloudflare widget. |
| `NEXT_PUBLIC_LOCAL_CAPTCHA_BYPASS` | Local-only UI bypass; effective only in development mode with a localhost Supabase URL. |
| `SUPABASE_AUTH_CAPTCHA_SECRET` | Secret-manager label for the Turnstile secret; enter the value only in Supabase's CAPTCHA settings. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME` | SMTP test script and the corresponding Supabase SMTP settings; credentials come from the selected provider. |

Never put the service-role key, SMTP password, or CAPTCHA secret in client code or a `NEXT_PUBLIC_*` variable. No real values belong in this document or source control.
