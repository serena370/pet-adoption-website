// Error handler for the whole API (registered last in server.js).
// Without it, a request whose body is not valid JSON (for example a broken login request)
// gets Express's HTML error page; with it, the answer is JSON like every other error.

function jsonErrorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // body-parser could not read the request body
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, code: 'INVALID_JSON', message: 'The request body is not valid JSON' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, code: 'BODY_TOO_LARGE', message: 'The request body is too large' });
  }

  // Other errors that already carry a 4xx status keep it (e.g. 404 from a library)
  const status = Number(err && (err.status || err.statusCode));
  if (status >= 400 && status < 500) {
    return res.status(status).json({
      success: false,
      code: 'REQUEST_ERROR',
      message: err.expose && err.message ? err.message : 'The request could not be processed'
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Server error. Please try again later.' });
}

// Unknown API route (e.g. GET /api/users/everyone): JSON 404 instead of Express's HTML page,
// so a page or tool calling the API always gets { success, code, message }.
function apiNotFound(req, res) {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'This API endpoint does not exist' });
}

module.exports = { jsonErrorHandler, apiNotFound };
