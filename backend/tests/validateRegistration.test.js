// Unit tests for the registration validation middleware (no database needed)
const { validateRegistration, checkRegistration } = require('../middleware/validateRegistration');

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
    validateRegistration(req, res, next);
    return { req, res, next };
}

const valid = { name: 'Elie Test', email: 'elie@example.com', password: 'secret123' };

describe('validateRegistration middleware', () => {
    test('valid data: calls next() and does not answer', () => {
        const { res, next } = run(valid);
        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
    });

    test('cleans the data: trims the name, trims and lower-cases the email', () => {
        const { req } = run({ name: '  Elie Test  ', email: '  Elie@Example.COM ', password: 'secret123' });
        expect(req.body).toEqual({ name: 'Elie Test', email: 'elie@example.com', password: 'secret123' });
    });

    test('drops fields that are not expected, such as a role', () => {
        const { req } = run({ ...valid, role: 'shelter', isAdmin: true });
        expect(req.body).toEqual(valid);
    });

    test('does not change the password (spaces are kept)', () => {
        const { req } = run({ ...valid, password: ' pass word ' });
        expect(req.body.password).toBe(' pass word ');
    });

    test.each([
        ['the body is missing', undefined, 'All fields are required'],
        ['name is missing', { email: 'a@b.com', password: 'secret123' }, 'All fields are required'],
        ['email is missing', { name: 'A', password: 'secret123' }, 'All fields are required'],
        ['password is missing', { name: 'A', email: 'a@b.com' }, 'All fields are required'],
        ['name is only spaces', { name: '   ', email: 'a@b.com', password: 'secret123' }, 'All fields are required'],
        ['a field is not text', { name: 123, email: 'a@b.com', password: 'secret123' }, 'All fields are required'],
        ['name is longer than 100', { name: 'x'.repeat(101), email: 'a@b.com', password: 'secret123' }, 'Name must be at most 100 characters'],
        ['name contains HTML', { name: '<script>x</script>', email: 'a@b.com', password: 'secret123' }, 'Name cannot contain < or > characters'],
        ['email has no @', { name: 'A', email: 'not-an-email', password: 'secret123' }, 'Please enter a valid email address'],
        ['email has no domain dot', { name: 'A', email: 'a@b', password: 'secret123' }, 'Please enter a valid email address'],
        ['email contains a space', { name: 'A', email: 'a b@c.com', password: 'secret123' }, 'Please enter a valid email address'],
        ['email is longer than 100', { name: 'A', email: 'a'.repeat(95) + '@b.com', password: 'secret123' }, 'Please enter a valid email address'],
        ['password is shorter than 6', { name: 'A', email: 'a@b.com', password: '12345' }, 'Password must be at least 6 characters long'],
        ['password is longer than 72 bytes', { name: 'A', email: 'a@b.com', password: 'p'.repeat(73) }, 'Password must be at most 72 characters long'],
    ])('answers 400 when %s', (_case, body, message) => {
        const { res, next } = run(body);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].success).toBe(false);
        expect(res.json.mock.calls[0][0].message).toBe(message);
        expect(next).not.toHaveBeenCalled();
    });

    test('accepts the limits exactly: 6-character password, 100-character name', () => {
        const { next } = run({ name: 'x'.repeat(100), email: 'a@b.com', password: '123456' });
        expect(next).toHaveBeenCalled();
    });

    test('lists every problem in "errors", the first one in "message"', () => {
        const { res } = run({ name: '<b>', email: 'bad', password: '123' });
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            message: 'Name cannot contain < or > characters',
            errors: [
                'Name cannot contain < or > characters',
                'Please enter a valid email address',
                'Password must be at least 6 characters long'
            ]
        });
    });

    test('checkRegistration can be used on its own', () => {
        expect(checkRegistration(valid).errors).toHaveLength(0);
        expect(checkRegistration({}).errors).toHaveLength(1);
    });
});
