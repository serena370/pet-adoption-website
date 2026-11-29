// Unit tests for backend/utils/password.js (real bcrypt, no database needed)
const { hashPassword, verifyPassword, isBcryptHash, needsRehash, getSaltRounds } = require('../utils/password');

// A bcrypt hash: $2b$<2-digit cost>$<53 chars of salt + hash>  → 60 characters
const BCRYPT_FORMAT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

// Real hash from database/pet_adoption.sql (user adopter@example.com, password "adopter",
// the same account userModel.test.js logs in with)
const SEEDED_HASH = '$2b$10$PIUhda4zMUAQ3Q/SNDpf3egf.bpYmLK1aywn4xx0LzHQertHOP9JG';

describe('hashPassword', () => {
    test('returns a 60-character bcrypt hash, not the password', async () => {
        const hash = await hashPassword('secret123');

        expect(BCRYPT_FORMAT.test(hash)).toBe(true);
        expect(hash).toHaveLength(60);
        expect(hash.includes('secret123')).toBe(false);
    });

    test('uses 10 salt rounds by default', async () => {
        const hash = await hashPassword('secret123');
        expect(hash.split('$')[2]).toBe('10');
    });

    test('hashing the same password twice gives different hashes (random salt)', async () => {
        const first = await hashPassword('secret123');
        const second = await hashPassword('secret123');

        expect(first).not.toBe(second);
        expect(await verifyPassword('secret123', first)).toBe(true);
        expect(await verifyPassword('secret123', second)).toBe(true);
    });

    test.each([
        ['an empty string', ''],
        ['undefined', undefined],
        ['a number', 123456],
    ])('refuses %s', async (_case, value) => {
        await expect(hashPassword(value)).rejects.toThrow(TypeError);
    });
});

describe('verifyPassword', () => {
    let hash;
    beforeAll(async () => {
        hash = await hashPassword('secret123');
    });

    test('true for the right password', async () => {
        expect(await verifyPassword('secret123', hash)).toBe(true);
    });

    test('false for a wrong password', async () => {
        expect(await verifyPassword('secret124', hash)).toBe(false);
        expect(await verifyPassword('Secret123', hash)).toBe(false);
    });

    test('works with a hash already stored in the database', async () => {
        expect(await verifyPassword('adopter', SEEDED_HASH)).toBe(true);
        expect(await verifyPassword('wrong', SEEDED_HASH)).toBe(false);
    });

    test.each([
        ['the stored hash is missing', 'secret123', undefined],
        ['the stored hash is empty', 'secret123', ''],
        ['the stored value is not a bcrypt hash', 'secret123', 'secret123'],
        ['the password is not text', 123, '$2b$10$PIUhda4zMUAQ3Q/SNDpf3egf.bpYmLK1aywn4xx0LzHQertHOP9JG'],
    ])('false (no crash) when %s', async (_case, password, stored) => {
        expect(await verifyPassword(password, stored)).toBe(false);
    });
});

describe('isBcryptHash', () => {
    test('true for a hash made by hashPassword and for the hash stored in the database', async () => {
        expect(isBcryptHash(await hashPassword('secret123'))).toBe(true);
        expect(isBcryptHash(SEEDED_HASH)).toBe(true);
    });

    test.each([
        ['a plain password', 'secret123'],
        ['an empty string', ''],
        ['a truncated hash', SEEDED_HASH.slice(0, 50)],
        ['a number', 42],
        ['null', null],
    ])('false for %s', (_case, value) => {
        expect(isBcryptHash(value)).toBe(false);
    });
});

describe('needsRehash', () => {
    afterEach(() => {
        delete process.env.BCRYPT_SALT_ROUNDS;
    });

    test('false for a hash made with the current setting (10 rounds)', () => {
        expect(needsRehash(SEEDED_HASH)).toBe(false);
    });

    test('true for a 10-round hash once BCRYPT_SALT_ROUNDS is 12', () => {
        process.env.BCRYPT_SALT_ROUNDS = '12';
        expect(needsRehash(SEEDED_HASH)).toBe(true);
    });

    test('false for a hash that is stronger than the setting', () => {
        expect(needsRehash(SEEDED_HASH.replace('$10$', '$12$'))).toBe(false);
    });

    test('false for something that is not a bcrypt hash', () => {
        process.env.BCRYPT_SALT_ROUNDS = '12';
        expect(needsRehash('secret123')).toBe(false);
        expect(needsRehash(undefined)).toBe(false);
    });
});

describe('getSaltRounds', () => {
    const original = process.env.BCRYPT_SALT_ROUNDS;
    afterEach(() => {
        if (original === undefined) delete process.env.BCRYPT_SALT_ROUNDS;
        else process.env.BCRYPT_SALT_ROUNDS = original;
    });

    test.each([
        ['not set', undefined, 10],
        ['set to 12', '12', 12],
        ['too low (4)', '4', 10],
        ['too high (20)', '20', 10],
        ['not a number', 'abc', 10],
    ])('BCRYPT_SALT_ROUNDS %s', (_case, value, expected) => {
        if (value === undefined) delete process.env.BCRYPT_SALT_ROUNDS;
        else process.env.BCRYPT_SALT_ROUNDS = value;
        expect(getSaltRounds()).toBe(expected);
    });
});
