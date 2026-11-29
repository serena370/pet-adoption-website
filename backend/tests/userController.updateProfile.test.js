// Unit tests for the profile controller (controllers/userContoller.js): getProfile and updateProfile.
// The user model is replaced by a fake, so no MySQL database is needed.
// The body is already checked by middleware/validateProfileUpdate.js before updateProfile runs
// (see tests/validateProfileUpdate.test.js), so these tests send valid data.
jest.mock('../models/userModel', () => ({
    getPublicUserById: jest.fn(),
    isEmailTakenByOther: jest.fn(),
    updateProfile: jest.fn()
}));

const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const { getProfile, updateProfile } = require('../controllers/userContoller');

function mockResponse() {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
}

const savedUser = { id: 15, name: 'QA Adopter', email: 'adopter.qa@example.com', role: 'adopter', createdAt: '2026-11-29T00:00:00.000Z' };

// The logged-in user comes from the token (req.user), set by authenticate
async function run(body, userId = 15) {
    const res = mockResponse();
    await updateProfile({ params: {}, user: { id: userId, role: 'adopter' }, body }, res);
    return res;
}

function resetFakes() {
    jest.clearAllMocks();
    userModel.getPublicUserById.mockResolvedValue(savedUser);
    userModel.isEmailTakenByOther.mockResolvedValue(false);
    userModel.updateProfile.mockImplementation(async (userId, changes) => {
        const { passwordHash, ...visible } = changes;
        return { ...savedUser, ...visible };
    });
}

describe('updateProfile – name', () => {
    beforeEach(resetFakes);

    test('saves the new name and answers 200 with the updated profile', async () => {
        const res = await run({ name: 'QA Adopter Renamed' });

        expect(userModel.updateProfile).toHaveBeenCalledWith(15, { name: 'QA Adopter Renamed' });
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({
            success: true,
            message: 'Profile updated successfully',
            user: { ...savedUser, name: 'QA Adopter Renamed' }
        });
    });

    test('trims spaces around the name', async () => {
        await run({ name: '   Elie Farah  ' });
        expect(userModel.updateProfile.mock.calls[0][1]).toEqual({ name: 'Elie Farah' });
    });

    test('the answer never contains a password', async () => {
        const res = await run({ name: 'Elie', password: 'NewPass-2026' });
        expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/password/i);
    });
});

describe('updateProfile – email', () => {
    beforeEach(resetFakes);

    test('saves the new email, trimmed and lower-cased like at registration', async () => {
        const res = await run({ email: '  New.Address@Example.COM ' });
        expect(userModel.updateProfile).toHaveBeenCalledWith(15, { email: 'new.address@example.com' });
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].user.email).toBe('new.address@example.com');
    });

    test('name and email together are saved in one update', async () => {
        await run({ name: 'Elie', email: 'elie@example.com' });
        expect(userModel.updateProfile).toHaveBeenCalledTimes(1);
        expect(userModel.updateProfile.mock.calls[0][1]).toEqual({ name: 'Elie', email: 'elie@example.com' });
    });
});

describe('updateProfile – email uniqueness', () => {
    beforeEach(resetFakes);

    test('checks the new email against the OTHER accounts, then saves it', async () => {
        const res = await run({ email: 'free@example.com' });
        expect(userModel.isEmailTakenByOther).toHaveBeenCalledWith('free@example.com', 15);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('email of another account: 409 EMAIL_TAKEN and nothing is saved', async () => {
        userModel.isEmailTakenByOther.mockResolvedValue(true);
        const res = await run({ name: 'Elie', email: 'shelter.qa@example.com' });

        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json).toHaveBeenCalledWith({ success: false, code: 'EMAIL_TAKEN', message: 'This email is already used by another account' });
        expect(userModel.updateProfile).not.toHaveBeenCalled();
    });

    test('duplicate caught by the database (two requests at once): 409 EMAIL_TAKEN', async () => {
        userModel.updateProfile.mockRejectedValue(Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }));
        const res = await run({ email: 'raced@example.com' });
        expect(res.status).toHaveBeenCalledWith(409);
        expect(res.json.mock.calls[0][0].code).toBe('EMAIL_TAKEN');
    });

    test('no email in the request: the uniqueness check is skipped', async () => {
        await run({ name: 'Elie' });
        expect(userModel.isEmailTakenByOther).not.toHaveBeenCalled();
    });
});

