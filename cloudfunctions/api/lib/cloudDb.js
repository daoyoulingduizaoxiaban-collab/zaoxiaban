// 微信云数据库转接：把 app.js 用的简单查询语法翻成云开发的查询。
// 语法（与 local-server/memoryDb.js 一致）：
//   { field: value }                    等于（field 可用 a.b 点号；阵列栏位 = 包含）
//   { field: { $in: [..] } }            属于
//   { field: { $ne: v } }               不等于
//   { field: { $contains: v } }         阵列包含
//   { field: { $regex: 'text' } }       包含文字（不分大小写）
//   { $or: [where, ...] } / { $and: [where, ...] }

const BATCH = 100;

const createCloudDb = (cloud) => {
  const db = cloud.database();
  const _ = db.command;

  const escapeRegExp = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const translateValue = (v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('$in' in v) return _.in(v.$in);
      if ('$ne' in v) return _.neq(v.$ne);
      if ('$contains' in v) return v.$contains; // 阵列栏位以单值比对即为「包含」
      if ('$regex' in v) return db.RegExp({ regexp: escapeRegExp(v.$regex), options: 'i' });
    }
    return v;
  };

  const translate = (where = {}) => {
    const parts = [];
    const plain = {};
    Object.keys(where).forEach((key) => {
      // 空阵列的 and/or 云端会报错：$and 空＝不限制；$or 空＝不加条件
      if (key === '$or') { if (where.$or.length) parts.push(_.or(where.$or.map(translate))); } else if (key === '$and') { if (where.$and.length) parts.push(_.and(where.$and.map(translate))); }
      else plain[key] = translateValue(where[key]);
    });
    if (Object.keys(plain).length) parts.unshift(plain);
    if (!parts.length) return {};
    return parts.length === 1 ? parts[0] : _.and(parts);
  };

  // 物件值用 _.set 整个取代，否则云开发会做深层合并，残留旧栏位。
  const toPatch = patch => Object.keys(patch).reduce((acc, key) => {
    const v = patch[key];
    acc[key] = v && typeof v === 'object' && !Array.isArray(v) ? _.set(v) : v;
    return acc;
  }, {});

  const isMissingCollection = err => /not exist|-502005/i.test(String((err && (err.errMsg || err.message)) || ''));

  // 集合还没建（全新环境）时，读取视为空，不当错误。
  const orEmpty = async (task, empty) => {
    try {
      return await task();
    } catch (err) {
      if (isMissingCollection(err)) return empty;
      throw err;
    }
  };

  const find = (coll, where, { orderBy, skip = 0, limit = BATCH } = {}) => orEmpty(async () => {
    let q = db.collection(coll).where(translate(where));
    if (orderBy) q = q.orderBy(orderBy[0], orderBy[1]);
    if (skip) q = q.skip(skip);
    const res = await q.limit(limit).get();
    return res.data;
  }, []);

  return {
    async get(coll, id) {
      if (!id) return null;
      try {
        const res = await db.collection(coll).doc(id).get();
        return res.data || null;
      } catch (err) {
        return null; // 文件不存在时云开发会抛错
      }
    },
    find,
    async findAll(coll, where) {
      const out = [];
      for (let skip = 0; ; skip += BATCH) {
        const rows = await find(coll, where, { orderBy: ['_id', 'asc'], skip, limit: BATCH });
        out.push(...rows);
        if (rows.length < BATCH) return out;
      }
    },
    count(coll, where) {
      return orEmpty(async () => (await db.collection(coll).where(translate(where)).count()).total, 0);
    },
    async add(coll, doc) {
      try {
        await db.collection(coll).add({ data: doc });
      } catch (err) {
        // 首次使用时集合还不存在：建好再写一次（免去手动到控制台建集合）。
        if (!isMissingCollection(err)) throw err;
        await db.createCollection(coll);
        await db.collection(coll).add({ data: doc });
      }
      return doc._id;
    },
    async update(coll, id, patch) {
      await db.collection(coll).doc(id).update({ data: toPatch(patch) });
    },
    async updateMany(coll, where, patch) {
      await db.collection(coll).where(translate(where)).update({ data: toPatch(patch) });
    },
  };
};

module.exports = { createCloudDb };
