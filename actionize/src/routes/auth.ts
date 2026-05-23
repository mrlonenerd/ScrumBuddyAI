import { Router, Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import speakeasy from "speakeasy";
import QRCode from "qrcode";
import { pool } from "../db";
import { authenticate, generateTokens } from "../auth";
import { RegisterRequest, LoginRequest, ForgotPasswordRequest, ResetPasswordRequest, AuthUser } from "../types";
import rateLimit from "express-rate-limit";

const router = Router();

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function sendVerificationEmail(userId: string, email: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  await pool.query(
    `INSERT INTO email_verification_tokens (user_id, token, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, token, expiresAt]
  );

  const verifyUrl = `${process.env.FRONTEND_URL || "http://localhost:8080"}/verify?token=${token}`;

  // In production, use nodemailer/SendGrid/AWS SES
  console.log(`[Email Verification] ${email} → ${verifyUrl}`);
  console.log(`[Email Verification] Token: ${token}`);

  return token;
}

async function generateBackupCodes(count = 10): Promise<string[]> {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    codes.push(crypto.randomBytes(4).toString("hex").toUpperCase());
  }
  return codes;
}
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many login attempts. Try again later." },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: "Too many registration attempts." },
});

// ─── POST /auth/register ─────────────────────────────────────────────────────

router.post("/register", registerLimiter, async (req: Request, res: Response) => {
  const { name, email, password, role, responsibilities } = req.body as RegisterRequest;

  if (!name || !email || !password) {
    res.status(400).json({ error: "name, email, and password are required." });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    res.status(400).json({ error: "Invalid email format." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Check if email exists
    const { rows: existing } = await client.query(
      "SELECT id FROM users WHERE email = $1",
      [email]
    );
    if (existing.length > 0) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "Email already registered." });
      return;
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash, role, responsibilities, status, email_verified)
       VALUES ($1, $2, $3, $4, $5, 'active', false)
       RETURNING id, name, email, role, responsibilities, status, email_verified`,
      [
        name.trim(),
        email.toLowerCase().trim(),
        hashedPassword,
        role || "Team Member",
        responsibilities || [],
      ]
    );

    const user = rows[0];

    // Create user profile
    await client.query(
      `INSERT INTO user_profiles (user_id, timezone) VALUES ($1, 'UTC')`,
      [user.id]
    );

    // Create notification preferences
    await client.query(
      `INSERT INTO notification_preferences (user_id, channels, settings)
       VALUES ($1, '{"email": true, "in_app": true}', '{}')`,
      [user.id]
    );

    // Generate tokens
    const { token, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    // Store session
    await client.query(
      `INSERT INTO user_sessions (user_id, session_token, refresh_token, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
      [user.id, crypto.randomBytes(32).toString("hex"), refreshToken]
    );

    // Send verification email (non-blocking, never fails registration)
    sendVerificationEmail(user.id, user.email).catch((err) =>
      console.warn(`[Auth] Verification email skipped:`, err.message)
    );

    await client.query("COMMIT");

    res.status(201).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        emailVerified: user.email_verified,
        status: user.status,
      },
      token,
      refreshToken,
      message: "Account created. Check your email to verify your address.",
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[Auth] Registration error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: `Registration failed: ${message}` });
  } finally {
    client.release();
  }
});

// ─── POST /auth/login ────────────────────────────────────────────────────────

router.post("/login", loginLimiter, async (req: Request, res: Response) => {
  const { email, password } = req.body as LoginRequest;

  if (!email || !password) {
    res.status(400).json({ error: "email and password are required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash, role, status, email_verified, mfa_enabled
       FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const user = rows[0];

    if (user.status === "suspended") {
      res.status(403).json({ error: "Account suspended. Contact admin." });
      return;
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    // If 2FA is enabled, require TOTP code before issuing tokens
    if (user.mfa_enabled) {
      const { code } = req.body as LoginRequest & { code?: string };
      if (!code) {
        res.json({ mfaRequired: true, message: "Enter your 2FA code." });
        return;
      }

      const { rows: tfaRows } = await pool.query(
        `SELECT secret FROM user_2fa WHERE user_id = $1 AND disabled_at IS NULL`,
        [user.id]
      );

      if (tfaRows.length === 0 || !speakeasy.totp.verify({
        secret: tfaRows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      })) {
        res.status(401).json({ error: "Invalid 2FA code." });
        return;
      }
    }

    const { token, refreshToken } = generateTokens({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    // Store session
    await pool.query(
      `INSERT INTO user_sessions (user_id, session_token, refresh_token, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
      [user.id, crypto.randomBytes(32).toString("hex"), refreshToken]
    );

    // Log activity
    await pool.query(
      `INSERT INTO activity_log (user_id, action, ip_address) VALUES ($1, 'login', $2)`,
      [user.id, req.ip]
    );

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        emailVerified: user.email_verified,
        mfaEnabled: user.mfa_enabled,
        status: user.status,
      },
      token,
      refreshToken,
    });
  } catch (err) {
    console.error("[Auth] Login error:", err);
    res.status(500).json({ error: "Login failed." });
  }
});

