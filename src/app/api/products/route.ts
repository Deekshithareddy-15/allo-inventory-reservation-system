import { NextResponse } from 'next/server';
import { prisma, lazyReleaseExpiredReservations } from '@/lib/db';

export async function GET() {
  try {
    // 1. Run lazy cleanup of expired reservations to ensure accurate stock readouts
    const releasedCount = await lazyReleaseExpiredReservations();
    if (releasedCount > 0) {
      console.log(`[Lazy Cleanup] Released ${releasedCount} expired reservations.`);
    }

    // 2. Fetch all products with their associated inventory levels and warehouses
    const products = await prisma.product.findMany({
      include: {
        inventories: {
          include: {
            warehouse: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    // 3. Format the inventory details to clearly distinguish total, reserved, and available stock
    const formattedProducts = products.map((product) => {
      const stocksFormatted = product.inventories.map((inv) => ({
        warehouseId: inv.warehouseId,
        warehouseName: inv.warehouse.name,
        location: inv.warehouse.location,
        totalUnits: inv.totalUnits,
        reservedUnits: inv.reservedUnits,
        availableUnits: Math.max(0, inv.totalUnits - inv.reservedUnits),
      }));

      // Calculate overall total stock across all warehouses
      const overallAvailable = stocksFormatted.reduce((acc, st) => acc + st.availableUnits, 0);

      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        description: product.description,
        price: Number(product.price),
        imageUrl: product.imageUrl,
        stocks: stocksFormatted,
        overallAvailable,
      };
    });

    // 4. Fetch the 10 most recent reservations across all products for the live fulfillment feed
    const recentReservations = await prisma.reservation.findMany({
      take: 10,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        product: true,
        warehouse: true,
      },
    });

    const formattedReservations = recentReservations.map((res) => ({
      id: res.id,
      productName: res.product.name,
      warehouseName: res.warehouse.name,
      quantity: res.quantity,
      status: res.status,
      expiresAt: res.expiresAt.toISOString(),
      createdAt: res.createdAt.toISOString(),
    }));

    return NextResponse.json({
      success: true,
      products: formattedProducts,
      recentReservations: formattedReservations,
      cleanedUpCount: releasedCount,
    });
  } catch (error: any) {
    console.error('Error fetching products:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to retrieve products list.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
