// Checks how every API route is protected, by reading the routers themselves (no server or database).
// Each route must be listed below with its protection; a new route that is not listed makes the test
// fail, so nobody can add an endpoint without deciding who may use it.
//   public  - anybody, no token
//   login   - any logged-in user (authenticate)
//   own     - logged-in user, own account only (authenticate + allowOwnAccountOnly)
//   adopter - logged-in adopters only (authenticate + requireAdopter)
//   shelter - logged-in shelters only (authenticate + requireShelter)
jest.mock('../db', () => ({ query: jest.fn() }));

const { authenticate, requireAdopter, requireShelter, allowOwnAccountOnly } = require('../middleware/authMiddleware');
const petRoutes = require('../routes/petRoutes');
const adoptionRoutes = require('../routes/adoptionRoutes');
const userRoutes = require('../routes/userRoutes');

const EXPECTED = {
    '/api/pets': {
        'GET /': 'public',
        'GET /my-pets': 'shelter',
        'GET /:id': 'public',
        'POST /': 'shelter',
        'PUT /:id': 'shelter',
        'DELETE /:id': 'shelter'
    },
    '/api/adoptions': {
        'POST /': 'adopter',
        'GET /my': 'adopter',
        'GET /': 'shelter',
        'PUT /:id': 'shelter',
        'GET /my/adopted': 'adopter'
    },
    '/api/users': {
        'GET /me': 'login',
        'PUT /me': 'login',
        'PUT /:id': 'own'
    }
};

const ROUTERS = { '/api/pets': petRoutes, '/api/adoptions': adoptionRoutes, '/api/users': userRoutes };

// { 'GET /my': [handler, handler, ...] } for one router
function routesOf(router) {
    const routes = {};
    for (const layer of router.stack) {
        if (!layer.route) continue;
        for (const method of Object.keys(layer.route.methods)) {
            routes[`${method.toUpperCase()} ${layer.route.path}`] = layer.route.stack.map((entry) => entry.handle);
        }
    }
    return routes;
}

function protectionOf(handlers) {
    if (handlers[0] !== authenticate) {
        return handlers.includes(authenticate) ? 'authenticate is not the first check' : 'public';
    }
    if (handlers[1] === requireAdopter) return 'adopter';
    if (handlers[1] === requireShelter) return 'shelter';
    if (handlers[1] === allowOwnAccountOnly) return 'own';
    return 'login';
}

describe.each(Object.keys(EXPECTED))('routes under %s', (base) => {
    const actual = routesOf(ROUTERS[base]);

    test('every route is listed in this test (no endpoint without a decided protection)', () => {
        expect(Object.keys(actual).sort()).toEqual(Object.keys(EXPECTED[base]).sort());
    });

    test.each(Object.entries(EXPECTED[base]))('%s is %s', (route, protection) => {
        expect(actual[route]).toBeDefined();
        expect(protectionOf(actual[route])).toBe(protection);
    });
});

describe('allowOwnAccountOnly', () => {
    function mockResponse() {
        const res = {};
        res.status = jest.fn().mockReturnValue(res);
        res.json = jest.fn().mockReturnValue(res);
        return res;
    }
    function check(id, user) {
        const res = mockResponse();
        const next = jest.fn();
        allowOwnAccountOnly({ params: { id }, user }, res, next);
        return { res, next };
    }

    test('own id (URL ids are strings): allowed', () => {
        expect(check('15', { id: 15, role: 'adopter' }).next).toHaveBeenCalled();
    });

    test('another user\'s id: 403 FORBIDDEN', () => {
        const { res, next } = check('14', { id: 15, role: 'adopter' });
        expect(next).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'FORBIDDEN', message: 'Forbidden: you can only change your own profile' });
    });

    test('a shelter cannot change an adopter\'s profile either', () => {
        expect(check('15', { id: 14, role: 'shelter' }).res.status).toHaveBeenCalledWith(403);
    });

    test('not logged in: 401', () => {
        expect(check('15', undefined).res.status).toHaveBeenCalledWith(401);
    });
});
