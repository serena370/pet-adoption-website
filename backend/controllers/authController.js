const userModel = require('../models/userModel');
const { generateToken, getTokenExpiry } = require('../utils/token');
const { hashPassword } = require('../utils/password');
const { verifyCredentials } = require('../services/credentials');
const { RULES } = require('../middleware/validateRegistration');

// Check email uniqueness before registering
// GET /api/auth/check-email?email=someone@example.com  →  { success, email, available }
// Used by the register page as soon as the user leaves the email field.
async function checkEmail(req, res) {
    try {
        const email = typeof req.query?.email === 'string' ? req.query.email.trim().toLowerCase() : '';

        if (!email || email.length > RULES.MAX_LENGTH || !RULES.EMAIL_PATTERN.test(email)) {
            return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
        }

        const taken = await userModel.isEmailTaken(email);
        return res.status(200).json({ success: true, email, available: !taken });
    } catch (err) {
        console.error('Error checking email:', err);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
}

// Register new user
// POST /api/auth/register  body: { name, email, password }
// The body is checked and cleaned first by middleware/validateRegistration.js (see routes/authRoutes.js),
// so here name/email/password are already valid. Every new account gets the role "adopter".
async function register(req, res) {
    try {
        const { name, email, password } = req.body;

        // 1. Refuse an email that is already registered (same check as GET /api/auth/check-email)
        if (await userModel.isEmailTaken(email)) {
            return res.status(409).json({ success: false, message: 'Email already in use' });
        }

        // 2. Hash the password with bcrypt (the plain password is never stored)
        const hashedPassword = await hashPassword(password);

        // 3. Store the user in the database (returns the saved row, without the password)
        const user = await userModel.createUser(name, email, hashedPassword);

        return res.status(201).json({
            success: true,
            message: 'User registered successfully',
            user
        });
    } catch (err) {
        // Two sign-ups with the same email at the same moment: the UNIQUE key on users.email stops the second one
        if (err && err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Email already in use' });
        }
        console.error('Error registering user:', err);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
}

// Login errors: every error answer has the same shape { success: false, code, message }
// so the login page can show the right message for each case.
const LOGIN_ERRORS = {
    MISSING_FIELDS: { status: 400, message: 'Email and password are required' },
    INVALID_CREDENTIALS: { status: 401, message: 'Invalid email or password' },
    SERVER_ERROR: { status: 500, message: 'Server error. Please try again later.' }
};

function sendLoginError(res, code) {
    const { status, message } = LOGIN_ERRORS[code];
    return res.status(status).json({ success: false, code, message });
}

// Login user
// POST /api/auth/login  body: { email, password }
async function login(req, res) {
    try {
        const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';

        if (!email || !password) {
            return sendLoginError(res, 'MISSING_FIELDS');
        }

        // Check the email + password (services/credentials.js). Same answer for "unknown email"
        // and "wrong password": the message does not say which part was wrong.
        const user = await verifyCredentials(email, password);
        if (!user) {
            return sendLoginError(res, 'INVALID_CREDENTIALS');
        }

        // Create the login token (utils/token.js); a missing JWT_SECRET throws and ends in the 500 below
        const token = generateToken(user);

        return res.status(200).json({
            success: true,
            message: 'Login successful',
            token,
            expiresAt: getTokenExpiry(token),
            user   // { id, name, email, role } - never the password
        });
    } catch (err) {
        console.error('Error during login:', err);
        return sendLoginError(res, 'SERVER_ERROR');
    }
}

module.exports = { register, login, checkEmail };