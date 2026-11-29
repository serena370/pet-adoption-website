// Unit tests for the profile update validation middleware (no database needed)
const { validateProfileUpdate, checkProfileUpdate } = require('../middleware/validateProfileUpdate');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

function run(body) {
    const req = { body };
    const res = mockResponse();
    const next = jest.fn();
    validateProfileUpdate(req, res, next);
    return { req, res, next };
}

const firstError = (body) => checkProfileUpdate(body).errors[0];

describe('validateProfileUpdate middleware', () => {
    test('valid name, email and password: calls next() and does not answer', () => {
        const { res, next } = run({ name: 'Elie', email: 'elie@example.com', password: 'secret123' });
        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
    });

    test('each field is optional: only the name', () => {
        const { req, next } = run({ name: 'Elie' });
        expect(next).toHaveBeenCalled();
        expect(req.body).toEqual({ name: 'Elie' });
    });

    test('cleans the data: trims the name, trims and lower-cases the email, keeps the password as typed', () => {
        const { req } = run({ name: '  Elie Farah ', email: ' Elie@Example.COM ', password: ' pass word ' });
        expect(req.body).toEqual({ name: 'Elie Farah', email: 'elie@example.com', password: ' pass word ' });
    });

    test('drops fields that are not part of the profile, such as role', () => {
        const { req } = run({ name: 'Elie', role: 'shelter', user_id: 1, isAdmin: true });
        expect(req.body).toEqual({ name: 'Elie' });
    });

    test('an empty password means "keep the current one" and is not passed on', () => {
        const { req, next } = run({ name: 'Elie', password: '' });
        expect(next).toHaveBeenCalled();
        expect(req.body).toEqual({ name: 'Elie' });
    });

    test('invalid data: 400 VALIDATION_ERROR with the first message and the full list', () => {
        const { res, next } = run({ name: '', email: 'elie@example', password: 'abc' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            code: 'VALIDATION_ERROR',
            message: 'Please enter your name',
            errors: ['Please enter your name', 'Please enter a valid email address', 'Password must be at least 6 characters long']
        });
    });

    test('nothing to update: 400', () => {
        const { res } = run({});
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].message).toBe('Nothing to update: send a new name, email or password');
    });

    test('a body that is not an object: 400 instead of a crash', () => {
        expect(run(undefined).res.status).toHaveBeenCalledWith(400);
        expect(run('name=Elie').res.status).toHaveBeenCalledWith(400);
    });
});

describe('checkProfileUpdate rules', () => {
    test('name: required when sent, at most 100 characters, no < or >', () => {
        expect(firstError({ name: '   ' })).toBe('Please enter your name');
        expect(firstError({ name: 'a'.repeat(101) })).toBe('Name must be at most 100 characters');
        expect(firstError({ name: '<script>' })).toBe('Name cannot contain < or > characters');
        expect(firstError({ name: 'a'.repeat(100) })).toBeUndefined();
    });

    test('email: required when sent, valid format, at most 100 characters', () => {
        expect(firstError({ email: '' })).toBe('Please enter your email');
        expect(firstError({ email: 'elie.example.com' })).toBe('Please enter a valid email address');
        expect(firstError({ email: 'elie@example' })).toBe('Please enter a valid email address');
        expect(firstError({ email: 'a'.repeat(95) + '@x.com' })).toBe('Please enter a valid email address');
        expect(firstError({ email: 'elie@example.com' })).toBeUndefined();
    });

    test('password: 6 to 72 characters', () => {
        expect(firstError({ password: '12345' })).toBe('Password must be at least 6 characters long');
        expect(firstError({ password: '123456' })).toBeUndefined();
        expect(firstError({ password: 'a'.repeat(73) })).toBe('Password must be at most 72 characters long');
        expect(firstError({ password: 'é'.repeat(37) })).toBe('Password must be at most 72 characters long');   // 74 bytes
    });

    test('a value of the wrong type counts as missing', () => {
        expect(firstError({ name: 42 })).toBe('Please enter your name');
        expect(firstError({ email: ['a@b.co'] })).toBe('Please enter your email');
        expect(firstError({ password: 123456 })).toBe('Password must be at least 6 characters long');
    });
});