// ─── POST /auth/logout ───────────────────────────────────────────────────────

router.post("/logout", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `DELETE FROM user_sessions WHERE user_id = $1`,
      [req.user!.id]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'logout')`,
      [req.user!.id]
    );

    res.json({ message: "Logged out successfully." });
  } catch (err) {
    console.error("[Auth] Logout error:", err);
    res.status(500).json({ error: "Logout failed." });
  }
});

// ─── POST /auth/refresh ──────────────────────────────────────────────────────

router.post("/refresh", async (req: Request, res: Response) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    res.status(400).json({ error: "Refresh token required." });
    return;
  }

  try {
    const secret = process.env.JWT_SECRET!;
    const decoded = jwt.verify(refreshToken, secret) as AuthUser;

    // Verify session exists
    const { rows } = await pool.query(
      `SELECT id FROM user_sessions WHERE refresh_token = $1 AND expires_at > NOW()`,
      [refreshToken]
    );

    if (rows.length === 0) {
      res.status(401).json({ error: "Invalid refresh token." });
      return;
    }

    const { token, refreshToken: newRefreshToken } = generateTokens(decoded);

    // Update session
    await pool.query(
      `UPDATE user_sessions SET session_token = $1, refresh_token = $2, expires_at = NOW() + INTERVAL '24 hours'
       WHERE refresh_token = $3`,
      [crypto.randomBytes(32).toString("hex"), newRefreshToken, refreshToken]
    );

    res.json({ token, refreshToken: newRefreshToken });
  } catch {
    res.status(401).json({ error: "Invalid or expired refresh token." });
  }
});

// ─── GET /auth/verify ────────────────────────────────────────────────────────

router.get("/verify", async (req: Request, res: Response) => {
  const { token } = req.query;

  if (!token || typeof token !== "string") {
    res.status(400).json({ error: "Verification token required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT user_id, expires_at, used FROM email_verification_tokens WHERE token = $1`,
      [token]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "Invalid verification token." });
      return;
    }

    const record = rows[0];
    if (record.used) {
      res.status(400).json({ error: "Token already used." });
      return;
    }
    if (new Date(record.expires_at) < new Date()) {
      res.status(400).json({ error: "Token expired. Request a new one." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE users SET email_verified = true WHERE id = $1`, [record.user_id]);
    await pool.query(`UPDATE email_verification_tokens SET used = true WHERE token = $1`, [token]);
    await pool.query(`INSERT INTO activity_log (user_id, action) VALUES ($1, 'email_verified')`, [record.user_id]);
    await pool.query("COMMIT");

    res.json({ message: "Email verified successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] Email verification error:", err);
    res.status(500).json({ error: "Verification failed." });
  }
});

// ─── POST /auth/forgot-password ──────────────────────────────────────────────

router.post("/forgot-password", async (req: Request, res: Response) => {
  const { email } = req.body as ForgotPasswordRequest;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    // Always return success to prevent email enumeration
    if (rows.length === 0) {
      res.json({ message: "If the email exists, a reset link has been sent." });
      return;
    }

    const userId = rows[0].id;
    const resetToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES ($1, $2, $3)`,
      [userId, resetToken, expiresAt]
    );

    // In production, send email with reset link
    console.log(`[Password Reset] Token for ${email}: ${resetToken}`);

    res.json({ message: "If the email exists, a reset link has been sent." });
  } catch (err) {
    console.error("[Auth] Forgot password error:", err);
    res.status(500).json({ error: "Failed to process request." });
  }
});

// ─── POST /auth/reset-password ───────────────────────────────────────────────

