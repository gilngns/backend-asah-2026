import { createTransport } from "nodemailer";
import { config } from "../config.js";

const { host, port, user, pass, from } = config.smtp;

export const isMailConfigured = () => Boolean(user && pass);

const transport = createTransport({
  host,
  port,
  secure: port === 465,
  requireTLS: port !== 465,
  auth: { user, pass },
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});

export async function sendOtpEmail(to: string, code: string, minutes: number) {
  await transport.sendMail({
    from,
    to,
    subject: "Kode OTP reset kata sandi Optik ABC",
    text: [
      `Kode OTP Anda: ${code}`,
      "",
      `Kode berlaku ${minutes} menit. Jangan berikan kode ini kepada siapa pun.`,
      "Abaikan email ini bila Anda tidak meminta reset kata sandi.",
    ].join("\n"),
    html: `<p>Kode OTP Anda:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
<p>Kode berlaku ${minutes} menit. Jangan berikan kode ini kepada siapa pun.</p>
<p>Abaikan email ini bila Anda tidak meminta reset kata sandi.</p>`,
  });
}
