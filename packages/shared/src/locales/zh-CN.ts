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
  },
} as const;
