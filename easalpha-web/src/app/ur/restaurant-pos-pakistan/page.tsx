import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/components/site/seo";
import { SiteShell } from "@/components/site/shell";
import { CARD, Container, FaqList, PrimaryLink, SecondaryLink, Section, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Banknote, BookOpen, CloudOff, Languages, MessageCircle, Receipt } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbs, faqPage } from "@/lib/schema";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

/** Urdu version of /restaurant-pos-pakistan. It says the same things as the English page (no claim that page does not
 *  make), linked both ways with hreflang. The shell (header, footer) stays English; the body is lang="ur", dir="rtl". */
const UR_PATH = "/ur/restaurant-pos-pakistan";
const EN_PATH = "/restaurant-pos-pakistan";

export const metadata: Metadata = pageMetadata({
  title: "ریسٹورنٹ POS سسٹم پاکستان: FBR اور خاتہ",
  description: "پاکستانی ریسٹورنٹس کے لیے POS: رسید پر FBR اور PRA انوائس، JazzCash اور EasyPaisa، خاتہ، اردو مینو، اور ایسا ٹِل جو لوڈ شیڈنگ میں بھی چلتا رہے۔",
  path: UR_PATH,
  extra: { alternates: { canonical: UR_PATH, languages: { "ur-PK": UR_PATH, en: EN_PATH, "x-default": EN_PATH } } },
});

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");
const URDU = { fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Naskh Arabic", system-ui, sans-serif' };
const LINK = "font-semibold text-[#0B1F3A] underline decoration-[#FF7A1A] decoration-2 underline-offset-4 hover:text-[#C2410C]";

const FAQ = [
  { q: "EasAlpha کن ٹیکس اداروں کو انوائس بھیجتا ہے؟", a: "وفاقی رجسٹریشن کے لیے FBR، پنجاب کے لیے PRA، اور سندھ، خیبر پختونخوا اور بلوچستان کے لیے SRB، KPRA اور BRA۔ ادارہ، NTN اور POS ID ہر برانچ کے لیے الگ لکھا جاتا ہے، اس لیے دو صوبوں میں برانچیں رکھنے والا ریسٹورنٹ ہر برانچ کی انوائس درست ادارے کو بھیجتا ہے۔ جب تک اصل ٹوکن درج نہ ہو، انوائس ٹیسٹ موڈ میں بنتی ہے تاکہ عملہ نمبر اور QR کوڈ دیکھ سکے۔" },
  { q: "کیا کاؤنٹر پر JazzCash اور EasyPaisa لیا جا سکتا ہے؟", a: "جی ہاں۔ JazzCash اور EasyPaisa بھی کیش، کارڈ اور بینک ٹرانسفر کی طرح الگ پیمنٹ اکاؤنٹ ہیں۔ کیشیئر طریقہ چنتا ہے، رقم اسی اکاؤنٹ میں جاتی ہے، اور رپورٹوں میں ہر اکاؤنٹ الگ نظر آتا ہے تاکہ دن کے آخر میں حساب ملایا جا سکے۔" },
  { q: "کیا مینو اردو میں چل سکتا ہے؟", a: "کیٹیگری، پروڈکٹ اور ایڈ آن کا اردو نام انگریزی نام کے ساتھ لکھا جا سکتا ہے، اور ایکسل سے مینو امپورٹ میں اردو کالم بھی چلتا ہے۔ عملہ ٹِل پر دونوں زبانوں میں تلاش کر سکتا ہے اور آن لائن آرڈر کی ویب سائٹ اردو نام دکھاتی ہے۔ تھرمل رسید پر ابھی انگریزی نام چھپتا ہے۔" },
  { q: "اس کی قیمت کتنی ہے؟", a: `ماہانہ پلان ${price(0)}، ${price(1)} اور ${price(2)} ہیں، اور کسی آرڈر پر الگ فیس نہیں۔ سالانہ ادائیگی پر دو مہینے مفت۔ ہر پلان ${TRIAL_DAYS} دن کے مفت ٹرائل سے شروع ہوتا ہے، کارڈ کی ضرورت نہیں۔ ادائیگی کارڈ، بینک ٹرانسفر، JazzCash یا EasyPaisa سے ہو سکتی ہے۔` },
  { q: "کیا Foodpanda کے آرڈر اور ڈیلیوری رائیڈر بھی سنبھالے جاتے ہیں؟", a: "Foodpanda کے آرڈر کاؤنٹر، ویب سائٹ اور QR آرڈرز کی فہرست میں ہی آتے ہیں اور ان کا کمیشن رپورٹوں میں شامل ہوتا ہے۔ رائیڈر اپنے فون کو کوڈ سے جوڑتا ہے، اپنے آرڈر دیکھتا ہے اور اسٹیٹس بدلتا ہے، اور واپسی پر کیش ٹِل پر ملایا جاتا ہے۔" },
  { q: "انٹرنیٹ چلا جائے تو کیا ہوتا ہے؟", a: "ٹِل آرڈر لیتا رہتا ہے، کیش اور خاتہ کی ادائیگی لیتا ہے، رسید اور کچن ٹکٹ پرنٹ کرتا ہے، اور سب کچھ پہلے اسی کمپیوٹر پر محفوظ کرتا ہے۔ انٹرنیٹ واپس آنے پر ریکارڈ ترتیب سے سرور پر جاتے ہیں، کوئی آرڈر دو بار نہیں بنتا۔" },
];

const POINTS = [
  { icon: Receipt, tile: TILE_ORANGE, title: "رسید پر ہی FBR اور PRA انوائس", text: "برانچ ایک بار اس کے ادارے، NTN اور POS ID کے ساتھ رجسٹر کریں۔ اس کے بعد ہر ادا شدہ آرڈر فِسکل انوائس بنتا ہے اور اس کا نمبر اور QR کوڈ گاہک کی رسید پر چھپتا ہے۔ انٹرنیٹ بند ہو تو انوائس قطار میں رہتی ہے اور بعد میں چلی جاتی ہے۔" },
  { icon: Banknote, tile: TILE_NAVY, title: "JazzCash، EasyPaisa، بینک اور کیش", text: "ہر پیمنٹ طریقہ اپنا اکاؤنٹ ہے۔ ایک بل کیش اور والٹ میں تقسیم ہو سکتا ہے، اور ہر ادائیگی خودبخود ڈبل اینٹری کھاتوں میں درج ہوتی ہے۔" },
  { icon: Languages, tile: TILE_ORANGE, title: "مینو پر اردو", text: "ہر آئٹم کا اردو نام انگریزی کے ساتھ۔ ٹِل پر دونوں زبانوں میں تلاش، اور آن لائن آرڈر کی سائٹ پر اردو نام۔" },
  { icon: BookOpen, tile: TILE_NAVY, title: "خاتہ جو مہینے کے آخر میں صاف ہو", text: "ہر مستقل گاہک کا اپنا کھاتہ، کریڈٹ لِمٹ، پرانے بقایا جات کی عمر، اور اسٹیٹمنٹ۔ ادائیگی ہوتے ہی واٹس ایپ پر نیا بیلنس چلا جاتا ہے۔" },
  { icon: CloudOff, tile: TILE_ORANGE, title: "لوڈ شیڈنگ کے لیے بنا ہوا", text: "مینو، قیمتیں، عملے کے PIN اور کھلے آرڈر ٹِل کے اندر محفوظ رہتے ہیں۔ بجلی یا انٹرنیٹ جانے سے سیل نہیں رکتی۔" },
  { icon: MessageCircle, tile: TILE_NAVY, title: "اپنے نمبر سے واٹس ایپ", text: "ریسٹورنٹ کا واٹس ایپ QR اسکین کر کے جوڑیں۔ رسیدیں، خاتہ اسٹیٹمنٹ اور پیغامات اسی نمبر سے جاتے ہیں جسے گاہک پہچانتے ہیں۔" },
];

export default function UrduRestaurantPosPakistanPage() {
  return (
    <SiteShell>
      <JsonLd data={[breadcrumbs("پاکستان کے لیے ریسٹورنٹ POS", UR_PATH), faqPage(FAQ)]} />
      <div lang="ur" dir="rtl" style={URDU} className="leading-[2]">
        <section className="bg-[#0B1F3A] text-white [--heading-color:#fff]">
          <Container className="py-16 sm:py-24">
            <p className="text-sm font-semibold text-[#FF7A1A]">پاکستان میں ریسٹورنٹ POS</p>
            <h1 className="mt-4 max-w-3xl text-3xl font-extrabold leading-[1.6] sm:text-5xl sm:leading-[1.5]">پاکستان کے کاروبار کے طریقے کے لیے بنا ریسٹورنٹ POS سسٹم</h1>
            <p className="mt-6 max-w-2xl text-lg text-white/85">FBR اور PRA تک پہنچنے والی ٹیکس انوائس، گاہکوں کے اپنے والٹ، مینو پر اردو، مستقل گاہکوں کے لیے خاتہ، اور ایسا ٹِل جو بجلی جانے پر بھی سیل کرتا رہے۔ قیمت {price(0)} ماہانہ سے۔</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <PrimaryLink href="/signup" size="lg">{TRIAL_DAYS} دن مفت شروع کریں</PrimaryLink>
              <SecondaryLink href="/contact" size="lg" dark>ڈیمو بک کریں</SecondaryLink>
            </div>
            <p className="mt-6 text-sm text-white/70" lang="en" dir="ltr"><Link href={EN_PATH} hrefLang="en" className="underline underline-offset-4">Read this page in English</Link></p>
          </Container>
        </section>

        <Section>
          <h2 className="text-2xl font-extrabold leading-[1.7] text-[#0B1F3A] sm:text-3xl">عام POS پاکستان میں کہاں ناکام ہوتا ہے</h2>
          <div className="mt-6 max-w-3xl space-y-5 text-[18px] text-slate-700">
            <p>زیادہ تر ریسٹورنٹ سافٹ ویئر ایسی دنیا کے لیے لکھے گئے ہیں جہاں ہر سیل کے لیے انٹرنیٹ چاہیے، ہر ادائیگی کارڈ سے ہوتی ہے، اور ٹیکس صرف بل کے نیچے ایک فیصد ہے۔ لاہور، کراچی، اسلام آباد یا پشاور کا ریسٹورنٹ اس سے مختلف چلتا ہے۔ FBR یا PRA کی انوائس الگ مشین پر لکھنی پڑتی ہے، EasyPaisa کی ادائیگیاں رات کو فون کی اسکرین سے ملائی جاتی ہیں، مہینے کے آخر میں ادائیگی کرنے والے گاہک کا حساب کاپی میں رکھا جاتا ہے، اور جنریٹر چلنے تک آرڈر رکے رہتے ہیں۔</p>
            <p>EasAlpha لاہور میں انہی باتوں کو سامنے رکھ کر بنایا گیا ہے۔ ٹیکس انوائس، والٹ ادائیگیاں، اردو مینو، خاتہ، لوڈ شیڈنگ اور روپے میں قیمت، یہ سب آج پروڈکٹ میں موجود ہیں، کسی آنے والے منصوبے میں نہیں۔ مکمل فہرست <Link href="/features" className={LINK}>فیچرز کے صفحے</Link> پر اور پلان <Link href="/pricing" className={LINK}>قیمتوں کے صفحے</Link> پر ہیں۔</p>
          </div>
        </Section>

        <Section tone="tint">
          <h2 className="text-2xl font-extrabold leading-[1.7] text-[#0B1F3A] sm:text-3xl">چھ باتیں جو ہر مالک پوچھتا ہے</h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {POINTS.map((f) => (
              <li key={f.title} className={`flex gap-4 p-6 ${CARD}`}>
                <span className={f.tile}><f.icon className="h-6 w-6" /></span>
                <div>
                  <h3 className="font-bold text-[#0B1F3A]">{f.title}</h3>
                  <p className="mt-2 text-[16px] text-slate-600">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section>
          <h2 className="text-2xl font-extrabold leading-[1.7] text-[#0B1F3A] sm:text-3xl">شروع کیسے کریں</h2>
          <ol className="mt-6 max-w-3xl list-decimal space-y-4 pr-6 text-[18px] text-slate-700 marker:text-[#FF7A1A]">
            <li>اکاؤنٹ بنائیں اور اپنا مینو ایکسل سے امپورٹ کریں یا خود لکھیں۔ اردو نام ساتھ ہی لکھ دیں۔</li>
            <li>کاؤنٹر کے کمپیوٹر پر <Link href="/download" className={LINK}>ڈاؤن لوڈ کے صفحے</Link> سے ٹِل انسٹال کریں، کوڈ سے جوڑیں، اور رسید پرنٹر لگائیں۔</li>
            <li>پیمنٹ کے طریقے چنیں: کیش، کارڈ، JazzCash، EasyPaisa، Raast اور خاتہ۔</li>
            <li>اگر آپ ٹیکس میں رجسٹرڈ ہیں تو برانچ کا ادارہ، NTN اور POS ID لکھیں۔ تفصیل <Link href="/fbr-pos-integration" className={LINK}>FBR گائیڈ</Link> میں ہے۔</li>
            <li>انٹرنیٹ کی تار نکال کر پہلا آرڈر لیں اور دیکھیں کہ سیل نہیں رکتی۔ تفصیل <Link href="/offline-pos-system" className={LINK}>آف لائن گائیڈ</Link> میں۔</li>
          </ol>
          <div className="mt-10 grid max-w-3xl gap-4 sm:grid-cols-3">
            {PLANS.map((p, i) => (
              <div key={p.code} className={`p-5 ${CARD}`}>
                <p className="font-bold text-[#0B1F3A]" lang="en" dir="ltr">{p.name}</p>
                <p className="mt-1 text-xl font-extrabold text-[#0B1F3A]" lang="en" dir="ltr">{price(i)}</p>
                <p className="text-sm text-slate-600">ماہانہ</p>
              </div>
            ))}
          </div>
        </Section>

        <Section tone="tint">
          <h2 className="text-2xl font-extrabold leading-[1.7] text-[#0B1F3A] sm:text-3xl">عام سوالات</h2>
          <div className="mt-8 max-w-3xl"><FaqList items={FAQ} /></div>
        </Section>

        <section className="bg-[#0B1F3A] text-white [--heading-color:#fff]">
          <Container className="py-16 text-center">
            <h2 className="text-2xl font-extrabold leading-[1.7] sm:text-3xl">اپنے مینو پر آزما کر دیکھیں</h2>
            <p className="mx-auto mt-4 max-w-xl text-white/80">ریسٹورنٹ بنائیں، مینو امپورٹ کریں اور ہر اسکرین {TRIAL_DAYS} دن مفت استعمال کریں۔ واٹس ایپ پر انگریزی اور اردو میں 24 گھنٹے مدد۔</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <PrimaryLink href="/signup" size="lg">مفت شروع کریں</PrimaryLink>
              <SecondaryLink href="/contact" size="lg" dark>ہم سے بات کریں</SecondaryLink>
            </div>
          </Container>
        </section>
      </div>
    </SiteShell>
  );
}
