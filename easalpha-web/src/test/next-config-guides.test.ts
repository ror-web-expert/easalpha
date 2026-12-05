import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDES } from "@/components/site/guides";
import { GUIDE_SLUGS } from "../../next.config";

// The production image copies next.config.ts without src/, so the config may import nothing from src/ (an import of the
// guide list took the site down on 6 Dec 2026). It keeps its own copy of the guide slugs for the public header policy.
describe("next.config.ts", () => {
  it("lists every guide page, and only those, for the public header policy", () => {
    expect([...GUIDE_SLUGS].sort()).toEqual(GUIDES.map((g) => g.slug).sort());
  });

  it("imports nothing from src/, which the production image does not ship", () => {
    const source = readFileSync(join(__dirname, "../../next.config.ts"), "utf8");
    const imports = source.match(/^import .* from ["'][^"']+["'];?$/gm) ?? [];
    for (const line of imports) expect(line).not.toMatch(/["'](\.\/src\/|@\/)/);
  });
});
