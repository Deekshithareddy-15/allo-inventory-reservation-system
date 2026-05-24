import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const warehouses = await prisma.warehouse.findMany({
      orderBy: {
        name: 'asc',
      },
    });

    return NextResponse.json({
      success: true,
      warehouses,
    });
  } catch (error: any) {
    console.error('Error fetching warehouses:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to retrieve warehouses list.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
