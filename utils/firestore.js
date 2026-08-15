import { collection, doc, documentId, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../Firebase';

const IN_QUERY_LIMIT = 10;

export const getUserData = async (userId) => {
  const userDoc = await getDoc(doc(db, 'users', userId));
  return userDoc.exists() ? { id: userDoc.id, ...userDoc.data() } : null;
};

export const getShopData = async (shopId) => {
  if (!shopId) return null;
  try {
    const shopSnap = await getDoc(doc(db, 'shops', shopId));
    return shopSnap.exists() ? shopSnap.data() : null;
  } catch (error) {
    console.error(`Error fetching shop ${shopId} details:`, error);
    return null;
  }
};

export const UNKNOWN_SHOP_NAME = 'Unknown Shop';

export const getShopName = async (shopId) => {
  const shop = await getShopData(shopId);
  return shop?.name || UNKNOWN_SHOP_NAME;
};

// Firestore caps `in` queries at 10 values, so ids are fetched in batches.
export const fetchProductsByIds = async (productIds) => {
  const productsById = {};

  for (let i = 0; i < productIds.length; i += IN_QUERY_LIMIT) {
    const batchIds = productIds.slice(i, i + IN_QUERY_LIMIT);
    if (batchIds.length === 0) continue;

    const productsSnap = await getDocs(
      query(collection(db, 'products'), where(documentId(), 'in', batchIds))
    );

    productsSnap.forEach((productDoc) => {
      productsById[productDoc.id] = { id: productDoc.id, ...productDoc.data() };
    });
  }

  return productsById;
};