describe('updateProfile – password', () => {
    beforeEach(resetFakes);

    test('a new password is saved as passwordHash, never as the plain password', async () => {
        const res = await run({ password: 'NewPass-2026' });

        const changes = userModel.updateProfile.mock.calls[0][1];
        expect(Object.keys(changes)).toEqual(['passwordHash']);
        expect(changes.passwordHash).not.toBe('NewPass-2026');
        expect(await bcrypt.compare('NewPass-2026', changes.passwordHash)).toBe(true);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('the hash is made with the configured bcrypt cost (BCRYPT_SALT_ROUNDS, default 10)', async () => {
        await run({ password: 'NewPass-2026' });
        const { getSaltRounds } = require('../utils/password');
        const hash = userModel.updateProfile.mock.calls[0][1].passwordHash;
        expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
        expect(parseInt(hash.split('$')[2], 10)).toBe(getSaltRounds());
    });

    test('a new hash every time, even for the same password (random salt)', async () => {
        await run({ password: 'NewPass-2026' });
        await run({ password: 'NewPass-2026' });
        const [first, second] = userModel.updateProfile.mock.calls.map((call) => call[1].passwordHash);
        expect(first).not.toBe(second);
    });

    test('an empty password means "keep the current one"', async () => {
        await run({ name: 'Elie', password: '' });
        expect(userModel.updateProfile.mock.calls[0][1]).toEqual({ name: 'Elie' });
    });
});

describe('updateProfile – saving only real changes', () => {
    beforeEach(resetFakes);

    test('always changes the logged-in user, never an id from the URL', async () => {
        const res = mockResponse();
        await updateProfile({ params: { id: '14' }, user: { id: 15, role: 'adopter' }, body: { name: 'Elie' } }, res);
        expect(userModel.updateProfile.mock.calls[0][0]).toBe(15);
    });

    test('reads the current profile of the user first', async () => {
        await run({ name: 'Elie' });
        expect(userModel.getPublicUserById).toHaveBeenCalledWith(15);
    });

    test('same name and email as now: 200 "No changes to save", nothing is written', async () => {
        const res = await run({ name: 'QA Adopter', email: 'ADOPTER.QA@example.com' });
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ success: true, message: 'No changes to save', user: savedUser });
        expect(userModel.updateProfile).not.toHaveBeenCalled();
        expect(userModel.isEmailTakenByOther).not.toHaveBeenCalled();
    });

    test('only the changed field is written', async () => {
        await run({ name: 'QA Adopter', email: 'new@example.com' });
        expect(userModel.updateProfile.mock.calls[0][1]).toEqual({ email: 'new@example.com' });
    });

    test('nothing sent at all: 400 NO_CHANGES', async () => {
        const res = await run({});
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json.mock.calls[0][0].code).toBe('NO_CHANGES');
        expect(userModel.updateProfile).not.toHaveBeenCalled();
    });

    test('account deleted in the meantime: 404 USER_NOT_FOUND, nothing is written', async () => {
        userModel.getPublicUserById.mockResolvedValue(null);
        const res = await run({ name: 'Elie' }, 999);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json.mock.calls[0][0].code).toBe('USER_NOT_FOUND');
        expect(userModel.updateProfile).not.toHaveBeenCalled();
    });

    test('database error: 500 SERVER_ERROR instead of a crash', async () => {
        userModel.updateProfile.mockRejectedValue(new Error('connection lost'));
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const res = await run({ name: 'Elie' });
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json.mock.calls[0][0].code).toBe('SERVER_ERROR');
        spy.mockRestore();
    });
});

describe('getProfile (GET /api/users/me)', () => {
    beforeEach(resetFakes);

    test('answers 200 with the logged-in user\'s profile, without a password', async () => {
        const res = mockResponse();
        await getProfile({ user: { id: 15, role: 'adopter' } }, res);

        expect(userModel.getPublicUserById).toHaveBeenCalledWith(15);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ success: true, user: savedUser });
        expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/password/i);
    });

    test('account not found: 404 USER_NOT_FOUND', async () => {
        userModel.getPublicUserById.mockResolvedValue(null);
        const res = mockResponse();
        await getProfile({ user: { id: 999, role: 'adopter' } }, res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('database error: 500 SERVER_ERROR', async () => {
        userModel.getPublicUserById.mockRejectedValue(new Error('connection lost'));
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        const res = mockResponse();
        await getProfile({ user: { id: 15, role: 'adopter' } }, res);
        expect(res.status).toHaveBeenCalledWith(500);
        spy.mockRestore();
    });
});
