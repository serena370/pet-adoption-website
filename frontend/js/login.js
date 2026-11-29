const LOGIN_URL = "http://localhost:5000/api/auth/login";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Page to open after login when another page sent the user here, e.g. login.html?redirect=pets.html.
// Only plain page names of this site are accepted, so the link cannot send users to another website.
function getRedirectPage() {
  const page = new URLSearchParams(window.location.search).get("redirect");
  if (!page || !/^[a-z0-9_-]+\.html$/i.test(page)) return null;
  if (["login.html", "register.html"].includes(page.toLowerCase())) return null;
  return page;
}

function dashboardFor(role) {
  return role === "shelter" ? "shelter-dashboard.html" : "adopter-dashboard.html";
}

// Pages that only one role can use (all other pages are open to everyone who is logged in)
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

function canOpen(page, role) {
  const requiredRole = PAGE_ROLES[page.toLowerCase()];
  return !requiredRole || requiredRole === role;
}

// Where to go after a successful login: back to the page the user came from when this account
// is allowed to open it, otherwise the user's own dashboard
function pageAfterLogin(role) {
  const page = getRedirectPage();
  return page && canOpen(page, role) ? page : dashboardFor(role);
}

// The saved session (token + user) from a previous login, if any
function readSession() {
  const token = localStorage.getItem("token");
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem("user"));
  } catch (e) {
    user = null;
  }
  if (!token || !user || !user.role) return null;
  return { token, user, expired: isTokenExpired(token) };
}

// Reads the expiry time ("exp") inside the JWT. An unreadable token, or one in the old format
// (made before tokens carried iss = "pet-adoption-api"), counts as expired: the server refuses it.
const TOKEN_ISSUER = "pet-adoption-api";
function isTokenExpired(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp, iss } = JSON.parse(atob(payload));
    if (iss !== TOKEN_ISSUER) return true;
    return typeof exp === "number" && exp * 1000 <= Date.now();
  } catch (e) {
    return true;
  }
}

function clearSession() {
  ["token", "user", "role"].forEach((key) => localStorage.removeItem(key));
}

// "You are already logged in as …  Continue · Log out"
function showLoggedInNote(box, user, onLogout) {
  box.className = "form-message info";
  box.textContent = `You are already logged in as ${user.name || user.email}. `;

  const continueLink = document.createElement("a");
  continueLink.href = pageAfterLogin(user.role);
  continueLink.textContent = "Continue";

  const logoutButton = document.createElement("button");
  logoutButton.type = "button";
  logoutButton.className = "link-button";
  logoutButton.textContent = "Log out";
  logoutButton.addEventListener("click", onLogout);

  box.append(continueLink, " · ", logoutButton);
}

// Message under one field (empty message = no error)
function setFieldError(input, errorEl, message) {
  errorEl.textContent = message || "";
  if (message) {
    input.setAttribute("aria-invalid", "true");
  } else {
    input.removeAttribute("aria-invalid");
  }
}

// Message box above the Login button: type is "error" or "info"
function showMessage(box, text, type) {
  box.className = text ? `form-message ${type}` : "form-message";
  box.textContent = text || "";
}

// Message to show for an error answer from the server.
// The server answers { success: false, code, message }; the code decides the text shown here.
function loginErrorMessage(status, data) {
  switch (data.code) {
    case "INVALID_CREDENTIALS":
      return "Invalid email or password. Please check them and try again.";
    case "MISSING_FIELDS":
      return "Please enter your email and password.";
    case "INVALID_JSON":
      return "The login request could not be read. Please reload the page and try again.";
  }
  if (status === 401) return "Invalid email or password. Please check them and try again.";
  if (status === 429) return data.message || "Too many login attempts. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on the server. Please try again later.";
  return data.message || "Login failed. Please try again.";
}

