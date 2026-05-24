import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Run cancellation in a transaction
    const releaseResponse = await prisma.$transaction(async (tx) => {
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

      // 2. If already released, return success immediately (idempotent path)
      if (reservation.status === 'RELEASED') {
        return {
          status: 200,
          data: {
            success: true,
            message: 'Reservation has already been cancelled/released.',
            reservation: {
              id: reservation.id,
              status: 'RELEASED',
            },
          },
        };
      }

      // 3. If already confirmed, it cannot be released (payment was already completed)
      if (reservation.status === 'CONFIRMED') {
        throw new Error('ALREADY_CONFIRMED');
      }

      // 4. If pending, transition to RELEASED
      const updated = await tx.reservation.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'RELEASED' },
      });

      if (updated.count === 0) {
        throw new Error('RACE_CONDITION');
      }

      // Decrement reservedUnits on Inventory back to available stock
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

      return {
        status: 200,
        data: {
          success: true,
          message: 'Reservation cancelled successfully and stock released.',
          reservation: {
            id: reservation.id,
            status: 'RELEASED',
            productName: reservation.product.name,
            warehouseName: reservation.warehouse.name,
            quantity: reservation.quantity,
          },
        },
      };
    });

    return NextResponse.json(releaseResponse.data, { status: releaseResponse.status });
  } catch (error: any) {
    console.error('Error releasing reservation:', error);
    
    if (error.message === 'NOT_FOUND') {
      return NextResponse.json({ success: false, error: 'Reservation not found.' }, { status: 404 });
    }
    if (error.message === 'ALREADY_CONFIRMED') {
      return NextResponse.json(
        { success: false, error: 'Cannot cancel a completed purchase.' },
        { status: 400 }
      );
    }
    if (error.message === 'RACE_CONDITION') {
      return NextResponse.json(
        { success: false, error: 'Reservation state changed concurrently.' },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to cancel reservation.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
