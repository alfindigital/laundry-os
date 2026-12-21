import { db as defaultDb, generateId } from "./index";
import { outlets, users, services, customers } from "./schema";
import { eq } from "drizzle-orm";

export async function seed(db = defaultDb) {
  console.log("🌱 Starting database seeding...");

  const now = Date.now();

  // 1. Seed Default Outlet
  let existingOutlet = (await db.select().from(outlets).limit(1))[0];
  let outletId: string;

  if (!existingOutlet) {
    outletId = generateId();
    await db.insert(outlets).values({
      id: outletId,
      name: "Laundry Contoh",
      address: "Jl. Contoh No. 12, Kota Contoh",
      phone: "081234567890",
      receiptFooter: "Terima kasih atas kepercayaan Anda!",
      createdAt: now,
      updatedAt: now,
    });
    console.log(`✅ Default outlet created with ID: ${outletId}`);
  } else {
    outletId = existingOutlet.id;
    console.log(`ℹ️ Existing outlet found with ID: ${outletId}`);
  }

  // 2. Seed Users (Owner, Cashier, Operator)
  const defaultUsers = [
    {
      fullName: "Bu Rina (Owner)",
      username: "owner",
      passwordHash: "owner123",
      role: "OWNER" as const,
    },
    {
      fullName: "Dimas (Kasir)",
      username: "cashier",
      passwordHash: "cashier123",
      role: "CASHIER" as const,
    },
    {
      fullName: "Budi (Operator)",
      username: "operator",
      passwordHash: "operator123",
      role: "OPERATOR" as const,
    },
  ];

  for (const u of defaultUsers) {
    const existingUser = (
      await db.select().from(users).where(eq(users.username, u.username)).limit(1)
    )[0];

    if (!existingUser) {
      const userId = generateId();
      await db.insert(users).values({
        id: userId,
        outletId,
        fullName: u.fullName,
        username: u.username,
        passwordHash: u.passwordHash,
        role: u.role,
        createdAt: now,
        updatedAt: now,
      });
      console.log(`✅ User created: ${u.username} (${u.role})`);
    } else {
      console.log(`ℹ️ User already exists: ${u.username}`);
    }
  }

  // 3. Seed Default Laundry Services
  const defaultServices = [
    {
      name: "Cuci Komplit Reguler (2 Hari)",
      unitType: "KG" as const,
      pricePerUnit: 7000,
      minUnit: 3.0,
      durationHours: 48,
    },
    {
      name: "Cuci Kilat 6 Jam",
      unitType: "KG" as const,
      pricePerUnit: 15000,
      minUnit: 2.0,
      durationHours: 6,
    },
    {
      name: "Cuci Kering Setrika Express (1 Hari)",
      unitType: "KG" as const,
      pricePerUnit: 10000,
      minUnit: 2.0,
      durationHours: 24,
    },
    {
      name: "Bedcover Besar",
      unitType: "PCS" as const,
      pricePerUnit: 25000,
      minUnit: 1.0,
      durationHours: 48,
    },
    {
      name: "Sepatu Standard",
      unitType: "PCS" as const,
      pricePerUnit: 30000,
      minUnit: 1.0,
      durationHours: 72,
    },
  ];

  for (const s of defaultServices) {
    const existing = (
      await db.select().from(services).where(eq(services.name, s.name)).limit(1)
    )[0];

    if (!existing) {
      const serviceId = generateId();
      await db.insert(services).values({
        id: serviceId,
        outletId,
        name: s.name,
        unitType: s.unitType,
        pricePerUnit: s.pricePerUnit,
        minUnit: s.minUnit,
        durationHours: s.durationHours,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      console.log(`✅ Service created: ${s.name}`);
    } else {
      console.log(`ℹ️ Service already exists: ${s.name}`);
    }
  }

  // 4. Seed Default Customer
  const defaultCustomer = {
    name: "Andi Pratama",
    phone: "081298765432",
    address: "Jl. Contoh No. 5, Kota Contoh",
  };

  const existingCustomer = (
    await db.select().from(customers).where(eq(customers.phone, defaultCustomer.phone)).limit(1)
  )[0];

  if (!existingCustomer) {
    const customerId = generateId();
    await db.insert(customers).values({
      id: customerId,
      outletId,
      name: defaultCustomer.name,
      phone: defaultCustomer.phone,
      address: defaultCustomer.address,
      totalOrders: 0,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`✅ Default customer created: ${defaultCustomer.name} (${defaultCustomer.phone})`);
  } else {
    console.log(`ℹ️ Customer already exists: ${defaultCustomer.phone}`);
  }

  console.log("🎉 Database seeding finished successfully!");
}

// Direct execution
if (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js")) {
  seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Seed error:", err);
      process.exit(1);
    });
}
