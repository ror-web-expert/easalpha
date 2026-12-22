import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Calculator, CalendarRange, ChefHat, Percent } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "restaurant-food-cost-formula";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant food cost formula, with examples", description: "The restaurant food cost formula explained: plate cost per dish, food cost percentage, monthly food cost and actual vs theoretical, with examples in Rs and $.", path: `/${SLUG}` });

const FAQ = [
  { q: "What is the formula for food cost percentage?", a: "Food cost percentage = cost of the ingredients ÷ selling price × 100. For one dish, use its plate cost and its menu price before sales tax. For a month, use (opening stock + purchases − closing stock) ÷ food sales × 100." },
  { q: "How do I calculate the cost of one dish?", a: "List every ingredient with the quantity that goes on the plate. Multiply each quantity by the cost per usable unit, which is the purchase price divided by the yield after trimming and cooking loss. Add the lines, including packaging for takeaway." },
  { q: "What is a good food cost percentage for a restaurant?", a: "It depends on the concept, the menu and the prices in your market, so there is no single right number. Two well-run restaurants with different menus can sit far apart. Set a target from your own menu and margins, then watch the trend and the gap between actual and theoretical." },
  { q: "Should food cost use sales before or after tax?", a: "Before tax. Sales tax is collected for the government and is not your revenue, so dividing by a price that includes it makes food cost look lower than it is. Use the price after discounts if you want the percentage you really earned." },
  { q: "What is the difference between actual and theoretical food cost?", a: "Theoretical food cost is what the recipes say the dishes you sold should have used. Actual food cost is what really left the stores, from stock counts and purchases. The gap is waste, over-portioning, theft, unrecorded staff meals, wrong recipes or count errors." },
  { q: "How often should I count stock to work out food cost?", a: "At least once at the start and end of each period you report on, usually monthly. Weekly counts of the expensive items, such as meat, oil and dairy, find problems much sooner." },
  { q: "How do I work out the cost per serving of a dish cooked in a batch?", a: "Add up everything that goes into the pot at the price you last paid, including gas, then divide by the number of plates the pot really gives at your portion size. One pot of biryani costing Rs 4,520 that serves 12 plates costs Rs 377 a plate. The free food cost calculator on this site does the arithmetic." },
];

const FORMULAS = [
  { icon: ChefHat, tile: TILE_ORANGE, title: "Plate cost", text: "Sum of (quantity × cost per usable unit) for every ingredient in one portion. Cost per usable unit = purchase price ÷ yield %." },
  { icon: Percent, tile: TILE_NAVY, title: "Food cost % per dish", text: "Plate cost ÷ selling price before tax × 100. Turned round: price = plate cost ÷ target %." },
  { icon: CalendarRange, tile: TILE_ORANGE, title: "Food cost % for a period", text: "(Opening stock + purchases − closing stock) ÷ food sales for the same period × 100." },
  { icon: Calculator, tile: TILE_NAVY, title: "Actual vs theoretical", text: "Actual food cost from counts, minus theoretical food cost from recipes × units sold. The difference is money lost in the kitchen." },
];

const KARAHI: [string, string, string, string][] = [
  ["Chicken (bought 625 g; 80% usable after trimming)", "500 g usable", "Rs 720/kg ÷ 0.80 = Rs 900/kg", "Rs 450"],
  ["Tomatoes", "250 g", "Rs 160/kg", "Rs 40"],
  ["Cooking oil", "100 ml", "Rs 560/litre", "Rs 56"],
  ["Ginger, garlic and green chilli", "60 g", "Rs 600/kg", "Rs 36"],
  ["Spices and salt", "one portion", "from the spice recipe", "Rs 25"],
];

/** A pot of chicken biryani cooked as one batch of 12 plates (example prices), for the step-by-step example. */
const BIRYANI: [string, string][] = [
  ["Chicken, 3 kg at Rs 720/kg", "Rs 2,160"],
  ["Basmati rice, 2.5 kg at Rs 400/kg", "Rs 1,000"],
  ["Yoghurt, 1 kg at Rs 300/kg", "Rs 300"],
  ["Onions, 1.5 kg at Rs 120/kg", "Rs 180"],
  ["Tomatoes, 1 kg at Rs 160/kg", "Rs 160"],
  ["Cooking oil, 500 ml at Rs 560/litre", "Rs 280"],
  ["Ginger, garlic, green chilli, mint and coriander", "Rs 170"],
  ["Spices, salt and food colour", "Rs 150"],
  ["Gas for the pot", "Rs 120"],
];

const LATTE: [string, string, string, string][] = [
  ["Espresso beans", "18 g", "$24.00/kg", "$0.43"],
  ["Milk (240 ml served, 10% lost in the jug)", "264 ml", "$1.20/litre", "$0.32"],
  ["Cup, lid and sleeve", "1 set", "$0.15", "$0.15"],
];

