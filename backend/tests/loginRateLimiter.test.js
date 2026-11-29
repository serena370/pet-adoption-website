// Unit tests for middleware/loginRateLimiter.js (fake clock, no server or database needed)
const { EventEmitter } = require('events');
const { createLoginRateLimiter, loginRateLimiter } = require('../middleware/loginRateLimiter');

const MINUTE = 60 * 1000;

// Fake response: records status/json/headers; send(status) simulates the controller answering
function mockResponse() {
    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res.status = jest.fn((code) => { res.statusCode = code; return res; });
    res.json = jest.fn(() => res);
    res.set = jest.fn((name, value) => { res.headers[name] = value; return res; });
    return res;
}

describe('loginRateLimiter', () => {
    let clock;
    let limiter;

    // One login attempt: returns 'blocked' (429 from the limiter) or 'passed' (the controller ran)
    function attempt({ ip = '1.1.1.1', email = 'elie@example.com', result = 401 } = {}) {
        const req = { ip, body: { email } };
        const res = mockResponse();
        const next = jest.fn();
        limiter(req, res, next);
        if (!next.mock.calls.length) return { outcome: 'blocked', res };
        res.statusCode = result;      // what the controller answered
        res.emit('finish');
        return { outcome: 'passed', res };
    }

    beforeEach(() => {
        clock = 1_000_000;
        limiter = createLoginRateLimiter({ now: () => clock });
    });

    test('4 failed attempts are still allowed', () => {
        for (let i = 0; i < 4; i++) attempt();
        expect(attempt().outcome).toBe('passed');
    });

    test('after 5 failures for the same email, the 6th attempt gets 429', () => {
        for (let i = 0; i < 5; i++) attempt();
        const { outcome, res } = attempt();

        expect(outcome).toBe('blocked');
        expect(res.status).toHaveBeenCalledWith(429);
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            code: 'TOO_MANY_ATTEMPTS',
            message: 'Too many failed login attempts. Please try again in 15 minutes.',
            retryAfter: 900
        });
        expect(res.headers['Retry-After']).toBe('900');
    });

    test('even the right password is refused while blocked', () => {
        for (let i = 0; i < 5; i++) attempt();
        expect(attempt({ result: 200 }).outcome).toBe('blocked');
    });

    test('the email is compared without spaces or capital letters', () => {
        for (let i = 0; i < 5; i++) attempt({ email: i % 2 ? ' ELIE@example.com ' : 'elie@example.com' });
        expect(attempt().outcome).toBe('blocked');
    });

    test('the wait shown goes down with time, and the block ends after 15 minutes', () => {
        for (let i = 0; i < 5; i++) attempt();

        clock += 14 * MINUTE;
        const later = attempt();
        expect(later.outcome).toBe('blocked');
        expect(later.res.json.mock.calls[0][0].retryAfter).toBe(60);
        expect(later.res.json.mock.calls[0][0].message).toBe('Too many failed login attempts. Please try again in 1 minute.');

        clock += 1 * MINUTE;
        expect(attempt().outcome).toBe('passed');
    });

    test('a successful login resets the failures for that email', () => {
        for (let i = 0; i < 4; i++) attempt();
        attempt({ result: 200 });
        for (let i = 0; i < 4; i++) attempt();
        expect(attempt().outcome).toBe('passed');
    });

    test('answers other than 401 (e.g. 400 missing fields, 500) are not counted', () => {
        for (let i = 0; i < 10; i++) attempt({ result: 400 });
        for (let i = 0; i < 10; i++) attempt({ result: 500 });
        expect(attempt().outcome).toBe('passed');
    });

    test('another email or another computer is not blocked by someone else\'s failures', () => {
        for (let i = 0; i < 5; i++) attempt();
        expect(attempt({ email: 'other@example.com' }).outcome).toBe('passed');
        expect(attempt({ ip: '2.2.2.2' }).outcome).toBe('passed');
    });

    test('20 failures from one computer (any emails) block that computer', () => {
        for (let i = 0; i < 20; i++) attempt({ email: `user${i}@example.com` });
        expect(attempt({ email: 'fresh@example.com' }).outcome).toBe('blocked');
        expect(attempt({ ip: '2.2.2.2', email: 'fresh@example.com' }).outcome).toBe('passed');
    });

    test('limits can be configured', () => {
        limiter = createLoginRateLimiter({ now: () => clock, maxPerEmail: 2 });
        attempt(); attempt();
        expect(attempt().outcome).toBe('blocked');
    });

    test('the app limiter uses 5 per email, 20 per computer, 15 minutes', () => {
        expect(loginRateLimiter.settings.maxPerEmail).toBe(5);
        expect(loginRateLimiter.settings.maxPerIp).toBe(20);
        expect(loginRateLimiter.settings.windowMs).toBe(15 * MINUTE);
    });
});
