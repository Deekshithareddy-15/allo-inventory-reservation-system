import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Fetch the reservation with related product and warehouse details
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        product: true,
        warehouse: true,
      },
    });

    if (!reservation) {
      return NextResponse.json(
        { success: false, error: 'Reservation not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      reservation: {
        id: reservation.id,
        productId: reservation.productId,
        productName: reservation.product.name,
        productSku: reservation.product.sku,
        productPrice: Number(reservation.product.price),
        warehouseName: reservation.warehouse.name,
        warehouseLocation: reservation.warehouse.location,
        quantity: reservation.quantity,
        status: reservation.status,
        expiresAt: reservation.expiresAt.toISOString(),
        createdAt: reservation.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('Error fetching reservation by ID:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to retrieve reservation details.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
