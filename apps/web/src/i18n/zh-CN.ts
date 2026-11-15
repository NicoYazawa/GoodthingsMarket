export const zhCN = {
  common: {
    appName: '好物集市', appTagline: '发现生活中的好物',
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
  home: {
    heroKicker: '自营 · 严选 · 正品保障',
    heroTitle: '秋冬生活节',
    heroSub: '精选好物 满 299 减 50', heroCta: '立即选购',
    categoriesLabel: '商品分类',
    sectionHot: '今日热销', sectionHotSub: 'Hot Picks', viewAll: '查看全部',
    loadFailed: '商品加载失败，请稍后重试', emptyDesc: '好物正在上架中',
    bannerAiTitle: 'AI 导购 · 帮你找到想要的',
    bannerAiSub: '描述你的场景与预算，AI 几秒内为你圈出最合适的那几件。',
    bannerAiChip1: '200 元内送人的香氛', bannerAiChip2: '适合小户型的收纳',
    bannerAiCta: '开始 AI 导购',
  },
  footer: {
    guide: '购物指南', shipping: '配送说明', service: '售后服务', about: '关于好物',
    guide1: '购物流程', guide2: '会员权益', guide3: '常见问题', guide4: '礼品卡',
    shipping1: '配送范围', shipping2: '运费标准', shipping3: '物流查询', shipping4: '验货签收',
    service1: '退换货政策', service2: '退款说明', service3: '发票服务', service4: '联系客服',
    about1: '品牌故事', about2: '严选标准', about3: '加入我们', about4: '联系我们',
    copyright: '© 2026 好物集市 GoodthingsMarket · 保留所有权利',
    icp: '粤ICP备2026000000号-1（备案占位）',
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
