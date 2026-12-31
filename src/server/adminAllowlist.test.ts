import assert from "node:assert/strict";
import test, { before } from "node:test";
import {
  isAllowlistedAdminEmail,
  parseAdminEmailAllowlist,
  resolveRoleForEmail,
} from "./rbac.js";
import { loginUser, registerUser } from "./journalStore.js";

const ADMIN_EMAIL = "verifiedhalal0@gmail.com";

// The store promotes the very first account to super_admin, so these tests need an
// admin to already exist before asserting that an ordinary signup stays a student.
before(() => {
  process.env.DPX_ADMIN_EMAILS = "bootstrap_admin@dpx.test";
  try {
    registerUser({
      email: "bootstrap_admin@dpx.test",
      password: "test-password-0",
      displayName: "Bootstrap Admin",
    });
  } catch {
    // Already registered by an earlier run against the same data directory.
  }
});

test("allowlist parsing accepts comma and space separated emails", () => {
  const parsed = parseAdminEmailAllowlist(` ${ADMIN_EMAIL} , other@example.com  `);
  assert.equal(parsed.size, 2);
  assert.ok(parsed.has(ADMIN_EMAIL));
  assert.ok(parsed.has("other@example.com"));
});

test("entries without an @ are ignored", () => {
  assert.equal(parseAdminEmailAllowlist("admin, verifiedhalal0@gmail.com").size, 1);
  assert.equal(parseAdminEmailAllowlist("").size, 0);
});

test("allowlist matching is case and whitespace insensitive", () => {
  process.env.DPX_ADMIN_EMAILS = "VerifiedHalal0@Gmail.com";
  assert.equal(isAllowlistedAdminEmail("  verifiedhalal0@gmail.com "), true);
  assert.equal(isAllowlistedAdminEmail("someone@else.com"), false);
});

test("allowlisted email overrides the fallback role", () => {
  process.env.DPX_ADMIN_EMAILS = ADMIN_EMAIL;
  assert.equal(resolveRoleForEmail(ADMIN_EMAIL, "free_student"), "super_admin");
  assert.equal(resolveRoleForEmail("student@example.com", "free_student"), "free_student");
});

test("registering an allowlisted email grants super_admin, a normal email does not", () => {
  const stamp = Date.now();
  process.env.DPX_ADMIN_EMAILS = `owner_${stamp}@dpx.test`;
  const plain = registerUser({
    email: `plain_${stamp}@dpx.test`,
    password: "test-password-1",
    displayName: "Plain Student",
  });
  const owner = registerUser({
    email: `owner_${stamp}@dpx.test`,
    password: "test-password-2",
    displayName: "Owner",
  });
  assert.equal(plain.user.role, "free_student");
  assert.equal(owner.user.role, "super_admin");
});

test("signing in re-applies the allowlist to an existing account", () => {
  const stamp = Date.now();
  const email = `promote_${stamp}@dpx.test`;
  process.env.DPX_ADMIN_EMAILS = "";
  const created = registerUser({ email, password: "test-password-3", displayName: "Promote Me" });
  assert.equal(created.user.role, "free_student");

  process.env.DPX_ADMIN_EMAILS = email;
  const signedIn = loginUser({ email, password: "test-password-3" });
  assert.equal(signedIn.user.role, "super_admin");
});
