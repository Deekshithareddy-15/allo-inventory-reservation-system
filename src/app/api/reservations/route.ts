import { NextRequest, NextResponse } from 'next/server';
import { prisma, lazyReleaseExpiredReservations } from '@/lib/db';
import { Prisma } from '@prisma/client';

// Simple sleep helper for demonstrating concurrency lock serialization
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { productId, warehouseId, quantity, simulateDelay } = body;

    // Validate inputs
    if (!productId || typeof productId !== 'string') {
      return NextResponse.json({ success: false, error: 'Valid productId is required.' }, { status: 400 });
    }
    if (!warehouseId || typeof warehouseId !== 'string') {
      return NextResponse.json({ success: false, error: 'Valid warehouseId is required.' }, { status: 400 });
    }
    if (!quantity || typeof quantity !== 'number' || quantity <= 0) {
      return NextResponse.json({ success: false, error: 'Quantity must be a positive number.' }, { status: 400 });
    }

    // Extract idempotency key from headers (case-insensitive)
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');

    // 1. Run lazy cleanup before starting to ensure we release any expired stock first
    await lazyReleaseExpiredReservations();

    // Helper to handle duplicate idempotency checks
    const getExistingIdempotencyResponse = async (key: string) => {
      const existing = await prisma.idempotency.findUnique({ where: { key } });
      if (existing) {
        if (existing.status === 'COMPLETED' && existing.responseStatus && existing.responseBody) {
          return NextResponse.json(JSON.parse(existing.responseBody), { status: existing.responseStatus });
        }
        if (existing.status === 'PENDING') {
          // Double-submit request while first is processing
          return NextResponse.json(
            { success: false, error: 'Request is already being processed. Please retry shortly.' },
            { status: 425 }
          );
        }
      }
      return null;
    };

    // If idempotency key is provided, check if it's already recorded in DB
    if (idempotencyKey) {
      const existingResponse = await getExistingIdempotencyResponse(idempotencyKey);
      if (existingResponse) return existingResponse;
    }

    // We process the reservation inside a single database transaction
    let reservationResult: any = null;

    try {
      reservationResult = await prisma.$transaction(async (tx) => {
        // A. If idempotency key is provided, insert a PENDING record inside the transaction.
        // This will block any concurrent requests with the same key because the database serializes 
        // insertions with duplicate unique keys (the second request blocks waiting for the first transaction to commit/rollback).
        if (idempotencyKey) {
          await tx.idempotency.create({
            data: {
              key: idempotencyKey,
              status: 'PENDING',
            },
          });
        }

        // B. Perform the Single-Statement Atomic Update to reserve stock.
        // This query locks the Inventory row for the specified product and warehouse.
        // The condition ("totalUnits" - "reservedUnits") >= quantity guarantees we never overallocate.
        const updateResult = await tx.$executeRaw`
          UPDATE "Inventory"
          SET "reservedUnits" = "reservedUnits" + ${quantity}
          WHERE "productId" = ${productId}
            AND "warehouseId" = ${warehouseId}
            AND ("totalUnits" - "reservedUnits") >= ${quantity}
        `;

        // If no rows were updated, it means stock is insufficient or the product/warehouse stock row doesn't exist
        if (updateResult === 0) {
          throw new Error('INSUFFICIENT_STOCK');
        }

        // C. [Optional Bonus/Demo Feature] Simulate concurrency delay
        // This sleeps while holding the stock row write lock, proving row-level serialization works
        if (process.env.NODE_ENV === 'development' && (simulateDelay === true || request.headers.get('x-simulate-delay') === 'true')) {
          console.log(`[Concurrency Demo] Simulating database latency of 2s for product ${productId}. Row is LOCKED.`);
          await sleep(2000);
          console.log(`[Concurrency Demo] Simulated latency completed. Releasing lock.`);
        }

        // D. Create the pending Reservation record
        // The reservation is valid for 10 minutes
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
        const reservation = await tx.reservation.create({
          data: {
            productId,
            warehouseId,
            quantity,
            status: 'PENDING',
            expiresAt,
            idempotencyKey: idempotencyKey || null,
          },
          include: {
            product: true,
            warehouse: true,
          },
        });

        return reservation;
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 10000, // 10s timeout to allow for simulated delays
      });
    } catch (txError: any) {
      if (txError.message === 'INSUFFICIENT_STOCK') {
        return NextResponse.json(
          { success: false, error: 'Insufficient stock available in the selected warehouse.' },
          { status: 409 }
        );
      }

      // If the transaction failed due to an idempotency unique key conflict (P2002)
      if (txError instanceof Prisma.PrismaClientKnownRequestError && txError.code === 'P2002') {
        if (idempotencyKey) {
          const res = await getExistingIdempotencyResponse(idempotencyKey);
          if (res) return res;
        }
      }

      throw txError;
    }

    // 3. Format the successful response
    const successResponse = {
      success: true,
      message: 'Reservation created successfully.',
      reservation: {
        id: reservationResult.id,
        productName: reservationResult.product.name,
        warehouseName: reservationResult.warehouse.name,
        quantity: reservationResult.quantity,
        status: reservationResult.status,
        expiresAt: reservationResult.expiresAt,
        createdAt: reservationResult.createdAt,
      },
    };

    // 4. Update the idempotency record to COMPLETED outside the transaction if the transaction committed successfully
    if (idempotencyKey) {
      await prisma.idempotency.update({
        where: { key: idempotencyKey },
        data: {
          status: 'COMPLETED',
          responseStatus: 201,
          responseBody: JSON.stringify(successResponse),
        },
      });
    }

    return NextResponse.json(successResponse, { status: 201 });
  } catch (error: any) {
    console.error('Error in POST /api/reservations:', error);
    
    // If idempotency was pending, we delete the key to allow client retry
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    if (idempotencyKey) {
      await prisma.idempotency.deleteMany({
        where: { key: idempotencyKey, status: 'PENDING' },
      }).catch(() => {});
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to process reservation.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
