'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { 
  Clock, 
  ShieldCheck, 
  AlertCircle, 
  CheckCircle2, 
  XCircle, 
  ArrowLeft, 
  DollarSign, 
  Building,
  CreditCard,
  Loader2
} from 'lucide-react';

interface ReservationDetails {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  productPrice: number;
  warehouseName: string;
  warehouseLocation: string;
  quantity: number;
  status: 'PENDING' | 'CONFIRMED' | 'RELEASED';
  expiresAt: string;
  createdAt: string;
}

export default function CheckoutPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();

  const [reservation, setReservation] = useState<ReservationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [paymentStep, setPaymentStep] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  // Fetch reservation details
  const fetchDetails = useCallback(async () => {
    try {
      const res = await fetch(`/api/reservations/${id}`);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch reservation.');
      }
      
      setReservation(data.reservation);
      
      // Calculate remaining time
      const expiry = new Date(data.reservation.expiresAt).getTime();
      const now = new Date().getTime();
      const remainingSeconds = Math.max(0, Math.floor((expiry - now) / 1000));
      setTimeLeft(remainingSeconds);

      if (data.reservation.status === 'RELEASED') {
        setError('This reservation has already expired or been cancelled.');
      }
      
      setError(null);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || 'Error communicating with database.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  // Handle countdown timer decrement
  useEffect(() => {
    if (timeLeft <= 0 || !reservation || reservation.status !== 'PENDING') return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Force refetch to update status to RELEASED in DB
          fetchDetails();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, reservation, fetchDetails]);

  // Handle manual cancel/release
  const handleCancel = async () => {
    if (confirming || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/reservations/${id}/release`, {
        method: 'POST',
      });
      const data = await res.json();
      
      if (!res.ok) {
        alert(`🚨 Cancellation failed: ${data.error}`);
        return;
      }

      // Sync local state
      await fetchDetails();
      alert('🛒 Reservation cancelled. Hold released.');
      router.push('/');
    } catch (err: any) {
      console.error(err);
      alert('🚨 Connection error while cancelling.');
    } finally {
      setCancelling(false);
    }
  };

  // Handle checkout purchase confirmation
  const handleConfirm = async () => {
    if (confirming || cancelling || timeLeft <= 0) return;
    setConfirming(true);
    setError(null);

    // Multi-stage simulated payment feedback
    const steps = [
      'Initializing 3DS secure channel...',
      'Simulating UPI / Wallet callback redirections...',
      'Validating payment capture token...',
      'Acquiring PostgreSQL stock write lock...',
      'Finalizing inventory ledger transaction...'
    ];

    for (let i = 0; i < steps.length; i++) {
      setPaymentStep(steps[i]);
      await new Promise(resolve => setTimeout(resolve, 800)); // progress visual pause
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      
      // Auto-inject idempotency key for confirming
      headers['Idempotency-Key'] = `confirm-session-${id}`;

      const res = await fetch(`/api/reservations/${id}/confirm`, {
        method: 'POST',
        headers,
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 410) {
          setError(data.error || 'This reservation expired and was released before payment succeeded.');
        } else {
          setError(data.error || 'Payment confirmation failed.');
        }
        // Sync local details
        await fetchDetails();
        return;
      }

      // Success! Refetch details to show receipt
      await fetchDetails();
    } catch (err: any) {
      console.error(err);
      setError('Connection timeout or server crash during payment processing.');
    } finally {
      setConfirming(false);
      setPaymentStep('');
    }
  };

  // Format time remaining MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Timer SVG parameters
  const totalDuration = 600; // 10 minutes (600s)
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = reservation && reservation.status === 'PENDING'
    ? circumference - (timeLeft / totalDuration) * circumference
    : circumference;

  const isLowTime = timeLeft > 0 && timeLeft <= 120; // 2 minutes or less

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <div className="w-10 h-10 border-4 border-violet-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-gray-400 text-sm font-medium">Securing transaction session...</p>
      </div>
    );
  }

  if (!reservation) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-6">
        <XCircle className="w-16 h-16 text-rose-500 mx-auto glow-text-rose" />
        <h2 className="text-2xl font-extrabold text-white">Hold Registry Miss</h2>
        <p className="text-gray-400 text-sm">
          The requested reservation session key could not be resolved. It may have been cleared or did not exist.
        </p>
        <button
          onClick={() => router.push('/')}
          className="inline-flex items-center space-x-2 text-violet-400 hover:text-white font-semibold text-sm transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Storefront</span>
        </button>
      </div>
    );
  }

  const isPending = reservation.status === 'PENDING';
  const isConfirmed = reservation.status === 'CONFIRMED';
  const isReleased = reservation.status === 'RELEASED';
  const totalPrice = reservation.productPrice * reservation.quantity;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Back link */}
      <div className="mb-6">
        <button
          onClick={() => router.push('/')}
          disabled={confirming}
          className="flex items-center space-x-2 text-gray-400 hover:text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
        {/* Left: Countdown Timer or State Indicator */}
        <div className="md:col-span-1 glass-panel p-6 rounded-2xl flex flex-col items-center text-center border border-white/5">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-4">Stock Reservation status</span>

          {isPending && timeLeft > 0 ? (
            <div className="relative flex items-center justify-center w-36 h-36 mb-4 select-none">
              {/* Circular SVG Timer */}
              <svg className="w-full h-full transform -rotate-90">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  className="stroke-white/5 fill-transparent"
                  strokeWidth="8"
                />
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  className={`fill-transparent transition-all duration-1000 ${isLowTime ? 'stroke-rose-500' : 'stroke-violet-500'}`}
                  strokeWidth="8"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-2xl font-bold font-heading tracking-tight ${isLowTime ? 'text-rose-400 glow-text-rose' : 'text-violet-400 glow-text-violet'}`}>
                  {formatTime(timeLeft)}
                </span>
                <span className="text-[9px] text-gray-500 uppercase font-semibold mt-0.5">Expires</span>
              </div>
            </div>
          ) : isConfirmed ? (
            <div className="w-24 h-24 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mb-4 shadow shadow-emerald-500/10">
              <CheckCircle2 className="w-12 h-12 text-emerald-400" />
            </div>
          ) : (
            <div className="w-24 h-24 rounded-full bg-rose-500/10 border border-rose-500/25 flex items-center justify-center mb-4 shadow shadow-rose-500/10">
              <Clock className="w-12 h-12 text-rose-400" />
            </div>
          )}

          {isPending && timeLeft > 0 && (
            <div>
              <p className="text-xs text-violet-300 font-medium">Temporary Hold Secured</p>
              <p className="text-[10px] text-gray-500 mt-1 max-w-[180px] leading-relaxed">
                We locked your stock in {reservation.warehouseName.split(' ')[0]} database row. Complete payment before the timer reaches 0.
              </p>
            </div>
          )}

          {isConfirmed && (
            <div>
              <p className="text-xs text-emerald-400 font-bold">Purchase Secured</p>
              <p className="text-[10px] text-gray-500 mt-1">
                Your units have been permanently decremented from inventory.
              </p>
            </div>
          )}

          {(isReleased || timeLeft <= 0) && (
            <div>
              <p className="text-xs text-rose-400 font-bold">Hold Released</p>
              <p className="text-[10px] text-gray-500 mt-1">
                This hold expired. The reserved units are released back to public shoppers.
              </p>
            </div>
          )}
        </div>

        {/* Right: Reservation Receipt Details & Payment Simulator */}
        <div className="md:col-span-2 space-y-6">
          {error && (
            <div className="glass-panel border-rose-500/30 bg-rose-500/5 text-rose-200 p-4 rounded-2xl flex items-center space-x-3 text-xs">
              <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Receipt Panel */}
          <div className="glass-panel p-6 rounded-2xl border border-white/5">
            <div className="border-b border-white/5 pb-4 mb-4 flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Hold Reference ID</span>
                <p className="text-xs font-mono text-gray-400 mt-0.5">{reservation.id}</p>
              </div>
              <span className="text-[10px] font-semibold text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-lg flex items-center space-x-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Idempotent SSL</span>
              </span>
            </div>

            {/* Receipt Table */}
            <div className="space-y-4">
              <div className="flex justify-between text-sm">
                <div>
                  <h3 className="font-bold text-white">{reservation.productName}</h3>
                  <span className="text-xs text-gray-500 uppercase tracking-wider">{reservation.productSku}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-white block">${reservation.productPrice.toFixed(2)}</span>
                  <span className="text-xs text-gray-500 block">Unit price</span>
                </div>
              </div>

              <div className="bg-black/30 border border-white/5 rounded-xl p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500 flex items-center space-x-1.5">
                    <Building className="w-3.5 h-3.5" />
                    <span>Allocated Warehouse</span>
                  </span>
                  <span className="text-gray-300 font-medium text-right">{reservation.warehouseName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-500 flex items-center space-x-1.5">
                    <Building className="w-3.5 h-3.5 opacity-0" />
                    <span>Warehouse Location</span>
                  </span>
                  <span className="text-gray-400">{reservation.warehouseLocation}</span>
                </div>
              </div>

              {/* Quantity and Totals */}
              <div className="border-t border-white/5 pt-4 flex justify-between items-center text-sm font-semibold text-gray-400">
                <span>Hold Quantity</span>
                <span className="text-white">{reservation.quantity} unit(s)</span>
              </div>

              <div className="border-t border-white/5 pt-4 flex justify-between items-center">
                <span className="font-heading font-extrabold text-md text-white">Order Total Price</span>
                <span className="font-heading font-black text-xl text-emerald-400 glow-text-cyan">${totalPrice.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Payment Panel / Success Screen */}
          {isPending && timeLeft > 0 ? (
            <div className="glass-panel p-6 rounded-2xl border border-violet-500/10 bg-gradient-to-br from-violet-950/15 via-black/10 to-rose-950/10">
              <h3 className="font-heading font-extrabold text-sm text-white mb-2 flex items-center space-x-2">
                <CreditCard className="w-4 h-4 text-violet-400" />
                <span>Allo Simulated Payments</span>
              </h3>
              <p className="text-gray-400 text-xs mb-6 leading-relaxed">
                Clicking confirm purchase will initiate a simulated transactional checkout flow. It will attempt to confirm your reservation and permanently decrement the stock levels in the PostgreSQL database.
              </p>

              {confirming ? (
                <div className="flex flex-col items-center justify-center p-6 space-y-4 border border-violet-500/20 bg-violet-500/5 rounded-xl">
                  <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
                  <p className="text-xs font-semibold text-white font-heading">{paymentStep}</p>
                  <p className="text-[10px] text-gray-500">Do not refresh. Database write locks are currently being evaluated...</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {/* Cancel Button */}
                  <button
                    onClick={handleCancel}
                    disabled={confirming || cancelling}
                    className="py-3 px-4 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white font-semibold text-xs transition-all disabled:opacity-50"
                  >
                    {cancelling ? 'Releasing...' : 'Cancel Reservation'}
                  </button>

                  {/* Confirm Button */}
                  <button
                    onClick={handleConfirm}
                    disabled={confirming || cancelling}
                    className="py-3 px-4 rounded-xl font-bold text-xs neon-btn-violet text-white transition-all disabled:opacity-50"
                  >
                    Confirm Purchase
                  </button>
                </div>
              )}
            </div>
          ) : isConfirmed ? (
            <div className="glass-panel p-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 flex flex-col items-center justify-center text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-400" />
              <h3 className="font-heading font-extrabold text-sm text-white">Fulfillment Successful!</h3>
              <p className="text-gray-400 text-xs max-w-sm">
                Your payment simulation completed successfully. The stock has been permanently allocated for your order.
              </p>
              <button
                onClick={() => router.push('/')}
                className="py-2 px-5 mt-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 hover:bg-white/10 text-white transition-all"
              >
                Return to Storefront Catalog
              </button>
            </div>
          ) : (
            <div className="glass-panel p-6 rounded-2xl border border-rose-500/20 bg-rose-500/5 flex flex-col items-center justify-center text-center space-y-3">
              <XCircle className="w-10 h-10 text-rose-400" />
              <h3 className="font-heading font-extrabold text-sm text-white">Reservation Expired</h3>
              <p className="text-gray-400 text-xs max-w-sm">
                This hold has been released. You can return to the main storefront to select another product or attempt to reserve another hold.
              </p>
              <button
                onClick={() => router.push('/')}
                className="py-2 px-5 mt-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 hover:bg-white/10 text-white transition-all"
              >
                Return to Catalog
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
