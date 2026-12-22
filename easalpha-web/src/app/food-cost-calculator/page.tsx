import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Calculator, ChefHat, Percent, Tag } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { CARD, CtaBand, FaqList, PageHero, Section, SectionHeading, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { FoodCostCalculator } from "@/components/site/food-cost-calculator";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "food-cost-calculator";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Free food cost calculator for restaurants", description: "Free food cost calculator: ingredient costs, servings, menu price and target percent in; cost per serving, food cost percent and suggested price out.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do I use the food cost calculator?", a: "Type each ingredient with what the amount used in the batch cost you, enter how many servings the batch gives, and set your target food cost percent. The calculator shows the batch cost, the cost per serving and the menu price that target needs. Add the current menu price before tax and it also shows the food cost percent you are at today." },
  { q: "What do I enter for a dish cooked in a batch, like biryani or nihari?", a: "Enter the whole pot: every ingredient for the batch at the price you paid, including gas if you want it in, then the number of plates the pot really gives at your portion size. The calculator divides the batch by the servings to get the cost per serving. For a dish made one at a time, leave the servings at 1." },
  { q: "Should the menu price be before or after sales tax?", a: "Before tax. Sales tax is collected for the government and is not your revenue, so a price that includes it makes the food cost look lower than it is. If a dish is usually sold in a deal or with a discount, try the price you actually receive as well." },
  { q: "What is a good food cost percentage?", a: "There is no single right number. It depends on the concept, the menu and local prices, and two well-run restaurants can sit far apart. Set a target from your own menu and margins, then watch the trend from month to month and the gap between what recipes say you used and what the stock count finds." },
  { q: "How do trimming and cooking loss change the answer?", a: "Enter the cost of what you bought, not of what ended up on the plate. If 1 kg of chicken at Rs 720 gives 800 g after trimming, the 800 g still cost Rs 720, so the real cost per usable kilo is Rs 900. Weigh a few batches to learn your own yields and use the bought cost in the calculator." },
  { q: "Can EasAlpha work this out for me automatically?", a: "Yes, on the Pro and Business plans. Each menu item has a recipe, purchase prices come from goods received at weighted average cost, and the food cost screen shows recipe cost over selling price before tax for every item, in red above your target. Stock is deducted as orders complete, so actual use can be compared with what the recipes say." },
];

const FORMULAS = [
  { icon: ChefHat, tile: TILE_ORANGE, title: "Batch cost", text: "The sum of every ingredient's cost for the batch, at the price you paid for the amount used." },
  { icon: Calculator, tile: TILE_NAVY, title: "Cost per serving formula", text: "Cost per serving = batch cost ÷ servings the batch gives. For a single plate the batch is the plate and the servings are 1." },
  { icon: Percent, tile: TILE_ORANGE, title: "Food cost formula", text: "Food cost % = cost per serving ÷ menu price before tax × 100. The percent of every rupee or dollar that goes on ingredients." },
  { icon: Tag, tile: TILE_NAVY, title: "Menu price formula", text: "Menu price = cost per serving ÷ target food cost %. The food cost formula run backwards, to find the price a target needs." },
];

