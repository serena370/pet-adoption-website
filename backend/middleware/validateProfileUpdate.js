// Validation of the data submitted to the profile update (PUT /api/users/me and PUT /api/users/:id).
// Runs before userContoller.updateProfile, with the same rules as the registration
// (middleware/validateRegistration.js). Every field is optional - only the fields sent are changed:
//   name      trimmed, 1-100 characters, no < or >
//   email     trimmed and lower-cased, valid format, at most 100 characters
//   password  the NEW password, 6-72 characters (an empty password means "keep the current one")
// If anything is wrong it answers 400 VALIDATION_ERROR and the controller is never called.
// If everything is valid, req.body is replaced by the cleaned fields only, so anything else
// the browser sends (for example a "role") never reaches the controller.

const { RULES } = require('./validateRegistration');

// Returns { errors, data }: the error messages (empty when valid) and the cleaned fields to change
function checkProfileUpdate(body) {
    const errors = [];
    const data = {};
    const raw = body && typeof body === 'object' ? body : {};

    if (raw.name !== undefined) {
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (!name) {
            errors.push('Please enter your name');
        } else if (name.length > RULES.MAX_LENGTH) {
            errors.push(`Name must be at most ${RULES.MAX_LENGTH} characters`);
        } else if (RULES.FORBIDDEN_NAME_CHARS.test(name)) {
            errors.push('Name cannot contain < or > characters');
        }
        data.name = name;
    }

    if (raw.email !== undefined) {
        const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
        if (!email) {
            errors.push('Please enter your email');
        } else if (email.length > RULES.MAX_LENGTH || !RULES.EMAIL_PATTERN.test(email)) {
            errors.push('Please enter a valid email address');
        }
        data.email = email;
    }

    if (raw.password !== undefined && raw.password !== '') {
        const password = typeof raw.password === 'string' ? raw.password : '';
        if (password.length < RULES.MIN_PASSWORD_LENGTH) {
            errors.push(`Password must be at least ${RULES.MIN_PASSWORD_LENGTH} characters long`);
        } else if (Buffer.byteLength(password, 'utf8') > RULES.MAX_PASSWORD_LENGTH) {
            errors.push(`Password must be at most ${RULES.MAX_PASSWORD_LENGTH} characters long`);
        }
        data.password = password;
    }

    if (errors.length === 0 && Object.keys(data).length === 0) {
        errors.push('Nothing to update: send a new name, email or password');
    }

    return { errors, data };
}

// Express middleware
function validateProfileUpdate(req, res, next) {
    const { errors, data } = checkProfileUpdate(req.body);

    if (errors.length > 0) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: errors[0], errors });
    }

    req.body = data;
    next();
}

module.exports = { validateProfileUpdate, checkProfileUpdate };
