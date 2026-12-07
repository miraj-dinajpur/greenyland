import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { BRAND_CONFIG } from "@greennest/shared";
import { createPrismaClient } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, "../../../server/.env") });
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL must be set to run seed.");
}

const { prisma, pool } = createPrismaClient({ connectionString });

async function main() {
  console.log("Seeding GreenNest baseline data...");

  await prisma.storeSettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      brandName: BRAND_CONFIG.name,
      supportEmail: BRAND_CONFIG.defaultSupportEmail,
      supportPhone: BRAND_CONFIG.defaultSupportPhone,
      businessAddress: BRAND_CONFIG.defaultBusinessAddress,
      bkashNumber: BRAND_CONFIG.defaultBkashNumber,
      bkashInstructions:
        "Open bKash app -> Send Money -> Enter the merchant/personal receiving number shown above -> Send the exact payable total -> Enter your sender bKash number and Transaction ID (TrxID) below.",
      nagadNumber: BRAND_CONFIG.defaultNagadNumber,
      nagadInstructions:
        "Open Nagad app -> Send Money -> Enter the receiving number shown above -> Send the exact payable total -> Enter your sender Nagad number and Transaction ID (TrxID) below.",
      isBkashEnabled: true,
      isNagadEnabled: true,
      isCodEnabled: true,
      lowStockThreshold: 5,
    },
  });

  const shippingZones = [
    {
      name: "Dhaka Metro",
      divisions: ["Dhaka"],
      chargePaisa: 7000, // ৳70 (placeholder configurable in Admin)
      estimatedDays: "1–2 business days",
      isActive: true,
    },
    {
      name: "Outside Dhaka Divisions",
      divisions: [
        "Chattogram",
        "Rajshahi",
        "Khulna",
        "Sylhet",
        "Rangpur",
        "Barishal",
        "Mymensingh",
      ],
      chargePaisa: 13000, // ৳130 (placeholder configurable in Admin)
      estimatedDays: "3–5 business days",
      isActive: true,
    },
  ];

  for (const zone of shippingZones) {
    await prisma.shippingZone.upsert({
      where: { name: zone.name },
      update: {},
      create: zone,
    });
  }

  const categories = [
    {
      name: "Indoor Plants",
      slug: "indoor-plants",
      description: "Air-purifying foliage and low-light companions curated for Bangladeshi apartments and offices.",
      sortOrder: 1,
    },
    {
      name: "Flowering & Balcony",
      slug: "flowering-balcony",
      description: "Sun-loving seasonal blooms and fragrant balcony favorites nurtured in our nursery.",
      sortOrder: 2,
    },
    {
      name: "Fruit & Terrace Trees",
      slug: "fruit-terrace-trees",
      description: "Grafted saplings suited for rooftop gardens, courtyards, and home orchards.",
      sortOrder: 3,
    },
    {
      name: "Pots & Planters",
      slug: "pots-planters",
      description: "Breathable terracotta, handcrafted ceramic, and durable nursery planters.",
      sortOrder: 4,
    },
    {
      name: "Soil & Care Essentials",
      slug: "soil-care-essentials",
      description: "Cocopeat blends, vermicompost, organic fertilizers, and pruning tools.",
      sortOrder: 5,
    },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categories) {
    const record = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
    categoryMap.set(cat.slug, record.id);
  }

  const sampleProducts = [
    {
      categorySlug: "indoor-plants",
      name: "Monstera Deliciosa",
      slug: "monstera-deliciosa",
      sku: "GN-IND-001",
      description:
        "Iconic Swiss Cheese Plant with lush fenestrated leaves. Thrives indoors near bright indirect windows across Dhaka and coastal climates.",
      pricePaisa: 125000, // ৳1,250
      discountPricePaisa: 109000, // ৳1,090
      stock: 14,
      hasVariants: true,
      isFeatured: true,
      isLivePlant: true,
      botanicalName: "Monstera deliciosa",
      sunlight: "Bright, indirect sunlight",
      watering: "Water when top 2 inches of soil feel dry (typically twice weekly).",
      soilType: "Chunky aroid mix with cocopeat, perlite & compost",
      fertilizer: "Balanced liquid plant food once a month during warm season.",
      careInstructions:
        "Wipe leaves gently with a damp cloth to keep pores clear. Avoid harsh afternoon direct sun.",
      variants: [
        {
          sku: "GN-IND-001-S",
          label: "Medium (12–15 in) • Nursery Pot",
          plantSize: "Medium",
          height: "12–15 inches",
          potSize: "6 inch",
          potMaterial: "Nursery Plastic",
          pricePaisa: 109000,
          stock: 8,
        },
        {
          sku: "GN-IND-001-L",
          label: "Large (18–24 in) • Terracotta Pot",
          plantSize: "Large",
          height: "18–24 inches",
          potSize: "8 inch",
          potMaterial: "Terracotta",
          pricePaisa: 165000,
          discountPricePaisa: 149000,
          stock: 6,
        },
      ],
    },
    {
      categorySlug: "indoor-plants",
      name: "Snake Plant Laurentii",
      slug: "snake-plant-laurentii",
      sku: "GN-IND-002",
      description:
        "Resilient upright foliage edged in golden yellow. Ideal for bedrooms, study desks, and beginners.",
      pricePaisa: 55000, // ৳550
      stock: 25,
      hasVariants: false,
      isFeatured: true,
      isLivePlant: true,
      botanicalName: "Dracaena trifasciata",
      sunlight: "Low to bright indirect light",
      watering: "Sparse watering every 10–14 days; allow soil to dry completely.",
      soilType: "Well-draining cactus & succulent mix",
      fertilizer: "Light organic compost feed every 2–3 months.",
      careInstructions:
        "Never leave standing water in the saucer. Tolerates AC rooms well.",
      variants: [],
    },
    {
      categorySlug: "flowering-balcony",
      name: "Baganbilash (Bougainvillea) — Magenta",
      slug: "baganbilash-magenta",
      sku: "GN-FLW-001",
      description:
        "Vibrant tropical climber delivering long-lasting magenta bracts for sunny Bangladeshi balconies and rooftops.",
      pricePaisa: 48000, // ৳480
      discountPricePaisa: 42000,
      stock: 18,
      hasVariants: false,
      isFeatured: true,
      isLivePlant: true,
      botanicalName: "Bougainvillea spectabilis",
      sunlight: "Full direct sun (5+ hours daily)",
      watering: "Moderate watering; let topsoil dry slightly between waterings for richer blooms.",
      soilType: "Loamy garden soil enriched with vermicompost",
      fertilizer: "Phosphate-rich bloom feed every 3 weeks.",
      careInstructions:
        "Prune lightly after each bloom flush to encourage bushy branching.",
      variants: [],
    },
    {
      categorySlug: "fruit-terrace-trees",
      name: "Grafted Kagzi Lemon Sapling",
      slug: "grafted-kagzi-lemon-sapling",
      sku: "GN-FRT-001",
      description:
        "True-to-type grafted aromatic Kagzi lebu sapling adapted for rooftop drums and homestead gardens.",
      pricePaisa: 65000, // ৳650
      stock: 12,
      hasVariants: false,
      isFeatured: true,
      isLivePlant: true,
      botanicalName: "Citrus aurantiifolia",
      sunlight: "Full sun (6+ hours)",
      watering: "Regular watering without waterlogging.",
      soilType: "Fertile sandy loam with 30% aged compost",
      fertilizer: "Organic mustard cake + bone meal mix quarterly.",
      careInstructions:
        "Plant in at least a 16-inch drum or half-drum for productive rooftop fruiting.",
      variants: [],
    },
    {
      categorySlug: "pots-planters",
      name: "Handcrafted Terracotta Cylinder Pot (8-inch)",
      slug: "handcrafted-terracotta-pot-8in",
      sku: "GN-POT-001",
      description:
        "Kiln-fired breathable Bangladeshi clay pot with pre-drilled drainage hole for healthy root aeration.",
      pricePaisa: 32000, // ৳320
      stock: 40,
      hasVariants: false,
      isFeatured: false,
      isLivePlant: false,
      variants: [],
    },
    {
      categorySlug: "soil-care-essentials",
      name: "Organic Vermicompost & Cocopeat Blend (5 kg)",
      slug: "organic-vermicompost-cocopeat-5kg",
      sku: "GN-SOIL-001",
      description:
        "Ready-to-use aerated potting substrate blended from washed cocopeat, aged vermicompost, and perlite.",
      pricePaisa: 38000, // ৳380
      stock: 50,
      hasVariants: false,
      isFeatured: true,
      isLivePlant: false,
      variants: [],
    },
  ];

  for (const prod of sampleProducts) {
    const categoryId = categoryMap.get(prod.categorySlug);
    if (!categoryId) continue;

    const existing = await prisma.product.findUnique({
      where: { slug: prod.slug },
    });
    if (existing) continue;

    await prisma.product.create({
      data: {
        categoryId,
        name: prod.name,
        slug: prod.slug,
        sku: prod.sku,
        description: prod.description,
        pricePaisa: prod.pricePaisa,
        discountPricePaisa: prod.discountPricePaisa ?? null,
        stock: prod.stock,
        hasVariants: prod.hasVariants,
        isPublished: true,
        isFeatured: prod.isFeatured,
        isLivePlant: prod.isLivePlant,
        botanicalName: prod.botanicalName ?? null,
        sunlight: prod.sunlight ?? null,
        watering: prod.watering ?? null,
        soilType: prod.soilType ?? null,
        fertilizer: prod.fertilizer ?? null,
        careInstructions: prod.careInstructions ?? null,
        variants:
          prod.variants.length > 0
            ? {
                create: prod.variants,
              }
            : undefined,
      },
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
