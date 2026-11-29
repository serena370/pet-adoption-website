// Unit tests for userModel.createUser with a fake database connection (no MySQL needed).
// They check the SQL that is sent, the values stored, and what is returned.
jest.mock('../db', () => ({ query: jest.fn() }));

const db = require('../db');
const userModel = require('../models/userModel');

// A real-format bcrypt hash (60 characters)
const HASH = '$2b$10$PIUhda4zMUAQ3Q/SNDpf3egf.bpYmLK1aywn4xx0LzHQertHOP9JG';
const CREATED_AT = new Date('2026-11-23T19:40:00Z');

describe('userModel.createUser', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // INSERT → { insertId }, then SELECT → [row]
        db.query.mockImplementation(async (sql, params) => {
            if (sql.startsWith('INSERT')) return [{ insertId: 42, affectedRows: 1 }];
            return [[{ user_id: params[0], name: 'Elie Test', email: 'elie@example.com', role: 'adopter', created_at: CREATED_AT }]];
        });
    });

    test('inserts name, email, password hash and role "adopter" with a parameterized query', async () => {
        await userModel.createUser('Elie Test', 'elie@example.com', HASH);

        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toBe('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)');
        expect(params).toEqual(['Elie Test', 'elie@example.com', HASH, 'adopter']);
    });

    test('reads the new row back by its id, without selecting the password', async () => {
        await userModel.createUser('Elie Test', 'elie@example.com', HASH);

        const [sql, params] = db.query.mock.calls[1];
        expect(sql).toBe('SELECT user_id, name, email, role, created_at FROM users WHERE user_id = ?');
        expect(params).toEqual([42]);
    });

    test('returns the stored user without the password', async () => {
        const user = await userModel.createUser('Elie Test', 'elie@example.com', HASH);

        expect(user).toEqual({ id: 42, name: 'Elie Test', email: 'elie@example.com', role: 'adopter', createdAt: CREATED_AT });
        expect('password' in user).toBe(false);
    });

    test.each([
        ['a plain password', 'secret123'],
        ['an empty value', ''],
        ['no value', undefined],
        ['a truncated hash', HASH.slice(0, 40)],
    ])('refuses to store %s and does not touch the database', async (_case, value) => {
        await expect(userModel.createUser('Elie Test', 'elie@example.com', value)).rejects.toThrow(Error);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('updatePasswordHash: parameterized UPDATE of that user only', async () => {
        db.query.mockResolvedValue([{ affectedRows: 1 }]);
        const updated = await userModel.updatePasswordHash(42, HASH);

        expect(updated).toBe(true);
        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toBe('UPDATE users SET password = ? WHERE user_id = ?');
        expect(params).toEqual([HASH, 42]);
    });

    test('updatePasswordHash: false when no user has that id', async () => {
        db.query.mockResolvedValue([{ affectedRows: 0 }]);
        expect(await userModel.updatePasswordHash(999, HASH)).toBe(false);
    });

    test('updatePasswordHash: refuses a plain password', async () => {
        await expect(userModel.updatePasswordHash(42, 'secret123')).rejects.toThrow(Error);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('passes on the duplicate-email error from MySQL (the controller turns it into 409)', async () => {
        db.query.mockRejectedValue(Object.assign(new Error("Duplicate entry 'elie@example.com' for key 'users.email'"), { code: 'ER_DUP_ENTRY' }));

        await expect(userModel.createUser('Elie Test', 'elie@example.com', HASH)).rejects.toThrow(Error);
    });
});