router.post("/reset-password", async (req: Request, res: Response) => {
  const { token, newPassword } = req.body as ResetPasswordRequest;

  if (!token || !newPassword) {
    res.status(400).json({ error: "token and newPassword are required." });
    return;
  }

  if (newPassword.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT user_id, expires_at, used FROM password_reset_tokens WHERE token = $1`,
      [token]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "Invalid reset token." });
      return;
    }

    const record = rows[0];
    if (record.used) {
      res.status(400).json({ error: "Token already used." });
      return;
    }
    if (new Date(record.expires_at) < new Date()) {
      res.status(400).json({ error: "Token expired." });
      return;
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);

    await pool.query("BEGIN");
    await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hashedPassword, record.user_id]);
    await pool.query(`UPDATE password_reset_tokens SET used = true WHERE token = $1`, [token]);
    await pool.query(`DELETE FROM user_sessions WHERE user_id = $1`, [record.user_id]); // Invalidate all sessions
    await pool.query(`INSERT INTO activity_log (user_id, action) VALUES ($1, 'password_reset')`, [record.user_id]);
    await pool.query("COMMIT");

    res.json({ message: "Password reset successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] Reset password error:", err);
    res.status(500).json({ error: "Password reset failed." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    if (rows[0].email_verified) {
      res.status(400).json({ error: "Email already verified." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    if (rows[0].email_verified) {
      res.status(400).json({ error: "Email already verified." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    if (rows[0].email_verified) {
      res.status(400).json({ error: "Email already verified." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/verify/send ──────────────────────────────────────────────────

router.post("/verify/send", async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    res.status(400).json({ error: "email is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email_verified FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    // Invalidate old tokens
    await pool.query(
      `UPDATE email_verification_tokens SET used = true WHERE user_id = $1 AND used = false`,
      [rows[0].id]
    );

    await sendVerificationEmail(rows[0].id, email);

    res.json({ message: "Verification email sent. Check your inbox." });
  } catch (err) {
    console.error("[Auth] Send verification error:", err);
    res.status(500).json({ error: "Failed to send verification email." });
  }
});

// ─── POST /auth/2fa/setup ────────────────────────────────────────────────────

router.post("/2fa/setup", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT mfa_enabled FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows[0].mfa_enabled) {
      res.status(400).json({ error: "2FA is already enabled." });
      return;
    }

    const secret = speakeasy.generateSecret({
      name: `Actionize (${req.user!.email})`,
      length: 20,
    });

    const qrCode = await QRCode.toDataURL(secret.otpauth_url!);

    // Store secret temporarily (not enabled yet)
    await pool.query(
      `INSERT INTO user_2fa (user_id, secret)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET secret = $2, disabled_at = NULL`,
      [req.user!.id, secret.base32]
    );

    res.json({
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      qrCode,
      message: "Scan the QR code with your authenticator app, then verify with a code.",
    });
  } catch (err) {
    console.error("[Auth] 2FA setup error:", err);
    res.status(500).json({ error: "Failed to setup 2FA." });
  }
});

// ─── POST /auth/2fa/verify ───────────────────────────────────────────────────

router.post("/2fa/verify", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code || typeof code !== "string") {
    res.status(400).json({ error: "6-digit code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA not setup. Call /auth/2fa/setup first." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code. Try again." });
      return;
    }

    // Generate backup codes
    const backupCodes = await generateBackupCodes();
    const hashedBackups = backupCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query("BEGIN");
    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1, enabled_at = NOW() WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );
    await pool.query(`UPDATE users SET mfa_enabled = true WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_enabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({
      message: "2FA enabled successfully.",
      backupCodes,
      warning: "Save these backup codes securely. They can only be used once.",
    });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA verify error:", err);
    res.status(500).json({ error: "Failed to verify 2FA." });
  }
});

// ─── POST /auth/2fa/disable ──────────────────────────────────────────────────