export default function FoodCostCalculatorPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Free tool" title="Food cost calculator: cost per serving, food cost percent and the price to charge"
        text="Put in what the ingredients cost, how many servings the batch gives, your menu price and the food cost percent you aim for. Get the cost per serving, the percent you are at today and the price your target needs. It runs in your browser, with nothing to sign up for." />

      <Section className="pt-12 sm:pt-16">
        <FoodCostCalculator />
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="How to use it" title="Four entries, three answers" />
        <GuideText className="mx-0 mt-8">
          <h3>1. List the ingredients for one batch</h3>
          <p>Write each ingredient with what the amount used cost you. Use the price you last paid, for the quantity that went into the pot or onto the plate. For a karahi or a latte the batch is one portion. For biryani, nihari, haleem, daal or a tray of lasagne the batch is the whole pot or tray. Add the box, bag and sauce sachets for takeaway, and gas if you want it counted.</p>
          <h3>2. Enter the servings</h3>
          <p>How many plates the batch really gives at your portion size. Count it once in the kitchen rather than reading it from the recipe. For a dish made one at a time, leave it at 1.</p>
          <h3>3. Set the target and the price</h3>
          <p>The target is the food cost percent you want this dish to sit at. The menu price is optional: enter the price before sales tax and the calculator shows the percent you are at today, in red when it is over the target.</p>
          <h3>4. Read the result</h3>
          <p>The batch cost, the cost per serving, the food cost percent at your price and the suggested price at your target update as you type. The sentence under them says the same thing in words.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="The arithmetic" title="The formulas behind the calculator" text="The same formulas as the food cost formula guide, applied in order." />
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
        <GuideText className="mx-0 mt-10">
          <p>The food cost formula divides what a serving costs by what it sells for. The cost per serving formula gets that first number from a batch. The menu price formula turns the same relationship round to answer the question owners actually ask: what should this dish cost on the menu? The <Link href="/restaurant-food-cost-formula" className={GUIDE_LINK}>food cost formula guide</Link> walks through each one with the monthly stock formula and actual against theoretical as well.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Worked example" title="One pot of chicken biryani, step by step" />
        <GuideText className="mx-0 mt-8">
          <p>The calculator opens with this example, with made-up prices. Chicken Rs 2,160, basmati rice Rs 1,000, yoghurt Rs 300, onions Rs 180, tomatoes Rs 160, cooking oil Rs 280, ginger, garlic, chilli and herbs Rs 170, spices, salt and colour Rs 150, and gas for the pot Rs 120.</p>
          <ul>
            <li><strong>Batch cost:</strong> the nine lines add up to Rs 4,520.</li>
            <li><strong>Cost per serving:</strong> the pot gives 12 plates, so Rs 4,520 ÷ 12 = Rs 376.67 a plate.</li>
            <li><strong>Food cost percent:</strong> the plate sells for Rs 950 before tax, so 376.67 ÷ 950 × 100 = 39.6%.</li>
            <li><strong>Suggested price:</strong> at a 33% target, 376.67 ÷ 0.33 = Rs 1,141.41, so about Rs 1,150 before tax.</li>
          </ul>
          <p>Change the servings to 13 and watch the cost per serving fall to Rs 347.69 and the percent at Rs 950 to 36.6%. That is the other way to close a gap: the same ingredients, one more honest plate.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Then what" title="What to do with the number" />
        <GuideText className="mx-0 mt-8">
          <p>A percent above the target leaves three moves. Raise the price towards the suggested figure, then check it against what competitors charge and what guests will pay. Lower the batch cost, by buying better, trimming less or taking a cheaper line out of the recipe. Or change the portion, which is often a decision nobody made: the pot gives eleven plates because the ladle is big.</p>
          <p>A percent well under the target is not always good news either. It can mean the dish is overpriced for the market and sells slowly, or that the recipe you costed is not the one the kitchen cooks. Either way, cost the ten dishes that sell most first; they are most of the food you buy.</p>
          <p>Once a dish has a price, the number to watch is the month: what the recipes say you used against what left the stores. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory guide</Link> explains how that comparison is made, and the <Link href="/how-to-choose-a-restaurant-pos" className={GUIDE_LINK}>POS buying checklist</Link> lists the stock questions to ask any vendor.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="In EasAlpha" title="The same arithmetic, done for every dish every day" />
        <GuideText className="mx-0 mt-8">
          <p>This page is a calculator for one dish at a time. In EasAlpha the same numbers follow from the recipes and stock records the POS already keeps, on the Pro and Business plans:</p>
          <ul>
            <li><strong>Recipes per dish.</strong> Each menu item has a recipe of stock items and quantities in any unit, with conversions. A recipe line can carry a waste percent, the same idea as yield.</li>
            <li><strong>Sub-recipes with yield.</strong> A gravy base or a dough is produced in batches with its own yield and cost per kg, then used in dishes like any other item.</li>
            <li><strong>Weighted average cost.</strong> Each goods receipt updates the item&apos;s average cost, so plate costs follow your real purchase prices without retyping.</li>
            <li><strong>Food cost percent per dish against a target.</strong> The food cost screen shows recipe cost over selling price before tax for every item, in red above the target you set.</li>
            <li><strong>Actual against theoretical.</strong> Stock is deducted as orders complete, waste is recorded with a reason, and two counts give actual against theoretical use, item by item.</li>
          </ul>
          <p>Plans are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> in rupees and dollars, and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About the calculator" text="Batches, tax, targets and yield." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Cost every dish, not just one" text={`Import your menu, add recipes for your ten best sellers and see their food cost against your target. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/restaurant-food-cost-formula", label: "Read the formula guide" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
