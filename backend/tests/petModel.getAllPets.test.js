// Unit tests for petModel.getAllPets (the public pet list) with a fake database:
// they check the SQL and the values sent to MySQL, so no MySQL server is needed.
jest.mock('../db', () => ({ query: jest.fn() }));

const pool = require('../db');
const petModel = require('../models/petModel');

beforeEach(() => {
    pool.query.mockReset();
    pool.query.mockResolvedValue([[{ pet_id: 3, name: 'Bella' }]]);
});

const lastCall = () => {
    const [sql, params] = pool.query.mock.calls[pool.query.mock.calls.length - 1];
    return { sql: sql.replace(/\s+/g, ' '), params };
};

describe('petModel.getAllPets - available pet listings (task 265)', () => {
    test('works with no filters at all and returns the rows', async () => {
        const pets = await petModel.getAllPets();
        expect(pets).toEqual([{ pet_id: 3, name: 'Bella' }]);
        expect(lastCall().params).toEqual([]);
    });

    test('?status=available lists only the adoptable pets (any letter case)', async () => {
        await petModel.getAllPets({ status: ' Available ' });
        const { sql, params } = lastCall();
        expect(sql).toMatch(/status = \?/);
        expect(params).toEqual(['available']);
    });

    test('an unknown status is ignored instead of returning nothing', async () => {
        await petModel.getAllPets({ status: 'sold' });
        const { sql, params } = lastCall();
        expect(sql).not.toMatch(/status = \?/);
        expect(params).toEqual([]);
    });

    test('limit and offset are numbers; offset only goes with a limit', async () => {
        await petModel.getAllPets({ limit: '10', offset: '20' });
        let { sql, params } = lastCall();
        expect(sql).toMatch(/LIMIT \? OFFSET \?/);
        expect(params).toEqual([10, 20]);

        await petModel.getAllPets({ offset: '20' });
        ({ sql, params } = lastCall());
        expect(sql).not.toMatch(/OFFSET/);
        expect(params).toEqual([]);
    });

    test('invalid limits are ignored (0, too large, not a number)', async () => {
        for (const limit of ['0', '1000', 'abc', '-5', '2.5']) {
            await petModel.getAllPets({ limit });
            expect(lastCall().sql).not.toMatch(/LIMIT/);
        }
    });
});

describe('pet information and image references (task 266)', () => {
    test('the list returns each pet with its photo reference and its shelter name', async () => {
        await petModel.getAllPets();
        const { sql } = lastCall();
        expect(sql).toMatch(/p\.pet_id, p\.name, p\.species, p\.breed, p\.age, p\.gender, p\.status/);
        expect(sql).toMatch(/NULLIF\(p\.photo_url, ''\) AS photo_url/);
        expect(sql).toMatch(/u\.name AS shelter_name/);
        expect(sql).toMatch(/FROM pets p LEFT JOIN users u ON u\.user_id = p\.user_id/);
    });

    test('without a sort the pets come in the order they were added', async () => {
        await petModel.getAllPets();
        expect(lastCall().sql).toMatch(/ORDER BY p\.pet_id$/);
    });

    test('getPetById uses the same fields and answers undefined for a missing pet', async () => {
        pool.query.mockResolvedValueOnce([[]]);
        const pet = await petModel.getPetById(999);
        const { sql, params } = lastCall();
        expect(pet).toBeUndefined();
        expect(sql).toMatch(/u\.name AS shelter_name/);
        expect(sql).toMatch(/WHERE p\.pet_id = \?/);
        expect(params).toEqual([999]);
    });

    test('getPetsByUser (My Pets) lists one shelter\'s pets with the same fields', async () => {
        await petModel.getPetsByUser(14);
        const { sql, params } = lastCall();
        expect(sql).toMatch(/NULLIF\(p\.photo_url, ''\) AS photo_url/);
        expect(sql).toMatch(/WHERE p\.user_id = \?/);
        expect(params).toEqual([14]);
    });
});

