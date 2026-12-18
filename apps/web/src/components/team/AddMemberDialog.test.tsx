import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
} from "@testing-library/react";
import AddMemberDialog from "./AddMemberDialog";
import type { TeamMember } from "@/types/teamTypes";

vi.mock("@/contexts/LanguageContext", () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

const baseMember: Omit<TeamMember, "id" | "joinedDate"> = {
  name: "Jane Doe",
  email: "jane@luxa.com",
  phone: "",
  role: "manager",
  status: "invited",
  permissions: [],
  department: "",
  avatar: "",
};

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof AddMemberDialog>> = {},
) {
  return render(
    <AddMemberDialog
      isOpen
      newMember={baseMember}
      onMemberChange={vi.fn()}
      onRoleChange={vi.fn()}
      onPermissionToggle={vi.fn()}
      onAdd={vi.fn()}
      onClose={vi.fn()}
      {...overrides}
    />,
  );
}

describe("AddMemberDialog", () => {
  afterEach(() => cleanup());

  it("offers investor as an invitable role", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("combobox"));

    expect(await screen.findByText("Investor")).toBeInTheDocument();
  });

  it("confirms the emailed invite without showing any password", () => {
    renderDialog({
      invitedCredentials: {
        id: "m1",
        email: "jane@luxa.com",
        name: "Jane Doe",
        role: "manager",
        status: "invited",
        message: "Invitation sent",
        inviteExpiresAt: "2026-12-25T10:00:00.000Z",
      },
    });

    expect(screen.getByText("Invite sent")).toBeInTheDocument();
    expect(screen.getByText(/Jane Doe \(jane@luxa.com\)/)).toBeInTheDocument();
    expect(screen.queryByText(/password/i)).toHaveTextContent(
      /choose their password/i,
    );
    expect(screen.queryByText(/temporary/i)).not.toBeInTheDocument();
  });
});