const pool = require('../db');

const { PET_RULES } = require('../utils/petRules');

// The statuses and genders a pet can have (the ENUMs of the pets table) and its oldest age
const PET_STATUSES = PET_RULES.STATUSES;
const PET_GENDERS = PET_RULES.GENDERS;
const MAX_PET_AGE = PET_RULES.MAX_AGE;
const MAX_PAGE_SIZE = 100;

// What the API returns for each pet: its details, its image reference and the shelter it belongs to.
// photo_url is the full address of the photo (http://localhost:5000/uploads/...), or null when
// the pet has none - an empty value is turned into null so pages can show a placeholder.
const PET_FIELDS = `p.pet_id, p.name, p.species, p.breed, p.age, p.gender, p.status,
       NULLIF(p.photo_url, '') AS photo_url, p.user_id, u.name AS shelter_name`;
const FROM_PETS = 'FROM pets p LEFT JOIN users u ON u.user_id = p.user_id';

// A query-string value as a whole number between min and max, or null (missing or invalid)
function toInt(value, min, max) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

// A query-string value as trimmed lower-case text ('' when missing)
function toText(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// "contains" pattern for LIKE: % and _ typed by the user are searched as themselves
function containsPattern(text) {
  return '%' + text.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
}

// Get all pets (the public Pets page). Every filter is optional; a missing or invalid one is
// ignored, so GET /api/pets always answers the list:
//   name     part of the name, any letter case          e.g. ?name=mil finds Milo
//   breed    part of the breed, any letter case         e.g. ?breed=short finds "British Shorthair"
//   species  the exact species, any letter case          e.g. ?species=cat (also finds "Cat")
//   gender   male | female (any letter case)
//   minAge, maxAge   whole years 0-30                    e.g. ?maxAge=2 for young pets
//   status   available | reserved | adopted   e.g. ?status=available for adoptable pets only
//   sort     name | age | species, order asc (default) | desc   e.g. ?sort=name&order=desc
//   limit    1-100 pets per page, offset = how many to skip (only with limit)
const getAllPets = async (filters = {}) => {
  let sql = `SELECT ${PET_FIELDS} ${FROM_PETS} WHERE 1=1`;
  const params = [];

  // Filtering
  const name = toText(filters.name).replace(/\s+/g, ' ');
  if (name) {
    sql += " AND p.name LIKE ?";
    params.push(containsPattern(name));
  }

  const breed = toText(filters.breed).replace(/\s+/g, ' ');
  if (breed) {
    sql += " AND p.breed LIKE ?";
    params.push(containsPattern(breed));
  }

  const species = toText(filters.species);
  if (species) {
    sql += " AND LOWER(p.species) = ?";
    params.push(species);
  }

  const gender = toText(filters.gender);
  if (PET_GENDERS.includes(gender)) {
    sql += " AND p.gender = ?";
    params.push(gender);
  }

  const status = toText(filters.status);
  if (PET_STATUSES.includes(status)) {
    sql += " AND p.status = ?";
    params.push(status);
  }

  const minAge = toInt(filters.minAge, 0, MAX_PET_AGE);
  if (minAge !== null) {
    sql += " AND p.age >= ?";
    params.push(minAge);
  }

  const maxAge = toInt(filters.maxAge, 0, MAX_PET_AGE);
  if (maxAge !== null) {
    sql += " AND p.age <= ?";
    params.push(maxAge);
  }

  // Sorting: ?sort=name | age | species with ?order=asc (default) | desc.
  // Without a sort the pets come in the order they were added.
  const sort = toText(filters.sort);
  const order = toText(filters.order) === 'desc' ? 'DESC' : 'ASC';
  if (sort === 'name' || sort === 'species') {
    sql += ` ORDER BY p.${sort} ${order}, p.pet_id`;   // letter case is ignored (ci collation)
  } else if (sort === 'age') {
    sql += ` ORDER BY p.age IS NULL, p.age ${order}, p.pet_id`;   // pets without an age come last
  } else {
    sql += " ORDER BY p.pet_id";
  }

  // Pagination (MySQL only accepts OFFSET after LIMIT)
  const limit = toInt(filters.limit, 1, MAX_PAGE_SIZE);
  if (limit !== null) {
    sql += " LIMIT ?";
    params.push(limit);
    const offset = toInt(filters.offset, 0, Number.MAX_SAFE_INTEGER);
    if (offset) {
      sql += " OFFSET ?";
      params.push(offset);
    }
  }

  const [rows] = await pool.query(sql, params);
  return rows;
};



// Get one pet by ID, with the same fields as the list (undefined when it does not exist)
const getPetById = async (id) => {
  const [rows] = await pool.query(`SELECT ${PET_FIELDS} ${FROM_PETS} WHERE p.pet_id = ?`, [id]);
  return rows[0];
};


// Get all pets of one shelter (My Pets), with the same fields as the list
const getPetsByUser = async (userId) => {
  const [rows] = await pool.query(
    `SELECT ${PET_FIELDS} ${FROM_PETS} WHERE p.user_id = ? ORDER BY p.pet_id`,
    [userId]
  );
  return rows;
};

// const getPetsByAdopter = async (adopterId) => {
//   try {
//     const [rows] = await pool.query(
//       `SELECT p.* 
//        FROM pets p 
//        JOIN adoption_requests ar ON p.pet_id = ar.pet_id
//        WHERE ar.adopter_id = ? AND ar.status = 'approved'`,
//       [adopterId]
//     );
//     return rows;
//   } catch (err) {
//     throw err;
//   }
// };

// Add a new pet for a shelter and return its new id.
// The values were checked by middleware/validatePet.js; only the known columns are written and
// the owner is always the shelter given by the controller (the logged-in user).
const addPet = async (pet, shelterUserId) => {
  const values = [
    pet.name,
    pet.species,
    pet.breed,
    pet.age === undefined || pet.age === '' ? null : pet.age,
    pet.gender,
    // A new pet starts as "available" unless the shelter chose another status. Sending
    // undefined stored NULL instead of the column default, and a pet without a status
    // made the Pets page fail for everyone (Bug #427).
    PET_STATUSES.includes(pet.status) ? pet.status : PET_RULES.DEFAULT_STATUS,
    pet.photo_url || null,
    shelterUserId
  ];
  const [result] = await pool.query(
    `INSERT INTO pets (name, species, breed, age, gender, status, photo_url, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    values
  );
  return result.insertId;
};


// Columns a shelter may change; anything else in `changes` is ignored
const EDITABLE_COLUMNS = ['name', 'species', 'breed', 'age', 'gender', 'status', 'photo_url'];

// Update a pet of a shelter with only the values that were sent (already checked by
// middleware/validatePet.js) and return the number of rows found (0 = not that shelter's pet).
// A column that is not in `changes` keeps its value: the old query wrote every column with
// `value || null`, so editing a pet without a new photo set photo_url to NULL (Bug #424).
// Only the owner's pet is changed, and the owner (user_id) is never changed (Bug #425).
const updatePet = async (id, changes, shelterUserId) => {
  const columns = EDITABLE_COLUMNS.filter((column) => changes && changes[column] !== undefined);
  if (columns.length === 0) return 0;

  const sql = `UPDATE pets SET ${columns.map((column) => `${column} = ?`).join(', ')}
               WHERE pet_id = ? AND user_id = ?`;
  const params = [...columns.map((column) => changes[column]), id, shelterUserId];
  const [result] = await pool.query(sql, params);
  return result.affectedRows;
};



// Delete a pet of a shelter and return the number of rows deleted (0 = not that shelter's pet).
// The owner is part of the WHERE clause, so even a direct call can only delete the shelter's own
// pet. Its adoption requests are deleted with it (ON DELETE CASCADE in the database).
const deletePet = async (id, shelterUserId) => {
  const [result] = await pool.query('DELETE FROM pets WHERE pet_id = ? AND user_id = ?', [id, shelterUserId]);
  return result.affectedRows;
};


// Change only the availability status of a pet (used when an adoption request is approved:
// updatePetStatus(petId, 'Adopted')). The status is saved in lower case, like the ENUM values;
// an unknown status is refused with an error instead of being written.
const updatePetStatus = async (pet_id, status) => {
  const value = toText(status);
  if (!PET_STATUSES.includes(value)) {
    throw new Error(`Unknown pet status "${status}" (use ${PET_STATUSES.join(', ')})`);
  }
  const [result] = await pool.query(
    'UPDATE pets SET status = ? WHERE pet_id = ?',
    [value, pet_id]
  );
  return result.affectedRows;
};


module.exports = {
  PET_STATUSES,
  PET_GENDERS,
  MAX_PET_AGE,
  getAllPets,
  getPetById,
  getPetsByUser,
  addPet,
  updatePet,
  deletePet,
  updatePetStatus
};
