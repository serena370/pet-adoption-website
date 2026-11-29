// Password hashing for the whole backend (registration, login, profile update).
// Passwords are never stored or logged in plain text: only the bcrypt hash is saved in users.password.
//
// A bcrypt hash looks like  $2b$10$<22-char salt><31-char hash>  (60 characters):
//   2b = bcrypt version, 10 = cost (salt rounds), then a random salt and the hash itself.
// Because the salt is random, hashing the same password twice gives two different hashes;
// bcrypt.compare() reads the salt back from the stored hash to check a password.

const bcrypt = require('bcrypt');

const DEFAULT_SALT_ROUNDS = 10;   // each extra round doubles the time needed to hash (and to brute-force)
const MIN_SALT_ROUNDS = 10;
const MAX_SALT_ROUNDS = 14;

// Cost factor, optionally set with BCRYPT_SALT_ROUNDS in backend/.env (10 to 14; anything else → 10)
function getSaltRounds() {
    const rounds = Number(process.env.BCRYPT_SALT_ROUNDS);
    return Number.isInteger(rounds) && rounds >= MIN_SALT_ROUNDS && rounds <= MAX_SALT_ROUNDS
        ? rounds
        : DEFAULT_SALT_ROUNDS;
}

// Returns the bcrypt hash to store in the database
async function hashPassword(plainPassword) {
    if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
        throw new TypeError('Password must be a non-empty string');
    }
    return bcrypt.hash(plainPassword, getSaltRounds());
}

// True when value has the shape of a bcrypt hash ($2a$/$2b$/$2y$, 2-digit cost, 53 characters of salt + hash)
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
function isBcryptHash(value) {
    return typeof value === 'string' && BCRYPT_HASH_PATTERN.test(value);
}

// True when a stored hash was made with fewer salt rounds than the current setting
// (e.g. after BCRYPT_SALT_ROUNDS was raised), so it should be re-hashed at the next successful login
function needsRehash(storedHash) {
    if (!isBcryptHash(storedHash)) return false;
    const rounds = parseInt(storedHash.split('$')[2], 10);
    return rounds < getSaltRounds();
}

// True when plainPassword matches the stored hash; false otherwise (including a missing or malformed hash)
async function verifyPassword(plainPassword, storedHash) {
    if (typeof plainPassword !== 'string' || typeof storedHash !== 'string' || storedHash.length === 0) {
        return false;
    }
    try {
        return await bcrypt.compare(plainPassword, storedHash);
    } catch (err) {
        return false;
    }
}

module.exports = { hashPassword, verifyPassword, isBcryptHash, needsRehash, getSaltRounds, DEFAULT_SALT_ROUNDS };
