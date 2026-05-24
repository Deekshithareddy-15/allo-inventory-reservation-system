# Allo Multi-Warehouse Inventory Reservation Platform

An end-to-end multi-warehouse e-commerce inventory reservation and order-fulfillment platform built with **Next.js App Router (TypeScript)**, **Prisma ORM**, and **PostgreSQL**.

This platform is engineered to be **100% safe under concurrent race conditions**, highly performant, **idempotent**, and equipped with a **premium dark-mode storefront interface** featuring real-time visual timers, simulated bank payment flows, and a live database hold inspector.

---

## Local Setup

Follow these steps to run the application locally on your machine.

### 1. Prerequisites
Ensure you have the following installed on your machine:
* **Node.js** (v18 or higher)
* **PostgreSQL** database service (either local or hosted, e.g., Supabase or Neon)
* **Git** version control system

### 2. Clone and Install Dependencies
Navigate to your project directory and install the necessary package dependencies:
```bash
npm install
```

### 3. Setup Your Environment
Create an `.env` file in the root directory and add your PostgreSQL database connection URL (see the **Environment Variables** section below).

### 4. Database Sync & Seeding
Deploy the Prisma schema and populate the database with default products, warehouses, and inventory levels (see the **Database Migration** and **Seed Command** sections below).

### 5. Start the Development Server
Launch the Next.js development server explicitly running with the Webpack compiler to handle hot module reloading:
```bash
npx next dev --webpack
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser!

### 6. Run the Programmatic Verification Suite
With the Next.js server active, execute the E2E verification test suite to verify race-condition locks and transactional idempotency:
```bash
npx ts-node scripts/concurrency-test.ts
```

---

## Environment Variables

The application relies on environment variables for secure database connectivity. Create a `.env` file in the root directory with the following variable:

```env
# PostgreSQL Connection URL (e.g. Supabase, Neon, or local PostgreSQL instance)
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/allo_db?schema=public"
```

*Note: Ensure that `.env` is listed in your `.gitignore` to prevent committing credentials to public version control.*

---

## Database Migration

To synchronize the Prisma schema with your PostgreSQL database, run:

```bash
npx prisma db push
```

This command:
1. Connects to your PostgreSQL database.
2. Synchronizes the tables and schemas with `prisma/schema.prisma` without needing to generate heavy migration SQL files.
3. Automatically generates the TypeScript Prisma Client mappings inside `node_modules/@prisma/client`.
4. Creates necessary performance indexes on high-frequency tables (such as `Reservation` status and expiry fields).

*Note: For development migrations requiring a change from the old `Stock` model to the new `Inventory` model, you can run `npx prisma db push --accept-data-loss` to safely rebuild local tables.*

---

## Seed Command

To populate the database with initial warehouses, products, and default multi-warehouse inventory levels, run:

```bash
npx prisma db seed
```

This executes our pre-defined seed script (`prisma/seed.ts`) which:
1. Clears old idempotency records, reservations, inventory levels, products, and warehouses.
2. Creates three specialized logistics centers (Austin Fulfillment Center, Silicon Valley Logistics Hub, and Rotterdam Port Depot).
3. Adds four premium products complete with descriptive details, pricing, SKUs, and simulated image routes.
4. Distributes initial physical inventory units across the warehouses (ranging from 2 to 30 units per warehouse) to enable rigorous testing.

---

## Concurrency Design

E-commerce order fulfillment faces a major race condition: payment flows can take several minutes (due to 3DS validation, UPI redirects, or wallet callbacks), during which thousands of concurrent shoppers may try to buy the last unit of the same hot-selling item.

### 1. Single-Statement Atomic Database Serialization
Rather than using the fragile "read-then-write" pattern (checking stock levels, evaluating in Node, and then updating in separate queries) which is highly vulnerable to race conditions under heavy load, we execute a **Single-Statement Atomic Update** directly in PostgreSQL:

```sql
UPDATE "Inventory"
SET "reservedUnits" = "reservedUnits" + :quantity
WHERE "productId" = :productId
  AND "warehouseId" = :warehouseId
  AND ("totalUnits" - "reservedUnits") >= :quantity
