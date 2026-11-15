export const zhCN = {
  common: {
    appName: '好物集市', appTagline: 'Discover good things in life',
    loading: '加载中…', empty: '暂无内容', retry: '重试',
    priceUnit: '¥', search: '搜索', all: '全部',
  },
  nav: {
    home: '首页', shop: '全部好物', aiGuide: 'AI 导购', login: '登录', register: '注册',
    logout: '退出登录', cart: '购物车', language: '语言', aiSoon: 'AI 导购将在里程碑 6 开放',
  },
  auth: {
    loginTitle: '登录账号', registerTitle: '创建账号',
    email: '邮箱', password: '密码', name: '昵称',
    submitLogin: '登录', submitRegister: '创建账号',
    toRegister: '还没有账号？立即注册', toLogin: '已有账号？去登录',
  },
  footer: {
    guide: '购物指南', shipping: '配送说明', service: '售后服务', about: '关于好物',
    link1: '新手入门', link2: '常见问题', link3: '联系我们', icp: '备案信息占位',
  },
  notFound: {
    title: '页面不存在', desc: '你要找的页面可能已下架或地址有误', backHome: '返回首页',
  },
  stubs: {
    homeTitle: '首页建设中', homeDesc: '首页将在本里程碑稍后开放',
    plpTitle: '商品列表建设中', plpDesc: '商品列表将在本里程碑稍后开放',
    pdpTitle: '商品详情建设中', pdpDesc: '商品详情将在本里程碑稍后开放',
    cartTitle: '购物车即将开放', cartDesc: '购物车将在下一个里程碑开放',
    authDesc: '登录功能即将接入',
  },
} as const;
