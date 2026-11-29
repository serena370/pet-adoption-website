// Upload of the pet photo (the "photo" field of the multipart/form-data body), used by
// POST /api/pets and PUT /api/pets/:id.
//
// Only real images are accepted (Bug #428: a .txt file used to be stored and served as the photo):
//   - the type the browser announces must be JPG, PNG, GIF or WEBP, with a matching extension;
//   - the first bytes of the saved file must really be that kind of image;
//   - at most 5 MB, and one photo per request.
// Anything else gets 400 INVALID_PHOTO with a message for the page ("Please choose an image file
// (JPG, PNG, GIF or WEBP)", "The photo must be at most 5 MB"...) and the file is deleted.
// Photos are saved in backend/uploads (served as http://localhost:5000/uploads/<file>) under a new
// name, so a user can never choose or overwrite a file name.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

const PHOTO_RULES = {
    MAX_BYTES: 5 * 1024 * 1024,
    TYPES: {
        'image/jpeg': ['.jpg', '.jpeg'],
        'image/png': ['.png'],
        'image/gif': ['.gif'],
        'image/webp': ['.webp']
    }
};

const PHOTO_MESSAGES = {
    TYPE: 'Please choose an image file (JPG, PNG, GIF or WEBP)',
    SIZE: 'The photo must be at most 5 MB',
    COUNT: 'Send one photo only, in the "photo" field',
    FAILED: 'The photo could not be uploaded. Please try again.'
};

// Announced type and extension are an allowed image type
function isAllowedPhoto(file) {
    const extensions = PHOTO_RULES.TYPES[file && file.mimetype];
    const extension = path.extname((file && file.originalname) || '').toLowerCase();
    return Boolean(extensions && extensions.includes(extension));
}

// The first bytes ("signature") of each allowed image type
function looksLikeImage(buffer, mimetype) {
    if (!Buffer.isBuffer(buffer)) return false;
    switch (mimetype) {
        case 'image/jpeg':
            return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
        case 'image/png':
            return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        case 'image/gif':
            return buffer.subarray(0, 4).toString('latin1') === 'GIF8';
        case 'image/webp':
            return buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP';
        default:
            return false;
    }
}

async function fileLooksLikeImage(file) {
    const handle = await fs.promises.open(file.path, 'r');
    try {
        const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0);
        return looksLikeImage(buffer.subarray(0, bytesRead), file.mimetype);
    } finally {
        await handle.close();
    }
}

// Deletes a file saved in the uploads folder (errors are ignored: the file may already be gone)
function removeFile(filePath) {
    if (filePath) fs.unlink(filePath, () => {});
}

// Deletes the file behind a saved photo address (http://localhost:5000/uploads/<file>), used when a
// photo is replaced or its pet deleted. Only a file directly inside backend/uploads can be deleted:
// any other address (another site, "../" tricks) is ignored.
function deletePhotoFile(url) {
    if (!url) return false;
    let pathname;
    try {
        pathname = new URL(String(url), 'http://localhost').pathname;
    } catch (e) {
        return false;
    }
    if (!pathname.startsWith('/uploads/')) return false;
    const name = decodeURIComponent(pathname.slice('/uploads/'.length));
    if (!name || name !== path.basename(name) || name.startsWith('.')) return false;
    removeFile(path.join(UPLOAD_DIR, name));
    return true;
}

// Address of an uploaded photo: http://localhost:5000/uploads/<file>
function photoUrl(req, file) {
    return `${req.protocol}://${req.get('host')}/uploads/${file.filename}`;
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        fs.mkdir(UPLOAD_DIR, { recursive: true }, (err) => cb(err, UPLOAD_DIR));
    },
    filename: (req, file, cb) => {
        const extension = path.extname(file.originalname || '').toLowerCase();
        cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${extension}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: PHOTO_RULES.MAX_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
        if (isAllowedPhoto(file)) return cb(null, true);
        const err = new Error(PHOTO_MESSAGES.TYPE);
        err.code = 'INVALID_PHOTO_TYPE';
        cb(err);
    }
});

function refusePhoto(res, message) {
    return res.status(400).json({ success: false, code: 'INVALID_PHOTO', message, errors: [message], fields: { photo: message } });
}

// Express middleware: reads the body and the optional "photo" file, then checks the file
function uploadPetPhoto(req, res, next) {
    upload.single('photo')(req, res, (err) => {
        if (err) {
            if (req.file) removeFile(req.file.path);
            if (err.code === 'INVALID_PHOTO_TYPE') return refusePhoto(res, PHOTO_MESSAGES.TYPE);
            if (err.code === 'LIMIT_FILE_SIZE') return refusePhoto(res, PHOTO_MESSAGES.SIZE);
            if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') return refusePhoto(res, PHOTO_MESSAGES.COUNT);
            console.error('Pet photo upload failed:', err);
            return refusePhoto(res, PHOTO_MESSAGES.FAILED);
        }
        if (!req.file) return next();

        // The browser chooses the type it announces: check the saved file really is that image
        fileLooksLikeImage(req.file)
            .then((isImage) => {
                if (isImage) return next();
                removeFile(req.file.path);
                req.file = undefined;
                return refusePhoto(res, PHOTO_MESSAGES.TYPE);
            })
            .catch((checkErr) => {
                console.error('Could not check the pet photo:', checkErr);
                removeFile(req.file.path);
                req.file = undefined;
                return refusePhoto(res, PHOTO_MESSAGES.FAILED);
            });
    });
}

module.exports = {
    uploadPetPhoto,
    isAllowedPhoto,
    looksLikeImage,
    removeFile,
    deletePhotoFile,
    photoUrl,
    UPLOAD_DIR,
    PHOTO_RULES,
    PHOTO_MESSAGES
};
