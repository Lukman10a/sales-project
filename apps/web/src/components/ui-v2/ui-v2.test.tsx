import { afterEach, describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  Avatar,
  Button,
  Chip,
  DataTable,
  EmptyState,
  Field,
  Input,
  Panel,
  Pill,
  Segmented,
  Skeleton,
  StatCard,
  Stepper,
  Switch,
  initialsOf,
  tintOf,
  type Column,
} from ".";

afterEach(cleanup);

describe("Button", () => {
  it("is a primary, non-submitting button by default", () => {
    render(<Button>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("bg-btn");
  });

  it("renders the ghost variant and sizes", () => {
    render(
      <Button variant="ghost" size="sm">
        Cancel
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Cancel" });
    expect(button.className).toContain("border-ghost");
    expect(button.className).toContain("h-8");
  });

  it("blocks clicks while loading", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Pay
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Pay" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("styles a child link with asChild", () => {
    render(
      <Button asChild>
        <a href="/sales">New sale</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "New sale" });
    expect(link).toHaveAttribute("href", "/sales");
    expect(link.className).toContain("bg-btn");
  });
});

describe("Pill", () => {
  it.each([
    ["ok", "text-good"],
    ["low", "text-warn"],
    ["out", "text-bad"],
    ["accent", "text-brand-ink"],
    ["neutral", "text-ink-muted"],
  ] as const)("colours the %s tone", (tone, cls) => {
    render(<Pill tone={tone}>{tone}</Pill>);
    expect(screen.getByText(tone).className).toContain(cls);
  });
});

describe("Panel", () => {
  it("names its region by its title and shows the action", () => {
    render(
      <Panel title="Top products" action={<button>See all</button>}>
        body
      </Panel>,
    );
    const region = screen.getByRole("region", { name: "Top products" });
    expect(within(region).getByRole("button", { name: "See all" })).toBeInTheDocument();
  });
});

describe("StatCard", () => {
  it("shows the figure in mono and colours a fall as bad", () => {
    render(<StatCard label="Revenue" value="₦12,000" delta="-4%" />);
    expect(screen.getByText("₦12,000").className).toContain("font-mono");
    const delta = screen.getByText("-4%").closest("[data-trend]");
    expect(delta).toHaveAttribute("data-trend", "down");
    expect(delta?.className).toContain("text-bad");
  });

  it("colours a rise as good", () => {
    render(<StatCard label="Orders" value="40" delta="+12%" />);
    expect(screen.getByText("+12%").closest("[data-trend]")).toHaveAttribute(
      "data-trend",
      "up",
    );
  });
});

describe("DataTable", () => {
  type Row = { id: string; name: string; qty: number };
  const rows: Row[] = [
    { id: "1", name: "Rice", qty: 12 },
    { id: "2", name: "Beans", qty: 3 },
    { id: "3", name: "Garri", qty: 40 },
  ];
  const columns: Column<Row>[] = [
    { key: "name", header: "Product", sortValue: (r) => r.name },
    { key: "qty", header: "Stock", numeric: true, sortValue: (r) => r.qty },
  ];
  const names = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[0].textContent);

  it("sorts ascending then descending, announcing it with aria-sort", () => {
    render(
      <DataTable caption="Products" columns={columns} rows={rows} rowKey={(r) => r.id} />,
    );
    expect(names()).toEqual(["Rice", "Beans", "Garri"]);
    const header = screen.getByRole("columnheader", { name: /Stock/ });
    expect(header).toHaveAttribute("aria-sort", "none");

    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(names()).toEqual(["Beans", "Rice", "Garri"]);

    fireEvent.click(within(header).getByRole("button"));
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(names()).toEqual(["Garri", "Rice", "Beans"]);
  });

  it("scrolls sideways in its own box and shows the empty state", () => {
    const { container } = render(
      <DataTable
        caption="Products"
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        empty={<p>No products yet</p>}
      />,
    );
    expect(container.querySelector("[data-table-scroll]")?.className).toContain(
      "overflow-x-auto",
    );
    expect(screen.getByText("No products yet")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Products" })).toBeInTheDocument();
  });
});

describe("Chip", () => {
  it("reports its selected state", () => {
    render(<Chip selected>Drinks</Chip>);
    expect(screen.getByRole("button", { name: "Drinks" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("Segmented", () => {
  function Harness() {
    const [value, setValue] = useState<"today" | "week" | "month">("week");
    return (
      <Segmented
        label="Period"
        value={value}
        onChange={setValue}
        options={[
          { value: "today", label: "Today" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
        ]}
      />
    );
  }

  it("selects by click and moves with the arrow keys", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup", { name: "Period" });
    expect(within(group).getByRole("radio", { name: "Week" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Today" }));
    expect(screen.getByRole("radio", { name: "Today" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.keyDown(screen.getByRole("radio", { name: "Today" }), {
      key: "ArrowLeft",
    });
    const month = screen.getByRole("radio", { name: "Month" });
    expect(month).toHaveAttribute("aria-checked", "true");
    expect(month).toHaveFocus();
    expect(month).toHaveAttribute("tabindex", "0");
  });
});

describe("Switch", () => {
  it("is named by its label and toggles", () => {
    const onCheckedChange = vi.fn();
    render(
      <Switch
        label="Daily email"
        description="A summary each evening"
        onCheckedChange={onCheckedChange}
      />,
    );
    const control = screen.getByRole("switch", { name: "Daily email" });
    expect(control).toHaveAccessibleDescription("A summary each evening");
    fireEvent.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});

describe("Stepper", () => {
  function Harness() {
    const [qty, setQty] = useState(1);
    return <Stepper label="Quantity" value={qty} onChange={setQty} min={1} max={3} />;
  }

  it("steps within min and max, disabling the buttons at the limits", () => {
    render(<Harness />);
    const dec = screen.getByRole("button", { name: "Decrease Quantity" });
    const inc = screen.getByRole("button", { name: "Increase Quantity" });
    expect(dec).toBeDisabled();
    fireEvent.click(inc);
    fireEvent.click(inc);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(inc).toBeDisabled();
    expect(dec).toBeEnabled();
  });
});

describe("Field", () => {
  it("labels the input and describes it with hint and error", () => {
    render(
      <Field label="Selling price" hint="In naira" error="Must be above cost">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Selling price");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("In naira Must be above cost");
  });
});

describe("Avatar", () => {
  it("shows initials and keeps a stable tint per name", () => {
    render(<Avatar name="Kemi Adeyemi" />);
    expect(screen.getByRole("img", { name: "Kemi Adeyemi" })).toHaveTextContent("KA");
    expect(initialsOf("Tunde")).toBe("T");
    expect(initialsOf("  ")).toBe("?");
    expect(tintOf("Kemi Adeyemi")).toBe(tintOf("Kemi Adeyemi"));
  });
});

describe("EmptyState and Skeleton", () => {
  it("renders the empty state's title, text and action", () => {
    render(
      <EmptyState
        title="No sales yet"
        description="Your first sale shows up here."
        action={<button>New sale</button>}
      />,
    );
    expect(screen.getByRole("heading", { name: "No sales yet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New sale" })).toBeInTheDocument();
  });

  it("hides skeletons from assistive tech", () => {
    const { container } = render(<Skeleton className="h-4" />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
