// Unit tests for utils/token.js with the real jsonwebtoken library (no database needed)
const jwt = require('jsonwebtoken');
const { generateToken, verifyToken, getTokenExpiry, getExpiresIn, checkJwtConfig, ISSUER, AUDIENCE } = require('../utils/token');

const SECRET = 'a-long-random-test-secret-0123456789abcdef';
const user = { id: 7, role: 'shelter', name: 'Happy Paws', email: 's@example.com' };

// Base64url helpers to build hand-made tokens
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

describe('generateToken', () => {
    beforeEach(() => {
        process.env.JWT_SECRET = SECRET;
        delete process.env.JWT_EXPIRES_IN;
    });

    test('contains id, role, sub, issuer and audience, and nothing else about the user', () => {
        const payload = jwt.decode(generateToken(user));

        expect(payload.id).toBe(7);
        expect(payload.role).toBe('shelter');
        expect(payload.sub).toBe('7');
        expect(payload.iss).toBe(ISSUER);
        expect(payload.aud).toBe(AUDIENCE);
        expect('email' in payload).toBe(false);
        expect('name' in payload).toBe(false);
        expect('password' in payload).toBe(false);
    });

    test('is signed with HS256', () => {
        const header = jwt.decode(generateToken(user), { complete: true }).header;
        expect(header.alg).toBe('HS256');
    });

    test('expires after 1 hour by default', () => {
        const payload = jwt.decode(generateToken(user));
        expect(payload.exp - payload.iat).toBe(3600);
    });

    test.each([
        ['30m', 1800],
        ['2h', 7200],
        ['1d', 86400],
    ])('JWT_EXPIRES_IN=%s changes the lifetime', (value, seconds) => {
        process.env.JWT_EXPIRES_IN = value;
        const payload = jwt.decode(generateToken(user));
        expect(payload.exp - payload.iat).toBe(seconds);
    });

    test('an invalid JWT_EXPIRES_IN falls back to 1 hour', () => {
        process.env.JWT_EXPIRES_IN = 'forever';
        expect(getExpiresIn()).toBe('1h');
    });

    test('without JWT_SECRET it throws a clear error', () => {
        delete process.env.JWT_SECRET;
        let message = '';
        try { generateToken(user); } catch (e) { message = e.message; }
        expect(message).toBe('JWT_SECRET is not set in backend/.env');
    });

    test('refuses a user without id or role', () => {
        let threw = 0;
        for (const bad of [undefined, { role: 'adopter' }, { id: 3 }]) {
            try { generateToken(bad); } catch (e) { threw += 1; }
        }
        expect(threw).toBe(3);
    });
});

describe('verifyToken', () => {
    beforeEach(() => {
        process.env.JWT_SECRET = SECRET;
        delete process.env.JWT_EXPIRES_IN;
    });

    function errorName(token) {
        try { verifyToken(token); return 'no error'; } catch (e) { return e.name; }
    }

    test('accepts a token made by generateToken and returns its payload', () => {
        const payload = verifyToken(generateToken(user));
        expect(payload.id).toBe(7);
        expect(payload.role).toBe('shelter');
    });

    test('refuses a token signed with another secret', () => {
        const forged = jwt.sign({ id: 1, role: 'shelter' }, 'another-secret', { issuer: ISSUER, audience: AUDIENCE, expiresIn: '1h' });
        expect(errorName(forged)).toBe('JsonWebTokenError');
    });

    test('refuses an expired token (TokenExpiredError)', () => {
        const expired = jwt.sign({ id: 7, role: 'shelter', exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, { issuer: ISSUER, audience: AUDIENCE });
        expect(errorName(expired)).toBe('TokenExpiredError');
    });

    test('refuses a token in the old format (no issuer / audience)', () => {
        const old = jwt.sign({ id: 7, role: 'shelter' }, SECRET, { expiresIn: '1h' });
        expect(errorName(old)).toBe('JsonWebTokenError');
    });

    test('refuses a token for another audience or from another issuer', () => {
        const otherAud = jwt.sign({ id: 7, role: 'shelter' }, SECRET, { issuer: ISSUER, audience: 'another-app', expiresIn: '1h' });
        const otherIss = jwt.sign({ id: 7, role: 'shelter' }, SECRET, { issuer: 'someone-else', audience: AUDIENCE, expiresIn: '1h' });
        expect(errorName(otherAud)).toBe('JsonWebTokenError');
        expect(errorName(otherIss)).toBe('JsonWebTokenError');
    });

    test('refuses a token signed with another algorithm (HS512), even with the right secret', () => {
        const hs512 = jwt.sign({ id: 7, role: 'shelter' }, SECRET, { algorithm: 'HS512', issuer: ISSUER, audience: AUDIENCE, expiresIn: '1h' });
        expect(errorName(hs512)).toBe('JsonWebTokenError');
    });

    test('refuses an unsigned token (alg "none") that claims to be a shelter', () => {
        const now = Math.floor(Date.now() / 1000);
        const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ id: 1, role: 'shelter', iss: ISSUER, aud: AUDIENCE, iat: now, exp: now + 3600 })}.`;
        expect(errorName(unsigned)).toBe('JsonWebTokenError');
    });

    test('refuses garbage', () => {
        expect(errorName('not-a-token')).toBe('JsonWebTokenError');
    });
});

describe('getTokenExpiry and checkJwtConfig', () => {
    beforeEach(() => {
        process.env.JWT_SECRET = SECRET;
        delete process.env.JWT_EXPIRES_IN;
    });

    test('getTokenExpiry gives the expiry as an ISO date about 1 hour ahead', () => {
        const expiresAt = new Date(getTokenExpiry(generateToken(user))).getTime();
        const inOneHour = Date.now() + 3600 * 1000;
        expect(Math.abs(expiresAt - inOneHour) < 5000).toBe(true);
    });

    test('getTokenExpiry is null for garbage', () => {
        expect(getTokenExpiry('garbage')).toBe(null);
    });

    test('no problems with a long secret and a valid lifetime', () => {
        process.env.JWT_EXPIRES_IN = '2h';
        expect(checkJwtConfig()).toEqual([]);
    });

    test('reports a missing secret, a short secret and an invalid lifetime', () => {
        delete process.env.JWT_SECRET;
        expect(checkJwtConfig()[0].startsWith('JWT_SECRET is not set')).toBe(true);

        process.env.JWT_SECRET = 'short';
        process.env.JWT_EXPIRES_IN = 'forever';
        const problems = checkJwtConfig();
        expect(problems).toHaveLength(2);
        expect(problems[0].includes('shorter than 32')).toBe(true);
        expect(problems[1].includes('JWT_EXPIRES_IN "forever"')).toBe(true);
    });
});
