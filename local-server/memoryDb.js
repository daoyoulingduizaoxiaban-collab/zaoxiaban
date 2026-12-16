// 本地资料库：语法与 cloudfunctions/api/lib/cloudDb.js 相同，资料放记忆体，
// 给了 file 就每次写入后存成 JSON（放在专案目录外，避免触发开发者工具重新编译）。
const fs = require('fs');
const path = require('path');

const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

const getPath = (doc, key) => key.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc);

const matchValue = (actual, cond) => {
  if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
    if ('$in' in cond) return Array.isArray(actual) ? actual.some(a => cond.$in.includes(a)) : cond.$in.includes(actual);
    if ('$ne' in cond) return actual !== cond.$ne;
    if ('$contains' in cond) return Array.isArray(actual) && actual.includes(cond.$contains);
    if ('$regex' in cond) return typeof actual === 'string' && actual.toLowerCase().includes(String(cond.$regex).toLowerCase());
  }
  if (Array.isArray(actual)) return actual.includes(cond);
  return actual === cond;
};

const matches = (doc, where = {}) => Object.keys(where).every((key) => {
  if (key === '$or') return where.$or.some(w => matches(doc, w));
  if (key === '$and') return where.$and.every(w => matches(doc, w));
  return matchValue(getPath(doc, key), where[key]);
});

const compare = (a, b) => {
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return a < b ? -1 : 1;
};

const createMemoryDb = ({ file } = {}) => {
  let data = {};
  if (file && fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
  };
  const coll = name => (data[name] = data[name] || []);

  const find = async (name, where, { orderBy, skip = 0, limit = 100 } = {}) => {
    let rows = coll(name).filter(d => matches(d, where));
    if (orderBy) {
      const [field, dir] = orderBy;
      rows = rows.slice().sort((a, b) => compare(getPath(a, field), getPath(b, field)) * (dir === 'desc' ? -1 : 1));
    }
    return clone(rows.slice(skip, skip + limit));
  };

  return {
    async get(name, id) {
      return clone(coll(name).find(d => d._id === id) || null);
    },
    find,
    async findAll(name, where) {
      return clone(coll(name).filter(d => matches(d, where)));
    },
    async count(name, where) {
      return coll(name).filter(d => matches(d, where)).length;
    },
    async add(name, doc) {
      if (coll(name).some(d => d._id === doc._id)) throw new Error(`duplicate _id ${doc._id}`);
      coll(name).push(clone(doc));
      save();
      return doc._id;
    },
    async update(name, id, patch) {
      const doc = coll(name).find(d => d._id === id);
      if (!doc) throw new Error(`document not found ${name}/${id}`);
      Object.assign(doc, clone(patch));
      save();
    },
    async updateMany(name, where, patch) {
      coll(name).filter(d => matches(d, where)).forEach(d => Object.assign(d, clone(patch)));
      save();
    },
    reset() {
      data = {};
      save();
    },
    dump: () => clone(data),
  };
};

module.exports = { createMemoryDb, matches };
