const express = require('express');
const router = express.Router();
const userController = require('../controllers/userContoller');
const { authenticate, allowOwnAccountOnly } = require('../middleware/authMiddleware');
const { validateProfileUpdate } = require('../middleware/validateProfileUpdate');

// router.get('/', userController.getAllUsers);
// router.delete('/:id', userController.deleteUser);


/**
 * @swagger
 * /api/users/me:
 *   get:
 *     summary: Profile of the logged-in user (shown on the edit profile page)
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "{ success, user: { id, name, email, role, createdAt } } - never the password"
 *       401:
 *         description: NO_TOKEN, INVALID_TOKEN or TOKEN_EXPIRED
 *       404:
 *         description: USER_NOT_FOUND
 */
router.get('/me', authenticate, userController.getProfile);


/**
 * @swagger
 * /api/users/me:
 *   put:
 *     summary: Update the logged-in user's profile (name, email and/or new password)
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Elie Farah"
 *               email:
 *                 type: string
 *                 format: email
 *                 example: "elie@example.com"
 *               password:
 *                 type: string
 *                 description: The new password (6-72 characters); leave out to keep the current one
 *     responses:
 *       200:
 *         description: Profile updated successfully (the answer holds the saved profile)
 *       400:
 *         description: VALIDATION_ERROR - invalid name, email or password, or nothing to update
 *       401:
 *         description: NO_TOKEN, INVALID_TOKEN or TOKEN_EXPIRED
 *       409:
 *         description: EMAIL_TAKEN - the new email belongs to another account
 */
router.put('/me', authenticate, validateProfileUpdate, userController.updateProfile);


/**
 * @swagger
 * /api/users/{id}:
 *   put:
 *     summary: Update the logged-in user's own profile (same as PUT /api/users/me; another user's id is refused)
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: ID of the user to update
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Updated Name"
 *               email:
 *                 type: string
 *                 format: email
 *                 example: "updated@example.com"
 *               password:
 *                 type: string
 *                 example: "NewSecurePassword123"
 *     responses:
 *       200:
 *         description: "Profile updated successfully (or \"No changes to save\"); the answer holds the saved profile"
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: "Profile updated successfully"
 *       400:
 *         description: VALIDATION_ERROR - invalid name, email or password (message says which), or nothing to update
 *       401:
 *         description: NO_TOKEN, INVALID_TOKEN or TOKEN_EXPIRED
 *       403:
 *         description: FORBIDDEN - the id is not the logged-in user's
 *       404:
 *         description: USER_NOT_FOUND
 *       409:
 *         description: EMAIL_TAKEN - the new email belongs to another account
 *       500:
 *         description: Server error
 */
router.put('/:id', authenticate, allowOwnAccountOnly, validateProfileUpdate, userController.updateProfile);

module.exports = router;
