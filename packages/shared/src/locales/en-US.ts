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
  },
} as const;
