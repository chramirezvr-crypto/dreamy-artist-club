import { describe, expect, it } from "vitest";
import { usernameToEmail, validateUsername } from "@/lib/dreamy";

describe("username auth", () => {
  it("derives a stable internal email from a normalized username", () => {
    expect(usernameToEmail("  Luna_Art ")).toBe("luna_art@users.dreamyartist.app");
  });
  it("rejects too-short or invalid usernames", () => {
    expect(validateUsername("ab")).not.toBeNull();
    expect(validateUsername("hola mundo")).not.toBeNull();
    expect(validateUsername("soñadora")).not.toBeNull();
    expect(validateUsername("dreamy.artist")).toBeNull();
  });
});
