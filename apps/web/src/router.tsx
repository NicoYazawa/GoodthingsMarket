import { Route, Routes } from 'react-router';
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
          path="/orders/:id/pay"
          element={
            <ProtectedRoute>
              <PayPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
