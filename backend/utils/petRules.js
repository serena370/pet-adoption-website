// The rules for pet data, shared by the model (models/petModel.js), the validation
// middleware (middleware/validatePet.js) and their tests. They follow the pets table:
//   name varchar(100), species varchar(50), breed varchar(50), age int,
//   gender ENUM('male','female'), status ENUM('available','reserved','adopted')

const PET_RULES = {
    MAX_NAME_LENGTH: 100,
    MAX_SPECIES_LENGTH: 50,
    MAX_BREED_LENGTH: 50,
    MAX_AGE: 30,                       // whole years, from 0
    GENDERS: ['male', 'female'],
    STATUSES: ['available', 'reserved', 'adopted'],
    DEFAULT_STATUS: 'available',
    FORBIDDEN_CHARS: /[<>]/            // same as names in the registration
};

module.exports = { PET_RULES };
