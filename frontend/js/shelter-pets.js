document.addEventListener("DOMContentLoaded", () => {
  const petsContainer = document.getElementById("shelterPetsContainer");
  // js/auth.js (in the <head>) already checked who is logged in and sent everyone else away
  if (!window.PetAuth || !PetAuth.allowed) return;
  const token = PetAuth.token;
  const user = PetAuth.user;

  // Fetch pets for this shelter
  const fetchShelterPets = async () => {
    try {
      const response = await PetAuth.apiFetch("http://localhost:5000/api/pets/my-pets", {
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const data = await response.json();
      console.log("Shelter pets data:", data);
      petsContainer.innerHTML = "";

      const pets = Array.isArray(data.data) ? data.data : [];
      if (pets.length === 0) {
        petsContainer.innerHTML = "<p>No pets listed in your shelter yet.</p>";
        return;
      }

      pets.forEach((pet) => {
        if (!pet.pet_id) {
          console.warn("Pet missing pet_id:", pet);
          return; // Skip any pet without an ID
        }

        // js/pet-card.js shows every value as text, never as HTML (Bug #423)
        const card = PetCard.createPetCard(pet);
        const buttons = document.createElement("div");
        buttons.className = "buttons";
        buttons.append(
          PetCard.createButton("Edit", "btn-primary btn-edit", { id: pet.pet_id }),
          PetCard.createButton("Delete", "btn-primary btn-delete", { id: pet.pet_id })
        );
        card.appendChild(buttons);

        petsContainer.appendChild(card);
      });

      // Add event listeners AFTER cards are added
      document.querySelectorAll(".btn-edit").forEach((btn) => {
        btn.addEventListener("click", () => {
          const petId = btn.dataset.id;
          if (!petId) {
            alert("No pet selected for editing.");
            return;
          }
          localStorage.setItem("selectedPetId", petId);
          window.location.href = `edit-pet.html?id=${petId}`;
        });
      });

      document.querySelectorAll(".btn-delete").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const petId = btn.dataset.id;
          if (!petId) return;
          if (confirm("Are you sure you want to delete this pet?")) {
            try {
              const response = await PetAuth.apiFetch(`http://localhost:5000/api/pets/${petId}`, {
                method: "DELETE",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}`
                }
              });
              const result = await response.json();
              if (result.success) {
                alert("Pet deleted successfully!");
                fetchShelterPets(); // Refresh list
              } else {
                alert("Failed to delete pet: " + result.message);
              }
            } catch (err) {
              console.error("Error deleting pet:", err);
              alert("Server error. Please try again.");
            }
          }
        });
      });

    } catch (err) {
      console.error("Error fetching shelter pets:", err);
      petsContainer.innerHTML = "<p>Failed to load pets. Please try again later.</p>";
    }
  };

  // Logout
  document.querySelector(".btn-logout").addEventListener("click", (e) => {
    e.preventDefault();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.href = "login.html";
  });

  // Initial fetch
  fetchShelterPets();
});
