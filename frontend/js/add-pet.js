// Add Pet page (add-pet.html): a shelter lists a new pet with its photo.
// js/auth.js (in the <head>) lets only shelters open this page; js/pet-form.js has the rules,
// the photo preview and the messages shared with the edit page.
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("addPetForm");
  if (!window.PetAuth || !PetAuth.allowed) return;

  const messageBox = document.getElementById("formMessage");
  const submitButton = document.getElementById("submitButton");
  const preview = document.getElementById("photoPreview");
  const PETS_URL = "http://localhost:5000/api/pets";
  let isSaving = false;   // true while the pet is being sent
  let isSaved = false;    // true once the pet is saved (the page then opens My Pets)

  // Logout: clear the saved session (the link alone did not log the user out)
  const logoutLink = document.querySelector(".btn-logout");
  if (logoutLink) {
    logoutLink.addEventListener("click", (e) => {
      e.preventDefault();
      PetAuth.logout();
    });
  }

  // Photo: preview of the chosen image, or a message at once if it is not a JPG/PNG/GIF/WEBP
  // image of at most 5 MB
  PetForm.setupPhotoInput(form, preview);

  // Remove a field's message as soon as the shelter changes that field
  PetForm.FIELDS.forEach((field) => {
    const input = form.elements[field];
    if (!input || field === "photo") return;
    input.addEventListener("input", () => {
      PetForm.setFieldError(form, field, "");
      if (messageBox.classList.contains("error")) PetForm.showMessage(messageBox, "", "");
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSaving || isSaved) return;   // ignore a second click or Enter while saving

    // 1. Check every field before sending anything (same rules as the server)
    const values = PetForm.readValues(form);
    const errors = PetForm.validatePetValues(values, { requirePhoto: true });
    if (PetForm.showFieldErrors(form, errors)) {
      PetForm.showMessage(messageBox, "Please correct the fields marked in red.", "error");
      return;
    }

    const formData = new FormData();
    ["name", "species", "breed", "age", "gender", "status"].forEach((field) => formData.append(field, values[field]));
    formData.append("photo", values.photo);

    isSaving = true;
    PetForm.setBusy(submitButton, true, "Adding…", "Add Pet");
    PetForm.showMessage(messageBox, "", "");

    try {
      // apiFetch adds the login token; a refused login (401/403) is handled by js/auth.js
      const response = await PetAuth.apiFetch(PETS_URL, { method: "POST", body: formData });
      let data = {};
      try {
        data = await response.json();
      } catch (parseError) {
        data = {};
      }

      if (response.ok && data.success) {
        // 2. Saved: say so, then open My Pets where the new pet is listed
        PetForm.clearFieldErrors(form);
        const name = (data.pet && data.pet.name) || values.name;
        PetForm.showMessage(messageBox, `Pet added successfully: ${name} is now listed for adoption.`, "success");
        isSaved = true;
        form.reset();
        preview.hidden = true;
        PetForm.setBusy(submitButton, true, "Added", "Add Pet");
        setTimeout(() => (window.location.href = "shelter-pets.html"), 1500);
        return;
      }

      // 3. Refused: each message under its field when the server says which field it is
      if (response.status === 400 && PetForm.showServerFieldErrors(form, data)) {
        PetForm.showMessage(messageBox, "Please correct the fields marked in red.", "error");
      } else if (response.status >= 500) {
        PetForm.showMessage(messageBox, data.message || "The pet could not be saved. Please try again later.", "error");
      } else {
        PetForm.showMessage(messageBox, data.message || "The pet could not be added. Please check the form.", "error");
      }
    } catch (err) {
      console.error("Error adding pet:", err);
      PetForm.showMessage(messageBox, "Cannot connect to the server. Please check your connection and try again.", "error");
    } finally {
      if (!isSaved) {
        isSaving = false;
        PetForm.setBusy(submitButton, false, "Adding…", "Add Pet");
      }
    }
  });
});
