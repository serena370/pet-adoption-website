// Unit tests for userModel.getPublicUserById and userModel.updateProfile with a fake database (no MySQL needed).
jest.mock('../db', () => ({ query: jest.fn() }));

const db = require('../db');
const userModel = require('../models/userModel');

const CREATED_AT = new Date('2026-11-29T00:00:00Z');
const row = { user_id: 15, name: 'QA Adopter', email: 'adopter.qa@example.com', role: 'adopter', created_at: CREATED_AT };

describe('userModel.getPublicUserById', () => {
    beforeEach(() => jest.clearAllMocks());

    test('reads the profile without the password column', async () => {
        db.query.mockResolvedValue([[row]]);
        const user = await userModel.getPublicUserById(15);

        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toBe('SELECT user_id, name, email, role, created_at FROM users WHERE user_id = ?');
        expect(params).toEqual([15]);
        expect(user).toEqual({ id: 15, name: 'QA Adopter', email: 'adopter.qa@example.com', role: 'adopter', createdAt: CREATED_AT });
    });

    test('unknown id: null', async () => {
        db.query.mockResolvedValue([[]]);
        expect(await userModel.getPublicUserById(999)).toBeNull();
    });
});

describe('userModel.updateProfile', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // UPDATE → { affectedRows }, then SELECT → [row]
        db.query.mockImplementation(async (sql) => {
            if (sql.startsWith('UPDATE')) return [{ affectedRows: 1 }];
            return [[{ ...row, name: 'New Name' }]];
        });
    });

    test('updates the name with a parameterized query and returns the saved profile', async () => {
        const user = await userModel.updateProfile(15, { name: 'New Name' });

        const [sql, params] = db.query.mock.calls[0];
        expect(sql).toBe('UPDATE users SET name = ? WHERE user_id = ?');
        expect(params).toEqual(['New Name', 15]);
        expect(user.name).toBe('New Name');
        expect(user).not.toHaveProperty('password');
    });

    test('updates the email', async () => {
        await userModel.updateProfile(15, { email: 'new@example.com' });
        expect(db.query.mock.calls[0]).toEqual(['UPDATE users SET email = ? WHERE user_id = ?', ['new@example.com', 15]]);
    });

    test('name and email in one UPDATE', async () => {
        await userModel.updateProfile(15, { name: 'New Name', email: 'new@example.com' });
        expect(db.query.mock.calls[0]).toEqual(['UPDATE users SET name = ?, email = ? WHERE user_id = ?', ['New Name', 'new@example.com', 15]]);
    });

    test('updates the password column with the given hash', async () => {
        const hash = '$2b$10$PIUhda4zMUAQ3Q/SNDpf3egf.bpYmLK1aywn4xx0LzHQertHOP9JG';
        await userModel.updateProfile(15, { passwordHash: hash });
        expect(db.query.mock.calls[0]).toEqual(['UPDATE users SET password = ? WHERE user_id = ?', [hash, 15]]);
    });

    test('a plain password is refused and nothing is sent to the database', async () => {
        await expect(userModel.updateProfile(15, { passwordHash: 'NewPass-2026' })).rejects.toThrow('bcrypt hash');
        await expect(userModel.updateProfile(15, { name: 'X', passwordHash: '' })).rejects.toThrow(Error);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('unknown user: null', async () => {
        db.query.mockResolvedValueOnce([{ affectedRows: 0 }]);
        expect(await userModel.updateProfile(999, { name: 'X' })).toBeNull();
    });

    test('no field to change: throws instead of sending an empty UPDATE', async () => {
        await expect(userModel.updateProfile(15, {})).rejects.toThrow(Error);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('ignores fields that are not part of the profile, such as role', async () => {
        await userModel.updateProfile(15, { name: 'New Name', role: 'shelter' });
        expect(db.query.mock.calls[0][0]).toBe('UPDATE users SET name = ? WHERE user_id = ?');
    });
});

describe('userModel.isEmailTakenByOther', () => {
    beforeEach(() => jest.clearAllMocks());

    test('looks for the email among the other accounts only', async () => {
        db.query.mockResolvedValue([[{ 1: 1 }]]);
        expect(await userModel.isEmailTakenByOther('shelter.qa@example.com', 15)).toBe(true);
        expect(db.query.mock.calls[0]).toEqual(['SELECT 1 FROM users WHERE email = ? AND user_id <> ? LIMIT 1', ['shelter.qa@example.com', 15]]);
    });

    test('free email (or only the user\'s own): false', async () => {
        db.query.mockResolvedValue([[]]);
        expect(await userModel.isEmailTakenByOther('adopter.qa@example.com', 15)).toBe(false);
    });
});
