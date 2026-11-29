// Shared by the Add Pet (add-pet.html) and Edit Pet (edit-pet.html) forms.
// The rules are the same as the server's (backend/utils/petRules.js), so the shelter sees the
// same message on the page before sending as the server would answer.
(function () {
  const RULES = {
    MAX_NAME: 100,
    MAX_SPECIES: 50,
    MAX_BREED: 50,
    MAX_AGE: 30,
    GENDERS: ["male", "female"],
    STATUSES: ["available", "reserved", "adopted"],
    FORBIDDEN_CHARS: /[<>]/,
    // Photo: same as backend/middleware/uploadPetPhoto.js
    PHOTO_TYPES: {
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png": [".png"],
      "image/gif": [".gif"],
      "image/webp": [".webp"]
    },
    MAX_PHOTO_BYTES: 5 * 1024 * 1024
  };

  const PHOTO_MESSAGES = {
    TYPE: "Please choose an image file (JPG, PNG, GIF or WEBP).",
    SIZE: "The photo must be at most 5 MB.",
    MISSING: "Please choose a photo of the pet."
  };

  const FIELDS = ["name", "species", "breed", "age", "gender", "status", "photo"];

  // The values typed in the form (text trimmed, single spaces; gender and status in lower case)
  function readValues(form) {
    const text = (id) => String((form.elements[id] && form.elements[id].value) || "").trim().replace(/\s+/g, " ");
    return {
      name: text("name"),
      species: text("species"),
      breed: text("breed"),
      age: text("age"),
      gender: text("gender").toLowerCase(),
      status: text("status").toLowerCase(),
      photo: form.elements.photo && form.elements.photo.files ? form.elements.photo.files[0] || null : null
    };
  }

  // Message box above the button: type is "error", "info" or "success" ("" text hides it)
  function showMessage(box, text, type) {
    if (!box) return;
    box.className = text ? "form-message " + type : "form-message";
    box.textContent = text || "";
  }

  // Message under one field (<small id="<field>Error">), and the field marked as wrong
  function setFieldError(form, field, message) {
    const box = document.getElementById(field + "Error");
    if (box) box.textContent = message || "";
    const input = form.elements[field];
    if (input) {
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function clearFieldErrors(form) {
    FIELDS.forEach((field) => setFieldError(form, field, ""));
  }

  // "" when the file can be used as the pet photo, otherwise the message to show
  function checkPhoto(file) {
    if (!file) return "";
    const extensions = RULES.PHOTO_TYPES[file.type];
    const name = String(file.name || "").toLowerCase();
    if (!extensions || !extensions.some((ext) => name.endsWith(ext))) return PHOTO_MESSAGES.TYPE;
    if (file.size > RULES.MAX_PHOTO_BYTES) return PHOTO_MESSAGES.SIZE;
    return "";
  }

  // Photo field: shows a preview of the chosen image at once, or the message under the field
  // (and no preview) when the file cannot be used. onChange(file, message) is called each time.
  function setupPhotoInput(form, preview, onChange) {
    const input = form.elements.photo;
    let previewUrl = null;
    const original = preview ? preview.getAttribute("src") : null;

    input.addEventListener("change", () => {
      const file = input.files[0] || null;
      const message = checkPhoto(file);
      setFieldError(form, "photo", message);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      if (preview) {
        if (file && !message) {
          previewUrl = URL.createObjectURL(file);
          preview.src = previewUrl;
          preview.hidden = false;
        } else if (preview.dataset.current) {
          preview.src = preview.dataset.current;   // the photo the pet already has (edit page)
          preview.hidden = false;
        } else {
          if (original) preview.src = original;
          preview.hidden = true;
        }
      }
      if (onChange) onChange(file, message);
    });
  }

  // Checks the values with the server's rules. Returns { field: message } ({} when all is fine).
  // requirePhoto: a new pet needs a photo; the edit page keeps the current one when none is chosen.
  function validatePetValues(values, { requirePhoto = false } = {}) {
    const errors = {};
    const textRules = [
      ["name", "Name", "Please enter the pet's name.", RULES.MAX_NAME],
      ["species", "Species", "Please enter the species (for example Dog or Cat).", RULES.MAX_SPECIES],
      ["breed", "Breed", "Please enter the breed.", RULES.MAX_BREED]
    ];
    textRules.forEach(([field, label, missing, max]) => {
      const value = values[field];
      if (!value) errors[field] = missing;
      else if (value.length > max) errors[field] = `${label} must be at most ${max} characters.`;
      else if (RULES.FORBIDDEN_CHARS.test(value)) errors[field] = `${label} cannot contain < or > characters.`;
    });

    if (values.age === "") errors.age = "Please enter the age.";
    else if (!/^\d+$/.test(values.age) || Number(values.age) > RULES.MAX_AGE) {
      errors.age = `Age must be a whole number of years from 0 to ${RULES.MAX_AGE}.`;
    }

    if (!values.gender) errors.gender = "Please choose the gender.";
    else if (!RULES.GENDERS.includes(values.gender)) errors.gender = "Gender must be male or female.";

    if (values.status && !RULES.STATUSES.includes(values.status)) {
      errors.status = "Status must be available, reserved or adopted.";
    }

    const photoProblem = checkPhoto(values.photo);
    if (photoProblem) errors.photo = photoProblem;
    else if (requirePhoto && !values.photo) errors.photo = PHOTO_MESSAGES.MISSING;

    return errors;
  }

  // Shows the messages of validatePetValues() under the fields; focuses the first wrong field.
  // Returns true when there was at least one error.
  function showFieldErrors(form, errors) {
    FIELDS.forEach((field) => setFieldError(form, field, errors[field] || ""));
    const first = FIELDS.find((field) => errors[field]);
    if (first && form.elements[first]) form.elements[first].focus();
    return Boolean(first);
  }

  // Server refusal (400 VALIDATION_ERROR / INVALID_PHOTO with `fields`): each message under its
  // field. Returns true when at least one message could be placed under a field.
  function showServerFieldErrors(form, data) {
    const fields = (data && data.fields) || {};
    const known = FIELDS.filter((field) => fields[field]);
    known.forEach((field) => setFieldError(form, field, fields[field].replace(/\.?$/, ".")));
    if (known.length && form.elements[known[0]]) form.elements[known[0]].focus();
    return known.length > 0;
  }

  // Button state while a request is on its way (a second click or Enter is ignored by the page)
  function setBusy(button, busy, busyLabel, label) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? busyLabel : label;
  }

  window.PetForm = {
    RULES, FIELDS, PHOTO_MESSAGES,
    readValues, showMessage, setFieldError, clearFieldErrors,
    checkPhoto, setupPhotoInput,
    validatePetValues, showFieldErrors, showServerFieldErrors, setBusy
  };
})();
