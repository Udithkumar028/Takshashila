import nodemailer from "nodemailer";

const required = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM_EMAIL",
  "SMTP_FROM_NAME",
];
const missing = required.filter((name) => !process.env[name]);
const recipientIndex = process.argv.indexOf("--to");
const recipient = recipientIndex >= 0 ? process.argv[recipientIndex + 1] : "";

if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
  console.error("Provide one test recipient with: npm run test:smtp -- --to address@example.com");
  process.exit(1);
}

const port = Number(process.env.SMTP_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("SMTP_PORT must be a valid TCP port.");
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port,
  secure: port === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
  connectionTimeout: 15_000,
  greetingTimeout: 15_000,
  socketTimeout: 30_000,
});

try {
  await transporter.verify();
  await transporter.sendMail({
    from: { name: process.env.SMTP_FROM_NAME, address: process.env.SMTP_FROM_EMAIL },
    to: recipient,
    subject: "Takshasila SMTP configuration test",
    text: "This single test email confirms the SMTP connection and sender configuration.",
  });
  console.log("SMTP credentials verified and one test email sent.");
} catch (error) {
  const code =
    error && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code
      : "";
  console.error(
    `SMTP test failed${code ? ` (${code})` : ""}. Check the host, port, account, sender domain, and provider delivery logs.`,
  );
  process.exitCode = 1;
}
