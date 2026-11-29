// Unit tests for the pet controller (controllers/petController.js).
// The pet model is replaced by a fake, so no MySQL database is needed. The request body is
// already checked by middleware/validatePet.js (see tests/validatePet.test.js).
jest.mock('../models/petModel', () => ({
    getAllPets: jest.fn(),
    getPetById: jest.fn(),
    getPetsByUser: jest.fn(),
    addPet: jest.fn(),
    updatePet: jest.fn(),
    deletePet: jest.fn()
}));

const petModel = require('../models/petModel');
const petController = require('../controllers/petController');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

// A request as Express gives it to the controller
function request({ params = {}, body = {}, user = { id: 14, role: 'shelter' }, file, query = {} } = {}) {
    return { params, body, user, file, query, protocol: 'http', get: () => 'localhost:5000' };
}

const savedPet = { pet_id: 40, name: 'Rex', species: 'Dog', breed: 'Labrador', age: 2, gender: 'male', status: 'available', photo_url: 'http://localhost:5000/uploads/1.png', user_id: 14, shelter_name: 'QA Shelter' };

beforeEach(() => jest.resetAllMocks());

describe('addPet - saving the pet details (task 282)', () => {
    test('saves the cleaned details for the logged-in shelter and answers 201 with the saved pet', async () => {
        petModel.addPet.mockResolvedValue(40);
        petModel.getPetById.mockResolvedValue(savedPet);
        const res = mockResponse();
        await petController.addPet(request({
            body: { name: 'Rex', species: 'Dog', breed: 'Labrador', age: 2, gender: 'male', status: 'available' },
            file: { filename: '1.png', path: '/uploads/1.png' }
        }), res);

        expect(petModel.addPet).toHaveBeenCalledWith(
            { name: 'Rex', species: 'Dog', breed: 'Labrador', age: 2, gender: 'male', status: 'available', photo_url: 'http://localhost:5000/uploads/1.png' },
            14
        );
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith({ success: true, message: 'Pet added successfully', petId: 40, pet: savedPet });
    });

    test('a database error is answered with a clear message, never the database text', async () => {
        petModel.addPet.mockRejectedValue(new Error("Data too long for column 'name' at row 1"));
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const res = mockResponse();
        await petController.addPet(request({ body: { name: 'Rex' }, file: { filename: '1.png' } }), res);
        spy.mockRestore();

        expect(res.status).toHaveBeenCalledWith(500);
        const body = res.json.mock.calls[0][0];
        expect(body.code).toBe('SERVER_ERROR');
        expect(body.message).not.toMatch(/column|Data too long/i);
    });
});

describe('updatePet - only the owner shelter (task 292)', () => {
    const body = { name: 'Rex', species: 'Dog', breed: 'Labrador', age: 3, gender: 'male', status: 'available' };

    test('the owner can update its pet: 200, and the model gets the owner id', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);   // user_id 14
        petModel.updatePet.mockResolvedValue(1);
        const res = mockResponse();
        await petController.updatePet(request({ params: { id: '40' }, body }), res);
        expect(petModel.updatePet).toHaveBeenCalledWith('40', expect.objectContaining({ name: 'Rex' }), 14);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, message: 'Pet updated successfully' }));
    });

    test('another shelter gets 403 and nothing is changed', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);   // user_id 14
        const res = mockResponse();
        await petController.updatePet(request({ params: { id: '40' }, body, user: { id: 19, role: 'shelter' } }), res);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'NOT_PET_OWNER', message: 'You can only change pets that belong to your shelter' });
        expect(petModel.updatePet).not.toHaveBeenCalled();
    });

    test('a pet that does not exist: 404 "Pet not found"', async () => {
        petModel.getPetById.mockResolvedValue(undefined);
        const res = mockResponse();
        await petController.updatePet(request({ params: { id: '99999' }, body }), res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json.mock.calls[0][0].message).toBe('Pet not found');
        expect(petModel.updatePet).not.toHaveBeenCalled();
    });
});

