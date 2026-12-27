import nodemailer from "nodemailer";
import { env } from "../config/env";

// Sends one email. Without SMTP_URL we just print it, so you can test the
// links on your own computer without any email account.

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;

export const sendMail = async (to: string, subject: string, text: string) => {
  if (transport) {
    await transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
    return;
  }

  // never print secret links in the logs of a live server
  if (env.isProduction) {
    console.error(`Email "${subject}" was NOT sent: SMTP_URL is not set`);
    return;
  }
  console.log(`\n----- EMAIL to ${to} -----\n${subject}\n\n${text}\n--------------------------\n`);
};
