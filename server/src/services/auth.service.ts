import {
    createUserWithEmailPasswordInput,
    type CreateUserWithEmailPasswordInput,
    loginUserWithEmailPasswordInput,
    type LoginUserWithEmailPasswordInput,
    updateUserProfileInput,
    type UpdateUserProfileInput,
    forgotPasswordInput,
    type ForgotPasswordInput,
    resetPasswordInput,
    type ResetPasswordInput,
    loginUserWithGoogleInput,
    type LoginUserWithGoogleInput
} from "../types/auth.type.js";

import { db } from "../config/db.js";
import { usersTable } from "../db/schema.js";

import { and, eq, isNull } from "drizzle-orm";

import { TokenService } from "../config/jwt.js";
import type { Response } from "express";
import { EmailService } from "../config/email.js";
import { deleteAvatar, uploadAvatar } from "../config/avatar.js"
import { googleOAuth2Client } from "../config/google.auth.js"
import { env } from "../env.js";
import { baseAuthCookieOptions } from "../config/cookie.js";
import { logger } from "../config/logger.js";
import {
    AppError,
    ConflictError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
    hashDiagnosticId,
    redactEmail,
} from "../errors/app.errors.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcrypt";

export class AuthService {
    private readonly ACCESS_TOKEN_COOKIE_NAME = "accessToken";

    // Pre-computed bcrypt dummy hash for constant-time comparison against nonexistent users
    // to eliminate timing side-channels that leak email existence.
    private static readonly DUMMY_HASH = "$2b$12$e80yq7/7fUuJ2G5m1Kx1eO5Bq0W3rS9o5nJ6uK8g2Z1b0e3m9vWyi";

    // Cookie attributes are environment-driven (see config/cookie.ts) so the
    // same code path works on localhost, custom production domains, Render, and
    // preview deployments without hardcoding.
    private getCookieOptions(expiresIn: number) {
        return {
            ...baseAuthCookieOptions(),
            maxAge: expiresIn * 1000,
        };
    }

    private emailService = new EmailService();

    private tokenService = new TokenService();

    private async findByEmail(email: string) {
        const user = await db.select().from(usersTable).where(eq(usersTable.email, email.trim().toLowerCase()))
        return user[0] ?? null;
    }

    private async findById(id: string) {
        const user = await db.select().from(usersTable).where(eq(usersTable.id, id))
        return user[0] ?? null;
    }

    private async hashPassword(password: string) {
        return bcrypt.hash(password, 12);
    }

    private passwordFingerprint(passwordHash?: string | null): string {
        return createHmac("sha256", env.JWT_PASSWORD_RESET_SECRET)
            .update(passwordHash ?? "no-password")
            .digest("hex");
    }

    private verifyPasswordFingerprint(
        expectedFp: string,
        providedFp: unknown
    ): boolean {
        if (
            typeof providedFp !== "string" ||
            !/^[0-9a-f]{64}$/i.test(providedFp) ||
            providedFp.length !== expectedFp.length
        ) {
            return false;
        }
        return timingSafeEqual(
            Buffer.from(expectedFp, "utf8"),
            Buffer.from(providedFp.toLowerCase(), "utf8")
        );
    }

    private async verifyPassword(
        password: string,
        hash: string
    ) {
        return bcrypt.compare(password, hash);
    }

    private async uploadProfileImage(profileImage?: string) {
        if (!profileImage) {
            return {
                profileImageUrl: undefined,
                profileImagePublicId: undefined,
            };
        }

        const {
            url,
            publicId,
        } = await uploadAvatar(profileImage);

        return {
            profileImageUrl: url,
            profileImagePublicId: publicId,
        };
    }

