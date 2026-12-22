import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { computeFoodCost, EXAMPLE, EXAMPLE_ROWS, FoodCostCalculator, num, reading } from "./food-cost-calculator";

afterEach(cleanup);

describe("computeFoodCost", () => {
  it("prices the biryani example: Rs 4,520 a pot, Rs 376.67 a plate, 39.6% at Rs 950, Rs 1,141.41 at 33%", () => {
    const r = computeFoodCost({ rows: EXAMPLE_ROWS, ...EXAMPLE });
    expect(r.batchCost).toBe(4520);
    expect(r.servings).toBe(12);
    expect(r.perServing).toBeCloseTo(376.67, 2);
    expect(r.percent).toBeCloseTo(39.65, 1);
    expect(r.suggestedPrice).toBeCloseTo(1141.41, 2);
    expect(r.counted).toBe(9);
  });

  it("ignores blank rows and treats nonsense as zero", () => {
    const r = computeFoodCost({ rows: [{ name: "Flour", cost: "100" }, { name: "", cost: "" }, { name: "Oops", cost: "abc" }, { name: "Negative", cost: "-5" }], servings: "1", price: "", target: "30" });
    expect(r.batchCost).toBe(100);
    expect(r.counted).toBe(1);
    expect(num("1,250.50")).toBe(1250.5);
    expect(num("x")).toBe(0);
  });

  it("keeps servings at least 1 and whole, and the target between 1 and 99", () => {
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "0", price: "", target: "30" }).perServing).toBe(90);
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "2.9", price: "", target: "30" }).perServing).toBe(45);
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "-3", price: "", target: "30" }).servings).toBe(1);
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "1", price: "", target: "0" }).target).toBe(30);
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "1", price: "", target: "250" }).target).toBe(99);
    expect(computeFoodCost({ rows: [{ name: "a", cost: 90 }], servings: "1", price: "", target: "abc" }).target).toBe(30);
  });

  it("gives no percent without a price, and the suggested price from the target", () => {
    const r = computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "", target: "30" });
    expect(r.percent).toBeNull();
    expect(r.price).toBeNull();
    expect(r.suggestedPrice).toBe(200);
    const priced = computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "240", target: "30" });
    expect(priced.percent).toBe(25);
  });

  it("reads the result in a sentence", () => {
    expect(reading(computeFoodCost({ rows: [], servings: "1", price: "", target: "30" }), "Rs")).toMatch(/Enter the cost/);
    expect(reading(computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "", target: "30" }), "Rs")).toMatch(/Rs 200.00 before tax/);
    expect(reading(computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "150", target: "30" }), "$")).toMatch(/10.0% above the 30.0% target/);
    expect(reading(computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "300", target: "30" }), "$")).toMatch(/under the 30.0% target with 10.0% to spare/);
    expect(reading(computeFoodCost({ rows: [{ name: "a", cost: 60 }], servings: "1", price: "200", target: "30" }), "$")).toMatch(/right on the 30.0% target/);
  });
});

describe("FoodCostCalculator", () => {
  it("starts on the example and recalculates as the servings and price change", () => {
    render(<FoodCostCalculator />);
    expect(screen.getByTestId("batch-cost")).toHaveTextContent("Rs 4,520.00");
    expect(screen.getByTestId("per-serving")).toHaveTextContent("Rs 376.67");
    expect(screen.getByTestId("percent")).toHaveTextContent("39.6%");
    expect(screen.getByTestId("suggested")).toHaveTextContent("Rs 1,141.41");
    fireEvent.change(screen.getByLabelText("Servings the batch gives"), { target: { value: "10" } });
    expect(screen.getByTestId("per-serving")).toHaveTextContent("Rs 452.00");
    fireEvent.change(screen.getByLabelText("Menu price before tax (optional)"), { target: { value: "" } });
    expect(screen.getByTestId("percent")).toHaveTextContent("Enter a price");
    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "$" } });
    expect(screen.getByTestId("batch-cost")).toHaveTextContent("$ 4,520.00");
  });

  it("adds, removes and clears rows", () => {
    render(<FoodCostCalculator />);
    fireEvent.click(screen.getByRole("button", { name: "Add ingredient" }));
    expect(screen.getByLabelText("Ingredient 10 cost")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Ingredient 10 cost"), { target: { value: "480" } });
    expect(screen.getByTestId("batch-cost")).toHaveTextContent("Rs 5,000.00");
    fireEvent.click(screen.getByRole("button", { name: "Remove ingredient 10" }));
    expect(screen.getByTestId("batch-cost")).toHaveTextContent("Rs 4,520.00");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("reading")).toHaveTextContent("Enter the cost of each ingredient");
    fireEvent.click(screen.getByRole("button", { name: "Reset to example" }));
    expect(screen.getByTestId("batch-cost")).toHaveTextContent("Rs 4,520.00");
  });
});
