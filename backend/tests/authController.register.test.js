// Unit tests for POST /api/auth/register (authController.register)
// The user model is replaced by a fake, so these tests do not need a MySQL database.
// The data is already checked by middleware/validateRegistration.js before the controller runs
// (see tests/validateRegistration.test.js), so these tests send valid, cleaned data.
jest.mock('../models/userModel', () => ({
    createUser: jest.fn(),
    isEmailTaken: jest.fn(),
    getUserByEmail: jest.fn(),
    getUserById: jest.fn(),
    updateUser: jest.fn()
}));

const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const { register } = require('../controllers/authController');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

const validBody = { name: 'Elie Test', email: 'elie.test@example.com', password: 'secret123' };
// What userModel.createUser returns: the stored row, without the password
const savedUser = { id: 42, name: 'Elie Test', email: 'elie.test@example.com', role: 'adopter', createdAt: '2026-11-23T19:40:00.000Z' };

describe('POST /api/auth/register', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        userModel.isEmailTaken.mockResolvedValue(false);
        userModel.createUser.mockResolvedValue(savedUser);
    });

    test('registers a new adopter and returns 201', async () => {
        const res = mockResponse();
        await register({ body: validBody }, res);

        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith({
            success: true,
            message: 'User registered successfully',
            user: savedUser
        });
    });

    test('stores a bcrypt hash, never the plain password', async () => {
        await register({ body: validBody }, mockResponse());

        const [name, email, storedPassword] = userModel.createUser.mock.calls[0];
        expect(name).toBe('Elie Test');
        expect(email).toBe('elie.test@example.com');
        expect(storedPassword).not.toBe(validBody.password);
        expect(await bcrypt.compare(validBody.password, storedPassword)).toBe(true);
    });

    test('never passes a role to the database (accounts are always adopters)', async () => {
        const res = mockResponse();
        await register({ body: validBody }, res);

        expect(userModel.createUser.mock.calls[0]).toHaveLength(3);
        expect(res.json.mock.calls[0][0].user.role).toBe('adopter');
    });

    test('returns 409 when the email is already registered', async () => {
        userModel.isEmailTaken.mockResolvedValue(true);
        const res = mockResponse();
        await register({ body: validBody }, res);

        expect(userModel.isEmailTaken).toHaveBeenCalledWith('elie.test@example.com');
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Email already in use' });
        expect(userModel.createUser).not.toHaveBeenCalled();
    });

    test('returns 409 when the database reports a duplicate email', async () => {
        userModel.createUser.mockRejectedValue(Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }));
        const res = mockResponse();
        await register({ body: validBody }, res);

        expect(res.status).toHaveBeenCalledWith(409);
    });

    test('returns 500 when the database fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        userModel.isEmailTaken.mockRejectedValue(new Error('connection lost'));
        const res = mockResponse();
        await register({ body: validBody }, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Server error' });
        console.error.mockRestore();
    });
});
