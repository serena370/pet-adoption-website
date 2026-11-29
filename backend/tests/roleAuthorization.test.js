// Unit tests for the role checks in middleware/authMiddleware.js (no database needed).
// req.user is what authenticate puts on the request after checking the JWT.
const { authorize, requireAdopter, requireShelter } = require('../middleware/authMiddleware');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

function check(middleware, user) {
    const req = user === undefined ? {} : { user };
    const res = mockResponse();
    const next = jest.fn();
    middleware(req, res, next);
    return { res, next };
}

describe('requireAdopter (adopter authorization)', () => {
    test('adopter: allowed', () => {
        const { res, next } = check(requireAdopter, { id: 15, role: 'adopter' });
        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
    });

    test('shelter: 403 FORBIDDEN "only for adopters", the controller is not reached', () => {
        const { res, next } = check(requireAdopter, { id: 14, role: 'shelter' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'FORBIDDEN', message: 'Forbidden: this feature is only for adopters' });
    });

    test('unknown or missing role: 403', () => {
        expect(check(requireAdopter, { id: 1, role: 'admin' }).res.status).toHaveBeenCalledWith(403);
        expect(check(requireAdopter, { id: 1 }).res.status).toHaveBeenCalledWith(403);
        expect(check(requireAdopter, undefined).res.status).toHaveBeenCalledWith(403);
    });

    test('the role must match exactly (no upper case or spaces)', () => {
        expect(check(requireAdopter, { id: 1, role: 'Adopter' }).next).not.toHaveBeenCalled();
        expect(check(requireAdopter, { id: 1, role: ' adopter' }).next).not.toHaveBeenCalled();
    });
});

describe('requireShelter (shelter authorization)', () => {
    test('shelter: allowed', () => {
        const { res, next } = check(requireShelter, { id: 14, role: 'shelter' });
        expect(next).toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
    });

    test('adopter: 403 FORBIDDEN "only for shelters", the controller is not reached', () => {
        const { res, next } = check(requireShelter, { id: 15, role: 'adopter' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'FORBIDDEN', message: 'Forbidden: this feature is only for shelters' });
    });

    test('unknown or missing role: 403', () => {
        expect(check(requireShelter, { id: 1, role: 'admin' }).res.status).toHaveBeenCalledWith(403);
        expect(check(requireShelter, undefined).res.status).toHaveBeenCalledWith(403);
    });

    test('adopter and shelter guards never both let the same user through', () => {
        for (const role of ['adopter', 'shelter', 'admin', undefined]) {
            const passes = [requireAdopter, requireShelter].filter((guard) => check(guard, { id: 1, role }).next.mock.calls.length > 0);
            expect(passes.length).toBeLessThanOrEqual(1);
        }
    });
});

describe('authorize with several or unknown roles', () => {
    test('several roles: each of them is allowed', () => {
        const both = authorize('adopter', 'shelter');
        expect(check(both, { id: 1, role: 'adopter' }).next).toHaveBeenCalled();
        expect(check(both, { id: 2, role: 'shelter' }).next).toHaveBeenCalled();
    });

    test('a role name that does not exist opens the route to nobody', () => {
        const typo = authorize('sheltr');
        const { res, next } = check(typo, { id: 1, role: 'sheltr' });
        expect(next).not.toHaveBeenCalled();
        expect(res.json.mock.calls[0][0].message).toBe('Forbidden: this feature is only for nobody');
    });
});
