// Unit tests for POST /api/auth/login (authController.login): the typed password is checked
// against the stored bcrypt hash, and the hash never leaves the server.
// The user model is replaced by a fake, so these tests do not need a MySQL database.
jest.mock('../models/userModel', () => ({
    createUser: jest.fn(),
    isEmailTaken: jest.fn(),
    getUserByEmail: jest.fn(),
    getUserById: jest.fn(),
    updateUser: jest.fn(),
    updatePasswordHash: jest.fn()
}));

const userModel = require('../models/userModel');
const { hashPassword } = require('../utils/password');
const { login } = require('../controllers/authController');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

describe('POST /api/auth/login', () => {
    let storedUser;

    beforeAll(async () => {
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
        storedUser = {
            user_id: 7,
            name: 'Elie Test',
            email: 'elie@example.com',
            password: await hashPassword('secret123'),   // what the database holds
            role: 'adopter'
        };
    });

    beforeEach(() => {
        jest.clearAllMocks();
        userModel.getUserByEmail.mockResolvedValue(storedUser);
    });

    test('right password: 200 with success, a token and the user', async () => {
        const res = mockResponse();
        await login({ body: { email: ' elie@example.com ', password: 'secret123' } }, res);

        expect(userModel.getUserByEmail).toHaveBeenCalledWith('elie@example.com');
        expect(res.status).toHaveBeenCalledWith(200);
        const body = res.json.mock.calls[0][0];
        expect(body.success).toBe(true);
        expect(typeof body.token).toBe('string');
        expect(typeof body.expiresAt).toBe('string');
        expect(new Date(body.expiresAt).getTime() > Date.now()).toBe(true);
        expect(body.user).toEqual({ id: 7, name: 'Elie Test', email: 'elie@example.com', role: 'adopter' });
    });

    test('the response never contains the password hash', async () => {
        const res = mockResponse();
        await login({ body: { email: 'elie@example.com', password: 'secret123' } }, res);

        expect(JSON.stringify(res.json.mock.calls[0][0]).includes(storedUser.password)).toBe(false);
    });

    test('the password hash is not written to the server log', async () => {
        const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
        await login({ body: { email: 'elie@example.com', password: 'secret123' } }, mockResponse());

        const logged = logSpy.mock.calls.map((args) => JSON.stringify(args)).join(' ');
        expect(logged.includes(storedUser.password)).toBe(false);
        logSpy.mockRestore();
    });

    const INVALID = { success: false, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' };

    test('wrong password: 401 INVALID_CREDENTIALS', async () => {
        const res = mockResponse();
        await login({ body: { email: 'elie@example.com', password: 'wrong-pass' } }, res);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith(INVALID);
    });

    test('unknown email: the same 401 answer (does not say which part is wrong)', async () => {
        userModel.getUserByEmail.mockResolvedValue(undefined);
        const res = mockResponse();
        await login({ body: { email: 'nobody@example.com', password: 'secret123' } }, res);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith(INVALID);
    });

    test.each([
        ['email is missing', { password: 'secret123' }],
        ['password is missing', { email: 'elie@example.com' }],
        ['email is only spaces', { email: '   ', password: 'secret123' }],
        ['email is not text', { email: 42, password: 'secret123' }],
        ['there is no body', undefined],
    ])('400 MISSING_FIELDS when %s, without asking the database', async (_case, body) => {
        const res = mockResponse();
        await login({ body }, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'MISSING_FIELDS', message: 'Email and password are required' });
        expect(userModel.getUserByEmail).not.toHaveBeenCalled();
    });

    test('JWT_SECRET missing from .env: 500 SERVER_ERROR and a clear log line', async () => {
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const savedSecret = process.env.JWT_SECRET;
        delete process.env.JWT_SECRET;

        const res = mockResponse();
        await login({ body: { email: 'elie@example.com', password: 'secret123' } }, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json.mock.calls[0][0].code).toBe('SERVER_ERROR');
        expect(errorSpy.mock.calls.map((args) => args.join(' ')).join(' ').includes('JWT_SECRET is not set')).toBe(true);

        process.env.JWT_SECRET = savedSecret;
        errorSpy.mockRestore();
    });

    test('the token carries the user id and role and expires after 1 hour', async () => {
        const jwt = require('jsonwebtoken');
        const res = mockResponse();
        await login({ body: { email: 'elie@example.com', password: 'secret123' } }, res);

        const payload = jwt.verify(res.json.mock.calls[0][0].token, process.env.JWT_SECRET);
        expect(payload.id).toBe(7);
        expect(payload.role).toBe('adopter');
        expect(payload.exp - payload.iat).toBe(3600);
    });

    test('database failure: 500 SERVER_ERROR without internal details', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        userModel.getUserByEmail.mockRejectedValue(new Error('ECONNREFUSED 127.0.0.1:3306'));
        const res = mockResponse();
        await login({ body: { email: 'elie@example.com', password: 'secret123' } }, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'SERVER_ERROR', message: 'Server error. Please try again later.' });
        console.error.mockRestore();
    });
});
