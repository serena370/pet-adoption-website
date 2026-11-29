// Page protection: who may open this page (task 237).
//
// Put it FIRST in the <head> of every protected page, with the roles that may open the page:
//   <script src="js/auth.js" data-roles="adopter"></script>          adopters only
//   <script src="js/auth.js" data-roles="shelter"></script>          shelters only
//   <script src="js/auth.js" data-roles="adopter,shelter"></script>  any logged-in user
// It runs before the page is drawn and decides:
//   - nobody logged in                  → login page, then back to this page after login
//   - login expired or token unreadable → the saved login is removed, login page
//   - logged in with another role       → the user's own dashboard (?denied=<this page>)
//   - allowed                           → the page loads; PetAuth.user / PetAuth.token are ready
// While the user is being sent away the page stays hidden, so no protected content is shown.
//
// Unauthorized access after the page has loaded (task 239): pages call the server through
// PetAuth.apiFetch(), which adds the login token and handles the server's refusals in one place:
//   401 (no token, token expired or refused) → saved login removed, login page "session expired"
//   403 FORBIDDEN (wrong role)                → the user's own dashboard with a message
//   other 403 codes (e.g. NOT_PET_OWNER)       → returned to the page, which explains them
// so a page never shows "no data" for a request the server refused.
// The browser cannot check a token's signature, so every protected page also asks the server
// (GET /api/users/me) once it is open: a token the server refuses sends the user to the login
// page, and a role changed in the browser's saved login is corrected from the server.
// The server checks every request again (middleware/authMiddleware.js): this file only keeps
// people from opening pages they cannot use.
(function () {
  const TOKEN_ISSUER = "pet-adoption-api";   // same "iss" as backend/utils/token.js
  const PROFILE_URL = "http://localhost:5000/api/users/me";
  const DASHBOARDS = { adopter: "adopter-dashboard.html", shelter: "shelter-dashboard.html" };
  const ROLE_LABELS = { adopter: "adopters", shelter: "shelters" };
  const SESSION_KEYS = ["token", "user", "role"];
  // Role needed by each protected page (same list as js/login.js), used for the "not for you" message
  const PAGE_ROLES = {
    "shelter-dashboard.html": "shelter",
    "shelter-pets.html": "shelter",
    "add-pet.html": "shelter",
    "edit-pet.html": "shelter",
    "requests.html": "shelter",
    "adopter-dashboard.html": "adopter",
    "my-requests.html": "adopter",
    "my-pets.html": "adopter"
  };

  function readSession() {
    const token = localStorage.getItem("token");
    let user = null;
    try {
      user = JSON.parse(localStorage.getItem("user"));
    } catch (e) {
      user = null;
    }
    if (!token || !user || !DASHBOARDS[user.role]) return null;
    return { token, user };
  }

  // "valid", "expired" or "invalid" (unreadable, or not made by our server)
  function tokenState(token) {
    try {
      const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.iss !== TOKEN_ISSUER) return "invalid";
      if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) return "expired";
      return "valid";
    } catch (e) {
      return "invalid";
    }
  }

  function clearSession() {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  }

  function currentPage() {
    return window.location.pathname.split("/").pop() || "index.html";
  }

  function dashboardFor(role) {
    return DASHBOARDS[role] || "index.html";
  }

  // replace(): the Back button does not return to a page the user may not see
  function goToLogin(reason) {
    let url = "login.html?redirect=" + encodeURIComponent(currentPage());
    if (reason) url += "&reason=" + encodeURIComponent(reason);
    window.location.replace(url);
  }

  function logout() {
    clearSession();
    window.location.href = "login.html";
  }

  // 1. Decide at once, before the page is drawn
  const script = document.currentScript;
  const roles = ((script && script.dataset.roles) || "")
    .split(",")
    .map((role) => role.trim())
    .filter(Boolean);

  const session = readSession();
  let allowed = false;

  if (!session) {
    clearSession();   // half-saved logins (e.g. a token without a user) are removed too
    goToLogin();
  } else if (tokenState(session.token) !== "valid") {
    clearSession();
    goToLogin("expired");
  } else if (roles.length > 0 && !roles.includes(session.user.role)) {
    window.location.replace(dashboardFor(session.user.role) + "?denied=" + encodeURIComponent(currentPage()));
  } else {
    allowed = true;
  }

  if (!allowed) {
    document.documentElement.style.display = "none";
  }

  // Calls the API with the login token. Answers the Response for every status except
  // 401 and 403: then the user is sent away and the returned promise never settles,
  // so the page code stops and shows nothing for a refused request.
  async function apiFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (allowed) headers.set("Authorization", "Bearer " + session.token);
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(url, { ...options, headers });

    if (response.status === 401) {
      clearSession();
      goToLogin("expired");
      return new Promise(() => {});
    }
    if (response.status === 403) {
      // FORBIDDEN = this feature is not for the user's role → own dashboard. Other 403 answers
      // (e.g. NOT_PET_OWNER: another shelter's pet) are for the page to explain, so it gets them.
      let code = "FORBIDDEN";
      try {
        code = (await response.clone().json()).code || "FORBIDDEN";
      } catch (e) {
        code = "FORBIDDEN";
      }
      if (code === "FORBIDDEN") {
        const role = allowed ? session.user.role : null;
        window.location.replace(role ? dashboardFor(role) + "?denied=" + encodeURIComponent(currentPage()) : "login.html");
        return new Promise(() => {});
      }
    }
    return response;
  }

  // "That page is only for shelters. You were brought back to your dashboard."
  // shown at the top of the dashboard after a refused page (?denied=<page>)
  function showDeniedMessage() {
    const denied = new URLSearchParams(window.location.search).get("denied");
    if (!denied || !allowed) return;
    const neededRole = PAGE_ROLES[denied.toLowerCase()];
    const box = document.createElement("div");
    box.className = "form-message info access-denied";
    box.setAttribute("role", "alert");
    box.textContent = neededRole
      ? "That page is only for " + ROLE_LABELS[neededRole] + ". You were brought back to your dashboard."
      : "You cannot open that page with this account. You were brought back to your dashboard.";
    const target = document.querySelector("main, section, .dashboard") || document.body;
    target.insertBefore(box, target.firstChild);
  }

  // Check the saved login with the server (the signature and the role can only be checked there)
  async function verifyWithServer() {
    if (!allowed) return;
    try {
      const response = await apiFetch(PROFILE_URL);   // 401 and 403 are handled by apiFetch
      if (response.status === 404) {                    // the account no longer exists
        clearSession();
        goToLogin("expired");
        return;
      }
      if (!response.ok) return;   // server problem: keep the page, the next request will tell
      const data = await response.json();
      const real = data && data.user;
      if (real && real.role !== session.user.role) {
        localStorage.setItem("user", JSON.stringify({ ...session.user, name: real.name, email: real.email, role: real.role }));
        localStorage.setItem("role", real.role);
        if (roles.length > 0 && !roles.includes(real.role)) {
          window.location.replace(dashboardFor(real.role) + "?denied=" + encodeURIComponent(currentPage()));
        }
      }
    } catch (e) {
      // server not reachable: the page's own requests will show their error
    }
  }

  // 2. Every "Logout" link on a protected page removes the whole saved login
  document.addEventListener("DOMContentLoaded", () => {
    showDeniedMessage();
    verifyWithServer();
    document.querySelectorAll(".btn-logout").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        logout();
      });
    });
  });

  window.PetAuth = {
    allowed,
    user: allowed ? session.user : null,
    token: allowed ? session.token : null,
    roles,
    ROLE_LABELS,
    dashboardFor,
    clearSession,
    goToLogin,
    logout,
    apiFetch
  };
})();
