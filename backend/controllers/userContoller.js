// Profile of the logged-in user: read it and save changes.
// (Old admin functions getAllUsers / deleteUser were removed: their routes were never enabled.)

const userModel = require('../models/userModel');
const { hashPassword } = require('../utils/password');

const USER_NOT_FOUND = { success: false, code: 'USER_NOT_FOUND', message: 'Your account was not found. Please log in again.' };
const EMAIL_TAKEN = { success: false, code: 'EMAIL_TAKEN', message: 'This email is already used by another account' };

// Current profile
// GET /api/users/me  →  { success, user: { id, name, email, role, createdAt } } (never the password)
// Used by the edit profile page to show the details saved on the server.
async function getProfile(req, res) {
  try {
    const user = await userModel.getPublicUserById(req.user.id);
    if (!user) {
      return res.status(404).json(USER_NOT_FOUND);
    }
    return res.status(200).json({ success: true, user });
  } catch (err) {
    console.error('Error reading profile:', err);
    return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Server error while reading the profile' });
  }
}

// Save profile changes
// The body was checked and cleaned by middleware/validateProfileUpdate.js (see routes/userRoutes.js),
// so name/email/password here are valid and only the fields to change are present.
// PUT /api/users/me (or PUT /api/users/:id with the user's own id, checked by allowOwnAccountOnly)
//   body: { name, email, password } (each one optional; password = the new password)
// The account changed is ALWAYS the logged-in user's (req.user.id from the token), never an id
// taken from the URL or the body.
// Answers { success, message, user } with the saved profile (never the password).
// Only what really changed is written: a name or email equal to the current one is skipped.
async function updateProfile(req, res) {
  const userId = req.user.id;
  const { name, email, password } = req.body || {};

  try {
    // 1. The account must still exist
    const current = await userModel.getPublicUserById(userId);
    if (!current) {
      return res.status(404).json(USER_NOT_FOUND);
    }

    // 2. Collect the real changes
    const changes = {};
    if (typeof name === 'string' && name.trim() && name.trim() !== current.name) {
      changes.name = name.trim();
    }
    if (typeof email === 'string' && email.trim()) {
      const newEmail = email.trim().toLowerCase();   // stored like at registration
      if (newEmail !== String(current.email).toLowerCase()) {
        // Refuse an email that belongs to another account (the user's own email is fine)
        if (await userModel.isEmailTakenByOther(newEmail, userId)) {
          return res.status(409).json(EMAIL_TAKEN);
        }
        changes.email = newEmail;
      }
    }
    if (typeof password === 'string' && password !== '') {
      changes.passwordHash = await hashPassword(password);   // the plain password is never stored
    }

    const nothingSent = name === undefined && email === undefined && (password === undefined || password === '');
    if (nothingSent) {
      return res.status(400).json({ success: false, code: 'NO_CHANGES', message: 'Nothing to update' });
    }
    if (Object.keys(changes).length === 0) {
      return res.status(200).json({ success: true, message: 'No changes to save', user: current });
    }

    // 3. Save and answer with the profile as stored
    const user = await userModel.updateProfile(userId, changes);
    if (!user) {
      return res.status(404).json(USER_NOT_FOUND);
    }

    return res.status(200).json({ success: true, message: 'Profile updated successfully', user });
  } catch (err) {
    // Two requests at the same moment: the UNIQUE key on users.email still refuses the second one
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json(EMAIL_TAKEN);
    }
    console.error('Error updating profile:', err);
    return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Server error while updating the profile' });
  }
}

module.exports = { getProfile, updateProfile };
