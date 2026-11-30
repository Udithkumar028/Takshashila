# Mobile testing on local Wi-Fi

Start the development server so other devices on the same private Wi-Fi can reach it:

```powershell
npm run dev:lan
```

Find the computer's IPv4 address with `ipconfig`, then open `http://<computer-ip>:3000` on the phone. Both devices must be on the same Wi-Fi. If Windows Firewall prompts, allow Node.js only on private networks.

For email confirmation on a phone, add the LAN app origin (for example, `http://192.168.1.23:3000/**`) to **Authentication > URL Configuration > Redirect URLs** in the dedicated test Supabase project. Keep the project's Site URL unchanged. If the computer's IP changes, update the redirect URL.

This is a local-network test address, not a public SAT/UAT deployment. Use a dedicated test Supabase project with fake data; do not use public Wi-Fi or expose this development server to the internet.
