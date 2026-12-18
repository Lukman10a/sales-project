import { describe, it, expect } from "vitest";
import type { AppUser } from "@/lib/api/roles";
import { MAIN_NAV, SECONDARY_NAV, TAB_NAV, isActive, titleFor, visibleNav } from "./nav";

const base: AppUser = {
  id: "u1",
  email: "a@b.c",
  firstName: "Ada",
  lastName: "Obi",
  role: "owner",
  businessName: "Ada Stores",
  avatar: "",
};
const owner = base;
const cashier: AppUser = {
  ...base,
  role: "apprentice",
  permissions: ["record-sales", "view-sales-history"],
};

describe("shell nav", () => {
  it("shows the owner every section", () => {
    expect(visibleNav(MAIN_NAV, owner).map((i) => i.label)).toEqual([
      "Home",
      "Sell",
      "Products",
      "Reports",
      "Analytics",
      "Staff",
      "Insights",
    ]);
    expect(visibleNav(SECONDARY_NAV, owner)).toHaveLength(3);
  });

  it("hides what a cashier's route guard would deny", () => {
    const labels = visibleNav([...MAIN_NAV, ...SECONDARY_NAV], cashier).map(
      (i) => i.label,
    );
    expect(labels).toEqual(["Home", "Sell", "Notifications", "Settings"]);
  });

  it("puts Sell in the middle of the phone tab bar", () => {
    expect(TAB_NAV.center.href).toBe("/sales");
    expect(TAB_NAV.left.map((i) => i.label)).toEqual(["Home", "Products"]);
    expect(TAB_NAV.right.map((i) => i.label)).toEqual(["Reports", "Staff"]);
  });

  it("matches sections by path prefix only on a segment boundary", () => {
    expect(isActive("/inventory", "/inventory/abc")).toBe(true);
    expect(isActive("/team", "/teamwork")).toBe(false);
    expect(titleFor("/inventory/abc")).toBe("Products");
    expect(titleFor("/staff-profile")).toBe("Profile");
    expect(titleFor("/nowhere")).toBe("LUXA");
  });
});
