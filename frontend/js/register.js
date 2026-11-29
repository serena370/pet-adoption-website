const API_URL = "http://localhost:5000/api/auth";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Asks the server whether the email is still free.
// Returns true (available), false (already registered) or null (could not check).
async function isEmailAvailable(email) {
  try {
    const response = await fetch(`${API_URL}/check-email?email=${encodeURIComponent(email)}`);
    if (!response.ok) return null;
    const data = await response.json();
    return data.available;
  } catch (error) {
    console.error("Email check failed:", error);
    return null;
  }
}

// Shows the result of the email check under the email field
function showEmailStatus(statusEl, available) {
  statusEl.className = "field-message";
  statusEl.textContent = "";

  if (available === false) {
    statusEl.classList.add("taken");
    statusEl.append("This email is already registered. ");
    const loginLink = document.createElement("a");
    loginLink.href = "login.html";
    loginLink.textContent = "Login instead";
    statusEl.append(loginLink);
  } else if (available === true) {
    statusEl.classList.add("available");
    statusEl.textContent = "✓ This email is available";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("registerForm");
  const emailInput = document.getElementById("email");
  const emailStatus = document.getElementById("emailStatus");

  // Check email uniqueness as soon as the user leaves the email field
  emailInput.addEventListener("change", async () => {
    const email = emailInput.value.trim();
    if (!EMAIL_PATTERN.test(email)) {
      showEmailStatus(emailStatus, null);
      return;
    }
    showEmailStatus(emailStatus, await isEmailAvailable(email));
  });

  // Hide the old result while the user is typing a new email
  emailInput.addEventListener("input", () => showEmailStatus(emailStatus, null));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("name").value.trim();
    const email = emailInput.value.trim();
    const password = document.getElementById("password").value.trim();
    const confirmPassword = document.getElementById("confirmPassword").value.trim();

    // Validate fields (same rules as the server: backend/middleware/validateRegistration.js)
    if (!name || !email || !password || !confirmPassword) {
      alert("Please fill in all fields.");
      return;
    }

    if (name.length > 100) {
      alert("Name must be at most 100 characters.");
      return;
    }

    if (/[<>]/.test(name)) {
      alert("Name cannot contain < or > characters.");
      return;
    }

    if (email.length > 100 || !EMAIL_PATTERN.test(email)) {
      alert("Please enter a valid email address.");
      return;
    }

    // check password strength
    if (password.length < 6) {
      alert("Password must be at least 6 characters long.");
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      alert("Password must be at most 72 characters long.");
      return;
    }

    // Check password match
    if (password !== confirmPassword) {
      alert("Passwords do not match. Please try again.");
      return;
    }

    // Check email uniqueness before sending (the server checks again when saving)
    const available = await isEmailAvailable(email);
    if (available === false) {
      showEmailStatus(emailStatus, false);
      alert("This email is already registered. Please login instead.");
      return;
    }

    try {
      const response = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }) // role removed
      });

      const data = await response.json();

      if (response.ok) {
        alert("Registration successful! You can now log in.");
        window.location.href = "login.html";
      } else if (response.status === 409) {
        // 409 Conflict = this email already has an account
        alert("This email is already registered. Please login instead.");
        window.location.href = "login.html";
      } else {
        // 400 = invalid input (the server explains what is wrong)
        alert(data.message || "Registration failed. Try again.");
      }
    } catch (error) {
      console.error("Error:", error);
      alert("Server error. Please try again later.");
    }
  });
});
