import '../src/load-env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resolveSeedCredentials } from '../src/config/seed-credentials.js';
import { toSafeAddressSnapshot } from '../src/common/pii.js';

// 商品图用 Pexels 公开直链，按商品内容挑选，避免随机图与描述不符
const pexels = (id: number) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=800&h=1000&fit=crop`;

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
    images: [9641783, 34578079],
    skus: [{ specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'BD-C-18' }, { specName: '雾霾蓝/2.0m', price: 459, stock: 20, skuCode: 'BD-B-20' }] },
  { slug: 'pour-over-kit', category: 'kitchen', zh: '手冲咖啡壶套装', en: 'Pour-over Coffee Kit',
    zhDesc: '含滤杯分享壶滤纸', enDesc: 'dripper, server and filters',
    images: [8987828],
    skus: [{ specName: '标准套装', price: 259, stock: 30, skuCode: 'CK-STD' }] },
  { slug: 'scented-candle', category: 'fragrance', zh: '香薰蜡烛礼盒', en: 'Scented Candle Gift Box',
    zhDesc: '天然大豆蜡三种香型', enDesc: 'natural soy wax, three scents',
    images: [8468659],
    skus: [{ specName: '200g×3', price: 129, stock: 100, skuCode: 'CD-2003' }] },
  { slug: 'noise-headphones', category: 'tech', zh: '降噪蓝牙耳机', en: 'Noise-cancelling Headphones',
    zhDesc: '主动降噪 40 小时续航', enDesc: 'ANC, 40h battery',
    images: [5269760],
    skus: [{ specName: '曜石黑', price: 899, stock: 15, skuCode: 'HP-BLK' }] },
  { slug: 'wool-scarf', category: 'wear', zh: '羊毛围巾', en: 'Wool Scarf',
    zhDesc: '100% 美利奴羊毛', enDesc: '100% merino wool',
    images: [31804109],
    skus: [{ specName: '燕麦色', price: 199, stock: 40, skuCode: 'SC-OAT' }] },
  { slug: 'camp-lantern', category: 'outdoor', zh: '便携露营灯', en: 'Portable Camp Lantern',
    zhDesc: '磁吸充电三档亮度', enDesc: 'magnetic charging, 3 modes',
    images: [18354698],
    skus: [{ specName: '军绿', price: 159, stock: 25, skuCode: 'LT-GRN' }] },
  { slug: 'linen-apron', category: 'kitchen', zh: '亚麻围裙', en: 'Linen Apron',
    zhDesc: '加厚亚麻可调节', enDesc: 'thick linen, adjustable',
    images: [8175353],
    skus: [{ specName: '原色', price: 89, stock: 60, skuCode: 'AP-NAT' }] },
  { slug: 'desk-lamp', category: 'tech', zh: '护眼台灯', en: 'Eye-care Desk Lamp',
    zhDesc: '无频闪四档色温', enDesc: 'flicker-free, 4 color temps',
    images: [5998056],
    skus: [{ specName: '白色', price: 329, stock: 18, skuCode: 'LP-WHT' }] },

  // 家居
  { slug: 'cotton-throw', category: 'home', zh: '云朵棉麻盖毯', en: 'Cotton Throw Blanket',
    zhDesc: '柔软透气，沙发午睡皆宜', enDesc: 'soft and breathable for sofa and naps',
    images: [15221845, 27515152],
    skus: [{ specName: '米白/130×180', price: 169, stock: 30, skuCode: 'TH-CRM' }, { specName: '浅灰/130×180', price: 169, stock: 25, skuCode: 'TH-GRY' }] },
  { slug: 'ceramic-vase', category: 'home', zh: '素烧陶瓷花瓶', en: 'Matte Ceramic Vase',
    zhDesc: '手工拉坯，哑光釉面', enDesc: 'hand-thrown body with matte glaze',
    images: [7119222, 7674557],
    skus: [{ specName: '奶油白/中号', price: 129, stock: 22, skuCode: 'VS-CRM' }, { specName: '陶土棕/大号', price: 159, stock: 12, skuCode: 'VS-TER' }] },
  { slug: 'wicker-basket', category: 'home', zh: '藤编收纳篮', en: 'Wicker Storage Basket',
    zhDesc: '天然藤编，桌面杂物收纳', enDesc: 'natural wicker for desk organization',
    images: [9695849, 10151424],
    skus: [{ specName: '小号', price: 69, stock: 40, skuCode: 'BK-SML' }, { specName: '中号', price: 89, stock: 28, skuCode: 'BK-MED' }] },
  { slug: 'aroma-humidifier', category: 'home', zh: '木纹香薰加湿器', en: 'Wood-grain Aroma Humidifier',
    zhDesc: '静音雾化，可滴精油', enDesc: 'quiet mist with essential-oil support',
    images: [20444432, 7417513],
    skus: [{ specName: '300ml 木纹', price: 199, stock: 35, skuCode: 'HM-WD300' }, { specName: '500ml 白', price: 239, stock: 20, skuCode: 'HM-WH500' }] },

  // 厨房
  { slug: 'cast-iron-skillet', category: 'kitchen', zh: '铸铁煎锅', en: 'Cast Iron Skillet',
    zhDesc: '厚实储热，明火烤箱通用', enDesc: 'excellent heat retention, stove and oven safe',
    images: [33429151],
    skus: [{ specName: '26cm', price: 259, stock: 18, skuCode: 'SK-CI26' }] },
  { slug: 'glass-tea-set', category: 'kitchen', zh: '玻璃茶具套装', en: 'Glass Tea Set',
    zhDesc: '耐热玻璃壶配双层杯', enDesc: 'heat-resistant pot with double-wall cups',
    images: [36499255],
    skus: [{ specName: '1 壶 2 杯', price: 189, stock: 26, skuCode: 'TS-GLASS' }] },
  { slug: 'bamboo-board', category: 'kitchen', zh: '竹木砧板', en: 'Bamboo Cutting Board',
    zhDesc: '整竹压制，双面可用', enDesc: 'laminated bamboo, reversible design',
    images: [7415265],
    skus: [{ specName: '中号 38×26cm', price: 119, stock: 33, skuCode: 'CB-BAM38' }] },
  { slug: 'ceramic-mug', category: 'kitchen', zh: '手作陶瓷马克杯', en: 'Handmade Ceramic Mug',
    zhDesc: '粗陶质感，握感温润', enDesc: 'stoneware texture with comfortable grip',
    images: [8341884, 34170578],
    skus: [{ specName: '燕麦色 350ml', price: 79, stock: 45, skuCode: 'MG-OAT' }, { specName: '釉蓝 350ml', price: 79, stock: 30, skuCode: 'MG-BLU' }] },

  // 数码
  { slug: 'bluetooth-speaker', category: 'tech', zh: '便携蓝牙音箱', en: 'Portable Bluetooth Speaker',
    zhDesc: 'IPX7 防水，户外也能大声唱', enDesc: 'IPX7 waterproof with room-filling sound',
    images: [374110],
    skus: [{ specName: '曜石黑', price: 399, stock: 28, skuCode: 'SP-BLK' }, { specName: '砂岩白', price: 399, stock: 22, skuCode: 'SP-WHT' }] },
  { slug: 'mechanical-keyboard', category: 'tech', zh: '机械键盘', en: 'Mechanical Keyboard',
    zhDesc: '热插拔轴体，客制化手感', enDesc: 'hot-swappable switches for a custom feel',
    images: [9020272],
    skus: [{ specName: '87 键茶轴', price: 459, stock: 20, skuCode: 'KB-87BR' }, { specName: '104 键红轴', price: 499, stock: 15, skuCode: 'KB-104RD' }] },
  { slug: 'magnetic-power-bank', category: 'tech', zh: '磁吸充电宝', en: 'Magnetic Power Bank',
    zhDesc: '10000mAh，磁吸随贴随充', enDesc: '10000mAh snap-on charging',
    images: [4072683],
    skus: [{ specName: '10000mAh 白', price: 249, stock: 40, skuCode: 'PB-MAG10' }] },
  { slug: 'webcam', category: 'tech', zh: '高清网络摄像头', en: 'HD Webcam',
    zhDesc: '1080P 自动对焦，会议更清晰', enDesc: '1080p autofocus for sharper calls',
    images: [40094748],
    skus: [{ specName: '1080P 黑', price: 229, stock: 32, skuCode: 'WC-1080' }] },

  // 穿戴
  { slug: 'canvas-tote', category: 'wear', zh: '厚帆布托特包', en: 'Canvas Tote Bag',
    zhDesc: '加厚帆布，装得下 15 寸电脑', enDesc: 'heavy canvas fits a 15-inch laptop',
    images: [17836626],
    skus: [{ specName: '本白', price: 129, stock: 35, skuCode: 'TG-NAT' }, { specName: '藏青', price: 129, stock: 28, skuCode: 'TG-NVY' }] },
  { slug: 'knit-beanie', category: 'wear', zh: '针织毛线帽', en: 'Knit Beanie',
    zhDesc: '柔软羊毛混纺，秋冬保暖', enDesc: 'soft wool blend for cold days',
    images: [7026766, 37484033],
    skus: [{ specName: '燕麦色', price: 89, stock: 40, skuCode: 'BN-OAT' }, { specName: '炭灰', price: 89, stock: 36, skuCode: 'BN-CHR' }] },
  { slug: 'leather-card-holder', category: 'wear', zh: '真皮卡包', en: 'Leather Card Holder',
    zhDesc: '头层牛皮，轻薄收纳', enDesc: 'full-grain leather in a slim profile',
    images: [4452393],
    skus: [{ specName: '棕色', price: 159, stock: 25, skuCode: 'WL-BRN' }, { specName: '黑色', price: 159, stock: 22, skuCode: 'WL-BLK' }] },
  { slug: 'silk-scarf', category: 'wear', zh: '真丝印花丝巾', en: 'Silk Print Scarf',
    zhDesc: '100% 桑蚕丝，轻盈垂坠', enDesc: '100% mulberry silk with a light drape',
    images: [36455711],
    skus: [{ specName: '碎花 90×90cm', price: 229, stock: 18, skuCode: 'SF-FLR' }] },

  // 香氛
  { slug: 'reed-diffuser', category: 'fragrance', zh: '藤条香薰', en: 'Reed Diffuser',
    zhDesc: '无火扩香，卧室持续留香', enDesc: 'flame-free fragrance for bedrooms',
    images: [7795656],
    skus: [{ specName: '白茶 150ml', price: 179, stock: 30, skuCode: 'RD-WHTEA' }, { specName: '雪松 150ml', price: 179, stock: 26, skuCode: 'RD-CEDAR' }] },
  { slug: 'perfume-spray', category: 'fragrance', zh: '淡香水喷雾', en: 'Eau de Parfum Spray',
    zhDesc: '清新木质调，日常通勤都合适', enDesc: 'fresh woody scent for daily wear',
    images: [15096784],
    skus: [{ specName: '50ml', price: 329, stock: 20, skuCode: 'PF-50' }, { specName: '100ml', price: 459, stock: 12, skuCode: 'PF-100' }] },
  { slug: 'soap-set', category: 'fragrance', zh: '手工皂礼盒', en: 'Handmade Soap Gift Set',
    zhDesc: '植物油脂冷制，温和不紧绷', enDesc: 'cold-process plant oils for gentle cleansing',
    images: [29548101],
    skus: [{ specName: '三块装', price: 99, stock: 40, skuCode: 'SP-SOAP3' }] },
  { slug: 'incense-set', category: 'fragrance', zh: '线香礼盒', en: 'Incense Stick Set',
    zhDesc: '天然木粉，附香插', enDesc: 'natural wood powder with a holder',
    images: [6512311],
    skus: [{ specName: '沉香 60 支', price: 139, stock: 24, skuCode: 'IN-AGAR' }] },

  // 户外
  { slug: 'enamel-camp-mug', category: 'outdoor', zh: '露营搪瓷杯', en: 'Enamel Camp Mug',
    zhDesc: '复古搪瓷，明火可用', enDesc: 'retro enamel finish, stove safe',
    images: [17942659, 20732898],
    skus: [{ specName: '军绿 350ml', price: 69, stock: 38, skuCode: 'MG-GRN' }, { specName: '米白 350ml', price: 69, stock: 34, skuCode: 'MG-CRM' }] },
  { slug: 'folding-chair', category: 'outdoor', zh: '折叠露营椅', en: 'Folding Camp Chair',
    zhDesc: '轻量铝合金，一键收纳', enDesc: 'lightweight aluminum with quick fold',
    images: [33707020],
    skus: [{ specName: '蓝色', price: 259, stock: 16, skuCode: 'CH-BLU' }, { specName: '卡其', price: 259, stock: 14, skuCode: 'CH-KHK' }] },
  { slug: 'trekking-poles', category: 'outdoor', zh: '碳纤维登山杖', en: 'Carbon Trekking Poles',
    zhDesc: '轻量伸缩，徒步更省力', enDesc: 'lightweight and adjustable for long hikes',
    images: [9159978],
    skus: [{ specName: '单支 110-130cm', price: 199, stock: 22, skuCode: 'TP-CARB' }] },
  { slug: 'picnic-blanket', category: 'outdoor', zh: '防水野餐垫', en: 'Waterproof Picnic Blanket',
    zhDesc: '底层防水，草地也能坐', enDesc: 'waterproof backing for grassy grounds',
    images: [8764287],
    skus: [{ specName: '格子 200×150cm', price: 149, stock: 30, skuCode: 'PB-CHK' }] },
];

const SEEDS = resolveSeedCredentials();

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const credentials = app.get(CredentialsService);
  const users = app.get(UsersRepository);
  const prisma = app.get(PrismaService);
  for (const s of SEEDS) {
    const existing = await users.findByEmail(s.email);
    if (existing) {
      // 不覆盖既有账号角色，避免 seed 意外把普通账号提权为管理员
      console.log(`[seed] ${s.email} 已存在，跳过（角色未改动）`);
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
    const firstSku = await prisma.productSku.findUnique({ where: { skuCode: p.skus[0].skuCode } });
    const imageData = p.images.map((id, sort) => ({ url: pexels(id), sort }));
    if (firstSku) {
      // 已存在商品只刷新图片，避免重复 seed 覆盖运营修改的价格/库存
      await prisma.productImage.deleteMany({ where: { productId: firstSku.productId } });
      await prisma.productImage.createMany({
        data: imageData.map((image) => ({ ...image, productId: firstSku.productId })),
      });
      console.log(`[seed] 商品 ${p.slug} 图片已刷新`);
      continue;
    }
    const cat = await prisma.category.findUnique({ where: { slug: p.category } });
    await prisma.product.create({
      data: {
        categoryId: cat!.id,
        nameI18n: { zh: p.zh, en: p.en },
        descriptionI18n: { zh: p.zhDesc, en: p.enDesc },
        status: 'ON_SALE',
        images: { create: imageData },
        skus: { create: p.skus },
      },
    });
    console.log(`[seed] 商品 ${p.slug} 创建`);
  }

  // 演示订单（幂等判重用 orderNo）
  const DEMO_ORDERS = [
    { orderNo: 'GM-DEMO-PENDING', status: 'PENDING_PAYMENT' as const, sku: 'BD-C-18', qty: 1, note: '待付款演示单' },
    { orderNo: 'GM-DEMO-CANCELLED', status: 'CANCELLED' as const, sku: 'CD-2003', qty: 2, note: '已取消演示单（库存已回滚）' },
    { orderNo: 'GM-DEMO-COMPLETED', status: 'COMPLETED' as const, sku: 'HP-BLK', qty: 1, note: '已完成演示单' },
  ];
  const demoEmail = SEEDS.find((item) => item.role === 'CUSTOMER')!.email;
  const demo = await users.findByEmail(demoEmail);
  if (demo) {
    const addr = await prisma.address.upsert({
      where: { id: 'demo-addr-1' },
      update: {},
      create: {
        id: 'demo-addr-1', userId: demo.id, receiverName: '演示用户', phone: '13800138000',
        province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号', isDefault: true,
      },
    });
    for (const o of DEMO_ORDERS) {
      const exists = await prisma.order.findUnique({ where: { orderNo: o.orderNo } });
      if (exists) continue;
      const sku = await prisma.productSku.findUnique({ where: { skuCode: o.sku }, include: { product: true } });
      if (!sku) continue;
      const now = new Date();
      const terminal = o.status !== 'PENDING_PAYMENT';
      await prisma.order.create({
        data: {
          orderNo: o.orderNo, userId: demo.id, addressSnapshot: toSafeAddressSnapshot(addr) as unknown as object,
          totalAmount: Number(sku.price) * o.qty, status: o.status,
          cancelDeadline: terminal ? null : new Date(now.getTime() + 30 * 60_000),
          createdAt: new Date(now.getTime() - 3 * 24 * 3600_000),
          paidAt: o.status === 'COMPLETED' ? new Date(now.getTime() - 2 * 24 * 3600_000) : null,
          shippedAt: o.status === 'COMPLETED' ? new Date(now.getTime() - 24 * 3600_000) : null,
          completedAt: o.status === 'COMPLETED' ? now : null,
          items: {
            create: [{
              skuId: sku.id, productId: sku.productId,
              productNameSnapshot: (sku.product.nameI18n as unknown as { zh: string }).zh,
              skuSpecSnapshot: sku.specName, priceSnapshot: sku.price, quantity: o.qty,
              imageUrlSnapshot: null,
            }],
          },
          history: {
            create: [
              { fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'SYSTEM', note: 'seed' },
              ...(o.status === 'CANCELLED'
                ? [{ fromStatus: 'PENDING_PAYMENT' as const, toStatus: 'CANCELLED' as const, operator: 'SYSTEM' as const, note: o.note }]
                : []),
              ...(o.status === 'COMPLETED'
                ? [
                    { fromStatus: 'PENDING_PAYMENT' as const, toStatus: 'PAID' as const, operator: 'SYSTEM' as const, note: 'seed' },
                    { fromStatus: 'PAID' as const, toStatus: 'SHIPPED' as const, operator: 'ADMIN' as const, note: 'seed' },
                    { fromStatus: 'SHIPPED' as const, toStatus: 'COMPLETED' as const, operator: 'USER' as const, note: o.note },
                  ]
                : []),
            ],
          },
        },
      });
      console.log(`[seed] 演示订单 ${o.orderNo} 创建`);
    }
  }
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
