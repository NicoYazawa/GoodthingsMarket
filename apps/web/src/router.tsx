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
import { AssistantPage } from './features/assistant/AssistantPage.js';
import { NotFoundPage } from './features/NotFoundPage.js';
import { AdminGuard } from './features/admin/AdminGuard.js';
import { AdminLayout } from './features/admin/AdminLayout.js';
import { AdminOverviewPage } from './features/admin/AdminOverviewPage.js';
import { AdminProductsPage } from './features/admin/AdminProductsPage.js';
import { AdminProductEditorPage } from './features/admin/AdminProductEditorPage.js';
import { AdminCategoriesPage } from './features/admin/AdminCategoriesPage.js';
import { AdminOrdersPage } from './features/admin/AdminOrdersPage.js';
import { AdminOrderDetailPage } from './features/admin/AdminOrderDetailPage.js';
import { AdminAnalyticsPage } from './features/admin/AdminAnalyticsPage.js';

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
              <AssistantPage />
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
          <AdminGuard>
            <AdminLayout />
          </AdminGuard>
        }
      >
        <Route index element={<AdminOverviewPage />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="products/new" element={<AdminProductEditorPage />} />
        <Route path="products/:id" element={<AdminProductEditorPage />} />
        <Route path="categories" element={<AdminCategoriesPage />} />
        <Route path="orders" element={<AdminOrdersPage />} />
        <Route path="orders/:id" element={<AdminOrderDetailPage />} />
        <Route path="analytics" element={<AdminAnalyticsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