function CostTable({ rows, total, price, percent, caption }: { rows: [string, string, string, string][]; total: string; price: string; percent: string; caption: string }) {
  return (
    <Reveal className="mt-8 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
      <table className="w-full min-w-[640px] text-left text-[15px] leading-relaxed">
        <caption className="px-5 pt-4 text-left font-bold text-[#0B1F3A]">{caption}</caption>
        <thead className="text-[#0B1F3A]">
          <tr><th scope="col" className="px-5 py-3 font-bold">Ingredient</th><th scope="col" className="px-5 py-3 font-bold">Quantity</th><th scope="col" className="px-5 py-3 font-bold">Cost per usable unit</th><th scope="col" className="px-5 py-3 text-right font-bold">Line cost</th></tr>
        </thead>
        <tbody>
          {rows.map(([a, b, c, d]) => (
            <tr key={a} className="border-t border-[#E6EBF2] align-top text-slate-700">
              <th scope="row" className="px-5 py-3 font-medium">{a}</th><td className="px-5 py-3">{b}</td><td className="px-5 py-3">{c}</td><td className="px-5 py-3 text-right">{d}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-[#0B1F3A]/20 bg-[#F4F7FB] font-semibold text-[#0B1F3A]"><th scope="row" colSpan={3} className="px-5 py-3">Plate cost</th><td className="px-5 py-3 text-right">{total}</td></tr>
          <tr className="border-t border-[#E6EBF2] text-slate-700"><th scope="row" colSpan={3} className="px-5 py-3 font-medium">Selling price before tax</th><td className="px-5 py-3 text-right">{price}</td></tr>
          <tr className="border-t border-[#E6EBF2] bg-[#FFF1E8] font-semibold text-[#0B1F3A]"><th scope="row" colSpan={3} className="px-5 py-3">Food cost %</th><td className="px-5 py-3 text-right">{percent}</td></tr>
        </tbody>
      </table>
    </Reveal>
  );
}

export default function RestaurantFoodCostFormulaPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Food cost formula" title="The restaurant food cost formula, with worked examples"
        text="How to calculate food cost for one dish and for a whole month, how trimming and cooking loss change the answer, and how to find the money that goes missing between the recipe and the plate. Examples in rupees and dollars."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.stock} sizes="(max-width: 1024px) 100vw, 560px" priority /></div><HeroChip icon={Percent} title="Food cost %" text="per dish and per month" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Why it matters" title="Food cost is the number you can change this week" />
        <GuideText className="mx-0 mt-8">
          <p>Rent is fixed for the year and salaries change slowly, but food cost moves with every delivery, every portion and every dish thrown away. It is also the cost most restaurants know least about. Many owners can tell you yesterday&apos;s sales to the rupee and have no idea what a plate of karahi costs them to make.</p>
          <p>There are four numbers worth knowing, and each answers a different question. Plate cost tells you what one portion costs. Food cost percentage per dish tells you whether its price is right. Food cost percentage for a period tells you how the whole kitchen did last month. Actual against theoretical tells you how much went missing. The formulas are simple; the work is in getting honest quantities and prices into them.</p>
        </GuideText>
        <ul className="mt-12 grid gap-5 sm:grid-cols-2">
          {FORMULAS.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 2) * 70} className={`flex gap-4 p-6 ${CARD}`}>
              <span className={f.tile}><f.icon className="h-6 w-6" /></span>
              <div>
                <h3 className="font-bold text-[#0B1F3A]">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Step 1" title="How to calculate the cost of one dish" />
        <GuideText className="mx-0 mt-8">
          <p>Write the recipe for one portion as it is really cooked, not as it appears in a cookbook. For each ingredient you need two things: the quantity that ends up in the portion, and the cost of one usable unit of it.</p>
          <p>The cost per usable unit is where most calculations go wrong. You pay for a whole chicken, but bones, skin and fat are trimmed away; you pay for a kilo of onions, but the peel goes in the bin. The share you can actually use is the yield. If 1 kg of chicken bought gives 800 g after trimming, the yield is 80%, and the real cost is the purchase price divided by 0.80. Weigh a few batches yourself to find your own yields; they depend on your supplier and your cooks.</p>
          <p>Then multiply each quantity by its cost per usable unit, add the lines, and add anything else that leaves with the dish: oil, spices, garnish, and for takeaway the box, bag and sauce sachets. The example below uses made-up prices to show the method; use your own latest purchase prices.</p>
        </GuideText>
        <CostTable caption="Worked example: one half-kilo chicken karahi (example prices)" rows={KARAHI} total="Rs 607" price="Rs 1,800" percent="33.7%" />
        <GuideText className="mx-0 mt-8">
          <p>Rs 607 ÷ Rs 1,800 = 0.337, so the food cost of this karahi is 33.7% of its price. Notice the chicken line: priced at the purchase rate of Rs 720 a kilo it would have looked like Rs 360, and the dish would have seemed Rs 90 cheaper than it is.</p>
          <p>The same method works in any currency. Here is a cafe latte, where the waste is milk left in the steaming jug rather than trimmings.</p>
        </GuideText>
        <CostTable caption="Worked example: one 12 oz latte (example prices)" rows={LATTE} total="$0.90" price="$4.50" percent="20.0%" />
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Step 2" title="Food cost percentage, and using it to set prices" />
        <GuideText className="mx-0 mt-8">
          <p>Food cost % = plate cost ÷ selling price × 100. Use the price before sales tax, because the tax belongs to the government and not to you. If a dish is often sold in a deal or with a discount, work out the percentage on the price you really receive as well; a deal can turn a sensible dish into a poor one.</p>
          <p>The formula also runs backwards. If you want a dish to sit at a chosen food cost percentage, divide its plate cost by that percentage. A plate cost of Rs 607 at a 30% target gives Rs 607 ÷ 0.30 = Rs 2,023, so a price of about Rs 2,000 before tax. The result is a starting point: check it against what your competitors charge and what your customers will pay.</p>
          <h3>What is a good food cost percentage?</h3>
          <p>There is no single right figure. It depends on the concept, the menu and local prices, and two well-run restaurants can sit far apart. Rather than chase a number from the internet, set a target from your own menu and margins, then watch two things: the trend from month to month, and the gap between actual and theoretical below.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Step 3" title="Food cost for a month: the stock formula" />
        <GuideText className="mx-0 mt-8">
          <p>Plate cost tells you what a dish should cost. To know what the kitchen really spent, use stock and purchases for the period:</p>
          <p><strong>Cost of food used = opening stock + purchases − closing stock</strong></p>
          <p><strong>Food cost % = cost of food used ÷ food sales for the same period × 100</strong></p>
          <p>Opening stock is the value of everything in the stores and kitchen at the start of the month, from a count. Purchases are everything received during the month, at the price paid. Closing stock is the value at the end, from another count. For example: opening stock Rs 400,000, purchases Rs 1,250,000 and closing stock Rs 380,000 give Rs 1,270,000 of food used. With food sales of Rs 3,800,000 before tax, the food cost is 33.4%.</p>
          <p>Two cautions. The counts have to be real counts at the same point in the day, or the figure is fiction. And sales and purchases must cover exactly the same dates, so a big delivery on the last evening of the month does not distort the result.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Step 4" title="Actual against theoretical: where the money goes" />
        <GuideText className="mx-0 mt-8">
          <p>Theoretical food cost is what the kitchen should have used: for every dish sold, its plate cost times the number sold, added up. Suppose last month&apos;s sales report and recipes give a theoretical cost of Rs 1,190,000, or 31.3% of sales. The stock formula said the kitchen actually used Rs 1,270,000, or 33.4%.</p>
          <p>The Rs 80,000 difference, 2.1 points of sales, is food that left the stores without a sale to show for it. The usual causes are:</p>
          <ul>
            <li>Over-portioning: a heavier hand with chicken or cheese than the recipe says.</li>
            <li>Waste and spoilage that nobody recorded.</li>
            <li>Staff meals and complimentary dishes that were not rung up.</li>
            <li>Recipes that are wrong or out of date, so the theory itself is off.</li>
            <li>Theft, and simple counting mistakes.</li>
          </ul>
          <p>Comparing item by item narrows it down: if theoretical chicken use was 410 kg and the counts say 455 kg went, you know where to look first.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="In EasAlpha" title="How EasAlpha works out food cost for you" />
        <GuideText className="mx-0 mt-8">
          <p>Doing all of this on a spreadsheet takes hours each month, which is why most restaurants do it once and stop. In EasAlpha it follows from the recipes and the stock records the POS already keeps:</p>
          <ul>
            <li><strong>Recipes per dish.</strong> Each menu item has a recipe of stock items and quantities in any unit, with conversions. A recipe line can carry a waste percent, which adds that share on top of the quantity, the same idea as yield.</li>
            <li><strong>Sub-recipes with yield.</strong> A gravy base or a dough is produced in batches with its own yield and cost per kg, then used in dishes like any other item.</li>
            <li><strong>Weighted average cost.</strong> Each goods receipt updates the item&apos;s average cost, so plate costs follow your real purchase prices without retyping.</li>
            <li><strong>Food cost % per dish against a target.</strong> The food cost screen shows recipe cost over selling price before tax for every item, in red above the target you set, with overheads if you enter them.</li>
            <li><strong>Actual against theoretical.</strong> Stock is deducted as orders complete, waste is recorded with a reason, and two counts give actual against theoretical use, item by item, with valuation and cost of goods sold for the period.</li>
          </ul>
          <p>Inventory and recipes are on the Pro and Business plans; see the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory guide</Link> shows the screens, the <Link href="/cafe-pos-system" className={GUIDE_LINK}>cafe POS guide</Link> covers costing per cup, and the <Link href="/how-to-choose-a-restaurant-pos" className={GUIDE_LINK}>POS buying checklist</Link> lists the stock questions to ask any vendor. Everything else is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>, and the till is on the <Link href="/download" className={GUIDE_LINK}>download page</Link>.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Worked example" title="The food cost formula step by step, for a dish cooked in a batch" />
        <GuideText className="mx-0 mt-8">
          <p>Karahi and lattes are made one at a time, but biryani, nihari, haleem and daal are cooked in a pot and served in plates. For those the question is the cost per serving, and the formula has one extra step: divide the batch by the number of plates it really gives. Here is one pot of chicken biryani, with example prices; put your own in the <Link href="/food-cost-calculator" className={GUIDE_LINK}>food cost calculator</Link> and it does the arithmetic below for you.</p>
          <h3>Step 1: add up the batch</h3>
          <p>List everything that goes into the pot, at the price you last paid per unit, and multiply out each line.</p>
        </GuideText>
        <Reveal className="mt-8 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[480px] text-left text-[15px] leading-relaxed">
            <caption className="px-5 pt-4 text-left font-bold text-[#0B1F3A]">One pot of chicken biryani, 12 plates (example prices)</caption>
            <thead className="text-[#0B1F3A]"><tr><th scope="col" className="px-5 py-3 font-bold">Ingredient</th><th scope="col" className="px-5 py-3 text-right font-bold">Cost</th></tr></thead>
            <tbody>
              {BIRYANI.map(([a, b]) => (
                <tr key={a} className="border-t border-[#E6EBF2] text-slate-700"><th scope="row" className="px-5 py-3 font-medium">{a}</th><td className="px-5 py-3 text-right">{b}</td></tr>
              ))}
              <tr className="border-t-2 border-[#0B1F3A]/20 bg-[#F4F7FB] font-semibold text-[#0B1F3A]"><th scope="row" className="px-5 py-3">Batch cost</th><td className="px-5 py-3 text-right">Rs 4,520</td></tr>
            </tbody>
          </table>
        </Reveal>
        <GuideText className="mx-0 mt-8">
          <h3>Step 2: cost per serving</h3>
          <p>Count the plates the pot actually gives at your portion size, not the number in the recipe book. Say it is 12.</p>
          <p><strong>Cost per serving = batch cost ÷ servings = Rs 4,520 ÷ 12 = Rs 377</strong></p>
          <h3>Step 3: food cost percent at today&apos;s price</h3>
          <p>The plate sells for Rs 950 before sales tax.</p>
          <p><strong>Food cost % = cost per serving ÷ selling price × 100 = 377 ÷ 950 × 100 = 39.7%</strong> (39.6% if you keep the unrounded Rs 376.67, which is what the calculator shows)</p>
          <h3>Step 4: the price a target would need</h3>
          <p>If the target for this menu is 33%, run the formula backwards.</p>
          <p><strong>Suggested price = cost per serving ÷ target = Rs 377 ÷ 0.33 = Rs 1,142</strong>, so about Rs 1,150 before tax. The other way to close the gap is the pot itself: a 13th plate from the same ingredients takes the cost per serving to Rs 348 and the food cost at Rs 950 to 36.6%.</p>
          <h3>Step 5: check it against the month</h3>
          <p>A plate cost is a theory. Multiply it by the plates sold, add the other dishes, and compare the total with what the stock formula in Step 3 above says the kitchen really used. If biryani sells 600 plates and the theory says Rs 226,200 of ingredients, but chicken and rice are leaving the stores faster than that, the pot is giving fewer plates than you think, or the portions have grown.</p>
          <p>The <Link href="/food-cost-calculator" className={GUIDE_LINK}>food cost calculator</Link> takes a list of ingredient costs, the number of servings, the menu price and a target percent, and returns the cost per serving, the food cost percent and the suggested price, with nothing to sign up for.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About food cost" text="Formulas, targets, tax and counting." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Know the food cost of every dish" text={`Import your menu, add recipes for your ten best sellers and see their food cost by next week. ${TRIAL_DAYS} days free, no card.`} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
