import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/**
 * Lazy cleanup routine to release any expired reservations.
 * This runs before stock availability queries and new reservation attempts
 * to guarantee that inventory numbers are 100% accurate and up-to-date.
 */
export async function lazyReleaseExpiredReservations() {
  const now = new Date();

  // Find all reservations that are still PENDING but have expired
  const expiredReservations = await prisma.reservation.findMany({
    where: {
      status: 'PENDING',
      expiresAt: {
        lt: now,
      },
    },
  });

  if (expiredReservations.length === 0) {
    return 0;
  }

  let releasedCount = 0;

  // Process them inside a transaction to ensure atomic updates
  await prisma.$transaction(async (tx) => {
    for (const reservation of expiredReservations) {
      // Transition the reservation state from PENDING to RELEASED
      const updateResult = await tx.reservation.updateMany({
        where: {
          id: reservation.id,
          status: 'PENDING',
        },
        data: {
          status: 'RELEASED',
        },
      });

      // If it was successfully transitioned by this worker, decrement the reserved stock
      if (updateResult.count > 0) {
        releasedCount += 1;

        // Decrement reservedUnits on the Inventory table
        await tx.inventory.update({
          where: {
            productId_warehouseId: {
              productId: reservation.productId,
              warehouseId: reservation.warehouseId,
            },
          },
          data: {
            reservedUnits: {
              decrement: reservation.quantity,
            },
          },
        });
      }
    }
  });

  return releasedCount;
}
