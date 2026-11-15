export const enUS = {
  common: {
    appName: 'GoodthingsMarket', appTagline: 'Discover good things in life',
    loading: 'Loading…', empty: 'Nothing here yet', retry: 'Retry',
    priceUnit: '¥', search: 'Search', all: 'All',
  },
  nav: {
    home: 'Home', shop: 'Shop', aiGuide: 'AI Guide', login: 'Sign in', register: 'Sign up',
    logout: 'Sign out', cart: 'Cart', language: 'Language', aiSoon: 'AI Guide arrives in milestone 6',
  },
  auth: {
    loginTitle: 'Sign in', registerTitle: 'Create account',
    email: 'Email', password: 'Password', name: 'Nickname',
    submitLogin: 'Sign in', submitRegister: 'Create account',
    toRegister: 'No account? Sign up', toLogin: 'Have an account? Sign in',
  },
  footer: {
    guide: 'Shopping Guide', shipping: 'Shipping', service: 'After-Sales', about: 'About',
    guide1: 'How to shop', guide2: 'Membership', guide3: 'FAQ', guide4: 'Gift cards',
    shipping1: 'Delivery coverage', shipping2: 'Shipping rates', shipping3: 'Track order', shipping4: 'Inspect on delivery',
    service1: 'Returns & exchanges', service2: 'Refunds', service3: 'Invoices', service4: 'Contact support',
    about1: 'Our story', about2: 'Selection standards', about3: 'Careers', about4: 'Contact us',
    copyright: '© 2026 GoodthingsMarket · All rights reserved',
    icp: 'ICP placeholder · Yue ICP Bei 2026000000-1',
  },
  notFound: {
    title: 'Page not found', desc: 'The page may have moved or the link is wrong', backHome: 'Back to home',
  },
  stubs: {
    homeTitle: 'Home coming soon', homeDesc: 'Home page lands later in this milestone',
    plpTitle: 'Product list coming soon', plpDesc: 'Product list lands later in this milestone',
    pdpTitle: 'Product detail coming soon', pdpDesc: 'Product detail lands later in this milestone',
    cartTitle: 'Cart coming soon', cartDesc: 'Cart opens in the next milestone',
    authDesc: 'Sign-in wiring up shortly',
  },
} as const;
