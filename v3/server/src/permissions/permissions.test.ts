import { expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import { Permission, permissionsOf, requireOwner, ROLE_PERMISSIONS, rolesWith } from "./permissions.ts";

test("each role's exact permissions", () => {
  const admin: ReadonlyArray<Permission> = [
    "organization:read",
    "organization:write",
    "members:read",
    "members:write",
    "competitions:read",
    "competitions:write",
    "participants:read",
    "participants:write",
    "submissions:read",
    "submissions:write",
    "judging:read",
    "judging:write",
  ];

  expect(ROLE_PERMISSIONS).toEqual({ owner: admin, admin });
});

test("no role denies every permission", () => {
  for (const permission of Permission.literals) {
    expect(permissionsOf(undefined).includes(permission)).toBe(false);
  }
});

test("rolesWith lists the roles a permission belongs to", () => {
  expect(rolesWith("competitions:read")).toEqual(["owner", "admin"]);
  expect(rolesWith("judging:write")).toEqual(["owner", "admin"]);
});

test("requireOwner allows owner and denies admin", async () => {
  expect(await Effect.runPromise(requireOwner("owner"))).toBeUndefined();
  const error = await Effect.runPromise(Effect.flip(requireOwner("admin")));
  expect(error._tag).toBe("PermissionDenied");
});
