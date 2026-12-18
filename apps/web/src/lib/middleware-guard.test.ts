import { describe, it, expect } from "vitest";
import { shouldAllow, isPublicPath, AUTH_COOKIE_NAME } from "@/lib/middleware-guard";

describe("middleware-guard", () => {
  it("allows auth routes without a cookie", () => {
    expect(shouldAllow("/auth/login", false)).toBe(true);
    expect(shouldAllow("/auth/signup", false)).toBe(true);
    expect(shouldAllow("/sign-in", false)).toBe(true);
  });

  it("does not treat lookalikes of /sign-in as public", () => {
    expect(shouldAllow("/sign-in-elsewhere", false)).toBe(false);
  });

  it("allows api routes without a cookie", () => {
    expect(shouldAllow("/api/auth/me", false)).toBe(true);
  });

  it("allows the landing page without a cookie", () => {
    expect(shouldAllow("/", false)).toBe(true);
  });

  it("blocks protected routes without the cookie", () => {
    expect(shouldAllow("/dashboard", false)).toBe(false);
    expect(shouldAllow("/sales", false)).toBe(false);
    expect(shouldAllow("/inventory", false)).toBe(false);
    expect(shouldAllow("/home", false)).toBe(false);
  });

  it("allows protected routes when the cookie is present", () => {
    expect(shouldAllow("/dashboard", true)).toBe(true);
  });

  it("stays role-blind at the edge: the cookie alone decides, never the role", () => {
    // Role/permission enforcement is a client-side concern; the middleware
    // must never decide access based on a forgeable cookie value.
    expect(shouldAllow("/data", true)).toBe(true);
    expect(shouldAllow("/reports", true)).toBe(true);
    expect(shouldAllow("/home", true)).toBe(true);
    expect(shouldAllow("/dashboard", true)).toBe(true);
  });

  it("treats the cookie name as public-facing", () => {
    expect(AUTH_COOKIE_NAME).toBe("luxa_csrf");
    expect(isPublicPath("/auth/login")).toBe(true);
    expect(isPublicPath("/dashboard")).toBe(false);
  });
});