'use strict';
/** Thao tác cấp cơ sở: xóa toàn bộ dữ liệu một cơ sở (khi quản trị viên cuối cùng xóa tài khoản). */
const mongoose = require('mongoose');
const models = require('../models');
const { SHARED } = require('../models/base');
const tenant = require('./tenant');

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Xóa thật mọi dữ liệu thuộc shopId: dữ liệu nghiệp vụ, cấu hình, bộ đếm, tài khoản, phiên */
async function purgeShop(shopId) {
  if (!shopId) throw new Error('purgeShop: shopId required');
  await tenant.unscoped(async () => {
    const accountIds = (await models.Account.find({ shopId }).select('_id').lean()).map((a) => a._id);
    for (const name of mongoose.modelNames()) {
      if (SHARED.has(name)) continue;
      const M = mongoose.model(name);
      if (M.schema.path('shopId')) await M.deleteMany({ shopId });
    }
    const prefix = { $regex: `^${escapeRe(shopId)}\\|` };
    await models.Setting.deleteMany({ _id: prefix });
    await models.Counter.deleteMany({ _id: prefix });
    await models.Session.deleteMany({ accountId: { $in: accountIds } });
    await models.PasswordReset.deleteMany({ accountId: { $in: accountIds } });
    await models.Idempotency.deleteMany({ _id: { $in: accountIds.map((id) => new RegExp(`^${escapeRe(id)}:`)) } });
    await models.Account.deleteMany({ shopId });
  });
}

/** Mọi shopId đang có (cho tác vụ định kỳ) */
const allShopIds = () => models.Account.distinct('shopId');

module.exports = { purgeShop, allShopIds };
