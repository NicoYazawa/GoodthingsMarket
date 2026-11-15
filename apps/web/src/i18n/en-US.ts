export const enUS = {
  common: {
    appName: 'GoodthingsMarket', appTagline: '发现生活中的好物',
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
    link1: 'Getting Started', link2: 'FAQ', link3: 'Contact', icp: 'ICP placeholder',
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
