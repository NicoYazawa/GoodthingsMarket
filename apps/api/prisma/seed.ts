import '../src/load-env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CATEGORIES = [
  { slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 },
  { slug: 'kitchen', nameI18n: { zh: '厨房', en: 'Kitchen' }, sort: 1 },
  { slug: 'tech', nameI18n: { zh: '数码', en: 'Tech' }, sort: 2 },
  { slug: 'wear', nameI18n: { zh: '穿戴', en: 'Wear' }, sort: 3 },
  { slug: 'fragrance', nameI18n: { zh: '香氛', en: 'Fragrance' }, sort: 4 },
  { slug: 'outdoor', nameI18n: { zh: '户外', en: 'Outdoor' }, sort: 5 },
];

const PRODUCTS = [
  { slug: 'cloud-bedding', category: 'home', zh: '云感亲肤四件套', en: 'Cloud Comfort Bedding Set',
    zhDesc: '60 支长绒棉，亲肤透气', enDesc: '60TC long-staple cotton, breathable',
    skus: [{ specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'BD-C-18' }, { specName: '雾霾蓝/2.0m', price: 459, stock: 20, skuCode: 'BD-B-20' }] },
  { slug: 'pour-over-kit', category: 'kitchen', zh: '手冲咖啡壶套装', en: 'Pour-over Coffee Kit',
    zhDesc: '含滤杯分享壶滤纸', enDesc: 'dripper, server and filters',
    skus: [{ specName: '标准套装', price: 259, stock: 30, skuCode: 'CK-STD' }] },
  { slug: 'scented-candle', category: 'fragrance', zh: '香薰蜡烛礼盒', en: 'Scented Candle Gift Box',
    zhDesc: '天然大豆蜡三种香型', enDesc: 'natural soy wax, three scents',
    skus: [{ specName: '200g×3', price: 129, stock: 100, skuCode: 'CD-2003' }] },
  { slug: 'noise-headphones', category: 'tech', zh: '降噪蓝牙耳机', en: 'Noise-cancelling Headphones',
    zhDesc: '主动降噪 40 小时续航', enDesc: 'ANC, 40h battery',
    skus: [{ specName: '曜石黑', price: 899, stock: 15, skuCode: 'HP-BLK' }] },
  { slug: 'wool-scarf', category: 'wear', zh: '羊毛围巾', en: 'Wool Scarf',
    zhDesc: '100% 美利奴羊毛', enDesc: '100% merino wool',
    skus: [{ specName: '燕麦色', price: 199, stock: 40, skuCode: 'SC-OAT' }] },
  { slug: 'camp-lantern', category: 'outdoor', zh: '便携露营灯', en: 'Portable Camp Lantern',
    zhDesc: '磁吸充电三档亮度', enDesc: 'magnetic charging, 3 modes',
    skus: [{ specName: '军绿', price: 159, stock: 25, skuCode: 'LT-GRN' }] },
  { slug: 'linen-apron', category: 'kitchen', zh: '亚麻围裙', en: 'Linen Apron',
    zhDesc: '加厚亚麻可调节', enDesc: 'thick linen, adjustable',
    skus: [{ specName: '原色', price: 89, stock: 60, skuCode: 'AP-NAT' }] },
  { slug: 'desk-lamp', category: 'tech', zh: '护眼台灯', en: 'Eye-care Desk Lamp',
    zhDesc: '无频闪四档色温', enDesc: 'flicker-free, 4 color temps',
    skus: [{ specName: '白色', price: 329, stock: 18, skuCode: 'LP-WHT' }] },
];

const SEEDS = [
  { email: 'admin@goodthings.market', password: 'Admin!2345678', name: 'Admin', role: 'ADMIN' as const },
  { email: 'demo@goodthings.market', password: 'Demo!2345678', name: 'Demo User', role: 'CUSTOMER' as const },
];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const credentials = app.get(CredentialsService);
  const users = app.get(UsersRepository);
  const prisma = app.get(PrismaService);
  for (const s of SEEDS) {
    const existing = await users.findByEmail(s.email);
    if (existing) {
      await users.setRole(existing.id, s.role);
      console.log(`[seed] ${s.email} 已存在，已同步角色 ${s.role}`);
      continue;
    }
    const u = await credentials.register({ email: s.email, password: s.password, name: s.name });
    await users.setRole(u.id, s.role);
    console.log(`[seed] 创建 ${s.email} (${s.role})`);
  }

  for (const c of CATEGORIES) {
    const exists = await prisma.category.findUnique({ where: { slug: c.slug } });
    if (!exists) {
      await prisma.category.create({ data: c });
      console.log(`[seed] 分类 ${c.slug} 创建`);
    }
  }

  for (const p of PRODUCTS) {
    // 幂等判重用 skuCode（Json path 查询跨版本兼容性不稳）
    const skuExists = await prisma.productSku.findUnique({ where: { skuCode: p.skus[0].skuCode } });
    if (skuExists) continue;
    const cat = await prisma.category.findUnique({ where: { slug: p.category } });
    await prisma.product.create({
      data: {
        categoryId: cat!.id,
        nameI18n: { zh: p.zh, en: p.en },
        descriptionI18n: { zh: p.zhDesc, en: p.enDesc },
        status: 'ON_SALE',
        images: { create: [{ url: `https://picsum.photos/seed/${p.slug}/800/1000`, sort: 0 }] },
        skus: { create: p.skus },
      },
    });
    console.log(`[seed] 商品 ${p.slug} 创建`);
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
