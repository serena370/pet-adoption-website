// Credential verification for login: is this email + password a real account?
//
// verifyCredentials(email, password) returns the user (without the password) when both are right,
// or null when the email is unknown OR the password is wrong (the caller cannot tell which).
//
// - Timing: for an unknown email a bcrypt comparison is still done (against a dummy hash), so the
//   answer takes about as long as for a wrong password and the response time does not reveal
//   whether an email has an account.
// - Upgrade: when the right password's hash was made with fewer salt rounds than the current
//   setting (BCRYPT_SALT_ROUNDS), it is re-hashed and saved. A failure there does not block the login.

const userModel = require('../models/userModel');
const { hashPassword, verifyPassword, needsRehash } = require('../utils/password');

// A real bcrypt hash of a random value, made once (with the current salt rounds) and reused
let dummyHashPromise = null;
function getDummyHash() {
    if (!dummyHashPromise) {
        dummyHashPromise = hashPassword(`no-such-user-${Math.random()}-${Date.now()}`);
    }
    return dummyHashPromise;
}

function toPublicUser(row) {
    return { id: row.user_id, name: row.name, email: row.email, role: row.role };
}

async function verifyCredentials(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return null;
    }

    const user = await userModel.getUserByEmail(email.trim());

    if (!user) {
        await verifyPassword(password, await getDummyHash());   // same work as a real check
        return null;
    }

    const passwordIsRight = await verifyPassword(password, user.password);
    if (!passwordIsRight) {
        return null;
    }

    if (needsRehash(user.password)) {
        try {
            await userModel.updatePasswordHash(user.user_id, await hashPassword(password));
        } catch (err) {
            console.error('Could not upgrade the password hash for user', user.user_id, err);
        }
    }

    return toPublicUser(user);
}

module.exports = { verifyCredentials };