    public setAuthCookies(
        res: Response,
        accessToken: string,
    ) {
        const cookieOptions = this.getCookieOptions(60 * 60 * 24 * 7);
        // Clear any stale host-only cookie on the API origin when issuing a
        // shared-domain cookie so browsers never send duplicate accessToken
        // cookies (where cookie-parser would pick the older first cookie).
        if (cookieOptions.domain) {
            const { domain: _ignored, ...hostOnlyOptions } = baseAuthCookieOptions();
            res.clearCookie(this.ACCESS_TOKEN_COOKIE_NAME, hostOnlyOptions);
        }
        // 7 days
        res.cookie(
            this.ACCESS_TOKEN_COOKIE_NAME,
            accessToken,
            cookieOptions
        );
        logger.info("Issued auth session cookie", {
            cookieDomainSet: Boolean(cookieOptions.domain),
            sameSite: cookieOptions.sameSite,
            secure: cookieOptions.secure,
        });
    }

    public clearAuthCookies(res: Response) {
        // clearCookie only removes the cookie when its attributes (domain,
        // path, secure, sameSite) match those used when setting it. Clearing
        // both shared-domain and host-only variants ensures logout and session
        // invalidation always remove legacy cookies too.
        const base = baseAuthCookieOptions();
        res.clearCookie(this.ACCESS_TOKEN_COOKIE_NAME, base);
        if (base.domain) {
            const { domain: _ignored, ...hostOnlyOptions } = base;
            res.clearCookie(this.ACCESS_TOKEN_COOKIE_NAME, hostOnlyOptions);
        }
    }

