import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";
import { Sheet } from "./sheet";

// Review of 22 Dec 2026: Escape in Receive payment also closed the Customer dialog under it; the waiter picker left the
// keys in the menu search behind it; a screen reader heard "dialog" with no name.
afterEach(() => cleanup());

function Stack({ onOuter, onInner }: { onOuter: () => void; onInner: () => void }) {
  const [inner, setInner] = useState(true);
  return (
    <>
      <Dialog open onClose={onOuter} title="Customer"><p>Ali Raza</p></Dialog>
      <Dialog open={inner} onClose={() => { onInner(); setInner(false); }} title="Receive payment"><p>Amount</p></Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("closes only the newest dialog on Escape, then the one under it on the next", () => {
    const onOuter = vi.fn(), onInner = vi.fn();
    render(<Stack onOuter={onOuter} onInner={onInner} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onOuter).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Receive payment" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOuter).toHaveBeenCalledTimes(1);
  });

  it("leaves itself open when a field has used the Escape (a search clearing its text)", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Customer"><input aria-label="Search" onKeyDown={(e) => { if (e.key === "Escape") e.preventDefault(); }} /></Dialog>);
    fireEvent.keyDown(screen.getByLabelText("Search"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("is named by its title and description", () => {
    render(<Dialog open onClose={() => {}} title="Choose the waiter" description="Who took this order?" tone="navy"><p>cards</p></Dialog>);
    const dialog = screen.getByRole("dialog", { name: "Choose the waiter" });
    expect(dialog.getAttribute("aria-describedby")).toBe(screen.getByText("Who took this order?").id);
  });

  it("moves the focus from the menu search into the picker, and back to the search when it closes", () => {
    function Host({ open, onClose }: { open: boolean; onClose: () => void }) {
      return (
        <>
          <input aria-label="Menu search" />
          <Dialog open={open} onClose={onClose} title="Choose the waiter"><button>Usman</button></Dialog>
        </>
      );
    }
    const view = render(<Host open={false} onClose={() => {}} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host open onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Choose the waiter" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    view.rerender(<Host open={false} onClose={() => {}} />);
    expect(document.activeElement).toBe(search);
  });

  it("keeps the focus on a field inside that takes it itself", () => {
    render(<Dialog open onClose={() => {}} title="Customer"><input aria-label="Search customers" autoFocus /></Dialog>);
    expect(document.activeElement).toBe(screen.getByLabelText("Search customers"));
  });

  it("gives the focus back to the menu search when a dialog whose own search box took it closes", () => {
    function Host({ open }: { open: boolean }) {
      return (
        <>
          <input aria-label="Menu search" />
          <Dialog open={open} onClose={() => {}} title="Customer"><input aria-label="Search customers" autoFocus /></Dialog>
        </>
      );
    }
    const view = render(<Host open={false} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host open />);
    expect(document.activeElement).toBe(screen.getByLabelText("Search customers"));
    view.rerender(<Host open={false} />);
    expect(document.activeElement).toBe(search);
  });

  // next dev runs effects twice on mount (StrictMode): a dialog mounted already open lost its autofocused field.
  it("keeps an autofocused field focused under StrictMode, and gives the focus back when it closes", () => {
    function Host({ open }: { open: boolean }) {
      return (
        <StrictMode>
          <button>Add employee</button>
          {open ? <Dialog open onClose={() => {}} title="New employee"><input aria-label="Name" autoFocus /></Dialog> : null}
        </StrictMode>
      );
    }
    const view = render(<Host open={false} />);
    const opener = screen.getByText("Add employee");
    opener.focus();
    view.rerender(<Host open />);
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    view.rerender(<Host open={false} />);
    expect(document.activeElement).toBe(opener);
  });

  // Review of 22 Dec 2026: the receipt that replaced the payment dialog in one render kept the page's body as its way
  // back, so the focus was lost when it closed.
  it.each([["after", false], ["before", true]])("gives the focus back where the closing dialog would have, to one that opens in its place %s it", (_where, first) => {
    function Host({ step }: { step: number }) {
      const pay = step === 1 ? <Dialog key="pay" open onClose={() => {}} title="Pay"><button>Pay now</button></Dialog> : null;
      const receipt = step === 2 ? <Dialog key="receipt" open onClose={() => {}} title="Receipt"><button>New order</button></Dialog> : null;
      return <><input aria-label="Menu search" />{first ? receipt : pay}{first ? pay : receipt}</>;
    }
    const view = render(<Host step={0} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host step={1} />);
    screen.getByText("Pay now").focus();
    view.rerender(<Host step={2} />); // Pay closes and the receipt opens in one render
    expect(screen.getByRole("dialog", { name: "Receipt" }).contains(document.activeElement)).toBe(true);
    view.rerender(<Host step={3} />);
    expect(document.activeElement).toBe(search);
  });

  it("closes a dialog over a sheet on Escape, not the sheet", () => {
    const onSheet = vi.fn(), onDialog = vi.fn();
    render(<><Sheet open onClose={onSheet} title="Order"><p>lines</p></Sheet><Dialog open onClose={onDialog} title="Notes"><p>note</p></Dialog></>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDialog).toHaveBeenCalledTimes(1);
    expect(onSheet).not.toHaveBeenCalled();
  });
});

describe("Sheet", () => {
  it("is named by its title and description", () => {
    render(<Sheet open onClose={() => {}} title="Order #12" description="Takeaway"><p>lines</p></Sheet>);
    const sheet = screen.getByRole("dialog", { name: "Order #12" });
    expect(sheet.getAttribute("aria-describedby")).toBe(screen.getByText("Takeaway").id);
  });

  it("takes the focus when it opens and gives it back when it closes, with or without a field that takes it", () => {
    function Host({ open, field }: { open: boolean; field: boolean }) {
      return (
        <>
          <button>Open order</button>
          <Sheet open={open} onClose={() => {}} title="Order #12">{field ? <input aria-label="Notes" autoFocus /> : <p>lines</p>}</Sheet>
        </>
      );
    }
    const view = render(<Host open={false} field={false} />);
    const opener = screen.getByText("Open order");
    opener.focus();
    view.rerender(<Host open field={false} />);
    expect(screen.getByRole("dialog", { name: "Order #12" }).contains(document.activeElement)).toBe(true);
    view.rerender(<Host open={false} field={false} />);
    expect(document.activeElement).toBe(opener);
    view.rerender(<Host open field />);
    expect(document.activeElement).toBe(screen.getByLabelText("Notes"));
    view.rerender(<Host open={false} field />);
    expect(document.activeElement).toBe(opener);
  });
});
