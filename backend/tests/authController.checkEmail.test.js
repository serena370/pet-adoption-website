// Unit tests for GET /api/auth/check-email (authController.checkEmail)
// The user model is replaced by a fake, so these tests do not need a MySQL database.
jest.mock('../models/userModel', () => ({
    createUser: jest.fn(),
    isEmailTaken: jest.fn(),
    getUserByEmail: jest.fn(),
    getUserById: jest.fn(),
    updateUser: jest.fn()
}));

const userModel = require('../models/userModel');
const { checkEmail } = require('../controllers/authController');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

describe('GET /api/auth/check-email', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('available: true when no account uses the email', async () => {
        userModel.isEmailTaken.mockResolvedValue(false);
        const res = mockResponse();
        await checkEmail({ query: { email: 'new.person@example.com' } }, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ success: true, email: 'new.person@example.com', available: true });
    });

    test('available: false when the email is already registered', async () => {
        userModel.isEmailTaken.mockResolvedValue(true);
        const res = mockResponse();
        await checkEmail({ query: { email: 'adopter@example.com' } }, res);

        expect(res.json).toHaveBeenCalledWith({ success: true, email: 'adopter@example.com', available: false });
    });

    test('trims and lower-cases the email before checking', async () => {
        userModel.isEmailTaken.mockResolvedValue(true);
        const res = mockResponse();
        await checkEmail({ query: { email: '  Adopter@Example.COM ' } }, res);

        expect(userModel.isEmailTaken).toHaveBeenCalledWith('adopter@example.com');
    });

    test.each([
        ['the email is missing', {}],
        ['the email is empty', { email: '' }],
        ['the email format is invalid', { email: 'not-an-email' }],
        ['the email is longer than 100', { email: 'a'.repeat(95) + '@b.com' }],
        ['the email is sent twice (array)', { email: ['a@b.com', 'c@d.com'] }],
    ])('answers 400 and does not query the database when %s', async (_case, query) => {
        const res = mockResponse();
        await checkEmail({ query }, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Please enter a valid email address' });
        expect(userModel.isEmailTaken).not.toHaveBeenCalled();
    });

    test('answers 500 when the database fails', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        userModel.isEmailTaken.mockRejectedValue(new Error('connection lost'));
        const res = mockResponse();
        await checkEmail({ query: { email: 'a@b.com' } }, res);

        expect(res.status).toHaveBeenCalledWith(500);
        console.error.mockRestore();
    });
});
