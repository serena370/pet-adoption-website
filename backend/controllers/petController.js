const petModel = require('../models/petModel');
const { photoUrl, removeFile, deletePhotoFile } = require('../middleware/uploadPetPhoto');

// Get all pets (public): GET /api/pets with the optional filters of petModel.getAllPets
// (for example ?status=available). The model ignores unknown or invalid values.
const getAllPets = async (req, res) => {
  try {
    const pets = await petModel.getAllPets(req.query || {});
    res.status(200).json({ success: true, data: pets });
  } catch (err) {
    console.error('Error loading pets:', err);
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'The pets could not be loaded. Please try again later.' });
  }
};



// Get a single pet by ID: GET /api/pets/:id (public). The id was checked by validatePetId.
// The edit page uses it to load the pet's current information (with its owner, user_id).
const getPetById = async (req, res) => {
  const { id } = req.params;
  try {
    const pet = await petModel.getPetById(id);
    if (!pet) {
      return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }
    res.status(200).json({ success: true, data: pet });
  } catch (err) {
    console.error('Error loading pet:', err);
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be loaded. Please try again later.' });
  }
};

// Get all pets for specific user
const getPetsByUser = async (req, res) => {
  try {
    const userId = req.user.id; // logged-in shelter
    const pets = await petModel.getPetsByUser(userId);

    // Always return success, even if no pets
    res.status(200).json({ success: true, data: pets });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};


// const getPetsByAdopter = async (req, res) => {
//   try {
//     const adopterId = req.user.id; // From JWT
//     const pets = await petModel.getPetsByAdopter(adopterId);
//     res.status(200).json({ success: true, data: pets });
//   } catch (err) {
//     console.error(err);
//     res.status(500).json({ success: false, message: 'Server error' });
//   }
// };

// Add a new pet: POST /api/pets (shelters only).
// req.body was checked and cleaned by middleware/validatePet.js (validateNewPet), so it only holds
// valid name, species, breed, age, gender and (optional) status. The pet always belongs to the
// logged-in shelter (req.user.id from the token), never to an id sent by the browser.
const addPet = async (req, res) => {
  const shelterUserId = req.user.id; // logged-in shelter ID
  const petData = { ...req.body };

  try {
    if (req.file) {
      petData.photo_url = photoUrl(req, req.file);
    }

    const newPetId = await petModel.addPet(petData, shelterUserId);
    // Answer the pet as it was saved (same fields as GET /api/pets/:id), so the page can show it
    const pet = await petModel.getPetById(newPetId);
    res.status(201).json({ success: true, message: 'Pet added successfully', petId: newPetId, pet: pet || null });
  } catch (err) {
    // The database message (table and column names) is logged, never sent to the browser
    console.error('Error adding pet:', err);
    if (req.file) removeFile(req.file.path);   // no pet, so no photo to keep
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be saved. Please try again later.' });
  }
};

// MySQL errors caused by a value the database cannot store (should not happen after validatePet,
// but if it does the shelter gets a 400 it can act on instead of "Server error")
const DATA_ERRORS = ['ER_DATA_TOO_LONG', 'WARN_DATA_TRUNCATED', 'ER_TRUNCATED_WRONG_VALUE', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'ER_WARN_DATA_OUT_OF_RANGE', 'ER_BAD_NULL_ERROR'];

// Update a pet: PUT /api/pets/:id (shelters only).
// Answers: 200 { success, message, pet } | 400 VALIDATION_ERROR / INVALID_PHOTO (from the
// middleware, or a value the database refuses) | 403 NOT_PET_OWNER (another shelter's pet; the
// role check of requireShelter answers 403 FORBIDDEN) | 404 PET_NOT_FOUND | 500 SERVER_ERROR.
// Only the shelter that owns the pet may change it (Bug #425: any shelter could change any pet,
// and the update even moved the pet to that shelter). The owner never changes.
const updatePet = async (req, res) => {
  const petId = req.params.id;
  const shelterUserId = req.user.id; // logged-in shelter
  const petData = { ...req.body }; // contains fields from FormData

  try {
    const existing = await petModel.getPetById(petId);
    if (!existing) {
      if (req.file) removeFile(req.file.path);
      return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }
    if (Number(existing.user_id) !== Number(shelterUserId)) {
      if (req.file) removeFile(req.file.path);
      return res.status(403).json({ success: false, code: 'NOT_PET_OWNER', message: 'You can only change pets that belong to your shelter' });
    }

    // If a new photo is uploaded, set photo_url
    if (req.file) {
      petData.photo_url = photoUrl(req, req.file);
    }

    // Update pet in DB (the model also checks the owner, in the WHERE clause)
    const affectedRows = await petModel.updatePet(petId, petData, shelterUserId);

    if (affectedRows === 0) {
      if (req.file) removeFile(req.file.path);
      return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }

    // A new photo replaced the old one: delete the old file so uploads/ does not keep it forever.
    // Without a new photo the pet keeps its photo (only the fields sent are changed).
    if (req.file && existing.photo_url && existing.photo_url !== petData.photo_url) {
      deletePhotoFile(existing.photo_url);
    }

    // Answer the pet as it is now saved (unchanged fields and photo included)
    const pet = await petModel.getPetById(petId);
    res.json({ success: true, message: "Pet updated successfully", pet: pet || null });
  } catch (err) {
    // The database message (table and column names) is logged, never sent to the browser
    console.error("Error updating pet:", err);
    if (req.file) removeFile(req.file.path);   // the old photo is kept, the new one is not used
    if (DATA_ERRORS.includes(err && err.code)) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'One of the values is too long or not valid. Please check the form.' });
    }
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be updated. Please try again later.' });
  }
};


// Delete a pet: DELETE /api/pets/:id (shelters only).
// Answers 200 { success: true, message: 'Pet deleted', petId } when the pet is gone,
// 403 NOT_PET_OWNER (another shelter's pet), 404 PET_NOT_FOUND (nothing to delete),
// 409 PET_IN_USE (the database refuses because other records use it), 500 SERVER_ERROR.
const deletePet = async (req, res) => {
  const { id } = req.params;   // a positive whole number (validatePetId answered 404 otherwise)
  try {
    // Verify the pet exists before doing anything
    const existing = await petModel.getPetById(id);
    if (!existing) {
      return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }

    // Only the shelter that owns the pet may delete it (Bug #425: any shelter could delete any pet)
    if (Number(existing.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, code: 'NOT_PET_OWNER', message: 'You can only delete pets that belong to your shelter' });
    }

    const affectedRows = await petModel.deletePet(id, req.user.id);
    if (affectedRows === 0) {
      return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }

    // The pet is gone: delete its photo file from backend/uploads too
    deletePhotoFile(existing.photo_url);
    res.status(200).json({ success: true, message: 'Pet deleted', petId: Number(id) });
  } catch (err) {
    // The database message is logged, never sent to the browser
    console.error('Error deleting pet:', err);
    if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED')) {
      return res.status(409).json({ success: false, code: 'PET_IN_USE', message: 'This pet cannot be deleted because other records still use it.' });
    }
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be deleted. Please try again later.' });
  }
};

module.exports = {
  getAllPets,
  getPetById,
  getPetsByUser,
  addPet,
  updatePet,
  deletePet
};
