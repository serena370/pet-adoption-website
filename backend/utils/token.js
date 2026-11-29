// JWT login tokens: created at login (generateToken) and checked on every protected request (verifyToken).
//
// Token contents (payload):
//   id, role  → used by the controllers (req.user.id, req.user.role)
//   sub       → the user id (standard "subject" claim)
//   iss, aud  → who made the token / who it is for, checked when the token comes back
//   iat, exp  → issued-at and expiry times (seconds)
// Signed with HS256 and JWT_SECRET from backend/.env. Only HS256 is accepted when checking,
// so a token signed with another algorithm (or with "none") is refused.

const jwt = require('jsonwebtoken');

const ALGORITHM = 'HS256';
const ISSUER = 'pet-adoption-api';
const AUDIENCE = 'pet-adoption-web';
const DEFAULT_EXPIRES_IN = '1h';
const EXPIRES_IN_PATTERN = /^\d+[smhd]$/;   // e.g. 30m, 1h, 7d
const MIN_SECRET_LENGTH = 32;               // HS256 needs a long random secret

function getSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET is not set in backend/.env');
    }
    return secret;
}

// Token lifetime, optionally set with JWT_EXPIRES_IN in backend/.env (e.g. 30m, 2h, 1d); otherwise 1 hour
function getExpiresIn() {
    const value = (process.env.JWT_EXPIRES_IN || '').trim();
    return EXPIRES_IN_PATTERN.test(value) ? value : DEFAULT_EXPIRES_IN;
}

// Creates the token for a logged-in user ({ id, role } at least)
function generateToken(user) {
    if (!user || user.id === undefined || user.id === null || !user.role) {
        throw new TypeError('generateToken needs a user with an id and a role');
    }
    return jwt.sign({ id: user.id, role: user.role }, getSecret(), {
        algorithm: ALGORITHM,
        expiresIn: getExpiresIn(),
        issuer: ISSUER,
        audience: AUDIENCE,
        subject: String(user.id)
    });
}

// Checks a token and returns its payload; throws when it is invalid or expired
// (error.name is 'TokenExpiredError' for an expired token, 'JsonWebTokenError' otherwise)
function verifyToken(token) {
    return jwt.verify(token, getSecret(), {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: AUDIENCE
    });
}

// When the token expires, as an ISO date (sent to the browser with the token)
function getTokenExpiry(token) {
    const decoded = jwt.decode(token);
    return decoded && typeof decoded.exp === 'number' ? new Date(decoded.exp * 1000).toISOString() : null;
}

// Problems with the JWT settings, checked when the server starts
function checkJwtConfig() {
    const problems = [];
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        problems.push('JWT_SECRET is not set in backend/.env: nobody will be able to log in.');
    } else if (secret.length < MIN_SECRET_LENGTH) {
        problems.push(`JWT_SECRET is shorter than ${MIN_SECRET_LENGTH} characters: use a long random value.`);
    }
    const expiresIn = (process.env.JWT_EXPIRES_IN || '').trim();
    if (expiresIn && !EXPIRES_IN_PATTERN.test(expiresIn)) {
        problems.push(`JWT_EXPIRES_IN "${expiresIn}" is not valid (examples: 30m, 1h, 1d); using ${DEFAULT_EXPIRES_IN}.`);
    }
    return problems;
}

module.exports = {
    generateToken,
    verifyToken,
    getTokenExpiry,
    getExpiresIn,
    checkJwtConfig,
    ALGORITHM,
    ISSUER,
    AUDIENCE
};
