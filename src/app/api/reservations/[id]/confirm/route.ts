import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { Prisma } from '@prisma/client';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');

    // Helper to get existing idempotency response
    const getExistingIdempotencyResponse = async (key: string) => {
      const existing = await prisma.idempotency.findUnique({ where: { key } });
      if (existing) {
        if (existing.status === 'COMPLETED' && existing.responseStatus && existing.responseBody) {
          return NextResponse.json(JSON.parse(existing.responseBody), { status: existing.responseStatus });
        }
        if (existing.status === 'PENDING') {
          return NextResponse.json(
            { success: false, error: 'Confirmation request is already in progress.' },
            { status: 425 }
          );
        }
      }
      return null;
    };

    if (idempotencyKey) {
      const existingResponse = await getExistingIdempotencyResponse(idempotencyKey);
      if (existingResponse) return existingResponse;
    }

    // Process confirmation in a transaction
    let confirmResponse: any = null;

    try {
      confirmResponse = await prisma.$transaction(async (tx) => {
        if (idempotencyKey) {
          await tx.idempotency.create({
            data: {
              key: idempotencyKey,
              status: 'PENDING',
            },
          });
        }

        // 1. Fetch reservation
        const reservation = await tx.reservation.findUnique({
          where: { id },
          include: {
            product: true,
            warehouse: true,
          },
        });

        if (!reservation) {
          throw new Error('NOT_FOUND');
        }

        // 2. Strict status check: Before confirming, ensure the status is strictly PENDING
        if (reservation.status !== 'PENDING') {
          if (reservation.status === 'CONFIRMED') {
            throw new Error('ALREADY_CONFIRMED');
          }
          if (reservation.status === 'RELEASED') {
            throw new Error('ALREADY_RELEASED');
          }
          throw new Error('INVALID_STATUS');
        }

        // 3. Check if expired
        const now = new Date();
        if (reservation.expiresAt < now) {
          // Transition status to RELEASED in database atomically
          const updated = await tx.reservation.updateMany({
            where: { id, status: 'PENDING' },
            data: { status: 'RELEASED' },
          });

          if (updated.count > 0) {
            // Decrement reserved units back to available stock on the Inventory table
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
          throw new Error('EXPIRED');
        }

        // 4. If pending and valid, confirm the reservation!
        const updated = await tx.reservation.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'CONFIRMED' },
        });

        if (updated.count === 0) {
          // Double confirmation race or changed underneath
          throw new Error('RACE_CONDITION');
        }

        // Permanently decrement both physical stock and reserved units on the Inventory table
        await tx.inventory.update({
          where: {
            productId_warehouseId: {
              productId: reservation.productId,
              warehouseId: reservation.warehouseId,
            },
          },
          data: {
            totalUnits: {
              decrement: reservation.quantity,
            },
            reservedUnits: {
              decrement: reservation.quantity,
            },
          },
        });

        return {
          status: 200,
          data: {
            success: true,
            message: 'Reservation confirmed successfully and inventory decremented.',
            reservation: {
              id: reservation.id,
              status: 'CONFIRMED',
              productName: reservation.product.name,
              warehouseName: reservation.warehouse.name,
              quantity: reservation.quantity,
            },
          },
        };
      });
    } catch (txError: any) {
      if (txError.message === 'NOT_FOUND') {
        return NextResponse.json({ success: false, error: 'Reservation not found.' }, { status: 404 });
      }
      if (txError.message === 'ALREADY_CONFIRMED') {
        return NextResponse.json(
          { success: false, error: 'This reservation has already been confirmed and completed.' },
          { status: 409 }
        );
      }
      if (txError.message === 'ALREADY_RELEASED') {
        return NextResponse.json(
          { success: false, error: 'This reservation was cancelled or released and cannot be confirmed.' },
          { status: 410 }
        );
      }
      if (txError.message === 'EXPIRED') {
        return NextResponse.json(
          { success: false, error: 'This reservation has expired (10-minute payment window closed).' },
          { status: 410 }
        );
      }
      if (txError.message === 'RACE_CONDITION') {
        return NextResponse.json(
          { success: false, error: 'Reservation state changed concurrently.' },
          { status: 409 }
        );
      }

      // Handle idempotency key duplicate insert error
      if (txError instanceof Prisma.PrismaClientKnownRequestError && txError.code === 'P2002') {
        if (idempotencyKey) {
          const res = await getExistingIdempotencyResponse(idempotencyKey);
          if (res) return res;
        }
      }

      throw txError;
    }

    // Update idempotency to COMPLETED if key is provided
    if (idempotencyKey) {
      await prisma.idempotency.update({
        where: { key: idempotencyKey },
        data: {
          status: 'COMPLETED',
          responseStatus: confirmResponse.status,
          responseBody: JSON.stringify(confirmResponse.data),
        },
      });
    }

    return NextResponse.json(confirmResponse.data, { status: confirmResponse.status });
  } catch (error: any) {
    console.error('Error confirming reservation:', error);

    // If idempotency was pending, we delete it to allow retry
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (idempotencyKey) {
      await prisma.idempotency.deleteMany({
        where: { key: idempotencyKey, status: 'PENDING' },
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to confirm reservation.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
