// Unit tests for middleware/authMiddleware.js with real JWT tokens (no database needed)
const jwt = require('jsonwebtoken');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { generateToken, ISSUER, AUDIENCE } = require('../utils/token');

const SECRET = 'a-long-random-test-secret-0123456789abcdef';
const CLAIMS = { issuer: ISSUER, audience: AUDIENCE };

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

function runAuthenticate(authorization) {
    const req = { headers: authorization ? { authorization } : {} };
    const res = mockResponse();
    const next = jest.fn();
    authenticate(req, res, next);
    return { req, res, next };
}

describe('authenticate', () => {
    beforeAll(() => {
        process.env.JWT_SECRET = SECRET;
    });

    test('valid token: calls next() and puts the user on req.user', () => {
        const token = generateToken({ id: 5, role: 'adopter' });
        const { req, res, next } = runAuthenticate(`Bearer ${token}`);

        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
        expect(req.user.id).toBe(5);
        expect(req.user.role).toBe('adopter');
    });

    test('no Authorization header: 401 NO_TOKEN', () => {
        const { res, next } = runAuthenticate(undefined);
        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'NO_TOKEN', message: 'Unauthorized: No token' });
        expect(next).not.toHaveBeenCalled();
    });

    test('header without "Bearer ": 401 NO_TOKEN', () => {
        const { res } = runAuthenticate('abc.def.ghi');
        expect(res.json.mock.calls[0][0].code).toBe('NO_TOKEN');
    });

    test('expired token: 401 TOKEN_EXPIRED with a "log in again" message', () => {
        const expired = jwt.sign({ id: 5, role: 'adopter', exp: Math.floor(Date.now() / 1000) - 60 }, SECRET, CLAIMS);
        const { res, next } = runAuthenticate(`Bearer ${expired}`);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            code: 'TOKEN_EXPIRED',
            message: 'Your session has expired. Please log in again.'
        });
        expect(next).not.toHaveBeenCalled();
    });

    test('token signed with another secret: 401 INVALID_TOKEN', () => {
        const forged = jwt.sign({ id: 1, role: 'shelter' }, 'not-the-secret', { ...CLAIMS, expiresIn: '1h' });
        const { res, next } = runAuthenticate(`Bearer ${forged}`);

        expect(res.status).toHaveBeenCalledWith(401);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'INVALID_TOKEN', message: 'Invalid token' });
        expect(next).not.toHaveBeenCalled();
    });

    test('token in the old format (no issuer/audience): 401 INVALID_TOKEN, the user must log in again', () => {
        const old = jwt.sign({ id: 5, role: 'adopter' }, SECRET, { expiresIn: '1h' });
        const { res, next } = runAuthenticate(`Bearer ${old}`);
        expect(res.json.mock.calls[0][0].code).toBe('INVALID_TOKEN');
        expect(next).not.toHaveBeenCalled();
    });

    test('garbage token: 401 INVALID_TOKEN', () => {
        const { res } = runAuthenticate('Bearer not-a-token');
        expect(res.json.mock.calls[0][0].code).toBe('INVALID_TOKEN');
    });
});

describe('authorize', () => {
    test('allowed role: calls next()', () => {
        const next = jest.fn();
        authorize('shelter')({ user: { id: 6, role: 'shelter' } }, mockResponse(), next);
        expect(next).toHaveBeenCalled();
    });

    test('other role: 403 FORBIDDEN', () => {
        const res = mockResponse();
        const next = jest.fn();
        authorize('shelter')({ user: { id: 5, role: 'adopter' } }, res, next);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'FORBIDDEN', message: 'Forbidden: this feature is only for shelters' });
        expect(next).not.toHaveBeenCalled();
    });

    test('no user on the request: 403 instead of a crash', () => {
        const res = mockResponse();
        authorize('adopter')({}, res, jest.fn());
        expect(res.status).toHaveBeenCalledWith(403);
    });
});
