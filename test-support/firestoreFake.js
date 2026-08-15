/**
 * A tiny in-memory stand-in for the `firebase/firestore` API surface used by the
 * app. Documents live in a flat map keyed by their slash separated path, e.g.
 * `carts/user-1` or `users/user-1/orders/o1`, so tests can seed and assert on
 * data directly.
 */

const store = {};
const batches = [];
const options = { failGetDocs: false, failCommit: false };

let idCounter = 0;
const nextId = () => `generated-${++idCounter}`;

const DOCUMENT_ID = '__name__';

const resetStore = (seed = {}, overrides = {}) => {
  Object.keys(store).forEach((key) => delete store[key]);
  Object.entries(seed).forEach(([path, value]) => {
    store[path] = value;
  });
  batches.length = 0;
  options.failGetDocs = overrides.failGetDocs ?? false;
  options.failCommit = overrides.failCommit ?? false;
};

const collection = (_db, ...segments) => ({
  __type: 'collection',
  path: segments.join('/'),
});

const doc = (parent, ...segments) => {
  if (parent && parent.__type === 'collection') {
    const id = segments[0] ?? nextId();
    return { __type: 'doc', id, path: `${parent.path}/${id}` };
  }
  const id = segments[segments.length - 1];
  return { __type: 'doc', id, path: segments.join('/') };
};

const where = (field, op, value) => ({ __type: 'where', field, op, value });
const limit = (count) => ({ __type: 'limit', count });
const orderBy = (field, direction) => ({ __type: 'orderBy', field, direction });
const documentId = () => DOCUMENT_ID;
const increment = (by) => ({ __increment: by });

const query = (ref, ...constraints) => ({
  __type: 'query',
  ref: ref.__type === 'query' ? ref.ref : ref,
  constraints: [...(ref.constraints || []), ...constraints],
});

const snapshot = (id, data) => ({
  id,
  exists: () => data !== undefined,
  data: () => data,
});

const matches = (id, data, constraint) => {
  if (constraint.__type !== 'where') return true;
  const actual = constraint.field === DOCUMENT_ID ? id : data?.[constraint.field];
  switch (constraint.op) {
    case '==':
      return actual === constraint.value;
    case 'in':
      return constraint.value.includes(actual);
    default:
      throw new Error(`Unsupported where operator: ${constraint.op}`);
  }
};

const getDoc = async (ref) => snapshot(ref.id, store[ref.path]);

const getDocs = async (target) => {
  if (options.failGetDocs) throw new Error('firestore unavailable');

  const ref = target.__type === 'query' ? target.ref : target;
  const constraints = target.constraints || [];
  const prefix = `${ref.path}/`;

  let docs = Object.entries(store)
    .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
    .map(([path, data]) => ({ id: path.slice(prefix.length), data }))
    .filter(({ id, data }) => constraints.every((constraint) => matches(id, data, constraint)))
    .map(({ id, data }) => snapshot(id, data));

  const limitConstraint = constraints.find((constraint) => constraint.__type === 'limit');
  if (limitConstraint) docs = docs.slice(0, limitConstraint.count);

  return { docs, empty: docs.length === 0, forEach: (callback) => docs.forEach(callback) };
};

const applyIncrements = (existing = {}, updates) =>
  Object.fromEntries(
    Object.entries(updates).map(([key, value]) =>
      value && value.__increment !== undefined
        ? [key, (existing[key] || 0) + value.__increment]
        : [key, value]
    )
  );

const setDoc = async (ref, data) => {
  store[ref.path] = { ...data };
};

const updateDoc = async (ref, updates) => {
  if (store[ref.path] === undefined) throw new Error(`No document to update at ${ref.path}`);
  store[ref.path] = { ...store[ref.path], ...applyIncrements(store[ref.path], updates) };
};

const addDoc = async (collectionRef, data) => {
  const ref = doc(collectionRef);
  store[ref.path] = { ...data };
  return ref;
};

const deleteDoc = async (ref) => {
  delete store[ref.path];
};

const writeBatch = () => {
  const operations = [];
  const batch = {
    operations,
    set: (ref, data) => operations.push({ type: 'set', ref, data }),
    update: (ref, data) => operations.push({ type: 'update', ref, data }),
    delete: (ref) => operations.push({ type: 'delete', ref }),
    commit: async () => {
      if (options.failCommit) throw new Error('commit failed');
      operations.forEach(({ type, ref, data }) => {
        if (type === 'set') store[ref.path] = { ...data };
        if (type === 'update') {
          store[ref.path] = { ...store[ref.path], ...applyIncrements(store[ref.path], data) };
        }
        if (type === 'delete') delete store[ref.path];
      });
    },
  };
  batches.push(batch);
  return batch;
};

const firestoreFake = {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  limit,
  orderBy,
  documentId,
  increment,
};

module.exports = { firestoreFake, store, batches, resetStore };
