// Unit tests for the pet validation middleware (middleware/validatePet.js); no database needed.
const fs = require('fs');
const { validateNewPet, checkPet } = require('../middleware/validatePet');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

// A photo that middleware/uploadPetPhoto.js accepted (every new pet needs one)
const PHOTO = { path: '/tmp/pet-adoption-test-photo.png', filename: 'pet.png', mimetype: 'image/png' };

function runNew(body, file = PHOTO) {
    const req = { body, file };
    const res = mockResponse();
    const next = jest.fn();
    validateNewPet(req, res, next);
    return { req, res, next };
}

const valid = { name: 'Rex', species: 'Dog', breed: 'Labrador', age: '2', gender: 'Male', status: 'Available' };
const fieldError = (body, field) => checkPet(body).fields[field];

describe('validateNewPet - creating a pet (task 281)', () => {
    test('valid data: calls next() and keeps only the cleaned fields', () => {
        const { req, res, next } = runNew({ ...valid, name: '  Rex  ', user_id: 1, extra: 'x' });
        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
        expect(req.body).toEqual({ name: 'Rex', species: 'Dog', breed: 'Labrador', age: 2, gender: 'male', status: 'available' });
    });

    test('the status is optional when adding a pet', () => {
        const { req, next } = runNew({ ...valid, status: '' });
        expect(next).toHaveBeenCalled();
        expect(req.body.status).toBeUndefined();
    });

    test('missing name: 400 VALIDATION_ERROR with the message under "name"', () => {
        const { res, next } = runNew({ ...valid, name: '   ' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        const body = res.json.mock.calls[0][0];
        expect(body).toMatchObject({ success: false, code: 'VALIDATION_ERROR', message: "Please enter the pet's name" });
        expect(body.fields.name).toBe("Please enter the pet's name");
    });

    test('every missing required field has its own message', () => {
        const { fields, errors } = checkPet({});
        expect(Object.keys(fields)).toEqual(['name', 'species', 'breed', 'age', 'gender']);
        expect(errors).toHaveLength(5);
    });

    test('text fields: length limits of the pets table and no < or >', () => {
        expect(fieldError({ ...valid, name: 'Q'.repeat(101) }, 'name')).toBe('Name must be at most 100 characters');
        expect(fieldError({ ...valid, species: 'S'.repeat(51) }, 'species')).toBe('Species must be at most 50 characters');
        expect(fieldError({ ...valid, breed: 'B'.repeat(51) }, 'breed')).toBe('Breed must be at most 50 characters');
        expect(fieldError({ ...valid, name: '<img src=x>Rex' }, 'name')).toBe('Name cannot contain < or > characters');
        expect(fieldError({ ...valid, name: 'Q'.repeat(100) }, 'name')).toBeUndefined();
    });

    test('age: a whole number of years from 0 to 30', () => {
        for (const age of ['-2', '2.5', 'two', '31', '1e2']) {
            expect(fieldError({ ...valid, age }, 'age')).toBe('Age must be a whole number of years from 0 to 30');
        }
        expect(fieldError({ ...valid, age: '' }, 'age')).toBe('Please enter the age');
        expect(checkPet({ ...valid, age: '0' }).data.age).toBe(0);
        expect(checkPet({ ...valid, age: 30 }).data.age).toBe(30);
    });

    test('gender must be male or female, status available, reserved or adopted', () => {
        expect(fieldError({ ...valid, gender: 'robot' }, 'gender')).toBe('Gender must be male or female');
        expect(fieldError({ ...valid, gender: '' }, 'gender')).toBe('Please choose the gender');
        expect(fieldError({ ...valid, status: 'sold' }, 'status')).toBe('Status must be available, reserved or adopted');
        expect(checkPet({ ...valid, gender: 'FEMALE', status: 'Reserved' }).data).toMatchObject({ gender: 'female', status: 'reserved' });
    });

    test('a refused request deletes the photo that multer already saved', () => {
        const unlink = jest.spyOn(fs, 'unlink').mockImplementation((p, cb) => cb && cb());
        runNew({ ...valid, name: '' }, { path: '/tmp/uploads/123.png' });
        expect(unlink).toHaveBeenCalledWith('/tmp/uploads/123.png', expect.any(Function));
        unlink.mockRestore();
    });
});

describe('validateNewPet - the photo (task 283)', () => {
    test('a new pet without a photo: 400 with the message under "photo"', () => {
        const { res, next } = runNew(valid, null);   // null: no photo (undefined would use the default)
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].fields.photo).toBe('Please choose a photo of the pet');
    });
});

describe('validatePetId - the pet id in the URL (task 293)', () => {
    const { validatePetId } = require('../middleware/validatePet');
    function runId(id) {
        const req = { params: { id } };
        const res = mockResponse();
        const next = jest.fn();
        validatePetId(req, res, next);
        return { req, res, next };
    }

    test('a positive whole number continues, as a number', () => {
        const { req, next } = runId('25');
        expect(next).toHaveBeenCalled();
        expect(req.params.id).toBe(25);
    });

    test('anything else is answered 404 "Pet not found" (never a 500)', () => {
        for (const id of ['abc', '1.5', '-3', '0', '25abc', '99999999999', '']) {
            const { res, next } = runId(id);
            expect(next).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
        }
    });
});

describe('validatePetUpdate - editing a pet (task 294)', () => {
    const { validatePetUpdate } = require('../middleware/validatePet');
    function runUpdate(body, file) {
        const req = { body, file };
        const res = mockResponse();
        const next = jest.fn();
        validatePetUpdate(req, res, next);
        return { req, res, next };
    }

    test('only the fields sent are checked and kept (here: the status alone)', () => {
        const { req, next } = runUpdate({ status: 'Adopted' });
        expect(next).toHaveBeenCalled();
        expect(req.body).toEqual({ status: 'adopted' });
    });

    test('the same rules as when adding: age -3, gender robot, empty name are refused', () => {
        expect(runUpdate({ age: '-3' }).res.json.mock.calls[0][0].fields.age).toBe('Age must be a whole number of years from 0 to 30');
        expect(runUpdate({ gender: 'robot' }).res.json.mock.calls[0][0].fields.gender).toBe('Gender must be male or female');
        const { res, next } = runUpdate({ name: '' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].fields.name).toBe("Please enter the pet's name");
    });

    test('a new photo alone is a valid change', () => {
        const { req, next } = runUpdate({}, PHOTO);
        expect(next).toHaveBeenCalled();
        expect(req.body).toEqual({});
    });

    test('nothing sent: 400 "Nothing to update"', () => {
        const { res } = runUpdate({ user_id: 19 });
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].message).toBe('Nothing to update: change at least one detail or the photo');
    });
});