router.post("/2fa/disable", authenticate, async (req: Request, res: Response) => {
  const { code, backupCode } = req.body;

  if (!code && !backupCode) {
    res.status(400).json({ error: "code or backupCode is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret, backup_codes FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: rows[0].secret,
        encoding: "base32",
        token: code,
        window: 1,
      });
    } else if (backupCode) {
      const hashedInput = crypto.createHash("sha256").update(backupCode).digest("hex");
      const codes: string[] = rows[0].backup_codes || [];
      const index = codes.indexOf(hashedInput);
      if (index !== -1) {
        codes.splice(index, 1);
        await pool.query(
          `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
          [codes, req.user!.id]
        );
        verified = true;
      }
    }

    if (!verified) {
      res.status(400).json({ error: "Invalid code or backup code." });
      return;
    }

    await pool.query("BEGIN");
    await pool.query(`UPDATE user_2fa SET disabled_at = NOW() WHERE user_id = $1`, [req.user!.id]);
    await pool.query(`UPDATE users SET mfa_enabled = false WHERE id = $1`, [req.user!.id]);
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, '2fa_disabled')`,
      [req.user!.id]
    );
    await pool.query("COMMIT");

    res.json({ message: "2FA disabled successfully." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] 2FA disable error:", err);
    res.status(500).json({ error: "Failed to disable 2FA." });
  }
});

// ─── POST /auth/2fa/backup-codes ─────────────────────────────────────────────

router.post("/2fa/backup-codes", authenticate, async (req: Request, res: Response) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({ error: "TOTP code is required." });
    return;
  }

  try {
    const { rows } = await pool.query(
      `SELECT secret FROM user_2fa WHERE user_id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(400).json({ error: "2FA is not enabled." });
      return;
    }

    const verified = speakeasy.totp.verify({
      secret: rows[0].secret,
      encoding: "base32",
      token: code,
      window: 1,
    });

    if (!verified) {
      res.status(400).json({ error: "Invalid code." });
      return;
    }

    const newCodes = await generateBackupCodes();
    const hashedBackups = newCodes.map(c => crypto.createHash("sha256").update(c).digest("hex"));

    await pool.query(
      `UPDATE user_2fa SET backup_codes = $1 WHERE user_id = $2`,
      [hashedBackups, req.user!.id]
    );

    res.json({
      backupCodes: newCodes,
      warning: "Save these backup codes securely. Old backup codes are now invalid.",
    });
  } catch (err) {
    console.error("[Auth] Backup codes error:", err);
    res.status(500).json({ error: "Failed to regenerate backup codes." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        // Also update the main users table role
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        // Just mark as completed
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    // Mark step as completed
    await pool.query(
      `INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [req.user!.id]
    );

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        // Also update the main users table role
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        // Just mark as completed
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    // Mark step as completed
    await pool.query(
      `INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [req.user!.id]
    );

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        // Also update the main users table role
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        // Just mark as completed
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    // Mark step as completed
    await pool.query(
      `INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [req.user!.id]
    );

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        // Also update the main users table role
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        // Just mark as completed
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── POST /auth/me/onboarding/start ──────────────────────────────────────────

router.post("/me/onboarding/start", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_started = true WHERE id = $1`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding started." });
  } catch (err) {
    console.error("[Auth] Start onboarding error:", err);
    res.status(500).json({ error: "Failed to start onboarding." });
  }
});

// ─── PUT /auth/me/onboarding/:step ───────────────────────────────────────────

router.put("/me/onboarding/:step", authenticate, async (req: Request, res: Response) => {
  const { step } = req.params;
  const data = req.body;

  try {
    await pool.query("BEGIN");

    switch (step) {
      case "profile": {
        const { name, title, bio, timezone, location, pronouns } = data;
        if (name) await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
        await pool.query(
          `INSERT INTO user_profiles (user_id, title, bio, timezone, location, pronouns)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE SET
             title = COALESCE(EXCLUDED.title, user_profiles.title),
             bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
             timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
             location = COALESCE(EXCLUDED.location, user_profiles.location),
             pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
             updated_at = NOW()`,
          [req.user!.id, title, bio, timezone, location, pronouns]
        );
        break;
      }
      case "role": {
        const { role, responsibilities } = data;
        await pool.query(
          `INSERT INTO user_roles (user_id, role, responsibilities, set_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = EXCLUDED.role,
             responsibilities = EXCLUDED.responsibilities,
             set_at = NOW()`,
          [req.user!.id, role, responsibilities || []]
        );
        await pool.query(`UPDATE users SET role = $1 WHERE id = $2`, [role, req.user!.id]);
        break;
      }
      case "preferences": {
        const { channels, settings } = data;
        await pool.query(
          `INSERT INTO notification_preferences (user_id, channels, settings)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET
             channels = EXCLUDED.channels,
             settings = EXCLUDED.settings,
             updated_at = NOW()`,
          [req.user!.id, JSON.stringify(channels || {}), JSON.stringify(settings || {})]
        );
        break;
      }
      case "team": {
        const { teamId, role } = data;
        if (teamId) {
          await pool.query(
            `INSERT INTO team_members (user_id, team_id, role, joined_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
            [req.user!.id, teamId, role]
          );
        }
        break;
      }
      case "tutorial": {
        break;
      }
      default:
        await pool.query("ROLLBACK");
        res.status(400).json({ error: `Unknown onboarding step: ${step}` });
        return;
    }

    await pool.query("COMMIT");
    res.json({ message: `Step ${step} completed.` });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error(`[Auth] Onboarding step ${step} error:`, err);
    res.status(500).json({ error: `Failed to complete step ${step}.` });
  }
});

