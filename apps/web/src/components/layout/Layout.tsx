import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Header } from './Header.js';
import { Footer } from './Footer.js';

export function Layout() {
  const { pathname, search } = useLocation();

  // 路由变化回顶
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-8 py-8">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