```

### 2. How PostgreSQL Guarantees Race-Condition Safety
1. **Row-Level Write Lock**: When Request A begins executing this statement, PostgreSQL immediately acquires a row-level write lock (`FOR UPDATE` style) on that specific `Inventory` row.
2. **Request B Blocks**: If Request B tries to execute the same statement concurrently, it blocks, waiting for Request A's transaction to commit or rollback.
3. **Atomic Evaluation**: Request A's update evaluates the condition `(totalUnits - reservedUnits) >= quantity`. If true, it increments `reservedUnits` and commits.
4. **Latest-State Evaluation**: When Request B resumes, it reads the updated state committed by Request A. The `WHERE` condition is evaluated against the *latest* values. If the remaining available stock is now `0`, the condition evaluates to false.
5. **Zero Rows Affected**: Request B's update modifies `0` rows.
6. **Application Rollback**: Inside our interactive Prisma transaction, we check the affected row count returned by `executeRaw`. If it is `0`, we throw an `INSUFFICIENT_STOCK` error which rolls back the transaction and returns a `409 Conflict` to the user.

### 3. Transactional Idempotency Filters
We implement database-backed idempotency for the reserve and confirm endpoints by tracking `Idempotency-Key` headers in an `Idempotency` table:
* **Unique Key Constraint**: At the start of a transaction, we attempt to insert the `Idempotency-Key` with a status of `PENDING`.
* **Double-Submit Protection**: If a concurrent duplicate request arrives while the first is still processing, the database unique key constraint triggers immediately, returning a `425 Too Early` (Request in progress) to the second request.
* **Cached Responses**: Once the transaction completes successfully, we update the record to `COMPLETED` and store the exact JSON response body and status code. Subsequent retries instantly receive this cached response from the database without repeating any stock allocation side-effects.

---

## Expiry Mechanism

To prevent stock from being locked indefinitely by abandoned checkout carts, reservations have an `expiresAt` set to 10 minutes from creation. We implement a **Dual-Safety Expiry Architecture**:

### 1. Lazy Cleanup on Read (Primary Safety Net)
Whenever a client requests products (`GET /api/products`) or attempts to reserve stock (`POST /api/reservations`), the server first scans the database for expired pending reservations:
```typescript
const expired = await prisma.reservation.findMany({
  where: { status: 'PENDING', expiresAt: { lt: new Date() } }
});
```
It transitions them to `RELEASED` and decrements `reservedUnits` in `Inventory` within an ACID transaction. **This guarantees that customers always see 100% accurate, up-to-date available inventory counts on the storefront**, even if no cron job has triggered yet.

### 2. Scheduled Background Cron (Secondary Safety Net)
We expose a secured bulk cleanup endpoint (`/api/cron/cleanup`) supporting both GET and POST requests. In production, this can be triggered on a scheduled schedule (e.g., every minute via Vercel Crons, Upstash, or GitHub Actions) to release expired units in bulk and keep database rows tidy.

---

## Tradeoffs

### 1. PostgreSQL Row Locks vs. Redis Distributed Locks
* **Current Choice**: PostgreSQL row-level locks. 
* **Pros**: 100% ACID compliant, simple to maintain, and eliminates the network latency of contacting a separate Redis cluster before updating the database.
* **Cons**: Row locking serializes updates on the *same SKU* in the *same warehouse*. If millions of shoppers try to buy the exact same hot-selling keyboard at once, database connections could pool and block, leading to connection exhaustion.
* **Alternative**: For ultra-high scale, we would use a Redis distributed lock (e.g. Redlock) or an in-memory inventory pre-allocation ledger (like Kafka stream processors) to absorb traffic before persisting changes to the Postgres warehouse DB in batches.

### 2. Lazy Expiry vs. Message Queues
* **Current Choice**: Lazy cleanup + periodic cron.
* **Pros**: Fast, serverless-friendly, and requires zero extra infrastructure.
* **Cons**: Lazy expiry puts a slight query load on read operations and does not guarantee that stock is released exactly at the 10-minute millisecond mark unless a user visits the site or the cron runs.
* **Alternative**: In a microservice architecture, we would utilize an event-driven system with message queues like RabbitMQ or AWS SQS with delay queues. When a reservation is created, we publish a scheduled `RESERVATION_EXPIRY` event to fire in 10 minutes, ensuring precise releases.

---

## Future Improvements

If we were to expand this platform for massive production scale, the following improvements would be implemented:
1. **Redis Cache Layer**: Add a Redis cache in front of `/api/products` to serve product catalogs in sub-millisecond times, using cache invalidation triggers whenever an inventory level is permanently decremented.
2. **Distributed Deadlock Protection**: When clients attempt to bundle multiple items in a single checkout, acquire locks in a standardized sorting order (e.g., sort by SKU string) to prevent deadlocks in high-frequency multi-item transactions.
3. **Queue-Backed Fulfillment Ledgers**: Transition checkout from a synchronous database transaction to an asynchronous job pipeline. Place checkouts on a message queue and process them with a worker pool, notifying users of success via WebSockets or polling. This prevents database connection starvation under spike loads.
4. **Enhanced Analytics**: Implement real-time dashboard analytics tracking cart abandonment rates, hot-selling SKUs, warehouse utilization efficiency, and average hold-to-purchase conversion speeds.
