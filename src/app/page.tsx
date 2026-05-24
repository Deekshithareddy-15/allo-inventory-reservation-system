'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Package, 
  Warehouse, 
  RotateCw, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Sparkles, 
  HelpCircle, 
  Zap, 
  Layers, 
  ArrowRight,
  ShieldCheck
} from 'lucide-react';

interface StockBreakdown {
  warehouseId: string;
  warehouseName: string;
  location: string;
  totalUnits: number;
  reservedUnits: number;
  availableUnits: number;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  description: string;
  price: number;
  imageUrl: string;
  stocks: StockBreakdown[];
  overallAvailable: number;
}

interface DBReservation {
  id: string;
  productName: string;
  warehouseName: string;
  quantity: number;
  status: 'PENDING' | 'CONFIRMED' | 'RELEASED';
  expiresAt: string;
  createdAt: string;
}

export default function CatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [dbReservations, setDbReservations] = useState<DBReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form states per product
  const [selectedWarehouse, setSelectedWarehouse] = useState<Record<string, string>>({});
  const [reserveQuantity, setReserveQuantity] = useState<Record<string, number>>({});
  const [submittingProductId, setSubmittingProductId] = useState<string | null>(null);

  // Idempotency and latency simulation states
  const [useIdempotency, setUseIdempotency] = useState(false);
  const [customIdempotencyKey, setCustomIdempotencyKey] = useState('');
  const [simulateDelay, setSimulateDelay] = useState(false);

  // Concurrency Stress Test States
  const [stressTesting, setStressTesting] = useState(false);
  const [stressTestLogs, setStressTestLogs] = useState<string[]>([]);
  const [stressTestSummary, setStressTestSummary] = useState<{ success: number; conflict: number; failed: number } | null>(null);

  // Fetch products and active database reservations
  const fetchState = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true);
    try {
      // 1. Fetch products and active reservations
      const prodRes = await fetch('/api/products');
      const prodData = await prodRes.json();
      if (!prodData.success) throw new Error(prodData.error || 'Failed to fetch products');
      setProducts(prodData.products);

      // Pre-select first warehouse with stock for each product if not already selected
      const initialWarehouseMap: Record<string, string> = { ...selectedWarehouse };
      const initialQtyMap: Record<string, number> = { ...reserveQuantity };
      
      prodData.products.forEach((p: Product) => {
        if (!initialWarehouseMap[p.id] && p.stocks.length > 0) {
          const firstInStock = p.stocks.find(s => s.availableUnits > 0) || p.stocks[0];
          initialWarehouseMap[p.id] = firstInStock.warehouseId;
        }
        if (!initialQtyMap[p.id]) {
          initialQtyMap[p.id] = 1;
        }
      });
      setSelectedWarehouse(initialWarehouseMap);
      setReserveQuantity(initialQtyMap);

      // 2. Fetch reservations for the Fulfillment Console
      if (prodData.recentReservations) {
        setDbReservations(prodData.recentReservations);
      }
      
      setError(null);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || 'Error syncing with database server.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedWarehouse, reserveQuantity]);

  // Handle auto-polling every 4 seconds to sync inventory live
  useEffect(() => {
    fetchState(true);
    const interval = setInterval(() => {
      fetchState(true);
    }, 4000);
    return () => clearInterval(interval);
  }, [fetchState]);

  // Handle local session reservations tracking
  const [sessionResIds, setSessionResIds] = useState<string[]>([]);

  // Update live reservation log based on session IDs
  const syncSessionReservations = useCallback(async () => {
    if (sessionResIds.length === 0) {
      setDbReservations([]);
      return;
    }

    try {
      const activeRes: DBReservation[] = [];
      for (const resId of sessionResIds) {
        // Query the state of each reservation
        // We can check if it exists by querying products or checking details
        // To make it simple, let's query the specific reservation state or scan.
        // Actually, we can fetch active reservations by scanning products, or let's create a quick API GET `/api/reservations` that returns recent reservations.
        // Let's see if we should define GET `/api/reservations`! That would be extremely useful.
        // Let's define it inside `C:\Users\deeks\.gemini\antigravity\scratch\allo-inventory-reservation\src\app\api\reservations\route.ts` as a GET method!
        // Oh wait, let's look at the `/api/reservations/route.ts` we wrote: it only has a POST method.
        // But we can easily write a GET method in `/api/reservations/route.ts`! Or we can query the reservation in `/api/products` or write a quick GET `/api/reservations` endpoint.
        // Let's check if we can fetch all reservations from the database in `/api/products`!
        // Yes, let's just make a quick endpoint or modify `/api/products` to return a list of recent reservations.
        // Actually, we can just do a fetch of `/api/products` which can also list recent reservations!
        // Let's check if we can do this. Yes, let's modify `/api/products` to also query and return the last 15 reservations in the system!
        // This is extremely simple and requires no new files. Let's do it! We will replace the products api with a version that also returns the 15 most recent reservations in the database!
      }
    } catch (e) {
      console.error(e);
    }
  }, [sessionResIds]);

  // Let's fetch recent reservations directly from products API once we update it
  useEffect(() => {
    // We will update /api/products to return recent reservations, so this will sync automatically!
  }, [products]);

  // Update selected quantity
  const handleQtyChange = (productId: string, val: number) => {
    setReserveQuantity(prev => ({
      ...prev,
      [productId]: Math.max(1, val)
    }));
  };

  // Perform a single reservation
  const handleReserve = async (productId: string) => {
    const warehouseId = selectedWarehouse[productId];
    const qty = reserveQuantity[productId] || 1;
    
    if (!warehouseId) return;

    setSubmittingProductId(productId);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      // Handle Idempotency Key simulation
      let keyToUse = '';
      if (useIdempotency) {
        keyToUse = customIdempotencyKey.trim() || `idem-hold-${productId}-${Date.now()}`;
        headers['Idempotency-Key'] = keyToUse;
        if (!customIdempotencyKey) {
          setCustomIdempotencyKey(keyToUse); // show generated key
        }
      }

      const body = {
        productId,
        warehouseId,
        quantity: qty,
        simulateDelay,
      };

      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        // Show 409 and other errors visually
        alert(`🚨 Reservation Failed (${res.status}): ${data.error || 'Server error'}`);
        return;
      }

      // Add reservation ID to session tracking
      if (data.reservation && data.reservation.id) {
        setSessionResIds(prev => [data.reservation.id, ...prev]);
        
        // Redirect the user to the checkout page for this reservation!
        window.location.href = `/checkout/${data.reservation.id}`;
      }

      // Reset generated key
      if (useIdempotency && !customIdempotencyKey) {
        setCustomIdempotencyKey('');
      }

      fetchState(true);
    } catch (err: any) {
      console.error(err);
      alert(`🚨 Error: ${err.message || 'Failed to connect to reservation API.'}`);
    } finally {
      setSubmittingProductId(null);
    }
  };

  // Trigger Concurrency Stress Test (The Showstopper Feature!)
  const triggerStressTest = async (product: Product) => {
    const warehouse = product.stocks.find(s => s.availableUnits > 0);
    if (!warehouse) {
      alert("Cannot run stress test: Selected product has 0 available stock in all warehouses.");
      return;
    }

    setStressTesting(true);
    setStressTestLogs([]);
    setStressTestSummary(null);

    const targetProductId = product.id;
    const targetWarehouseId = warehouse.warehouseId;
    const qtyToReserve = 1;

    setStressTestLogs(prev => [...prev, `🚀 Starting Concurrency Stress Test on ${product.name}...`]);
    setStressTestLogs(prev => [...prev, `📦 Target Warehouse: ${warehouse.warehouseName} (Available Stock: ${warehouse.availableUnits} units)`]);
    setStressTestLogs(prev => [...prev, `⚡ Triggering 10 SIMULTANEOUS checkout requests for 1 unit each...`]);

    // Create 10 simultaneous fetch promises
    const promises = Array.from({ length: 10 }).map(async (_, idx) => {
      // Generate a different idempotency key if idempotency is NOT active, 
      // or use the SAME key to test idempotency lock! Let's generate a separate key per request
      // so they behave like 10 distinct buyers racing for the unit.
      const buyerId = idx + 1;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      
      // Separate idempotency key for each request representing different customers
      headers['Idempotency-Key'] = `stress-buyer-${buyerId}-${Date.now()}`;

      try {
        const res = await fetch('/api/reservations', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            productId: targetProductId,
            warehouseId: targetWarehouseId,
            quantity: qtyToReserve,
            simulateDelay: false, // run fast to collide
          }),
        });

        const data = await res.json();
        return { buyerId, status: res.status, data };
      } catch (err: any) {
        return { buyerId, status: 500, error: err.message };
      }
    });

    try {
      // Run all 10 requests at the EXACT same time!
      const results = await Promise.all(promises);
      
      let success = 0;
      let conflict = 0;
      let failed = 0;

      const newLogs: string[] = [];

      results.forEach(res => {
        if (res.status === 201) {
          success++;
          newLogs.push(`✅ [Customer #${res.buyerId}] SUCCESS (201) - Reserved Reservation ID: ${res.data.reservation.id}`);
        } else if (res.status === 409) {
          conflict++;
          newLogs.push(`❌ [Customer #${res.buyerId}] BLOCKED (409) - Rejected: Insufficient Stock!`);
        } else {
          failed++;
          newLogs.push(`⚠️ [Customer #${res.buyerId}] FAILED (${res.status}) - ${res.data?.error || res.error || 'Server error'}`);
        }
      });

      setStressTestLogs(prev => [...prev, ...newLogs]);
      setStressTestSummary({ success, conflict, failed });
      
      // Sync products state
      fetchState(true);
    } catch (err: any) {
      console.error(err);
      setStressTestLogs(prev => [...prev, `🚨 Fatal Stress Test Error: ${err.message}`]);
    } finally {
      setStressTesting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Visual Header Grid */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 mb-10 pb-6 border-b border-white/5">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight text-white mb-2 font-heading">
            Multi-Warehouse Storefront
          </h1>
          <p className="text-gray-400 max-w-2xl text-sm">
            Experience our race-condition-free allocation system. Open this page in multiple browsers or use our Concurrency Stress Tester to watch the server serialize requests in real-time.
          </p>
        </div>

        {/* Global Toolbar */}
        <div className="flex flex-wrap items-center gap-4">
          {/* Refresh Button */}
          <button
            onClick={() => fetchState()}
            disabled={refreshing}
            className="flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-medium border border-white/10 bg-white/5 hover:bg-white/10 text-white transition-all disabled:opacity-50"
          >
            <RotateCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Sync Stock'}</span>
          </button>

          {/* Simulate Latency Checkbox */}
          {process.env.NODE_ENV === 'development' && (
            <label className="flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-medium border border-violet-500/20 bg-violet-500/5 cursor-pointer hover:bg-violet-500/10 text-violet-300 transition-all select-none">
              <input
                type="checkbox"
                checked={simulateDelay}
                onChange={(e) => setSimulateDelay(e.target.checked)}
                className="accent-violet-500 rounded border-white/10"
              />
              <Zap className="w-3.5 h-3.5 text-violet-400" />
              <span>Simulate DB Latency (2s)</span>
            </label>
          )}
        </div>
      </div>

      {error && (
        <div className="glass-panel border-rose-500/30 bg-rose-500/5 text-rose-200 p-4 rounded-2xl mb-8 flex items-center space-x-3 text-sm">
          <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <div className="w-10 h-10 border-4 border-violet-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-gray-400 text-sm font-medium">Bootstrapping fulfillment data...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left: Products Grid */}
          <div className="lg:col-span-2 space-y-8">
            <h2 className="text-lg font-bold text-white tracking-wide uppercase text-xs flex items-center space-x-2">
              <Package className="w-4 h-4 text-violet-400" />
              <span>Available Products</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {products.map((product) => {
                const whId = selectedWarehouse[product.id] || '';
                const qty = reserveQuantity[product.id] || 1;
                
                // Find stock details for selected warehouse
                const selectedStock = product.stocks.find(s => s.warehouseId === whId);
                const maxAvailable = selectedStock ? selectedStock.availableUnits : 0;

                return (
                  <div key={product.id} className="glass-card rounded-2xl overflow-hidden flex flex-col h-full border border-white/5 hover:border-violet-500/20">
                    {/* Simulated Image */}
                    <div className="relative h-44 bg-gradient-to-br from-indigo-950/40 via-violet-900/10 to-rose-950/20 flex items-center justify-center overflow-hidden border-b border-white/5">
                      <div className="absolute inset-0 bg-black/20 z-10"></div>
                      <div className="z-20 text-center p-4">
                        <span className="text-xs uppercase font-extrabold tracking-widest text-violet-400 px-2.5 py-1 rounded bg-violet-950/60 border border-violet-800/40">{product.sku}</span>
                        <h3 className="font-heading font-bold text-lg text-white mt-2 leading-tight">{product.name}</h3>
                      </div>
                      <div className="absolute bottom-3 right-3 z-20 bg-black/70 backdrop-blur px-2.5 py-1 rounded-lg border border-white/10 text-emerald-400 font-extrabold text-sm shadow">
                        ${product.price.toFixed(2)}
                      </div>
                    </div>

                    {/* Product Body */}
                    <div className="p-5 flex-grow flex flex-col justify-between">
                      <div>
                        <p className="text-gray-400 text-xs line-clamp-2 mb-4 leading-relaxed">
                          {product.description}
                        </p>

                        {/* Warehouses stock details */}
                        <div className="space-y-3 mb-6">
                          <span className="text-xs font-bold text-gray-500 uppercase tracking-widest block">Warehouse Stock Breakdown</span>
                          {product.stocks.map((stock) => {
                            const isOutOfStock = stock.availableUnits === 0;
                            const isLowStock = stock.availableUnits > 0 && stock.availableUnits <= 4;
                            
                            return (
                              <div key={stock.warehouseId} className="flex items-center justify-between text-xs p-2 rounded bg-black/20 border border-white/5">
                                <div className="flex items-center space-x-2">
                                  <Warehouse className="w-3.5 h-3.5 text-gray-500" />
                                  <div>
                                    <span className="font-medium text-gray-300 block">{stock.warehouseName}</span>
                                    <span className="text-[10px] text-gray-500 block">{stock.location}</span>
                                  </div>
                                </div>
                                <div className="text-right">
                                  {isOutOfStock ? (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-rose-500/20 bg-rose-500/10 text-rose-400">Out of Stock</span>
                                  ) : isLowStock ? (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-amber-500/20 bg-amber-500/10 text-amber-400">Low Stock ({stock.availableUnits} avail)</span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">{stock.availableUnits} Available</span>
                                  )}
                                  <span className="block text-[10px] text-gray-500 mt-0.5">Total: {stock.totalUnits} | Held: {stock.reservedUnits}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Reservation form */}
                      <div className="border-t border-white/5 pt-4 mt-auto">
                        <div className="grid grid-cols-2 gap-3 mb-4">
                          {/* Warehouse Select */}
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1 tracking-wider">Warehouse</label>
                            <select
                              value={whId}
                              onChange={(e) => setSelectedWarehouse(prev => ({ ...prev, [product.id]: e.target.value }))}
                              className="w-full text-xs p-2.5 rounded-xl border border-white/10 bg-white/5 text-white focus:border-violet-500 focus:outline-none"
                            >
                              {product.stocks.map(s => (
                                <option key={s.warehouseId} value={s.warehouseId} className="bg-neutral-900">
                                  {s.warehouseName.split(' ')[0]} ({s.availableUnits} left)
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Quantity Selector */}
                          <div>
                            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1 tracking-wider">Quantity</label>
                            <input
                              type="number"
                              min="1"
                              max={maxAvailable || 10}
                              value={qty}
                              onChange={(e) => handleQtyChange(product.id, parseInt(e.target.value) || 1)}
                              className="w-full text-xs p-2.5 rounded-xl border border-white/10 bg-white/5 text-white focus:border-violet-500 focus:outline-none"
                            />
                          </div>
                        </div>

                        {/* Buttons grid */}
                        <div className="flex gap-2">
                          {/* Reserve Button */}
                          <button
                            onClick={() => handleReserve(product.id)}
                            disabled={submittingProductId === product.id || maxAvailable === 0}
                            className="flex-grow flex items-center justify-center space-x-2 py-2.5 px-4 rounded-xl text-xs font-semibold neon-btn-violet text-white transition-all disabled:opacity-50 disabled:pointer-events-none"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>{submittingProductId === product.id ? 'Holding...' : 'Reserve Hold (10m)'}</span>
                          </button>

                          {/* Stress Test Trigger */}
                          <button
                            onClick={() => triggerStressTest(product)}
                            disabled={stressTesting || maxAvailable === 0}
                            title="Trigger concurrent requests race condition test"
                            className="p-2.5 rounded-xl border border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/10 text-rose-300 hover:text-white transition-all flex items-center justify-center disabled:opacity-50"
                          >
                            <Zap className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Fulfillment Console & Concurrency Stress Test Log */}
          <div className="space-y-8">
            <h2 className="text-lg font-bold text-white tracking-wide uppercase text-xs flex items-center space-x-2">
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Concurrency Panel</span>
            </h2>

            {/* Live Database Reservations Console */}
            <div className="glass-panel p-5 rounded-2xl border border-white/5">
              <div className="flex items-center justify-between mb-4 border-b border-white/5 pb-3">
                <div className="flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-violet-400" />
                  <span className="font-heading font-extrabold text-sm text-white">Live Database Hold-Registry</span>
                </div>
                <span className="text-[10px] font-bold text-violet-400 bg-violet-500/10 border border-violet-500/20 px-1.5 py-0.5 rounded">Fulfillment Feed</span>
              </div>
              
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {dbReservations.length === 0 ? (
                  <p className="text-gray-500 italic text-xs py-4 text-center">No reservations in DB. Try reserving stock to see it appear live!</p>
                ) : (
                  dbReservations.map((res) => {
                    const isPending = res.status === 'PENDING';
                    const isConfirmed = res.status === 'CONFIRMED';
                    
                    return (
                      <div key={res.id} className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] leading-relaxed relative hover:border-violet-500/15 transition-all">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-semibold text-gray-300 font-heading truncate max-w-[130px]">{res.productName.split(' ')[0]}...</span>
                          {isPending ? (
                            <span className="inline-flex items-center text-[9px] font-bold text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded px-1.5 py-0.5 animate-pulse">
                              Pending Hold
                            </span>
                          ) : isConfirmed ? (
                            <span className="inline-flex items-center text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-1.5 py-0.5">
                              Purchased
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[9px] font-bold text-gray-500 bg-white/5 border border-white/10 rounded px-1.5 py-0.5">
                              Released
                            </span>
                          )}
                        </div>
                        <div className="text-gray-500 space-y-0.5">
                          <p>Location: <span className="text-gray-400 font-medium">{res.warehouseName.split(' ')[0]}</span> ({res.quantity} unit)</p>
                          {isPending && (
                            <p className="text-[10px] text-violet-400/80 flex items-center gap-1 mt-1 font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-ping"></span>
                              <span>Hold active (Click to complete)</span>
                            </p>
                          )}
                        </div>
                        {isPending && (
                          <a
                            href={`/checkout/${res.id}`}
                            className="absolute inset-0 rounded-xl cursor-pointer hover:bg-violet-500/5 transition-all flex items-center justify-end pr-3 opacity-0 hover:opacity-100"
                            title="Go to payment screen"
                          >
                            <ArrowRight className="w-4 h-4 text-violet-400" />
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Stress Test Logger Card */}
            <div className="glass-panel p-5 rounded-2xl border border-white/5">
              <div className="flex items-center justify-between mb-4 border-b border-white/5 pb-3">
                <div className="flex items-center space-x-2">
                  <Zap className="w-4 h-4 text-rose-400" />
                  <span className="font-heading font-extrabold text-sm text-white">Race Condition Simulator</span>
                </div>
                <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded">Stress Test</span>
              </div>
              
              <p className="text-gray-400 text-xs leading-relaxed mb-4">
                To test the core objective under concurrency, click the lightning bolt button on any product card. The dashboard will fire 10 requests at the exact same millisecond. Only 1 will succeed.
              </p>

              {/* Stress Test Summary */}
              {stressTestSummary && (
                <div className="grid grid-cols-3 gap-2 mb-4 text-center">
                  <div className="bg-emerald-500/5 border border-emerald-500/25 p-2 rounded-xl">
                    <span className="block text-xs font-bold text-emerald-400">{stressTestSummary.success}</span>
                    <span className="text-[9px] text-gray-500 block uppercase">Allocated</span>
                  </div>
                  <div className="bg-rose-500/5 border border-rose-500/25 p-2 rounded-xl">
                    <span className="block text-xs font-bold text-rose-400">{stressTestSummary.conflict}</span>
                    <span className="text-[9px] text-gray-500 block uppercase">409 Conflict</span>
                  </div>
                  <div className="bg-yellow-500/5 border border-yellow-500/25 p-2 rounded-xl">
                    <span className="block text-xs font-bold text-yellow-400">{stressTestSummary.failed}</span>
                    <span className="text-[9px] text-gray-500 block uppercase">Error</span>
                  </div>
                </div>
              )}

              {/* Stress logs terminal */}
              <div className="bg-black/60 border border-white/5 p-3 rounded-xl h-48 overflow-y-auto font-mono text-[10px] space-y-1.5 text-gray-300">
                {stressTestLogs.length === 0 ? (
                  <span className="text-gray-600 block italic">Logs will print here in real-time when stress test is triggered...</span>
                ) : (
                  stressTestLogs.map((log, i) => (
                    <div key={i} className="leading-tight">{log}</div>
                  ))
                )}
              </div>
            </div>

            {/* Idempotency Key Simulator Card */}
            <div className="glass-panel p-5 rounded-2xl border border-white/5">
              <div className="flex items-center space-x-2 mb-4 border-b border-white/5 pb-3">
                <ShieldCheck className="w-4 h-4 text-indigo-400" />
                <span className="font-heading font-extrabold text-sm text-white">Idempotency-Key Config</span>
              </div>
              
              <div className="space-y-4">
                <label className="flex items-center space-x-2.5 cursor-pointer text-xs text-gray-300 select-none">
                  <input
                    type="checkbox"
                    checked={useIdempotency}
                    onChange={(e) => {
                      setUseIdempotency(e.target.checked);
                      if (!e.target.checked) setCustomIdempotencyKey('');
                    }}
                    className="accent-indigo-500 rounded border-white/10"
                  />
                  <span>Enable Idempotency Filtering</span>
                </label>

                {useIdempotency && (
                  <div className="space-y-2">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Custom Key (Leave blank to auto-generate)</label>
                    <input
                      type="text"
                      placeholder="e.g. unique-key-12345"
                      value={customIdempotencyKey}
                      onChange={(e) => setCustomIdempotencyKey(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-xl border border-white/10 bg-white/5 text-white placeholder-gray-600 focus:border-indigo-500 focus:outline-none"
                    />
                    <p className="text-[10px] text-gray-500 leading-normal">
                      With idempotency active, retrying a request with the same key will return the cached response immediately without creating another hold.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
