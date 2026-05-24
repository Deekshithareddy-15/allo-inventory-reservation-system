import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Allo | Real-time Inventory & High-Performance Reservation Engine',
  description:
    'A high-performance multi-warehouse inventory reservation platform designed to handle heavy transactional checkouts, eliminate race conditions, and support complete idempotency filters.',
  keywords: ['Allo', 'Inventory Reservation', 'E-commerce', 'Warehouse Fulfillment', 'Concurrency', 'Prisma', 'Next.js'],
  authors: [{ name: 'Allo Engineering' }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-violet-500 selection:text-white">
        <div className="min-h-screen flex flex-col">
          {/* Header */}
          <header className="border-b border-white/5 glass-panel sticky top-0 z-50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                {/* Custom Glowing Allo Logo */}
                <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 via-violet-600 to-rose-500 shadow-md shadow-violet-500/20">
                  <span className="font-heading font-black text-lg text-white select-none">a</span>
                  <div className="absolute inset-0 rounded-xl pulse-glow-border pointer-events-none"></div>
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-heading font-extrabold text-xl tracking-tight text-white">ALLO</span>
                    <span className="text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-400 border border-violet-500/25">Fulfillment</span>
                  </div>
                </div>
              </div>

              {/* Navigation Indicators */}
              <nav className="flex items-center space-x-6 text-sm">
                <a
                  href="/"
                  className="text-gray-300 hover:text-white transition-colors duration-150 font-medium"
                >
                  Storefront Catalog
                </a>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" title="System Online"></span>
              </nav>
            </div>
          </header>

          {/* Main Content Area */}
          <main className="flex-grow">
            {children}
          </main>

          {/* Footer */}
          <footer className="border-t border-white/5 bg-black/40 py-8 text-center text-xs text-gray-500 mt-auto">
            <div className="max-w-7xl mx-auto px-4">
              <p>© {new Date().getFullYear()} Allo Engineering Take-Home. Built with Next.js App Router, Prisma ORM, and PostgreSQL.</p>
              <p className="mt-2 text-gray-600">Designed to be completely concurrent, race-condition-free, and highly idempotent.</p>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