// ─── POST /auth/me/onboarding/complete ───────────────────────────────────────

router.post("/me/onboarding/complete", authenticate, async (req: Request, res: Response) => {
  try {
    await pool.query(
      `UPDATE users SET onboarding_completed = true WHERE id = $1`,
      [req.user!.id]
    );
    await pool.query(
      `INSERT INTO activity_log (user_id, action) VALUES ($1, 'onboarding_completed')`,
      [req.user!.id]
    );
    res.json({ message: "Onboarding completed! Welcome to Actionize." });
  } catch (err) {
    console.error("[Auth] Complete onboarding error:", err);
    res.status(500).json({ error: "Failed to complete onboarding." });
  }
});

// ─── GET /auth/me/onboarding/status ──────────────────────────────────────────

router.get("/me/onboarding/status", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT onboarding_started, onboarding_completed FROM users WHERE id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    res.json({
      started: rows[0].onboarding_started || false,
      completed: rows[0].onboarding_completed || false,
    });
  } catch (err) {
    console.error("[Auth] Onboarding status error:", err);
    res.status(500).json({ error: "Failed to fetch onboarding status." });
  }
});

// ─── GET /auth/me ────────────────────────────────────────────────────────────

router.get("/me", authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.status, u.email_verified, u.mfa_enabled,
              up.bio, up.title, up.timezone, up.location, up.pronouns, up.avatar_url
       FROM users u
       LEFT JOIN user_profiles up ON u.id = up.user_id
       WHERE u.id = $1`,
      [req.user!.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const user = rows[0];
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerified: user.email_verified,
      mfaEnabled: user.mfa_enabled,
      profile: {
        bio: user.bio,
        title: user.title,
        timezone: user.timezone,
        location: user.location,
        pronouns: user.pronouns,
        avatarUrl: user.avatar_url,
      },
    });
  } catch (err) {
    console.error("[Auth] Get profile error:", err);
    res.status(500).json({ error: "Failed to fetch profile." });
  }
});

// ─── PUT /auth/me ────────────────────────────────────────────────────────────

router.put("/me", authenticate, async (req: Request, res: Response) => {
  const { name, bio, title, timezone, location, pronouns } = req.body;

  try {
    await pool.query("BEGIN");

    if (name) {
      await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [name.trim(), req.user!.id]);
    }

    await pool.query(
      `INSERT INTO user_profiles (user_id, bio, title, timezone, location, pronouns)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         bio = COALESCE(EXCLUDED.bio, user_profiles.bio),
         title = COALESCE(EXCLUDED.title, user_profiles.title),
         timezone = COALESCE(EXCLUDED.timezone, user_profiles.timezone),
         location = COALESCE(EXCLUDED.location, user_profiles.location),
         pronouns = COALESCE(EXCLUDED.pronouns, user_profiles.pronouns),
         updated_at = NOW()`,
      [req.user!.id, bio, title, timezone, location, pronouns]
    );

    await pool.query(
      `INSERT INTO activity_log (user_id, action, changes) VALUES ($1, 'profile_updated', $2)`,
      [req.user!.id, JSON.stringify({ name: !!name, bio: !!bio, title: !!title })]
    );

    await pool.query("COMMIT");
    res.json({ message: "Profile updated." });
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    console.error("[Auth] Update profile error:", err);
    res.status(500).json({ error: "Failed to update profile." });
  }
});

export default router;
