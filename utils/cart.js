import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../Firebase';
import { fetchProductsByIds } from './firestore';

export const cartDocRef = (userId) => doc(db, 'carts', userId);

export const emptyCartPayload = () => ({
  items: [],
  updatedAt: new Date(),
  total: 0,
});

export const calculateCartTotal = (items) =>
  (items || []).reduce((sum, item) => sum + ((item?.price || 0) * (item?.quantity || 0)), 0);

export const getCartItemCount = (cartItems) =>
  (cartItems || []).reduce((total, item) => total + (item?.quantity || 0), 0);

export const getCartSubtotal = (cartItems) =>
  (cartItems || []).reduce(
    (total, item) => total + ((item?.product?.price || 0) * (item?.quantity || 0)),
    0
  );

// Reads the raw cart items, creating the cart document the first time it is used.
export const loadCartItems = async (userId) => {
  const cartRef = cartDocRef(userId);
  const cartSnap = await getDoc(cartRef);

  if (!cartSnap.exists()) {
    await setDoc(cartRef, { ...emptyCartPayload(), createdAt: new Date() });
    return [];
  }

  return [...(cartSnap.data().items || [])];
};

export const saveCartItems = async (userId, items) => {
  const cleanItems = (items || []).filter(Boolean);
  await setDoc(
    cartDocRef(userId),
    { items: cleanItems, updatedAt: new Date(), total: calculateCartTotal(cleanItems) },
    { merge: true }
  );
  return cleanItems;
};

export const clearCart = (userId) => setDoc(cartDocRef(userId), emptyCartPayload(), { merge: true });

const MISSING_PRODUCT = { name: 'Product not found', price: 0, imageUrl: '/placeholder.jpg' };

// Joins the cart's stored items with their current product documents.
export const loadCartWithProducts = async (userId) => {
  const items = await loadCartItems(userId);

  const validItems = items.filter(
    (item) => item && item.productId && typeof item.quantity === 'number'
  );

  if (validItems.length === 0) return [];

  const productsById = await fetchProductsByIds(validItems.map((item) => item.productId));

  return validItems.map((item) => ({
    ...item,
    product: productsById[item.productId] || { ...MISSING_PRODUCT, id: item.productId },
  }));
};
