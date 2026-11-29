// Unit tests for petModel.updatePet with a fake database (checks the SQL and values sent to MySQL).
jest.mock('../db', () => ({ query: jest.fn() }));

const pool = require('../db');
const petModel = require('../models/petModel');

beforeEach(() => {
    pool.query.mockReset();
    pool.query.mockResolvedValue([{ affectedRows: 1 }]);
});

const lastCall = () => {
    const [sql, params] = pool.query.mock.calls[pool.query.mock.calls.length - 1];
    return { sql: sql.replace(/\s+/g, ' ').trim(), params };
};

describe('petModel.updatePet - saving the changes (task 295)', () => {
    test('only the fields sent are written: no new photo means photo_url is left alone', async () => {
        const rows = await petModel.updatePet(25, { name: 'Rex', breed: 'Labrador Mix', age: 3 }, 14);
        const { sql, params } = lastCall();
        expect(rows).toBe(1);
        expect(sql).toBe('UPDATE pets SET name = ?, breed = ?, age = ? WHERE pet_id = ? AND user_id = ?');
        expect(sql).not.toMatch(/photo_url/);
        expect(params).toEqual(['Rex', 'Labrador Mix', 3, 25, 14]);
    });

    test('age 0 is saved as 0 (the old query turned it into NULL)', async () => {
        await petModel.updatePet(25, { age: 0 }, 14);
        expect(lastCall().params).toEqual([0, 25, 14]);
    });

    test('the owner is never changed and only the owner\'s pet matches', async () => {
        await petModel.updatePet(25, { name: 'Rex', user_id: 19, pet_id: 1 }, 14);
        const { sql, params } = lastCall();
        expect(sql.split(' WHERE ')[0]).not.toMatch(/user_id/);   // never in the SET part
        expect(sql).toMatch(/WHERE pet_id = \? AND user_id = \?$/);
        expect(params).toEqual(['Rex', 25, 14]);
    });

    test('another shelter\'s pet: 0 rows (the controller answers 403/404)', async () => {
        pool.query.mockResolvedValueOnce([{ affectedRows: 0 }]);
        expect(await petModel.updatePet(25, { name: 'Taken' }, 19)).toBe(0);
    });

    test('nothing to change: no query at all', async () => {
        expect(await petModel.updatePet(25, {}, 14)).toBe(0);
        expect(pool.query).not.toHaveBeenCalled();
    });
});

describe('availability status (task 297)', () => {
    test('a shelter can change only the status: just that column is written', async () => {
        await petModel.updatePet(25, { status: 'adopted' }, 14);
        const { sql, params } = lastCall();
        expect(sql).toBe('UPDATE pets SET status = ? WHERE pet_id = ? AND user_id = ?');
        expect(params).toEqual(['adopted', 25, 14]);
    });

    test('updatePetStatus (adoption approved) saves the status in lower case', async () => {
        await petModel.updatePetStatus(25, 'Adopted');
        expect(lastCall()).toEqual({ sql: 'UPDATE pets SET status = ? WHERE pet_id = ?', params: ['adopted', 25] });
        await petModel.updatePetStatus(25, ' reserved ');
        expect(lastCall().params).toEqual(['reserved', 25]);
    });

    test('updatePetStatus refuses a status that does not exist', async () => {
        await expect(petModel.updatePetStatus(25, 'sold')).rejects.toThrow(/Unknown pet status/);
        expect(pool.query).not.toHaveBeenCalled();
    });
});

describe('petModel.deletePet (task 307)', () => {
    test('deletes only the pet of that shelter', async () => {
        const rows = await petModel.deletePet(31, 14);
        expect(rows).toBe(1);
        expect(lastCall()).toEqual({ sql: 'DELETE FROM pets WHERE pet_id = ? AND user_id = ?', params: [31, 14] });
    });
});
