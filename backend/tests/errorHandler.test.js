// Unit tests for middleware/errorHandler.js
const { jsonErrorHandler } = require('../middleware/errorHandler');

function mockResponse(headersSent = false) {
    const res = { headersSent };
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

describe('jsonErrorHandler', () => {
    test('body that is not valid JSON: 400 INVALID_JSON (instead of an HTML page)', () => {
        const err = Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed', status: 400 });
        const res = mockResponse();
        jsonErrorHandler(err, {}, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'INVALID_JSON', message: 'The request body is not valid JSON' });
    });

    test('body too large: 413 BODY_TOO_LARGE', () => {
        const err = Object.assign(new Error('too large'), { type: 'entity.too.large', status: 413 });
        const res = mockResponse();
        jsonErrorHandler(err, {}, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(413);
        expect(res.json.mock.calls[0][0].code).toBe('BODY_TOO_LARGE');
    });

    test('an error that already has a 4xx status keeps it', () => {
        const err = Object.assign(new Error('Not Found'), { status: 404, expose: true });
        const res = mockResponse();
        jsonErrorHandler(err, {}, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'REQUEST_ERROR', message: 'Not Found' });
    });

    test('any other error: 500 SERVER_ERROR without internal details', () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const res = mockResponse();
        jsonErrorHandler(new Error('secret internal detail'), {}, res, jest.fn());

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'SERVER_ERROR', message: 'Server error. Please try again later.' });
        console.error.mockRestore();
    });

    test('if an answer was already started, passes the error on to Express', () => {
        const err = new Error('late');
        const next = jest.fn();
        const res = mockResponse(true);
        jsonErrorHandler(err, {}, res, next);

        expect(next).toHaveBeenCalledWith(err);
        expect(res.status).not.toHaveBeenCalled();
    });
});

describe('apiNotFound', () => {
    const { apiNotFound } = require('../middleware/errorHandler');

    test('unknown API route: JSON 404 NOT_FOUND instead of an HTML page', () => {
        const res = mockResponse();
        apiNotFound({ method: 'GET', originalUrl: '/api/users/everyone' }, res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'NOT_FOUND', message: 'This API endpoint does not exist' });
    });
});
