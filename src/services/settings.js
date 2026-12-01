'use strict';
const { Setting } = require('../models');
const tenant = require('./tenant');
const config = require('../config');

const DEFAULT_RULES = {
  minHours: 1,
  graceMin: 10,
  roundHalf: false,
  capHours: 6,
  roundTo: 1000,
  cleanBuffer: 30,
  holdMin: 60,
  overdueWarn: 15,
  depositDefault: 0,
  retainDays: 0,
  checkInMin: 840,
  checkOutMin: 720,
  timezone: config.defaultTz,
  dayCloseMin: 0,
  // Bổ sung (mục 8 – điểm cần thống nhất)
  reopenHours: 24, // Thời hạn mở lại phiếu
  blockCloseOnUnpaid: false, // true = chặn đóng ca khi còn lượt quá giờ chưa thu
  dirtyWarnMin: 60, // Nhắc phòng chờ dọn quá lâu
  checkoutLeadMin: 15, // Nhắc trước giờ trả phòng
  bookingLeadMin: 30, // Nhắc trước giờ khách đến
  bigDiscountPct: 30,
  bigDiscountAmt: 200000,
};

const DEFAULTS = {
  shop: { name: '', desc: '', phone: '', address: '', rep: '', bizReg: '' },
  rules: DEFAULT_RULES,
  policy: { text: '' },
  bankInfo: null,
};

const cache = new Map();
const TTL = 30 * 1000;
/** Múi giờ của cơ sở trong request hiện tại (đồng bộ, dùng khi serialize JSON) */
const currentTz = () => tenant.tz() || config.defaultTz;
/** _id của cấu hình = `<shopId>|<key>` (mỗi cơ sở một bộ) */
const docId = (key) => `${tenant.require()}|${key}`;

async function get(key) {
  const id = docId(key);
  const c = cache.get(id);
  if (c && c.exp > Date.now()) {
    if (key === 'rules') tenant.setTz(c.value.timezone);
    return c.value;
  }
  const doc = await Setting.findById(id).lean();
  let value = doc ? doc.value : DEFAULTS[key];
  if (key === 'rules') { value = { ...DEFAULT_RULES, ...(value || {}) }; tenant.setTz(value.timezone || config.defaultTz); }
  cache.set(id, { value, exp: Date.now() + TTL, updatedAt: doc?.updatedAt });
  return value;
}

async function getDoc(key) {
  const value = await get(key);
  const c = cache.get(docId(key));
  return { value, updatedAt: c?.updatedAt || null };
}

async function set(key, value) {
  const id = docId(key);
  const doc = await Setting.findByIdAndUpdate(id, { $set: { value } }, { upsert: true, new: true }).lean();
  cache.delete(id);
  return doc.value;
}

const getRules = () => get('rules');

/** Khởi tạo cơ sở mới (gọi trong tenant.run của cơ sở đó) */
async function initShop({ name = '', phone = '', address = '', rep = '' } = {}) {
  await set('shop', { name, desc: '', phone, address, rep, bizReg: '' });
  await set('rules', { ...DEFAULT_RULES });
  await set('policy', { text: '' });
}

module.exports = { get, getDoc, set, getRules, initShop, currentTz, DEFAULT_RULES, DEFAULTS };
