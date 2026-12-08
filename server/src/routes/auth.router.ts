import { Router } from 'express';
import { AuthController } from '../controllers/auth.controllers.js';
import { verifyAccessToken, requireUserId } from '../middleware/auth.middleware.js';
import { asyncHandler, validate } from '../middleware/validate.middleware.js';
import { rateLimit } from '../middleware/rate-limit.middleware.js';
import {
    createUserWithEmailPasswordInput,
    loginUserWithEmailPasswordInput,
    forgotPasswordInput,
    resetPasswordInput,
    loginUserWithGoogleInput,
    updateUserProfileInput,
} from '../types/auth.type.js';

const router = Router();
const authController = new AuthController();

// Dedicated rate limiter for sensitive authentication endpoints:
// max 20 attempts per 15 minutes per IP to prevent brute-force attacks
const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
});

// Public routes
router.post(
    '/google',
    validate({ body: loginUserWithGoogleInput }),
    asyncHandler((req, res) => authController.loginUserWithGoogle(req, res))
);

router.post(
    '/register',
    authRateLimit,
    validate({ body: createUserWithEmailPasswordInput }),
    asyncHandler((req, res) => authController.createUserWithEmailAndPassword(req, res))
);

router.post(
    '/login',
    authRateLimit,
    validate({ body: loginUserWithEmailPasswordInput }),
    asyncHandler((req, res) => authController.loginUserWithEmailAndPassword(req, res))
);

router.post(
    '/forgot-password',
    authRateLimit,
    validate({ body: forgotPasswordInput }),
    asyncHandler((req, res) => authController.forgotPassword(req, res))
);

router.post(
    '/reset-password',
    authRateLimit,
    validate({ body: resetPasswordInput }),
    asyncHandler((req, res) => authController.resetPassword(req, res))
);

router.get(
    '/verify-email',
    asyncHandler((req, res) => authController.verifyEmail(req, res))
);

// Protected routes
// Logout must always clear auth cookies even if the existing accessToken is
// expired, malformed, or signed with a rotated secret (CSRF still applies).
router.post(
    '/logout',
    asyncHandler((req, res) => authController.logout(req, res))
);

router.put(
    '/update-profile',
    verifyAccessToken,
    requireUserId,
    validate({ body: updateUserProfileInput }),
    asyncHandler((req, res) => authController.updateUserProfile(req, res))
);

router.get(
    '/me',
    verifyAccessToken,
    requireUserId,
    asyncHandler((req, res) => authController.getCurrentUser(req, res))
);

export const authRoutes = router;
