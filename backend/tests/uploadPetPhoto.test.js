// Unit tests for the pet photo checks (middleware/uploadPetPhoto.js); no files or server needed.
const { isAllowedPhoto, looksLikeImage, PHOTO_RULES, PHOTO_MESSAGES } = require('../middleware/uploadPetPhoto');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const GIF = Buffer.from('GIF89a......', 'latin1');
const WEBP = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), Buffer.from('WEBP', 'latin1')]);
const TEXT = Buffer.from('this is not', 'latin1');

describe('pet photo upload - image files only (task 283)', () => {
    test('JPG, PNG, GIF and WEBP with a matching extension are allowed', () => {
        expect(isAllowedPhoto({ mimetype: 'image/jpeg', originalname: 'rex.JPG' })).toBe(true);
        expect(isAllowedPhoto({ mimetype: 'image/jpeg', originalname: 'rex.jpeg' })).toBe(true);
        expect(isAllowedPhoto({ mimetype: 'image/png', originalname: 'rex.png' })).toBe(true);
        expect(isAllowedPhoto({ mimetype: 'image/gif', originalname: 'rex.gif' })).toBe(true);
        expect(isAllowedPhoto({ mimetype: 'image/webp', originalname: 'rex.webp' })).toBe(true);
    });

    test('other files are refused: text, PDF, SVG, an image type with the wrong extension', () => {
        expect(isAllowedPhoto({ mimetype: 'text/plain', originalname: 'notes.txt' })).toBe(false);
        expect(isAllowedPhoto({ mimetype: 'application/pdf', originalname: 'rex.pdf' })).toBe(false);
        expect(isAllowedPhoto({ mimetype: 'image/svg+xml', originalname: 'rex.svg' })).toBe(false);
        expect(isAllowedPhoto({ mimetype: 'image/png', originalname: 'rex.txt' })).toBe(false);
        expect(isAllowedPhoto({ mimetype: 'image/png', originalname: 'rex' })).toBe(false);
    });

    test('the saved file must start like the announced image type', () => {
        expect(looksLikeImage(PNG, 'image/png')).toBe(true);
        expect(looksLikeImage(JPG, 'image/jpeg')).toBe(true);
        expect(looksLikeImage(GIF, 'image/gif')).toBe(true);
        expect(looksLikeImage(WEBP, 'image/webp')).toBe(true);
        expect(looksLikeImage(TEXT, 'image/png')).toBe(false);   // a text file renamed to .png
        expect(looksLikeImage(JPG, 'image/png')).toBe(false);
        expect(looksLikeImage(Buffer.alloc(0), 'image/jpeg')).toBe(false);
    });

    test('limit and messages', () => {
        expect(PHOTO_RULES.MAX_BYTES).toBe(5 * 1024 * 1024);
        expect(PHOTO_MESSAGES.TYPE).toBe('Please choose an image file (JPG, PNG, GIF or WEBP)');
        expect(PHOTO_MESSAGES.SIZE).toBe('The photo must be at most 5 MB');
    });
});
