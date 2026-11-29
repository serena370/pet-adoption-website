// Unit tests for petModel.addPet with a fake database (checks the values sent to MySQL).
jest.mock('../db', () => ({ query: jest.fn() }));

const pool = require('../db');
const petModel = require('../models/petModel');

beforeEach(() => {
    pool.query.mockReset();
    pool.query.mockResolvedValue([{ insertId: 41 }]);
});

const sentValues = () => pool.query.mock.calls[0][1];
const pet = { name: 'Rex', species: 'Dog', breed: 'Labrador', age: 2, gender: 'male', photo_url: 'http://localhost:5000/uploads/1.png' };

describe('petModel.addPet - initial status (task 284)', () => {
    test('a pet added without a status starts as "available" (not NULL)', async () => {
        const id = await petModel.addPet(pet, 14);
        expect(id).toBe(41);
        expect(sentValues()).toEqual(['Rex', 'Dog', 'Labrador', 2, 'male', 'available', 'http://localhost:5000/uploads/1.png', 14]);
    });

    test('a status chosen by the shelter is kept', async () => {
        await petModel.addPet({ ...pet, status: 'reserved' }, 14);
        expect(sentValues()[5]).toBe('reserved');
    });

    test('an unknown status is never written; the pet starts as available', async () => {
        await petModel.addPet({ ...pet, status: 'sold' }, 14);
        expect(sentValues()[5]).toBe('available');
    });

    test('the owner is always the shelter given by the controller', async () => {
        await petModel.addPet({ ...pet, user_id: 99 }, 14);
        expect(sentValues()[7]).toBe(14);
        expect(pool.query.mock.calls[0][0]).toMatch(/INSERT INTO pets \(name, species, breed, age, gender, status, photo_url, user_id\)/);
    });
});
