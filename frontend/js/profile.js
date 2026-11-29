// Edit profile page (profile.html): change name, email and/or password of the logged-in user.
const PROFILE_URL = "http://localhost:5000/api/users/me";

// Same rules as the server (backend/middleware/validateProfileUpdate.js) and the register page
const PROFILE_RULES = {
  MAX_LENGTH: 100,
  MIN_PASSWORD_LENGTH: 6,
  MAX_PASSWORD_LENGTH: 72,   // bytes, like bcrypt
  EMAIL_PATTERN: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  FORBIDDEN_NAME_CHARS: /[<>]/
};

const ROLE_NAMES = { adopter: "Adopter", shelter: "Shelter" };

// "Adopter account · member since 29 Nov 2026"
function describeAccount(user) {
  let text = `${ROLE_NAMES[user.role] || "User"} account`;
  const since = user.createdAt ? new Date(user.createdAt) : null;
  if (since && !isNaN(since)) {
    text += ` · member since ${since.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  }
  return text;
}

// Keep the saved login in step with the server (name and email are shown on other pages)
function rememberUser(user) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("user")) || {};
  } catch (e) {
    saved = {};
  }
  localStorage.setItem("user", JSON.stringify({ ...saved, id: user.id, name: user.name, email: user.email, role: user.role }));
}

// Message box above the Save button: type is "error", "info" or "success"
function showProfileMessage(box, text, type) {
  box.className = text ? `form-message ${type}` : "form-message";
  box.textContent = text || "";
}

// Returns the message to show under each field ("" = fine), for the values typed in the form
function validateProfile({ name, email, password, confirmPassword }) {
  const errors = { name: "", email: "", password: "", confirmPassword: "" };

  if (!name) errors.name = "Please enter your name.";
  else if (name.length > PROFILE_RULES.MAX_LENGTH) errors.name = `Name must be at most ${PROFILE_RULES.MAX_LENGTH} characters.`;
  else if (PROFILE_RULES.FORBIDDEN_NAME_CHARS.test(name)) errors.name = "Name cannot contain < or > characters.";

  if (!email) errors.email = "Please enter your email.";
  else if (email.length > PROFILE_RULES.MAX_LENGTH || !PROFILE_RULES.EMAIL_PATTERN.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  // The password fields are optional: empty = keep the current password
  if (password || confirmPassword) {
    if (password.length < PROFILE_RULES.MIN_PASSWORD_LENGTH) {
      errors.password = `Password must be at least ${PROFILE_RULES.MIN_PASSWORD_LENGTH} characters.`;
    } else if (new TextEncoder().encode(password).length > PROFILE_RULES.MAX_PASSWORD_LENGTH) {
      errors.password = `Password must be at most ${PROFILE_RULES.MAX_PASSWORD_LENGTH} characters.`;
    }
    if (!confirmPassword) errors.confirmPassword = "Please type the new password again.";
    else if (password !== confirmPassword) errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

// Which field a server error message belongs to (the server answers { code, message })
function fieldForServerError(data) {
  if (data.code === "EMAIL_TAKEN") return "email";
  const message = String(data.message || "").toLowerCase();
  if (message.includes("name")) return "name";
  if (message.includes("email")) return "email";
  if (message.includes("password")) return "password";
  return null;
}

document.addEventListener("DOMContentLoaded", () => {
  // js/auth.js (in the <head>) already checked who is logged in and sent everyone else away
  if (!window.PetAuth || !PetAuth.allowed) return;
  const user = PetAuth.user;

  const form = document.getElementById("profileForm");
  const inputs = {
    name: document.getElementById("name"),
    email: document.getElementById("email"),
    password: document.getElementById("password"),
    confirmPassword: document.getElementById("confirmPassword")
  };
  const errorBoxes = {
    name: document.getElementById("nameError"),
    email: document.getElementById("emailError"),
    password: document.getElementById("passwordError"),
    confirmPassword: document.getElementById("confirmPasswordError")
  };
  const messageBox = document.getElementById("profileMessage");
  const saveButton = document.getElementById("saveButton");
  const toggleButton = document.getElementById("togglePassword");

  // The profile as last loaded from (or saved to) the server: used to send only real changes
  let current = { name: user.name || "", email: user.email || "" };
  let isSaving = false;   // true while a save request is on its way

  // Links back to the user's own dashboard
  const dashboard = PetAuth.dashboardFor(user.role);
  document.getElementById("navDashboard").href = dashboard;
  document.getElementById("dashboardLink").href = dashboard;

  function setFieldError(field, message) {
    errorBoxes[field].textContent = message || "";
    if (message) inputs[field].setAttribute("aria-invalid", "true");
    else inputs[field].removeAttribute("aria-invalid");
  }

  function clearFieldErrors() {
    Object.keys(inputs).forEach((field) => setFieldError(field, ""));
  }

  // Show the current information: the saved login at once, then the details stored on the server
  function fillForm(profile) {
    current = { name: profile.name || "", email: profile.email || "" };
    inputs.name.value = current.name;
    inputs.email.value = current.email;
  }
  fillForm(user);

  async function loadProfile() {
    const fields = [...Object.values(inputs), saveButton];
    fields.forEach((field) => (field.disabled = true));
    showProfileMessage(messageBox, "Loading your profile…", "info");
    try {
      const response = await PetAuth.apiFetch(PROFILE_URL);
      const data = await response.json();
      if (!response.ok || !data.user) throw new Error(data.message || `HTTP ${response.status}`);

      fillForm(data.user);
      rememberUser(data.user);
      document.getElementById("accountInfo").textContent = describeAccount(data.user);
      showProfileMessage(messageBox, "", "");
    } catch (err) {
      console.error("Could not load the profile:", err);
      showProfileMessage(messageBox, "Your current details could not be loaded from the server, so the form shows the ones saved at login.", "error");
    } finally {
      fields.forEach((field) => (field.disabled = false));
    }
  }

  // Show / hide both password fields
  toggleButton.addEventListener("click", () => {
    const show = inputs.password.type === "password";
    inputs.password.type = inputs.confirmPassword.type = show ? "text" : "password";
    toggleButton.textContent = show ? "Hide" : "Show";
    toggleButton.setAttribute("aria-pressed", String(show));
    toggleButton.setAttribute("aria-label", show ? "Hide passwords" : "Show passwords");
  });

  // Remove a field's message as soon as the user corrects it
  Object.keys(inputs).forEach((field) => {
    inputs[field].addEventListener("input", () => {
      setFieldError(field, "");
      if (field === "password") setFieldError("confirmPassword", "");
      if (messageBox.classList.contains("error") || messageBox.classList.contains("success")) {
        showProfileMessage(messageBox, "", "");
      }
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSaving) return;   // ignore a second click or Enter while saving

    const values = {
      name: inputs.name.value.trim(),
      email: inputs.email.value.trim(),
      password: inputs.password.value,
      confirmPassword: inputs.confirmPassword.value
    };

    // 1. Check the fields before sending anything
    const errors = validateProfile(values);
    Object.keys(errors).forEach((field) => setFieldError(field, errors[field]));
    const firstInvalid = Object.keys(errors).find((field) => errors[field]);
    if (firstInvalid) {
      showProfileMessage(messageBox, "Please correct the fields marked in red.", "error");
      inputs[firstInvalid].focus();
      return;
    }

    // 2. Send only what changed
    const changes = {};
    if (values.name !== current.name) changes.name = values.name;
    if (values.email.toLowerCase() !== String(current.email).toLowerCase()) changes.email = values.email;
    if (values.password) changes.password = values.password;
    if (Object.keys(changes).length === 0) {
      showProfileMessage(messageBox, "No changes to save.", "info");
      return;
    }

    isSaving = true;
    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    showProfileMessage(messageBox, "", "");

    try {
      const response = await PetAuth.apiFetch(PROFILE_URL, { method: "PUT", body: JSON.stringify(changes) });
      let data = {};
      try {
        data = await response.json();
      } catch (parseError) {
        data = {};
      }

      if (response.ok && data.success) {
        // 3. Saved: show the confirmation and the details as stored
        clearFieldErrors();
        inputs.password.value = inputs.confirmPassword.value = "";
        if (data.user) {
          fillForm(data.user);
          rememberUser(data.user);
        }
        showProfileMessage(messageBox, "Profile updated successfully.", "success");
      } else {
        // 4. Refused by the server: show the message under the right field when possible
        const field = fieldForServerError(data);
        const message = data.code === "EMAIL_TAKEN"
          ? "This email is already used by another account."
          : data.message || "The profile could not be updated. Please try again.";
        if (field) {
          setFieldError(field, message);
          inputs[field].focus();
          showProfileMessage(messageBox, "Please correct the field marked in red.", "error");
        } else {
          showProfileMessage(messageBox, response.status >= 500 ? "Something went wrong on the server. Please try again later." : message, "error");
        }
      }
    } catch (err) {
      console.error("Profile update failed:", err);
      showProfileMessage(messageBox, "Cannot connect to the server. Please check your connection and try again.", "error");
    } finally {
      isSaving = false;
      saveButton.disabled = false;
      saveButton.textContent = "Save Changes";
    }
  });

  loadProfile();
});
