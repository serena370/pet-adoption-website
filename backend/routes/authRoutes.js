const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { validateRegistration } = require('../middleware/validateRegistration');
const { loginRateLimiter } = require('../middleware/loginRateLimiter');

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: User registration and login
 */

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - password
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 100
 *                 description: Trimmed; cannot contain < or >
 *                 example: "Swagger test"
 *               email:
 *                 type: string
 *                 format: email
 *                 maxLength: 100
 *                 description: Trimmed and saved in lower case
 *                 example: "swagger@example.com"
 *               password:
 *                 type: string
 *                 minLength: 6
 *                 maxLength: 72
 *                 example: "SecurePassword123"
 *     responses:
 *       201:
 *         description: User stored in the database (role is always "adopter"; the password is never returned)
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               message: "User registered successfully"
 *               user: { id: 12, name: "Swagger test", email: "swagger@example.com", role: "adopter", createdAt: "2026-11-23T19:40:00.000Z" }
 *       400:
 *         description: >
 *           Invalid data: a missing field, an invalid email, a name or email longer than 100 characters,
 *           a name containing < or >, or a password shorter than 6 or longer than 72 characters.
 *           "message" is the first problem, "errors" lists all of them.
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Please enter a valid email address"
 *               errors: ["Please enter a valid email address", "Password must be at least 6 characters long"]
 *       409:
 *         description: Email already in use
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Email already in use"
 *       500:
 *         description: Server error
 */
router.post('/register', validateRegistration, authController.register);

/**
 * @swagger
 * /api/auth/check-email:
 *   get:
 *     summary: Check whether an email is still available for registration
 *     tags: [Auth]
 *     parameters:
 *       - in: query
 *         name: email
 *         required: true
 *         schema:
 *           type: string
 *           format: email
 *         example: "swagger@example.com"
 *     responses:
 *       200:
 *         description: >
 *           "available" is false when an account already uses this email
 *           (upper/lower case is ignored)
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               email: "swagger@example.com"
 *               available: false
 *       400:
 *         description: Missing or invalid email
 *       500:
 *         description: Server error
 */
router.get('/check-email', authController.checkEmail);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login a user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: "swagger@example.com"
 *               password:
 *                 type: string
 *                 example: "SecurePassword123"
 *     responses:
 *       200:
 *         description: Successful login, returns JWT token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 token:
 *                   type: string
 *                   example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *       400:
 *         description: Email or password missing, or the body is not valid JSON (code INVALID_JSON)
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               code: "MISSING_FIELDS"
 *               message: "Email and password are required"
 *       401:
 *         description: Unknown email or wrong password (same answer for both)
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               code: "INVALID_CREDENTIALS"
 *               message: "Invalid email or password"
 *       429:
 *         description: >
 *           Too many failed logins (5 for the same email from the same computer, or 20 from the same
 *           computer, within 15 minutes). The Retry-After header and "retryAfter" give the wait in seconds.
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               code: "TOO_MANY_ATTEMPTS"
 *               message: "Too many failed login attempts. Please try again in 15 minutes."
 *               retryAfter: 900
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               code: "SERVER_ERROR"
 *               message: "Server error. Please try again later."
 */
router.post('/login', loginRateLimiter, authController.login);

module.exports = router;