// Returns the message to show for each field, or "" when the field is fine
function validateLogin(email, password) {
  let emailError = "";
  if (!email) emailError = "Please enter your email.";
  else if (!EMAIL_PATTERN.test(email)) emailError = "Please enter a valid email address.";

  const passwordError = password ? "" : "Please enter your password.";
  return { emailError, passwordError };
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("loginForm");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const emailError = document.getElementById("emailError");
  const passwordError = document.getElementById("passwordError");
  const messageBox = document.getElementById("loginMessage");
  const loginButton = document.getElementById("loginButton");
  const toggleButton = document.getElementById("togglePassword");

  // What to show when the page opens
  const session = readSession();
  if (session && !session.expired) {
    // Already logged in: offer to continue (no automatic jump, so "Log out" links always land here safely)
    showLoggedInNote(messageBox, session.user, () => {
      clearSession();
      showMessage(messageBox, "You have been logged out.", "info");
      emailInput.focus();
    });
  } else if (session && session.expired) {
    clearSession();
    showMessage(messageBox, "Your session has expired. Please log in again.", "info");
  } else if (new URLSearchParams(window.location.search).get("reason") === "expired") {
    // Sent here by js/auth.js: the saved login had expired or the server refused it
    showMessage(messageBox, "Your session has expired. Please log in again.", "info");
  } else if (getRedirectPage()) {
    // Sent here by another page (e.g. "Adopt Me" or a page that needs an account)
    showMessage(messageBox, "Please log in to continue.", "info");
  }

  // Show / hide the password
  toggleButton.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    toggleButton.textContent = show ? "Hide" : "Show";
    toggleButton.setAttribute("aria-pressed", String(show));
    toggleButton.setAttribute("aria-label", show ? "Hide password" : "Show password");
    passwordInput.focus();
  });

  // Remove an error as soon as the user corrects the field
  const clearServerError = () => {
    if (messageBox.classList.contains("error")) showMessage(messageBox, "", "");
  };
  emailInput.addEventListener("input", () => {
    setFieldError(emailInput, emailError, "");
    clearServerError();
  });
  passwordInput.addEventListener("input", () => {
    setFieldError(passwordInput, passwordError, "");
    clearServerError();
  });

  let isSubmitting = false;   // true while a login request is on its way

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;   // ignore a second submit (double click, Enter key) while waiting

    const email = emailInput.value.trim();
    const password = passwordInput.value.trim();   // same as the register page

    // 1. Check the fields before sending anything
    const errors = validateLogin(email, password);
    setFieldError(emailInput, emailError, errors.emailError);
    setFieldError(passwordInput, passwordError, errors.passwordError);
    if (errors.emailError || errors.passwordError) {
      (errors.emailError ? emailInput : passwordInput).focus();
      return;
    }

    // 2. Send the login request (button disabled so it cannot be sent twice)
    showMessage(messageBox, "", "");
    isSubmitting = true;
    loginButton.disabled = true;
    loginButton.textContent = "Logging in…";
    let leavingPage = false;

    try {
      const response = await fetch(LOGIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      let data = {};
      try {
        data = await response.json();
      } catch (parseError) {
        data = {};
      }

      if (response.ok && data.token && data.user) {
        // 3. Save the session and open the right page
        localStorage.setItem("token", data.token);
        localStorage.setItem("role", data.user.role);
        localStorage.setItem("user", JSON.stringify(data.user));

        // replace(): the Back button will not bring the user back to the login form
        leavingPage = true;
        window.location.replace(pageAfterLogin(data.user.role));
      } else {
        // 4. Show what went wrong
        showMessage(messageBox, loginErrorMessage(response.status, data), "error");

        const wrongCredentials = data.code === "INVALID_CREDENTIALS" || response.status === 401;
        if (wrongCredentials) {
          // Outline both fields in red, keep the email, clear the password so it can be typed again
          setFieldError(emailInput, emailError, "");
          setFieldError(passwordInput, passwordError, "");
          emailInput.setAttribute("aria-invalid", "true");
          passwordInput.setAttribute("aria-invalid", "true");
          passwordInput.value = "";
          passwordInput.focus();
        }
      }
    } catch (error) {
      // fetch() itself failed: the backend is not running or there is no connection
      console.error("Login request failed:", error);
      showMessage(messageBox, "Cannot connect to the server. Please check your connection and try again.", "error");
    } finally {
      if (!leavingPage) {
        isSubmitting = false;
        loginButton.disabled = false;
        loginButton.textContent = "Login";
      }
    }
  });
});
