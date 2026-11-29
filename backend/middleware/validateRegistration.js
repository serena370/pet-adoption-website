// Validation of the data submitted to POST /api/auth/register.
// Runs before authController.register: if anything is wrong it answers 400 and the
// controller is never called; if everything is valid it replaces req.body with the
// cleaned values (trimmed name, trimmed lower-case email) and calls next().

const RULES = {
    MAX_LENGTH: 100,          // users.name and users.email are VARCHAR(100)
    MIN_PASSWORD_LENGTH: 6,
    MAX_PASSWORD_LENGTH: 72,  // bcrypt only uses the first 72 bytes of a password
    EMAIL_PATTERN: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    FORBIDDEN_NAME_CHARS: /[<>]/  // names are shown inside HTML on the requests page
};

// Returns { errors, data }: a list of error messages (empty when valid) and the cleaned values
function checkRegistration(body) {
    const errors = [];
    const raw = body && typeof body === 'object' ? body : {};

    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
    const password = typeof raw.password === 'string' ? raw.password : '';

    if (!name || !email || !password) {
        errors.push('All fields are required');
    }

    if (name) {
        if (name.length > RULES.MAX_LENGTH) {
            errors.push(`Name must be at most ${RULES.MAX_LENGTH} characters`);
        }
        if (RULES.FORBIDDEN_NAME_CHARS.test(name)) {
            errors.push('Name cannot contain < or > characters');
        }
    }

    if (email && (email.length > RULES.MAX_LENGTH || !RULES.EMAIL_PATTERN.test(email))) {
        errors.push('Please enter a valid email address');
    }

    if (password) {
        if (password.length < RULES.MIN_PASSWORD_LENGTH) {
            errors.push(`Password must be at least ${RULES.MIN_PASSWORD_LENGTH} characters long`);
        } else if (Buffer.byteLength(password, 'utf8') > RULES.MAX_PASSWORD_LENGTH) {
            errors.push(`Password must be at most ${RULES.MAX_PASSWORD_LENGTH} characters long`);
        }
    }

    return { errors, data: { name, email, password } };
}

// Express middleware
function validateRegistration(req, res, next) {
    const { errors, data } = checkRegistration(req.body);

    if (errors.length > 0) {
        return res.status(400).json({ success: false, message: errors[0], errors });
    }

    req.body = data;   // only the expected fields continue (e.g. a "role" sent by the client is dropped)
    next();
}

module.exports = { validateRegistration, checkRegistration, RULES };
