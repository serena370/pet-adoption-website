const express = require('express');
const router = express.Router();
const petController = require('../controllers/petController');
const { authenticate, requireShelter } = require('../middleware/authMiddleware');
const { validateNewPet, validatePetUpdate, validatePetId } = require('../middleware/validatePet');
// Photo upload: images only (JPG, PNG, GIF, WEBP), at most 5 MB, saved in backend/uploads
const { uploadPetPhoto } = require('../middleware/uploadPetPhoto');

/**
 * @swagger
 * tags:
 *   name: Pets
 *   description: Pet management for adopters and shelters
 */


// Public: Browse all pets (adopters, shelters)
/**
 * @swagger
 * /api/pets:
 *   get:
 *     summary: Browse all pets (public)
 *     tags: [Pets]
 *     responses:
 *       200:
 *         description: List of all pets
 *       500:
 *         description: Server error
 */
router.get('/', petController.getAllPets);


// Get pets of shelter
/**
 * @swagger
 * /api/pets/my-pets:
 *   get:
 *     summary: Get pets of logged-in shelter
 *     tags: [Pets]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of shelter's pets
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 */
router.get('/my-pets', authenticate, requireShelter, petController.getPetsByUser);


// Public: View single pet by ID
/**
 * @swagger
 * /api/pets/{id}:
 *   get:
 *     summary: View single pet by ID
 *     tags: [Pets]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Pet ID
 *     responses:
 *       200:
 *         description: Pet details
 *       404:
 *         description: Pet not found
 */
router.get('/:id', validatePetId, petController.getPetById);


// router.get('/my-adopted-pets', authenticate, requireAdopter, petController.getPetsByAdopter);

// Shelters: Add new pet
/**
 * @swagger
 * /api/pets:
 *   post:
 *     summary: Add a new pet (shelters only)
 *     tags: [Pets]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - age
 *               - breed
 *               - photo
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Buddy"
 *               age:
 *                 type: number
 *                 example: 2
 *               breed:
 *                 type: string
 *                 example: "Golden Retriever"
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Pet added successfully
 *       400:
 *         description: VALIDATION_ERROR (a field is missing or invalid) or INVALID_PHOTO (not a JPG/PNG/GIF/WEBP image, or over 5 MB)
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: FORBIDDEN - only shelters can add pets
 */
router.post('/', authenticate, requireShelter, uploadPetPhoto, validateNewPet, petController.addPet);


// Shelters: Update pet info
/**
 * @swagger
 * /api/pets/{id}:
 *   put:
 *     summary: Update a pet (shelters only)
 *     tags: [Pets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Pet ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 example: "Buddy"
 *               age:
 *                 type: number
 *                 example: 3
 *               breed:
 *                 type: string
 *                 example: "Golden Retriever"
 *               photo:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Pet updated successfully
 *       400:
 *         description: VALIDATION_ERROR (a field sent is invalid, or nothing to update) or INVALID_PHOTO
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: FORBIDDEN - only shelters can edit pets
 *       404:
 *         description: Pet not found
 */
router.put('/:id', authenticate, requireShelter, validatePetId, uploadPetPhoto, validatePetUpdate, petController.updatePet);


// Shelters: Delete pet
/**
 * @swagger
 * /api/pets/{id}:
 *   delete:
 *     summary: Delete a pet (shelters only)
 *     tags: [Pets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: Pet ID
 *     responses:
 *       200:
 *         description: Pet deleted - { success true, message "Pet deleted", petId }
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: FORBIDDEN - only shelters can delete pets, and only their own pets
 *       404:
 *         description: PET_NOT_FOUND - no pet with this id (or the id is not a number)
 *       500:
 *         description: SERVER_ERROR - the pet could not be deleted
 */
router.delete('/:id', authenticate, requireShelter, validatePetId, petController.deletePet);

module.exports = router;
