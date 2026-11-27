import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/layout/Layout.js';
import { HomePage } from './features/home/HomePage.js';
import { PlpPage } from './features/plp/PlpPage.js';
import { PdpPage } from './features/pdp/PdpPage.js';
import { LoginPage } from './features/auth/LoginPage.js';
import { RegisterPage } from './features/auth/RegisterPage.js';
import { ProtectedRoute } from './features/auth/ProtectedRoute.js';
import { CartPage } from './features/cart/CartPage.js';
import { AccountPage } from './features/account/AccountPage.js';
import { CheckoutPage } from './features/checkout/CheckoutPage.js';
import { OrdersPage } from './features/orders/OrdersPage.js';
import { OrderDetailPage } from './features/orders/OrderDetailPage.js';
import { PayPage } from './features/pay/PayPage.js';
import { NotFoundPage } from './features/NotFoundPage.js';

const AssistantPage = lazy(async () => {
  const loaded = await import('./features/assistant/AssistantPage.js');
  return { default: loaded.AssistantPage };
});

const AdminShell = lazy(async () => {
  const [guard, shell] = await Promise.all([
    import('./features/admin/AdminGuard.js'),
    import('./features/admin/AdminLayout.js'),
  ]);
  const AdminGuard = guard.AdminGuard;
  const AdminLayout = shell.AdminLayout;
  return { default: () => <AdminGuard><AdminLayout /></AdminGuard> };
});
const AdminOverviewPage = lazy(async () => ({
  default: (await import('./features/admin/AdminOverviewPage.js')).AdminOverviewPage,
}));
const AdminProductsPage = lazy(async () => ({
  default: (await import('./features/admin/AdminProductsPage.js')).AdminProductsPage,
}));
const AdminProductEditorPage = lazy(async () => ({
  default: (await import('./features/admin/AdminProductEditorPage.js')).AdminProductEditorPage,
}));
const AdminCategoriesPage = lazy(async () => ({
  default: (await import('./features/admin/AdminCategoriesPage.js')).AdminCategoriesPage,
}));
const AdminOrdersPage = lazy(async () => ({
  default: (await import('./features/admin/AdminOrdersPage.js')).AdminOrdersPage,
}));
const AdminOrderDetailPage = lazy(async () => ({
  default: (await import('./features/admin/AdminOrderDetailPage.js')).AdminOrderDetailPage,
}));
// recharts 体积较大，仅进入看板时加载，避免拖累买家端主包
const AdminAnalyticsPage = lazy(async () => ({
  default: (await import('./features/admin/AdminAnalyticsPage.js')).AdminAnalyticsPage,
}));

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/products" element={<PlpPage />} />
        <Route path="/products/:id" element={<PdpPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/cart"
          element={
            <ProtectedRoute>
              <CartPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout"
          element={
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <OrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:id"
          element={
            <ProtectedRoute>
              <OrderDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/assistant"
        element={
          <ProtectedRoute>
            <Suspense fallback={<div className="p-8 text-sm text-ink-3">加载中…</div>}>
              <AssistantPage />
            </Suspense>
          </ProtectedRoute>
        }
        />
        <Route
          path="/orders/:id/pay"
          element={
            <ProtectedRoute>
              <PayPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* 管理后台：独立 Layout（不显示买家端 Header/Footer），ADMIN 角色守卫 */}
      <Route
        path="/admin"
        element={
          <Suspense fallback={<div className="p-8 text-sm text-ink-3">加载中…</div>}>
            <AdminShell />
          </Suspense>
        }
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="products/new" element={<AdminProductEditorPage />} />
        <Route path="products/:id" element={<AdminProductEditorPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="orders/:id" element={<AdminOrderDetailPage />} />
        <Route
          path="analytics"
          element={
            <Suspense fallback={<div className="p-8 text-sm text-ink-3">加载中…</div>}>
              <AdminAnalyticsPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
