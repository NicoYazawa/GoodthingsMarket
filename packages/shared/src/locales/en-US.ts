export const enUS = {
  common: { appName: 'Goodthings Market', loading: 'Loading…', submit: 'Submit', cancel: 'Cancel' },
  auth: {
    login: 'Log in', register: 'Sign up', logout: 'Log out', email: 'Email', password: 'Password',
    name: 'Name', loginTitle: 'Log in to your account', registerTitle: 'Create an account',
    invalidCredentials: 'Invalid email or password', emailTaken: 'Email already registered', refreshInvalid: 'Session expired, please log in again',
  },
  errors: {
    VALIDATION_FAILED: 'Invalid input', AUTH_EMAIL_TAKEN: 'Email already registered',
    AUTH_INVALID_CREDENTIALS: 'Invalid email or password', AUTH_REFRESH_INVALID: 'Session expired, please log in again',
    AUTH_UNAUTHENTICATED: 'Please log in', AUTH_FORBIDDEN: 'No permission', INTERNAL_ERROR: 'Something went wrong',
    NOT_FOUND: 'Not found', METHOD_NOT_ALLOWED: 'Method not allowed', REQUEST_FAILED: 'Bad request',
    PRODUCT_NOT_FOUND: 'Product not found', CATEGORY_NOT_FOUND: 'Category not found',
    CATEGORY_IN_USE: 'Category still has products', SKU_NOT_FOUND: 'SKU not found',
    LAST_SKU: 'Keep at least one SKU', INVALID_STATE: 'Invalid state for this action',
    SLUG_TAKEN: 'Category slug already taken', SKU_CODE_TAKEN: 'SKU code already taken',
    ADDRESS_NOT_FOUND: 'Address not found', CART_EMPTY: 'Cart is empty', CART_ITEM_NOT_FOUND: 'Cart item not found',
    ORDER_NOT_FOUND: 'Order not found', ORDER_ILLEGAL_TRANSITION: 'Order status does not allow this action',
    INSUFFICIENT_STOCK: 'Insufficient stock', SKU_UNAVAILABLE: 'SKU unavailable',
    PAYMENT_NOT_FOUND: 'Payment not found', PAYMENT_CALLBACK_INVALID: 'Invalid payment callback',
    PAYMENT_AMOUNT_MISMATCH: 'Payment amount mismatch', PAYMENT_NOT_CONFIGURED: 'Payment provider is not configured',
    PAYMENT_ORDER_NOT_PAYABLE: 'This order cannot be paid now', PAYMENT_ALREADY_PAID: 'Order already paid',
  },
} as const;
