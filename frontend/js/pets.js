document.addEventListener("DOMContentLoaded", () => {
  const petsContainer = document.getElementById("petsContainer");
  const token = localStorage.getItem("token");

  const searchInput = document.getElementById("searchName");
  const speciesFilter = document.getElementById("filterSpecies");
  const genderFilter = document.getElementById("filterGender");

  const modal = document.getElementById("adoptionModal");
  const closeModal = document.getElementById("closeModal");
  const adoptionForm = document.getElementById("adoptionForm");
  const petIdInput = document.getElementById("petId");
  const breedInput = document.getElementById("searchBreed");
  const sortSelect = document.getElementById("sortPets");

  const user = JSON.parse(localStorage.getItem("user")); // get logged in user

  let allPets = []; // store all pets for filtering

  // Fetch pets from backend
  const fetchPets = async () => {
    try {
      const response = await fetch("http://localhost:5000/api/pets");
      const data = await response.json();
      const pets = Array.isArray(data.data) ? data.data : [];
      petsContainer.innerHTML = "";

      if (pets.length === 0) {
        petsContainer.innerHTML = "<p>No pets available.</p>";
        return;
      }

      allPets = pets; // save pets for filtering
      fillSpeciesFilter(allPets);
      displayPets(allPets); // initial render
    } catch (err) {
      console.error("Error fetching pets:", err);
      petsContainer.innerHTML = "<p>Failed to load pets. Please try again later.</p>";
    }
  };

  // Species filter: one choice per species found in the pets (not only Dog and Cat), so a new
  // species such as "Rabbit" can be filtered too. "dog" and "Dog" are the same species.
  const fillSpeciesFilter = (pets) => {
    if (!speciesFilter) return;
    const chosen = speciesFilter.value.toLowerCase();
    const names = new Map();
    pets.forEach((pet) => {
      const species = String(pet.species || "").trim();
      if (species && !names.has(species.toLowerCase())) {
        names.set(species.toLowerCase(), species.charAt(0).toUpperCase() + species.slice(1).toLowerCase());
      }
    });
    speciesFilter.innerHTML = "";
    speciesFilter.appendChild(new Option("All Species", ""));
    [...names.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .forEach(([value, label]) => speciesFilter.appendChild(new Option(label, value)));
    speciesFilter.value = names.has(chosen) ? chosen : "";
  };

  // Render pets (reusable for filtering)
  const displayPets = (pets) => {
    petsContainer.innerHTML = "";

    if (pets.length === 0) {
      petsContainer.innerHTML = "<p>No matching pets found.</p>";
      return;
    }

    pets.forEach((pet) => {
      // js/pet-card.js shows every value as text, never as HTML (Bug #423)
      const card = PetCard.createPetCard(pet);
      // Only available pets can be requested; reserved and adopted pets show why not
      const adoptBtn = PetCard.createAdoptButton(pet);
      card.appendChild(adoptBtn);

      petsContainer.appendChild(card);

      if (!adoptBtn.disabled) {
        adoptBtn.addEventListener("click", () => {
          if (!token) {
            alert("You need to log in to adopt a pet.");
            window.location.href = "login.html?redirect=pets.html";   // come back here after login
            return;
          }

          if (user.role === "shelter") {
            alert("Shelters cannot adopt pets.");
            return;
          }

          petIdInput.value = adoptBtn.dataset.petId;
          modal.style.display = "flex";
        });
      }
    });
  };

  // Filter pets
  const filterPets = () => {
    // Search by name: part of the name, any letter case, extra spaces ignored ("  MIL " finds Milo)
    const searchText = searchInput.value.trim().replace(/\s+/g, " ").toLowerCase();
    // Search by breed: part of the breed, any letter case, extra spaces ignored
    const breedText = breedInput ? breedInput.value.trim().replace(/\s+/g, " ").toLowerCase() : "";
    const selectedSpecies = speciesFilter.value.toLowerCase();
    const selectedGender = genderFilter.value.toLowerCase();

  const filteredPets = allPets.filter((pet) => {
  const name = (pet.name || "").toLowerCase();
  const breed = (pet.breed || "").toLowerCase();
  const species = (pet.species || "").trim().toLowerCase();
  const gender = (pet.gender || "").trim().toLowerCase();

  const matchesName = name.includes(searchText);
  const matchesBreed = breed.includes(breedText); 
  const matchesSpecies = !selectedSpecies || species === selectedSpecies;
  const matchesGender = !selectedGender || gender === selectedGender;

  return matchesName && matchesBreed && matchesSpecies && matchesGender;
});

 // Sorting logic
  const sortValue = sortSelect.value;
  if (sortValue) {
    const [key, order] = sortValue.split("-");
    filteredPets.sort((a, b) => {
      if (key === "name") {
        // Alphabetical, ignoring letter case and accents ("bella" next to "Bella");
        // pets with the same name keep the order they were added
        const byName = String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
        return (order === "asc" ? byName : -byName) || (a.pet_id - b.pet_id);
      } else if (key === "age") {
        // Youngest or oldest first; pets without an age always come last
        const ageA = a.age === null || a.age === undefined || a.age === "" ? null : Number(a.age);
        const ageB = b.age === null || b.age === undefined || b.age === "" ? null : Number(b.age);
        if (ageA === null || ageB === null) return (ageA === null) - (ageB === null) || (a.pet_id - b.pet_id);
        return (order === "asc" ? ageA - ageB : ageB - ageA) || (a.pet_id - b.pet_id);
      }
      return 0;
    });
  }

    displayPets(filteredPets);
  };

  // Event listeners for filtering
  if (searchInput) searchInput.addEventListener("input", filterPets);
  if (speciesFilter) speciesFilter.addEventListener("change", filterPets);
  if (genderFilter) genderFilter.addEventListener("change", filterPets);
  if (breedInput) breedInput.addEventListener("input", filterPets);
  if (sortSelect) sortSelect.addEventListener("change", filterPets);

  // Modal close
  closeModal.addEventListener("click", () => modal.style.display = "none");
  window.addEventListener("click", (e) => { if (e.target === modal) modal.style.display = "none"; });

  // Handle adoption form submission
  adoptionForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!token) {
      alert("You need to log in to submit an adoption request.");
      return;
    }

    if (user.role === "shelter") {
      alert("Shelters cannot submit adoption requests.");
      return;
    }

    const formData = {
      pet_id: petIdInput.value,
      fullName: document.getElementById("fullName").value,
      phone: document.getElementById("phone").value,
      message: document.getElementById("message").value
    };

    try {
      const res = await fetch("http://localhost:5000/api/adoptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify(formData)
      });

      const result = await res.json();
      if (res.ok) {
        alert("Adoption request submitted successfully!");
        modal.style.display = "none";
      } else {
        alert(result.message || "Failed to submit request.");
      }
    } catch (err) {
      console.error(err);
      alert("Server error. Please try again later.");
    }
  });

  // Logout
  const logoutBtn = document.querySelector(".btn-logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", (e) => {
      e.preventDefault();
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      window.location.href = "index.html";
    });
  }

  fetchPets(); // Initial fetch
});
