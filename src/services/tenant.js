'use strict';
/**
 * Nhiều cơ sở (multi-tenant). Mỗi nhà nghỉ sở hữu phòng, lượt ở, tiền... riêng. Id của cơ sở = id tài khoản đầu tiên
 * (`account.shopId`). Cơ sở của request đi trong AsyncLocalStorage; plugin `models/tenantPlugin.js` tự thêm nó vào
 * MỌI truy vấn và MỌI bản ghi mới của các collection thuộc cơ sở → code không thể đọc/ghi dữ liệu cơ sở khác.
 * `shopId` không bao giờ lấy từ client.
 */
const { AsyncLocalStorage } = require('node:async_hooks');

const als = new AsyncLocalStorage();

/** Chạy fn dưới danh nghĩa cơ sở shopId (null = không lọc, chỉ cho tác vụ hệ thống) */
const run = (shopId, fn) => als.run({ shopId: shopId || null, tz: null }, fn);
const unscoped = (fn) => run(null, fn);
const current = () => als.getStore()?.shopId || null;
/** Múi giờ của cơ sở hiện tại (dùng khi serialize JSON) */
const tz = () => als.getStore()?.tz || null;
const setTz = (value) => { const s = als.getStore(); if (s) s.tz = value; };

/** Bắt buộc có cơ sở – dùng ở nơi ghi khóa/bộ đếm theo cơ sở */
function require_() {
  const s = current();
  if (!s) throw new Error('tenant context missing');
  return s;
}

module.exports = { run, unscoped, current, tz, setTz, require: require_ };
