import { NextRequest, NextResponse } from 'next/server';
import { lazyReleaseExpiredReservations } from '@/lib/db';

export async function GET(request: NextRequest) {
  return handleCleanup(request);
}

export async function POST(request: NextRequest) {
  return handleCleanup(request);
}

async function handleCleanup(request: NextRequest) {
  try {
    // A simple authorization header check could be added here in production
    // e.g., const authHeader = request.headers.get('Authorization');
    // if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) { ... }

    const releasedCount = await lazyReleaseExpiredReservations();

    return NextResponse.json({
      success: true,
      message: 'Background cleanup executed successfully.',
      releasedCount,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Error running cron cleanup:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Cron cleanup failed.',
        details: error?.message || String(error),
      },
      { status: 500 }
    );
  }
}
