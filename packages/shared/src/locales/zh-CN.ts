export const zhCN = {
  common: { appName: '好物集市', loading: '加载中…', submit: '提交', cancel: '取消' },
  auth: {
    login: '登录', register: '注册', logout: '退出登录', email: '邮箱', password: '密码',
    name: '昵称', loginTitle: '登录账号', registerTitle: '创建账号',
    invalidCredentials: '邮箱或密码错误', emailTaken: '该邮箱已注册', refreshInvalid: '登录已过期，请重新登录',
  },
  errors: {
    VALIDATION_FAILED: '输入有误', AUTH_EMAIL_TAKEN: '该邮箱已注册',
    AUTH_INVALID_CREDENTIALS: '邮箱或密码错误', AUTH_REFRESH_INVALID: '登录已过期，请重新登录',
    AUTH_UNAUTHENTICATED: '请先登录', AUTH_FORBIDDEN: '没有权限', INTERNAL_ERROR: '服务器开小差了',
    NOT_FOUND: '资源不存在', METHOD_NOT_ALLOWED: '请求方法不允许', REQUEST_FAILED: '请求无效',
    PRODUCT_NOT_FOUND: '商品不存在或已下架', CATEGORY_NOT_FOUND: '分类不存在',
    CATEGORY_IN_USE: '该分类下还有商品，无法删除', SKU_NOT_FOUND: '规格不存在',
    LAST_SKU: '至少保留一个规格', INVALID_STATE: '当前状态不允许该操作',
    SLUG_TAKEN: '该分类标识已被占用', SKU_CODE_TAKEN: '该规格编码已被占用',
    ADDRESS_NOT_FOUND: '收货地址不存在', CART_EMPTY: '购物车是空的', CART_ITEM_NOT_FOUND: '购物车条目不存在',
    ORDER_NOT_FOUND: '订单不存在', ORDER_ILLEGAL_TRANSITION: '订单状态不允许该操作',
    INSUFFICIENT_STOCK: '库存不足', SKU_UNAVAILABLE: '该规格已下架或不可售',
    PAYMENT_NOT_FOUND: '支付单不存在', PAYMENT_CALLBACK_INVALID: '支付回调校验失败',
    PAYMENT_AMOUNT_MISMATCH: '支付金额不一致', PAYMENT_NOT_CONFIGURED: '支付渠道未配置',
    PAYMENT_ORDER_NOT_PAYABLE: '该订单当前不可支付', PAYMENT_ALREADY_PAID: '订单已支付',
  },
} as const;