describe('search by name (task 270)', () => {
    test('?name=mil looks for names containing "mil" (any letter case)', async () => {
        await petModel.getAllPets({ name: '  MIL ' });
        const { sql, params } = lastCall();
        expect(sql).toMatch(/p\.name LIKE \?/);
        expect(params).toEqual(['%mil%']);
    });

    test('% and _ typed in the search are searched as themselves, not as wildcards', async () => {
        await petModel.getAllPets({ name: '50%_off' });
        expect(lastCall().params).toEqual(['%50\\%\\_off%']);
    });

    test('an empty search is ignored', async () => {
        await petModel.getAllPets({ name: '   ' });
        expect(lastCall().sql).not.toMatch(/LIKE/);
    });
});

describe('filter by species (task 271)', () => {
    test('?species=Cat compares without letter case, so "cat" and "Cat" pets are both found', async () => {
        await petModel.getAllPets({ species: ' Cat ' });
        const { sql, params } = lastCall();
        expect(sql).toMatch(/LOWER\(p\.species\) = \?/);
        expect(params).toEqual(['cat']);
    });
});

describe('filter by breed (task 272)', () => {
    test('?breed=short finds breeds containing "short", together with other filters', async () => {
        await petModel.getAllPets({ breed: ' Short ', species: 'cat' });
        const { sql, params } = lastCall();
        expect(sql).toMatch(/p\.breed LIKE \? AND LOWER\(p\.species\) = \?/);
        expect(params).toEqual(['%short%', 'cat']);
    });
});

describe('filter by gender (task 273)', () => {
    test('?gender=Female is sent as "female"', async () => {
        await petModel.getAllPets({ gender: 'Female' });
        const { sql, params } = lastCall();
        expect(sql).toMatch(/p\.gender = \?/);
        expect(params).toEqual(['female']);
    });

    test('a gender that does not exist is ignored instead of returning no pets', async () => {
        await petModel.getAllPets({ gender: 'robot' });
        expect(lastCall().sql).not.toMatch(/p\.gender = \?/);
    });
});

describe('sort by name (task 274)', () => {
    test('?sort=name sorts A to Z, ?sort=name&order=desc Z to A, same names by id', async () => {
        await petModel.getAllPets({ sort: 'name' });
        expect(lastCall().sql).toMatch(/ORDER BY p\.name ASC, p\.pet_id/);
        await petModel.getAllPets({ sort: 'Name', order: 'DESC' });
        expect(lastCall().sql).toMatch(/ORDER BY p\.name DESC, p\.pet_id/);
    });

    test('a sort or order that is not allowed never reaches the SQL', async () => {
        await petModel.getAllPets({ sort: 'name; DROP TABLE pets', order: 'sideways' });
        const { sql } = lastCall();
        expect(sql).toMatch(/ORDER BY p\.pet_id$/);
        expect(sql).not.toMatch(/DROP/);
    });
});

describe('sort by age (task 275)', () => {
    test('?sort=age: youngest first, ?order=desc oldest first; pets without an age last', async () => {
        await petModel.getAllPets({ sort: 'age' });
        expect(lastCall().sql).toMatch(/ORDER BY p\.age IS NULL, p\.age ASC, p\.pet_id/);
        await petModel.getAllPets({ sort: 'age', order: 'desc' });
        expect(lastCall().sql).toMatch(/ORDER BY p\.age IS NULL, p\.age DESC, p\.pet_id/);
    });

    test('minAge and maxAge are whole years from 0 to 30; other values are ignored', async () => {
        await petModel.getAllPets({ minAge: '1', maxAge: '3' });
        let { sql, params } = lastCall();
        expect(sql).toMatch(/p\.age >= \? AND p\.age <= \?/);
        expect(params).toEqual([1, 3]);

        await petModel.getAllPets({ minAge: '-1', maxAge: 'old' });
        ({ sql } = lastCall());
        expect(sql).not.toMatch(/p\.age [<>]=/);
    });
});
