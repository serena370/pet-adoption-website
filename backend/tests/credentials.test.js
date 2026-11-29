// Unit tests for services/credentials.js (real bcrypt; the user model is a fake, no database needed)
jest.mock('../models/userModel', () => ({
    createUser: jest.fn(),
    isEmailTaken: jest.fn(),
    getUserByEmail: jest.fn(),
    getUserById: jest.fn(),
    updateUser: jest.fn(),
    updatePasswordHash: jest.fn()
}));

const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const { hashPassword } = require('../utils/password');
const { verifyCredentials } = require('../services/credentials');

describe('verifyCredentials', () => {
    let storedUser;

    beforeAll(async () => {
        delete process.env.BCRYPT_SALT_ROUNDS;   // default: 10 rounds
        storedUser = {
            user_id: 7,
            name: 'Elie Test',
            email: 'elie@example.com',
            password: await hashPassword('secret123'),
            role: 'adopter',
            created_at: new Date()
        };
    });

    beforeEach(() => {
        jest.clearAllMocks();
        userModel.getUserByEmail.mockResolvedValue(storedUser);
        userModel.updatePasswordHash.mockResolvedValue(true);
    });

    test('right email and password: returns the user without the password', async () => {
        const user = await verifyCredentials('elie@example.com', 'secret123');

        expect(user).toEqual({ id: 7, name: 'Elie Test', email: 'elie@example.com', role: 'adopter' });
        expect('password' in user).toBe(false);
    });

    test('looks the email up without surrounding spaces', async () => {
        await verifyCredentials('  elie@example.com ', 'secret123');
        expect(userModel.getUserByEmail).toHaveBeenCalledWith('elie@example.com');
    });

    test('wrong password: null', async () => {
        expect(await verifyCredentials('elie@example.com', 'Secret123')).toBe(null);
    });

    test('unknown email: null, but a bcrypt comparison is still done (same work as a wrong password)', async () => {
        userModel.getUserByEmail.mockResolvedValue(undefined);
        const compareSpy = jest.spyOn(bcrypt, 'compare');

        expect(await verifyCredentials('nobody@example.com', 'secret123')).toBe(null);
        expect(compareSpy.mock.calls.length).toBe(1);

        compareSpy.mockClear();
        userModel.getUserByEmail.mockResolvedValue(storedUser);
        await verifyCredentials('elie@example.com', 'wrong-password');
        expect(compareSpy.mock.calls.length).toBe(1);

        compareSpy.mockRestore();
    });

    test('the dummy hash for unknown emails is made only once', async () => {
        userModel.getUserByEmail.mockResolvedValue(undefined);
        await verifyCredentials('a@example.com', 'x123456');   // makes sure it exists
        const hashSpy = jest.spyOn(bcrypt, 'hash');

        await verifyCredentials('b@example.com', 'x123456');
        await verifyCredentials('c@example.com', 'x123456');
        expect(hashSpy.mock.calls.length).toBe(0);
        hashSpy.mockRestore();
    });

    test.each([
        ['an empty email', '', 'secret123'],
        ['an email of spaces', '   ', 'secret123'],
        ['an empty password', 'elie@example.com', ''],
        ['a non-text password', 'elie@example.com', 123456],
        ['a non-text email', ['elie@example.com'], 'secret123'],
    ])('%s: null without asking the database', async (_case, email, password) => {
        expect(await verifyCredentials(email, password)).toBe(null);
        expect(userModel.getUserByEmail).not.toHaveBeenCalled();
    });

    test('a hash made with the current salt rounds is not re-hashed', async () => {
        await verifyCredentials('elie@example.com', 'secret123');
        expect(userModel.updatePasswordHash).not.toHaveBeenCalled();
    });

    test('an older, weaker hash is upgraded at login when BCRYPT_SALT_ROUNDS is raised', async () => {
        process.env.BCRYPT_SALT_ROUNDS = '11';
        try {
            const user = await verifyCredentials('elie@example.com', 'secret123');

            expect(user.id).toBe(7);
            expect(userModel.updatePasswordHash.mock.calls.length).toBe(1);
            const [userId, newHash] = userModel.updatePasswordHash.mock.calls[0];
            expect(userId).toBe(7);
            expect(newHash.split('$')[2]).toBe('11');
            expect(await bcrypt.compare('secret123', newHash)).toBe(true);
        } finally {
            delete process.env.BCRYPT_SALT_ROUNDS;
        }
    });

    test('no upgrade after a wrong password', async () => {
        process.env.BCRYPT_SALT_ROUNDS = '11';
        try {
            await verifyCredentials('elie@example.com', 'wrong-password');
            expect(userModel.updatePasswordHash).not.toHaveBeenCalled();
        } finally {
            delete process.env.BCRYPT_SALT_ROUNDS;
        }
    });

    test('if saving the upgraded hash fails, the login still succeeds', async () => {
        process.env.BCRYPT_SALT_ROUNDS = '11';
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        userModel.updatePasswordHash.mockRejectedValue(new Error('database is read-only'));
        try {
            const user = await verifyCredentials('elie@example.com', 'secret123');
            expect(user.id).toBe(7);
            expect(errorSpy.mock.calls.length).toBe(1);
        } finally {
            delete process.env.BCRYPT_SALT_ROUNDS;
            errorSpy.mockRestore();
        }
    });

    test('a database error is passed on (the controller answers 500)', async () => {
        userModel.getUserByEmail.mockRejectedValue(new Error('connection lost'));
        await expect(verifyCredentials('elie@example.com', 'secret123')).rejects.toThrow(Error);
    });
});
