

/**
 * Allo Concurrency and Idempotency Validation Script
 * 
 * Instructions:
 * 1. Ensure the PostgreSQL database is migrated and seeded.
 * 2. Start the local server: npm run dev
 * 3. In another terminal, run: npx ts-node scripts/concurrency-test.ts
 */

const BASE_URL = 'http://localhost:3000';
const RESERVATIONS_URL = `${BASE_URL}/api/reservations`;
const PRODUCTS_URL = `${BASE_URL}/api/products`;

async function runTests() {
  console.log('🧪 Starting Allo Concurrency & Idempotency E2E Test Suite...');

  // 1. Fetch products to find a target product with stock
  let productsResponse;
  try {
    productsResponse = await fetch(PRODUCTS_URL);
  } catch (err: any) {
    console.error(`❌ Failed to connect to local Next.js server at ${BASE_URL}. Ensure it is running with "npm run dev".`);
    process.exit(1);
  }

  const productsData = await productsResponse.json();
  if (!productsData.success || !productsData.products.length) {
    console.error('❌ Failed to fetch seeded products list.');
    process.exit(1);
  }

  // Find a product and warehouse stock with the smallest available units > 0 to guarantee stock exhaustion and 409 conflicts
  let targetProduct = null;
  let targetStock = null;
  let minStock = Infinity;

  for (const p of productsData.products) {
    for (const s of p.stocks) {
      if (s.availableUnits > 0 && s.availableUnits < minStock) {
        minStock = s.availableUnits;
        targetProduct = p;
        targetStock = s;
      }
    }
  }

  if (!targetProduct || !targetStock) {
    console.error('❌ No products/warehouses found with available stock to run the test.');
    process.exit(1);
  }

  const productId = targetProduct.id;
  const warehouseId = targetStock.warehouseId;
  const availableStock = targetStock.availableUnits;

  console.log(`\n🎯 Selected Target Product: "${targetProduct.name}" (${targetProduct.sku})`);
  console.log(`🏢 Selected Target Warehouse: "${targetStock.warehouseName}" (Available Stock: ${availableStock} units)`);

  // ==========================================
  // TEST 1: Concurrency Race Condition Test
  // ==========================================
  console.log('\n⚡ TEST 1: Triggering 10 SIMULTANEOUS checkout requests for 1 unit each...');
  
  const concurrencyCount = 10;
  const requests = Array.from({ length: concurrencyCount }).map(async (_, idx) => {
    const buyerId = idx + 1;
    const idempotencyKey = `e2e-stress-buyer-${buyerId}-${Date.now()}`;
    
    try {
      const res = await fetch(RESERVATIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          productId,
          warehouseId,
          quantity: 1, // request 1 unit each
          simulateDelay: false
        })
      });

      const data = await res.json();
      return { buyerId, status: res.status, data };
    } catch (err: any) {
      return { buyerId, status: 500, error: err.message };
    }
  });

  const results = await Promise.all(requests);

  let successCount = 0;
  let conflictCount = 0;
  let errorCount = 0;
  let successfulReservationId = '';

  results.forEach(res => {
    if (res.status === 201) {
      successCount++;
      successfulReservationId = res.data.reservation.id;
      console.log(`  ✅ [Buyer #${res.buyerId}] SUCCESS (201) - Reserved! ID: ${successfulReservationId}`);
    } else if (res.status === 409) {
      conflictCount++;
      console.log(`  ❌ [Buyer #${res.buyerId}] BLOCKED (409) - Rejected: Insufficient Stock.`);
    } else {
      errorCount++;
      console.log(`  ⚠️ [Buyer #${res.buyerId}] FAILED (${res.status}) - ${res.data?.error || res.error}`);
    }
  });

  console.log('\n📊 Concurrency Race Summary:');
  console.log(`  - Total Successful Reservations: ${successCount}`);
  console.log(`  - Total 409 Conflict Rejections: ${conflictCount}`);
  console.log(`  - Total Technical Errors: ${errorCount}`);

  // Assertions for Concurrency
  // If the available stock is less than 10, then some requests MUST get 409 conflicts.
  // For instance, if availableStock is 2: exactly 2 requests should succeed, and 8 fail.
  // If we assume a product has at least 1 unit: at least 1 should succeed.
  // If we only attempt to book the last unit, exactly 1 should succeed.
  if (successCount > availableStock) {
    console.error(`\n🔴 ASSERTION FAILED: Overallocated! stock was ${availableStock}, but ${successCount} bookings succeeded!`);
  } else {
    console.log(`\n🟢 ASSERTION PASSED: No double-bookings! Bookings did not exceed available stock (${successCount} succeeded).`);
  }

  // ==========================================
  // TEST 2: Idempotency Verification Test
  // ==========================================
  console.log('\n🛡️ TEST 2: Verifying Idempotency-Key retries...');

  // Target a fresh product for idempotency test
  const freshProduct = productsData.products.find((p: any) => p.id !== productId && p.overallAvailable > 0) || targetProduct;
  const freshStock = freshProduct.stocks[0];
  
  const idempotencyKey = `e2e-idempotency-key-${Date.now()}`;
  const payload = {
    productId: freshProduct.id,
    warehouseId: freshStock.warehouseId,
    quantity: 1
  };

  console.log(`  🔑 Sending Request 1 with Idempotency-Key: "${idempotencyKey}"...`);
  const res1 = await fetch(RESERVATIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload)
  });
  const data1 = await res1.json();
  const reservationId1 = data1.reservation?.id;
  console.log(`  ➡️ Response 1 Status: ${res1.status}, Reservation ID: ${reservationId1}`);

  console.log(`\n  🔑 Retrying identical Request 2 with the SAME Idempotency-Key...`);
  const res2 = await fetch(RESERVATIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload)
  });
  const data2 = await res2.json();
  const reservationId2 = data2.reservation?.id;
  console.log(`  ➡️ Response 2 Status: ${res2.status}, Reservation ID: ${reservationId2}`);

  console.log(`\n  🔑 Retrying identical Request 3 with the SAME Idempotency-Key...`);
  const res3 = await fetch(RESERVATIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload)
  });
  const data3 = await res3.json();
  const reservationId3 = data3.reservation?.id;
  console.log(`  ➡️ Response 3 Status: ${res3.status}, Reservation ID: ${reservationId3}`);

  // Assertions for Idempotency
  if (reservationId1 === reservationId2 && reservationId2 === reservationId3) {
    console.log('\n🟢 ASSERTION PASSED: Idempotency is working perfectly! All retries returned the identical reservation ID.');
  } else {
    console.error('\n🔴 ASSERTION FAILED: Retries returned different reservation IDs, indicating duplicate holds were created.');
  }

  console.log('\n🏁 E2E Verification Complete!');
}

runTests();