describe('updatePet - the photo (task 296)', () => {
    const fs = require('fs');
    let unlink;
    beforeEach(() => { unlink = jest.spyOn(fs, 'unlink').mockImplementation((p, cb) => cb && cb()); });
    afterEach(() => unlink.mockRestore());

    test('without a new photo the photo is not touched', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.updatePet.mockResolvedValue(1);
        await petController.updatePet(request({ params: { id: 40 }, body: { name: 'Rex II' } }), mockResponse());
        expect(petModel.updatePet.mock.calls[0][1]).not.toHaveProperty('photo_url');
        expect(unlink).not.toHaveBeenCalled();
    });

    test('a new photo is saved and the old file is deleted from uploads/', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);   // photo .../uploads/1.png
        petModel.updatePet.mockResolvedValue(1);
        await petController.updatePet(request({ params: { id: 40 }, body: {}, file: { filename: '2.png', path: '/up/2.png' } }), mockResponse());
        expect(petModel.updatePet.mock.calls[0][1]).toEqual({ photo_url: 'http://localhost:5000/uploads/2.png' });
        expect(unlink).toHaveBeenCalledWith(expect.stringMatching(/uploads[\\/]1\.png$/), expect.any(Function));
    });

    test('if the update fails, the new photo is deleted and the old one kept', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.updatePet.mockRejectedValue(new Error('db down'));
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        await petController.updatePet(request({ params: { id: 40 }, body: {}, file: { filename: '2.png', path: '/up/2.png' } }), mockResponse());
        spy.mockRestore();
        expect(unlink).toHaveBeenCalledWith('/up/2.png', expect.any(Function));
        expect(unlink).not.toHaveBeenCalledWith(expect.stringMatching(/1\.png$/), expect.any(Function));
    });
});

describe('updatePet - errors (task 298)', () => {
    let spy;
    beforeEach(() => { spy = jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => spy.mockRestore());

    test('a value the database refuses: 400 with a message the shelter can act on', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.updatePet.mockRejectedValue(Object.assign(new Error("Data too long for column 'name'"), { code: 'ER_DATA_TOO_LONG' }));
        const res = mockResponse();
        await petController.updatePet(request({ params: { id: 40 }, body: { name: 'Rex' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0]).toMatchObject({ code: 'VALIDATION_ERROR' });
        expect(res.json.mock.calls[0][0].message).not.toMatch(/column/i);
    });

    test('any other error: 500 SERVER_ERROR with a clear message, never the database text', async () => {
        petModel.getPetById.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:3306'));
        const res = mockResponse();
        await petController.updatePet(request({ params: { id: 40 }, body: { name: 'Rex' } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be updated. Please try again later.' });
    });
});

describe('deletePet - the deletion API (task 304)', () => {
    test('deletes the pet and answers 200 with its id', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.deletePet.mockResolvedValue(1);
        const res = mockResponse();
        await petController.deletePet(request({ params: { id: 40 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ success: true, message: 'Pet deleted', petId: 40 });
    });
});

describe('deletePet - deleting the record (task 307)', () => {
    test('the model deletes only the owner\'s pet and the photo file is deleted too', async () => {
        const fs = require('fs');
        const unlink = jest.spyOn(fs, 'unlink').mockImplementation((p, cb) => cb && cb());
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.deletePet.mockResolvedValue(1);
        await petController.deletePet(request({ params: { id: 40 } }), mockResponse());
        expect(petModel.deletePet).toHaveBeenCalledWith(40, 14);
        expect(unlink).toHaveBeenCalledWith(expect.stringMatching(/uploads[\\/]1\.png$/), expect.any(Function));
        unlink.mockRestore();
    });
});

describe('deletePet - the pet must exist (task 305)', () => {
    test('a pet that does not exist (or was already deleted): 404, nothing deleted', async () => {
        petModel.getPetById.mockResolvedValue(undefined);
        const res = mockResponse();
        await petController.deletePet(request({ params: { id: 99999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'PET_NOT_FOUND', message: 'Pet not found' });
        expect(petModel.deletePet).not.toHaveBeenCalled();
    });
});

describe('deletePet - only the owner shelter (task 306)', () => {
    test('another shelter gets 403 and the pet is not deleted', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);   // user_id 14
        const res = mockResponse();
        await petController.deletePet(request({ params: { id: 40 }, user: { id: 19, role: 'shelter' } }), res);
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'NOT_PET_OWNER', message: 'You can only delete pets that belong to your shelter' });
        expect(petModel.deletePet).not.toHaveBeenCalled();
    });
});

describe('deletePet - errors (task 308)', () => {
    let spy;
    beforeEach(() => { spy = jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => spy.mockRestore());

    test('a database error: 500 SERVER_ERROR with a clear message, never the database text', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.deletePet.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:3306'));
        const res = mockResponse();
        await petController.deletePet(request({ params: { id: 40 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'SERVER_ERROR', message: 'The pet could not be deleted. Please try again later.' });
    });

    test('a pet other records still use: 409 PET_IN_USE', async () => {
        petModel.getPetById.mockResolvedValue(savedPet);
        petModel.deletePet.mockRejectedValue(Object.assign(new Error('Cannot delete or update a parent row'), { code: 'ER_ROW_IS_REFERENCED_2' }));
        const res = mockResponse();
        await petController.deletePet(request({ params: { id: 40 } }), res);
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json.mock.calls[0][0].code).toBe('PET_IN_USE');
    });
});
