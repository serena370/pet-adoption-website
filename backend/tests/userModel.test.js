const bcrypt = require("bcrypt");
const pool = require("../db");
const userModel = require("../models/userModel");

const EXISTING_USER_EMAIL = "adopter@example.com";
const EXISTING_USER_PASSWORD = "adopter"; 

describe("User Model Tests", () => {

  test("Should fetch user by email", async () => {
    const user = await userModel.getUserByEmail(EXISTING_USER_EMAIL);

    expect(user).toBeDefined();
    expect(user.email).toBe(EXISTING_USER_EMAIL);
    expect(user).toHaveProperty("password"); 
  });

  test("Should validate correct password", async () => {
    const user = await userModel.getUserByEmail(EXISTING_USER_EMAIL);
    const isMatch = await bcrypt.compare(EXISTING_USER_PASSWORD, user.password);

    expect(isMatch).toBe(true);
  });

  test("Should fail password comparison with wrong password", async () => {
    const user = await userModel.getUserByEmail(EXISTING_USER_EMAIL);
    const isMatch = await bcrypt.compare("WRONG_PASSWORD", user.password);

    expect(isMatch).toBe(false);
  });

  // Email uniqueness (needs the pet_adoption database, like the tests above)
  test("isEmailTaken returns true for an email that is already registered", async () => {
    expect(await userModel.isEmailTaken(EXISTING_USER_EMAIL)).toBe(true);
  });

  test("isEmailTaken ignores upper/lower case", async () => {
    expect(await userModel.isEmailTaken(EXISTING_USER_EMAIL.toUpperCase())).toBe(true);
  });

  test("isEmailTaken returns false for an email nobody uses", async () => {
    expect(await userModel.isEmailTaken(`nobody-${Date.now()}@example.com`)).toBe(false);
  });

  afterAll(async () => {
    await pool.end();
  });
});