    public async createUserWithEmailPassword(input: CreateUserWithEmailPasswordInput) {
        const {
            fullName,
            email,
            password,
            profileImage,
        } = await createUserWithEmailPasswordInput.parseAsync(input);

        const normalizedEmail = email.trim().toLowerCase();
        const existingUser = await this.findByEmail(normalizedEmail);

        if (existingUser) {
            throw new ConflictError("An account with this email already exists");
        }

        const {
            profileImageUrl,
            profileImagePublicId,
        } = await this.uploadProfileImage(
            profileImage
        );

        const passwordHash = await this.hashPassword(password);

        const insertedUsers = await db.insert(usersTable).values({
            fullName: fullName.trim(),
            email: normalizedEmail,
            profileImageUrl,
            profileImagePublicId,
            passwordHash,
            emailVerified: true,
        }).returning({
            id: usersTable.id,
            fullName: usersTable.fullName,
            email: usersTable.email,
            profileImageUrl: usersTable.profileImageUrl,
            emailVerified: usersTable.emailVerified,
        });

        const user = insertedUsers[0];

        if (!user) {
            throw new AppError("Failed to create user", 500, "CREATE_USER_FAILED");
        }

        // Send verification/welcome email if email service is configured; do not fail registration on email send blips
        try {
            const verificationToken =
                this.tokenService.generateEmailVerificationToken(
                    user.id
                );

            await this.emailService.sendVerificationEmail(
                user.email,
                user.fullName,
                verificationToken
            );
        } catch (emailError) {
            logger.warn("Could not send verification email", {
                userId: user.id,
                error: emailError instanceof Error ? emailError.message : "Unknown error",
            });
        }

        const accessToken = this.tokenService.generateAccessToken(user.id);

        return {
            user: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                profileImageUrl: user.profileImageUrl,
                emailVerified: user.emailVerified,
            },
            accessToken,
        };
    }

    public async verifyEmail(token: string) {
        const payload =
            this.tokenService.verifyEmailVerificationToken(
                token
            );

        const user = await this.findById(
            payload.userId
        );

        if (!user) {
            throw new NotFoundError("User not found");
        }

        if (user.emailVerified) {
            return {
                success: true,
                message: "Email already verified",
            };
        }

        await db.update(usersTable).set({
            emailVerified: true
        }).where(eq(usersTable.id, user.id))

        try {
            await this.emailService.sendWelcomeEmail(
                user.email,
                user.fullName
            );
        } catch (emailError) {
            logger.warn("Could not send welcome email", {
                userId: user.id,
                error: emailError instanceof Error ? emailError.message : "Unknown error",
            });
        }

        return {
            success: true,
            message: "Email verified successfully",
        };
    }

    public async loginUserWithEmailPassword(input: LoginUserWithEmailPasswordInput) {
        const validatedInput =
            await loginUserWithEmailPasswordInput.parseAsync(
                input
            );

        const normalizedEmail = validatedInput.email.trim().toLowerCase();
        const user = await this.findByEmail(normalizedEmail);

        if (!user || !user.passwordHash) {
            // Constant-time dummy verify to prevent timing-based user enumeration
            await this.verifyPassword(validatedInput.password, AuthService.DUMMY_HASH).catch(() => false);
            throw new UnauthorizedError("Invalid email or password");
        }

        const isValidPassword =
            await this.verifyPassword(
                validatedInput.password,
                user.passwordHash
            );

        if (!isValidPassword) {
            throw new UnauthorizedError("Invalid email or password");
        }

        await db.update(usersTable).set({
            lastLoginAt: new Date(),
        }).where(eq(usersTable.id, user.id))

        const accessToken =
            this.tokenService.generateAccessToken(
                user.id
            );

        return {
            user: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                profileImageUrl:
                    user.profileImageUrl,
                emailVerified:
                    user.emailVerified,
            },
            accessToken,
        };
    }

    public async getUserById(userId: string) {
        try {
            const users = await db
                .select({
                    id: usersTable.id,
                    fullName: usersTable.fullName,
                    email: usersTable.email,
                    lastLogin: usersTable.lastLoginAt,
                    createdAt: usersTable.createdAt,
                })
                .from(usersTable)
                .where(eq(usersTable.id, userId));

            return users.length > 0 ? users[0] : null;
        } catch (error) {
            throw error;
        }
    }

    public async updateUserProfile(userId: string, input: UpdateUserProfileInput) {
        const validatedInput =
            await updateUserProfileInput.parseAsync(
                input
            );

        const existingUser =
            await this.findById(
                userId
            );

        if (!existingUser) {
            throw new NotFoundError("User not found");
        }

        let profileImageUrl =
            existingUser.profileImageUrl ?? undefined;

        let profileImagePublicId =
            existingUser.profileImagePublicId ?? undefined;

        if (validatedInput.profileImage) {
            if (
                existingUser.profileImagePublicId
            ) {
                await deleteAvatar(
                    existingUser.profileImagePublicId
                );
            }

            const uploadedImage =
                await uploadAvatar(
                    validatedInput.profileImage
                );

            profileImageUrl =
                uploadedImage.url;

            profileImagePublicId =
                uploadedImage.publicId;

        }

        const [updatedUser] =
            await db
                .update(usersTable)
                .set({
                    fullName: validatedInput.fullName,
                    profileImagePublicId: profileImagePublicId,
                    profileImageUrl: profileImageUrl
                })
                .where(eq(usersTable.id, userId))
                .returning({
                    id: usersTable.id,
                    fullName: usersTable.fullName,
                    profileImageUrl: usersTable.profileImageUrl,
                });

        return { user: updatedUser };
    }

    public async forgotPassword(input: ForgotPasswordInput) {
        const validatedInput =
            await forgotPasswordInput.parseAsync(
                input
            );

        const normalizedEmail = validatedInput.email.trim().toLowerCase();
        const user =
            await this.findByEmail(
                normalizedEmail
            );

        // Always return success to prevent user enumeration
        if (!user) {
            return {
                success: true,
                message: "If an account exists with this email, a password reset link has been sent.",
            };
        }

        try {
            const resetToken =
                this.tokenService.generatePasswordResetToken(
                    user.id,
                    this.passwordFingerprint(user.passwordHash)
                );

            await this.emailService.sendForgotPasswordEmail(
                user.email,
                user.fullName,
                resetToken
            );
        } catch (emailError) {
            logger.warn("Could not send password reset email", {
                userId: user.id,
                error: emailError instanceof Error ? emailError.message : "Unknown error",
            });
        }

        return {
            success: true,
            message: "If an account exists with this email, a password reset link has been sent.",
        };
    }

    public async resetPassword(input: ResetPasswordInput) {
        const validatedInput =
            await resetPasswordInput.parseAsync(
                input
            );

        const payload =
            this.tokenService.verifyPasswordResetToken(
                validatedInput.token
            );

        const user =
            await this.findById(
                payload.userId
            );

        if (!user) {
            throw new NotFoundError("User not found");
        }

        if (
            !this.verifyPasswordFingerprint(
                this.passwordFingerprint(user.passwordHash),
                payload.fp
            )
        ) {
            throw new UnauthorizedError(
                "This password reset link is invalid, expired, or has already been used. Please request a new one."
            );
        }

        const passwordHash = await this.hashPassword(validatedInput.newPassword);
        const hashCondition =
            user.passwordHash === null
                ? isNull(usersTable.passwordHash)
                : eq(usersTable.passwordHash, user.passwordHash);

        const updatedUsers = await db
            .update(usersTable)
            .set({ passwordHash })
            .where(and(eq(usersTable.id, user.id), hashCondition))
            .returning({ id: usersTable.id });

        if (updatedUsers.length === 0) {
            throw new UnauthorizedError(
                "This password reset link is invalid, expired, or has already been used. Please request a new one."
            );
        }

        return {
            success: true,
            message:
                "Password reset successfully",
        };
    }

    public async loginUserWithGoogle(input: LoginUserWithGoogleInput) {
        if (!env.GOOGLE_OAUTH_CLIENT_ID?.trim()) {
            throw new AppError(
                "Google OAuth is not configured on this server",
                503,
                "INTEGRATION_NOT_CONFIGURED"
            );
        }

        const validatedInput =
            await loginUserWithGoogleInput.parseAsync(
                input
            );

        let ticket;
        try {
            ticket = await googleOAuth2Client.verifyIdToken({
                idToken: validatedInput.idToken,
                audience: env.GOOGLE_OAUTH_CLIENT_ID,
            });
        } catch (verifyError) {
            logger.warn("Google ID token verification failed", {
                reason: verifyError instanceof Error ? verifyError.message : "Unknown error",
            });
            throw new UnauthorizedError("Invalid or expired Google credential");
        }

        const payload = ticket.getPayload();

        if (!payload?.email) {
            throw new UnauthorizedError("Invalid Google account");
        }

        if (payload.email_verified === false) {
            logger.warn("Rejected unverified Google account sign-in", {
                subHash: hashDiagnosticId(payload.sub),
                redactedEmail: redactEmail(payload.email),
            });
            throw new UnauthorizedError("Google account email is not verified");
        }

        const normalizedEmail = payload.email.trim().toLowerCase();
        let user = await this.findByEmail(normalizedEmail);
        const matchedExistingUser = Boolean(user);

        if (!user) {
            const [newUser] = await db
                .insert(usersTable)
                .values({
                    fullName:
                        payload.name ?? "Google User",
                    email: normalizedEmail,
                    profileImageUrl:
                        payload.picture,
                    emailVerified: true,
                    lastLoginAt: new Date(),
                })
                .returning();

            user = newUser ?? null;
        } else {
            // Account linking: User registered via Email/Password or previously with Google.
            // Google has cryptographically verified ownership of this email.
            // Safely mark verified and update profile picture if not already set, preserving passwordHash!
            const nextPicture = user.profileImageUrl ?? payload.picture ?? null;
            await db
                .update(usersTable)
                .set({
                    emailVerified: true,
                    profileImageUrl: nextPicture,
                    lastLoginAt: new Date(),
                })
                .where(eq(usersTable.id, user.id));
            user = {
                ...user,
                emailVerified: true,
                profileImageUrl: nextPicture,
            };
        }

        if (!user) {
            throw new AppError("Failed to create or retrieve Google user", 500, "GOOGLE_AUTH_FAILED");
        }

        logger.info("Google OAuth identity resolved", {
            subHash: hashDiagnosticId(payload.sub),
            redactedEmail: redactEmail(normalizedEmail),
            emailVerified: payload.email_verified ?? null,
            matchedExistingUser,
            issuedUserId: user.id,
        });

        const accessToken =
            this.tokenService.generateAccessToken(
                user.id
            );

        return {
            user: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                profileImageUrl:
                    user.profileImageUrl,
                emailVerified:
                    user.emailVerified,
            },
            accessToken,
        };
    }

    public async logoutUser(res: Response) {
        this.clearAuthCookies(res);

        return {
            success: true,
            message: "Logged out successfully",
        };
    }
}
