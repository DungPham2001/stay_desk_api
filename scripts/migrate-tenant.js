#!/usr/bin/env node
'use strict';
/**
 * Chuyển DB StayDesk một cơ sở → nhiều cơ sở (chạy một lần, chạy lại an toàn):
 *  1. Mỗi tài khoản chưa có shopId → shopId = id quản trị viên đầu tiên (chủ của cơ sở hiện có)
 *  2. Mọi bản ghi nghiệp vụ chưa có shopId → gắn shopId đó
 *  3. Cấu hình `shop|rules|policy|bankInfo` → `<shopId>|<key>`; bộ đếm `stay|booking` → `<shopId>|…`; nhắc đã xong → `<shopId>|<key>`
 *  4. Đồng bộ index: bỏ unique cũ (số phòng, mã lượt…) toàn DB, thay bằng unique theo từng cơ sở
 *
 *   npm run db:migrate-tenant
 */
const mongoose = require('mongoose');
const db = require('../src/config/db');
const M = require('../src/models');
const { SHARED } = require('../src/models/base');

(async () => {
  const conn = await db.connect();
  console.log(`→ Database: ${conn.name} @ ${conn.host}`);
  const accounts = conn.db.collection('accounts');
  const first = await accounts.find({}).sort({ createdAt: 1, _id: 1 }).limit(1).next();
  if (!first) { console.log('• Chưa có tài khoản nào – không cần chuyển'); return db.mongoose.disconnect(); }
  const owner = first.shopId || first._id;
  const a = await accounts.updateMany({ shopId: { $exists: false } }, { $set: { shopId: owner } });
  console.log(`✓ Tài khoản gắn cơ sở: ${a.modifiedCount}`);

  let total = 0;
  for (const name of mongoose.modelNames()) {
    if (SHARED.has(name) || name === 'ReminderDone') continue;
    const col = mongoose.model(name).collection;
    const r = await col.updateMany({ $or: [{ shopId: { $exists: false } }, { shopId: null }] }, { $set: { shopId: owner } });
    if (r.modifiedCount) console.log(`  ${col.collectionName.padEnd(18)} ${r.modifiedCount}`);
    total += r.modifiedCount;
  }
  console.log(`✓ Bản ghi nghiệp vụ gắn cơ sở: ${total}`);

  const moveIds = async (col, filter, map) => {
    const rows = await col.find(filter).toArray();
    for (const d of rows) {
      const { _id, ...rest } = d;
      const nid = map(_id);
      await col.updateOne({ _id: nid }, { $setOnInsert: { ...rest, ...(map.extra || {}) } }, { upsert: true });
      await col.deleteOne({ _id });
    }
    return rows.length;
  };
  const settings = conn.db.collection('settings');
  await settings.deleteOne({ _id: 'bootstrap' });
  const ns = await moveIds(settings, { _id: { $in: ['shop', 'rules', 'policy', 'bankInfo'] } }, (k) => `${owner}|${k}`);
  const nc = await moveIds(conn.db.collection('counters'), { _id: { $in: ['stay', 'booking'] } }, (k) => `${owner}|${k}`);
  const rmap = (k) => `${owner}|${k}`;
  rmap.extra = { shopId: owner };
  const nr = await moveIds(conn.db.collection('reminderdone'), { _id: { $not: /\|/ } }, rmap);
  console.log(`✓ Cấu hình: ${ns}, bộ đếm: ${nc}, nhắc đã xong: ${nr}`);

  for (const name of mongoose.modelNames()) {
    const Model = mongoose.model(name);
    await Model.createCollection().catch(() => {});
    const dropped = await Model.syncIndexes();
    if (dropped?.length) console.log(`  ${Model.collection.collectionName.padEnd(18)} bỏ index cũ: ${dropped.join(', ')}`);
  }
  console.log('✓ Index đã đồng bộ (unique theo từng cơ sở)');
  await db.mongoose.disconnect();
})().catch(async (e) => { console.error(e); await db.mongoose.disconnect().catch(() => {}); process.exit(1); });
