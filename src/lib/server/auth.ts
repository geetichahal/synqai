/**
 * Accounts: email + password, with email verification, password reset and
 * database sessions (Better Auth). Every route is under /api/auth/*.
 */
import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { after } from "next/server";
import { getDb, type Db } from "./db";
import * as schema from "./db/schema";
import { actionEmail, sendEmail } from "./email";
import { removeAll } from "./user-data";

const isProd = process.env.NODE_ENV === "production";

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (s) return s;
  if (isProd && !process.env.ALLOW_LOCAL_DB) throw new Error("BETTER_AUTH_SECRET is not set (openssl rand -base64 32).");
  return "dev-only-secret-change-me-dev-only-secret";
}

/**
 * Sends after the response, so "is there an account for this email?" can't be
 * guessed from how long the request took. Outside a request (tests) it just runs.
 */
function sendLater(task: () => Promise<void>) {
  const run = () => task().catch((e) => console.error("[email] not sent:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}

export const PASSWORD_MIN = 8;

function createAuth(db: Db) {
  return betterAuth({
    appName: "SynqAI",
    secret: secret(),
    baseURL: process.env.BETTER_AUTH_URL,
    trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : undefined,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        sendLater(() =>
          sendEmail(
            actionEmail({
              to: user.email,
              subject: "Reset your SynqAI password",
              intro: "Someone asked to reset the password for your SynqAI account. If it was you, choose a new password below.",
              button: "Choose a new password",
              url,
              outro: "This link works once and expires in 1 hour. If you didn't ask, ignore this email: your password stays the same.",
            }),
          ),
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        sendLater(() =>
          sendEmail(
            actionEmail({
              to: user.email,
              subject: "Confirm your email for SynqAI",
              intro: `Hi ${user.name || "there"}, confirm this is your email address to finish creating your SynqAI account.`,
              button: "Confirm email",
              url,
              outro: "This link expires in 24 hours. If you didn't sign up, ignore this email.",
            }),
          ),
        );
      },
    },
    user: {
      deleteUser: {
        enabled: true,
        // Rows also cascade from the user table; this makes it explicit.
        beforeDelete: async (u) => {
          await removeAll(u.id);
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 60, max: 3 },
        "/send-verification-email": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: isProd,
      ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-forwarded-for"] },
    },
  });
}

let instance: ReturnType<typeof createAuth> | null = null;

/** The auth server, created on first use (after the database is ready). */
export async function getAuth() {
  instance ??= createAuth(await getDb());
  return instance;
}
