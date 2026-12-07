import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createPrismaClient } from "./client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(__dirname, "../../../server/.env") });
}

function parseEmailArg(): string | null {
  const flag = process.argv.find((arg) => arg.startsWith("--email="));
  if (flag) {
    return flag.slice("--email=".length).trim().toLowerCase();
  }
  const idx = process.argv.indexOf("--email");
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1]!.trim().toLowerCase();
  }
  return null;
}

async function main() {
  const email = parseEmailArg();
  if (!email) {
    console.error("Usage: npm run db:promote-admin -- --email=user@example.com");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required.");
  }

  const { prisma, pool } = createPrismaClient({ connectionString });

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      console.error(`No registered account found for email: ${email}`);
      console.error("The account must register normally first before promotion.");
      process.exit(1);
    }

    if (user.role === "ADMIN") {
      console.log(`User ${user.email} (${user.id}) is already an ADMIN.`);
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { role: "ADMIN" },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "ADMIN_PROMOTED",
          entityType: "User",
          entityId: user.id,
          metadata: {
            email: user.email,
            previousRole: user.role,
            newRole: "ADMIN",
            source: "cli:promote-admin",
          },
        },
      });
    });

    console.log(`Successfully promoted ${user.email} (${user.id}) to ADMIN.`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Admin promotion failed:", err);
  process.exit(1);
});
