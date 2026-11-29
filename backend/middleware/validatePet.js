// Validation of the pet data a shelter sends to POST /api/pets (add a pet) and
// PUT /api/pets/:id (edit a pet: the same rules, but only for the fields that are sent).
// It runs after the photo upload (multer reads the multipart/form-data body) and before the
// controller, with the rules of utils/petRules.js:
//   name     required, 1-100 characters, no < or >
//   species  required, 1-50 characters, no < or >
//   breed    required, 1-50 characters, no < or >
//   age      required, a whole number of years from 0 to 30
//   gender   required, male or female (any letter case)
//   status   optional, available, reserved or adopted (any letter case)
//   photo    required for a new pet (uploaded and checked before, by middleware/uploadPetPhoto.js)
// If anything is wrong it answers 400 VALIDATION_ERROR with every message (errors), the first one
// (message) and the message of each wrong field (fields), so the page can show it under that
// field; a photo that was already uploaded is deleted and nothing is saved.
// If everything is valid, req.body is replaced by the cleaned fields only (trimmed text, age as a
// number, gender and status in lower case), so anything else the browser sends never reaches
// the database - for example a user_id.

const fs = require('fs');
const { PET_RULES } = require('../utils/petRules');

const PHOTO_MISSING = 'Please choose a photo of the pet';
const NOTHING_TO_UPDATE = 'Nothing to update: change at least one detail or the photo';

const TEXT_FIELDS = [
    { field: 'name', label: 'Name', missing: "Please enter the pet's name", max: PET_RULES.MAX_NAME_LENGTH },
    { field: 'species', label: 'Species', missing: 'Please enter the species (for example Dog or Cat)', max: PET_RULES.MAX_SPECIES_LENGTH },
    { field: 'breed', label: 'Breed', missing: 'Please enter the breed', max: PET_RULES.MAX_BREED_LENGTH }
];

// Trimmed text with single spaces ('' for a missing value)
function cleanText(value) {
    if (value === undefined || value === null) return '';
    return String(value).trim().replace(/\s+/g, ' ');
}

// Returns { errors, fields, data } for the submitted body.
// partial = true (updates): only the fields that were sent are checked and kept; a field sent
// empty is still an error ("Please enter the breed"), it is never saved as empty.
function checkPet(body, { partial = false } = {}) {
    const raw = body && typeof body === 'object' ? body : {};
    const errors = [];
    const fields = {};
    const data = {};
    const fail = (field, message) => {
        errors.push(message);
        if (!fields[field]) fields[field] = message;
    };

    const sent = (field) => !partial || raw[field] !== undefined;

    for (const { field, label, missing, max } of TEXT_FIELDS) {
        if (!sent(field)) continue;
        const value = cleanText(raw[field]);
        if (!value) fail(field, missing);
        else if (value.length > max) fail(field, `${label} must be at most ${max} characters`);
        else if (PET_RULES.FORBIDDEN_CHARS.test(value)) fail(field, `${label} cannot contain < or > characters`);
        else data[field] = value;
    }

    if (sent('age')) {
        const age = cleanText(raw.age);
        if (age === '') fail('age', 'Please enter the age');
        else if (!/^\d+$/.test(age) || Number(age) > PET_RULES.MAX_AGE) {
            fail('age', `Age must be a whole number of years from 0 to ${PET_RULES.MAX_AGE}`);
        } else data.age = Number(age);
    }

    if (sent('gender')) {
        const gender = cleanText(raw.gender).toLowerCase();
        if (!gender) fail('gender', 'Please choose the gender');
        else if (!PET_RULES.GENDERS.includes(gender)) fail('gender', 'Gender must be male or female');
        else data.gender = gender;
    }

    const status = cleanText(raw.status).toLowerCase();
    if (status) {
        if (!PET_RULES.STATUSES.includes(status)) fail('status', 'Status must be available, reserved or adopted');
        else data.status = status;
    }

    return { errors, fields, data };
}

// Deletes a photo multer already saved, when the request is refused
function discardUpload(file) {
    if (file && file.path) fs.unlink(file.path, () => {});
}

function answerInvalid(req, res, errors, fields) {
    discardUpload(req.file);
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: errors[0], errors, fields });
}

// Express middleware for POST /api/pets: every new pet needs a photo (checked and saved
// by middleware/uploadPetPhoto.js, which runs first)
function validateNewPet(req, res, next) {
    const { errors, fields, data } = checkPet(req.body);
    if (!req.file) {
        errors.push(PHOTO_MISSING);
        fields.photo = PHOTO_MISSING;
    }
    if (errors.length > 0) return answerInvalid(req, res, errors, fields);
    req.body = data;
    next();
}

// Express middleware for PUT /api/pets/:id: every field is optional, only the fields sent are
// checked and changed; a new photo (req.file) also counts as a change.
function validatePetUpdate(req, res, next) {
    const { errors, fields, data } = checkPet(req.body, { partial: true });
    if (errors.length === 0 && Object.keys(data).length === 0 && !req.file) {
        errors.push(NOTHING_TO_UPDATE);
    }
    if (errors.length > 0) return answerInvalid(req, res, errors, fields);
    req.body = data;
    next();
}

// Express middleware for routes with a pet id (/api/pets/:id): the id must be a positive whole
// number. Anything else ("abc", "1.5", "-3") is answered 404 "Pet not found" at once; before,
// MySQL strict mode refused a text id in UPDATE/DELETE and the API answered 500 (Bug #429).
const PET_ID_PATTERN = /^[1-9]\d{0,9}$/;

function validatePetId(req, res, next) {
    const id = String((req.params && req.params.id) || '');
    if (!PET_ID_PATTERN.test(id) || Number(id) > 2147483647) {
        return res.status(404).json({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
    }
    req.params.id = Number(id);
    next();
}

module.exports = { validateNewPet, validatePetUpdate, validatePetId, checkPet, cleanText };
