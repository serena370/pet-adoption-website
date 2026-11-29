const { verifyToken } = require('../utils/token');

// Every error answer has the shape { success: false, code, message },
// so a page can react to the code (e.g. TOKEN_EXPIRED → send the user back to the login page).

// Authenticate: verify JWT token
const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, code: 'NO_TOKEN', message: 'Unauthorized: No token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyToken(token);   // HS256 only, checks issuer, audience and expiry
    req.user = decoded; // { id, role, sub, iss, aud, iat, exp }
    next();
  } catch (err) {
    if (err && err.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        message: 'Your session has expired. Please log in again.'
      });
    }
    return res.status(401).json({ success: false, code: 'INVALID_TOKEN', message: 'Invalid token' });
  }
};

// The roles an account can have (users.role) and how messages name them
const ROLES = ['adopter', 'shelter'];
const ROLE_LABELS = { adopter: 'adopters', shelter: 'shelters' };

// Authorize: let the request through only when the logged-in user (req.user, set by authenticate)
// has one of the given roles; otherwise 403 FORBIDDEN, and the route's controller never runs.
// A role name that does not exist never matches, so a typo cannot open a route to everybody.
const authorize = (...roles) => {
  const allowed = roles.filter((role) => ROLES.includes(role));
  const label = allowed.length ? allowed.map((role) => ROLE_LABELS[role]).join(' and ') : 'nobody';

  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res.status(403).json({ success: false, code: 'FORBIDDEN', message: `Forbidden: this feature is only for ${label}` });
    }
    next();
  };
};

// Adopter authorization: features only adopters may use
// (submit an adoption request, see their own requests and adopted pets)
const requireAdopter = authorize('adopter');

// Shelter authorization: features only shelters may use
// (add, edit and delete pets, see their own pets, see and answer adoption requests)
const requireShelter = authorize('shelter');

// Own account only: for routes with the user's id in the URL (PUT /api/users/:id).
// A logged-in user may only act on their own account: another id gets 403 FORBIDDEN,
// so nobody can change someone else's name, email or password.
const allowOwnAccountOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, code: 'NO_TOKEN', message: 'Unauthorized: No token' });
  }
  if (String(req.params.id) !== String(req.user.id)) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Forbidden: you can only change your own profile' });
  }
  next();
};

module.exports = { authenticate, authorize, requireAdopter, requireShelter, allowOwnAccountOnly, ROLES };
