const db = require('../db');
const { isBcryptHash } = require('../utils/password');

// Columns that are safe to send back to the browser (never the password hash)
const PUBLIC_COLUMNS = 'user_id, name, email, role, created_at';

// Store a new user in the users table and return the saved row (without the password).
// - passwordHash must be a bcrypt hash (see utils/password.js): a plain password is refused,
//   so it can never end up in the database by mistake.
// - New accounts are always adopters; created_at is filled in by MySQL.
// - A duplicate email is rejected by the UNIQUE key on users.email (error code ER_DUP_ENTRY).
async function createUser(name, email, passwordHash) {
    if (!isBcryptHash(passwordHash)) {
        throw new Error('createUser expects a bcrypt hash, not a plain password');
    }

    const role = 'adopter';
    const insertSql = 'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)';
    const [result] = await db.query(insertSql, [name, email, passwordHash, role]);

    // Read the row back to return exactly what was stored
    const [rows] = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE user_id = ?`, [result.insertId]);
    const saved = rows[0];

    return {
        id: saved.user_id,
        name: saved.name,
        email: saved.email,
        role: saved.role,
        createdAt: saved.created_at
    };
}

// Get users by email
async function getUserByEmail(email) {
    const sql = 'SELECT * FROM users WHERE email = ?';
    const [rows] = await db.query(sql, [email]);
    return rows[0];
}

// Replace a user's stored password hash (used to upgrade old hashes at login).
// Like createUser, it refuses anything that is not a bcrypt hash.
async function updatePasswordHash(userId, passwordHash) {
    if (!isBcryptHash(passwordHash)) {
        throw new Error('updatePasswordHash expects a bcrypt hash, not a plain password');
    }
    const [result] = await db.query('UPDATE users SET password = ? WHERE user_id = ?', [passwordHash, userId]);
    return result.affectedRows === 1;
}

// Email uniqueness: true when an account already uses this email.
// The users.email column has a UNIQUE key and a case-insensitive collation,
// so "Elie@Example.com" and "elie@example.com" count as the same email.
async function isEmailTaken(email) {
    const sql = 'SELECT 1 FROM users WHERE email = ? LIMIT 1';
    const [rows] = await db.query(sql, [email]);
    return rows.length > 0;
}

// Email uniqueness for a profile change: true when ANOTHER account (not userId) already uses
// this email. The user's own current email does not count, and upper/lower case is ignored
// (case-insensitive collation, like isEmailTaken).
async function isEmailTakenByOther(email, userId) {
    const sql = 'SELECT 1 FROM users WHERE email = ? AND user_id <> ? LIMIT 1';
    const [rows] = await db.query(sql, [email, userId]);
    return rows.length > 0;
}

const getUserById = async (user_id) => {
  const [rows] = await db.query('SELECT * FROM users WHERE user_id = ?', [user_id]);
  return rows[0];
};

// // Get all users
// async function getAllUsers() {
//     const sql = 'SELECT user_id, name, email, role FROM users ';
//     const [rows] = await db.query(sql);
//     return rows;
// }


// // Delete user by ID
// async function deleteUser(userId) {
//   await db.query("DELETE FROM users WHERE user_id = ?", [userId]);
// }

// The user as the browser may see it (never the password hash)
function toPublicUser(row) {
    return { id: row.user_id, name: row.name, email: row.email, role: row.role, createdAt: row.created_at };
}

// Profile of one user, without the password, or null when the user does not exist
async function getPublicUserById(userId) {
    const [rows] = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE user_id = ?`, [userId]);
    return rows[0] ? toPublicUser(rows[0]) : null;
}

// Save profile changes for one user and return the updated profile (without the password),
// or null when no user has this id. Only the fields present in `changes` are written:
//   name  → users.name
//   email        → users.email (already trimmed and lower-cased by the caller)
//   passwordHash → users.password (the bcrypt hash of the new password, see utils/password.js)
// Like createUser and updatePasswordHash, a passwordHash that is not a bcrypt hash is refused,
// so a plain password can never be stored by mistake.
async function updateProfile(userId, changes = {}) {
    const fields = [];
    const values = [];

    if (changes.name !== undefined) {
        fields.push('name = ?');
        values.push(changes.name);
    }
    if (changes.email !== undefined) {
        fields.push('email = ?');
        values.push(changes.email);
    }
    if (changes.passwordHash !== undefined) {
        if (!isBcryptHash(changes.passwordHash)) {
            throw new Error('updateProfile expects a bcrypt hash, not a plain password');
        }
        fields.push('password = ?');
        values.push(changes.passwordHash);
    }

    if (fields.length === 0) {
        throw new Error('updateProfile needs at least one field to change');
    }

    values.push(userId);
    const [result] = await db.query(`UPDATE users SET ${fields.join(', ')} WHERE user_id = ?`, values);
    if (result.affectedRows === 0) return null;
    return getPublicUserById(userId);
}

module.exports = {
    createUser,
    getUserByEmail,
    isEmailTaken,
    isEmailTakenByOther,
    updatePasswordHash,
   // getAllUsers,
   // deleteUser,
    getUserById,
    getPublicUserById,
    updateProfile
};


