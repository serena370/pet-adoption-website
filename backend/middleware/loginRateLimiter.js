// Brute-force protection for POST /api/auth/login.
//
// Counts FAILED logins (answers with status 401) and blocks new attempts for a while:
//   - 5 failures for the same email from the same computer (IP)  → blocked 15 minutes
//   - 20 failures from the same computer, whatever the email      → blocked 15 minutes
// A successful login (200) resets the counter for that email + computer.
// Blocked requests get 429 { success: false, code: 'TOO_MANY_ATTEMPTS', message, retryAfter }
// and a Retry-After header (seconds). The login page shows the message.
//
// The counters live in memory: they are reset when the server restarts, which is fine for this project.

const DEFAULTS = {
    windowMs: 15 * 60 * 1000,   // 15 minutes, counted from the first failure
    maxPerEmail: 5,
    maxPerIp: 20,
    maxEntries: 10000           // safety limit for the memory used by the counters
};

function createLoginRateLimiter(options = {}) {
    const settings = { ...DEFAULTS, ...options };
    const now = options.now || Date.now;
    const failures = new Map();   // key → { count, firstFailureAt }

    function activeEntry(key) {
        const entry = failures.get(key);
        if (entry && now() - entry.firstFailureAt >= settings.windowMs) {
            failures.delete(key);   // the 15 minutes are over
            return undefined;
        }
        return entry;
    }

    function removeExpiredEntries() {
        for (const key of failures.keys()) activeEntry(key);
    }

    function recordFailure(key) {
        const entry = activeEntry(key);
        if (entry) {
            entry.count += 1;
        } else {
            if (failures.size >= settings.maxEntries) removeExpiredEntries();
            failures.set(key, { count: 1, firstFailureAt: now() });
        }
    }

    function keysFor(req) {
        const ip = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        return { ipKey: `ip:${ip}`, emailKey: `ip-email:${ip}|${email}` };
    }

    function loginRateLimiter(req, res, next) {
        const { ipKey, emailKey } = keysFor(req);

        const blockedBy = [
            { entry: activeEntry(emailKey), max: settings.maxPerEmail },
            { entry: activeEntry(ipKey), max: settings.maxPerIp }
        ].find(({ entry, max }) => entry && entry.count >= max);

        if (blockedBy) {
            const retryAfter = Math.max(1, Math.ceil((blockedBy.entry.firstFailureAt + settings.windowMs - now()) / 1000));
            const minutes = Math.ceil(retryAfter / 60);
            res.set('Retry-After', String(retryAfter));
            return res.status(429).json({
                success: false,
                code: 'TOO_MANY_ATTEMPTS',
                message: `Too many failed login attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
                retryAfter
            });
        }

        // Look at the answer once it has been sent: 401 = failed login, 200 = success
        res.on('finish', () => {
            if (res.statusCode === 401) {
                recordFailure(emailKey);
                recordFailure(ipKey);
            } else if (res.statusCode === 200) {
                failures.delete(emailKey);
            }
        });

        next();
    }

    loginRateLimiter.reset = () => failures.clear();
    loginRateLimiter.settings = settings;
    return loginRateLimiter;
}

// The limiter used by the app (one shared set of counters)
const loginRateLimiter = createLoginRateLimiter();

module.exports = { loginRateLimiter, createLoginRateLimiter };
