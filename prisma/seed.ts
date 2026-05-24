import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // 1. Clean existing records in dependency order
  console.log('🧹 Clearing old data...');
  await prisma.idempotency.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.inventory.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  // 2. Create Warehouses
  console.log('📦 Creating warehouses...');
  const warehouses = [
    {
      id: 'wh-austin-01',
      name: 'Austin Fulfillment Center (US-East)',
      location: 'Austin, TX, USA',
    },
    {
      id: 'wh-sv-02',
      name: 'Silicon Valley Logistics Hub (US-West)',
      location: 'San Jose, CA, USA',
    },
    {
      id: 'wh-rotterdam-03',
      name: 'Rotterdam Port Depot (EU-West)',
      location: 'Rotterdam, Netherlands',
    },
  ];

  const createdWarehouses = [];
  for (const wh of warehouses) {
    const created = await prisma.warehouse.create({ data: wh });
    createdWarehouses.push(created);
  }
  console.log(`✅ Created ${createdWarehouses.length} warehouses.`);

  // 3. Create Products
  console.log('🛍️ Creating products...');
  const products = [
    {
      id: 'prod-keyboard-01',
      name: 'AeroKey Cyber-Mechanical Keyboard',
      sku: 'AEROKEY-CYBER-01',
      description: 'Premium 75% mechanical keyboard with hot-swappable tactile switches, frosted polycarbonate case, and customizable RGB.',
      price: new Prisma.Decimal(249.99),
      imageUrl: '/products/keyboard.jpg',
    },
    {
      id: 'prod-headphones-02',
      name: 'NovaSound H1 Wireless Headphones',
      sku: 'NOVASOUND-H1-02',
      description: 'Audiophile-grade wireless planar magnetic headphones with hybrid active noise cancellation and 40-hour battery life.',
      price: new Prisma.Decimal(399.99),
      imageUrl: '/products/headphones.jpg',
    },
    {
      id: 'prod-deskmat-03',
      name: 'LuminaDesk Cork Felt Desk Mat',
      sku: 'LUMINADESK-MAT-03',
      description: 'Minimalist desk mat crafted from organic wool felt and premium Portuguese cork with integrated magnetic cable routing.',
      price: new Prisma.Decimal(79.99),
      imageUrl: '/products/deskmat.jpg',
    },
    {
      id: 'prod-coffee-04',
      name: 'ApexDrip Precision Coffee Station',
      sku: 'APEXDRIP-STATION-04',
      description: 'Commercial-grade pour-over station with induction heating glass carafe, built-in dual scale, and precision flow valve.',
      price: new Prisma.Decimal(329.99),
      imageUrl: '/products/coffee.jpg',
    },
  ];

  const createdProducts = [];
  for (const prod of products) {
    const created = await prisma.product.create({ data: prod });
    createdProducts.push(created);
  }
  console.log(`✅ Created ${createdProducts.length} products.`);

  // 4. Create Inventories per Product per Warehouse
  console.log('📊 Seeding inventory levels...');
  // Format: [productId, warehouseId, totalUnits]
  const inventories = [
    // AeroKey Cyber-Mechanical Keyboard inventories
    { productId: 'prod-keyboard-01', warehouseId: 'wh-austin-01', totalUnits: 12 },
    { productId: 'prod-keyboard-01', warehouseId: 'wh-sv-02', totalUnits: 8 },
    { productId: 'prod-keyboard-01', warehouseId: 'wh-rotterdam-03', totalUnits: 5 },

    // NovaSound H1 Wireless Headphones inventories
    { productId: 'prod-headphones-02', warehouseId: 'wh-austin-01', totalUnits: 15 },
    { productId: 'prod-headphones-02', warehouseId: 'wh-sv-02', totalUnits: 20 },
    { productId: 'prod-headphones-02', warehouseId: 'wh-rotterdam-03', totalUnits: 10 },

    // LuminaDesk Cork Felt Desk Mat inventories
    { productId: 'prod-deskmat-03', warehouseId: 'wh-austin-01', totalUnits: 30 },
    { productId: 'prod-deskmat-03', warehouseId: 'wh-sv-02', totalUnits: 25 },
    { productId: 'prod-deskmat-03', warehouseId: 'wh-rotterdam-03', totalUnits: 15 },

    // ApexDrip Precision Coffee Station inventories
    { productId: 'prod-coffee-04', warehouseId: 'wh-austin-01', totalUnits: 5 },
    { productId: 'prod-coffee-04', warehouseId: 'wh-sv-02', totalUnits: 4 },
    { productId: 'prod-coffee-04', warehouseId: 'wh-rotterdam-03', totalUnits: 2 },
  ];

  for (const inv of inventories) {
    await prisma.inventory.create({
      data: {
        productId: inv.productId,
        warehouseId: inv.warehouseId,
        totalUnits: inv.totalUnits,
        reservedUnits: 0, // start with 0 holds
      },
    });
  }

  console.log('✅ Inventory levels successfully seeded!');
  console.log('🎉 Seeding process completed successfully!');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
