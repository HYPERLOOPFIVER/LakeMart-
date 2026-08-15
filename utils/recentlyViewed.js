import AsyncStorage from '@react-native-async-storage/async-storage';

export const RECENTLY_VIEWED_KEY = 'recentlyViewed';
const MAX_RECENTLY_VIEWED = 5;

export const loadRecentlyViewed = async () => {
  try {
    const stored = await AsyncStorage.getItem(RECENTLY_VIEWED_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    console.error('Error loading recently viewed items:', error);
    return [];
  }
};

// Moves the product to the front of the list, keeping it capped and de-duplicated.
export const addRecentlyViewed = (products, product) => {
  const viewed = (products || []).filter((item) => item && item.id !== product.id);
  return [product, ...viewed].slice(0, MAX_RECENTLY_VIEWED);
};

export const saveRecentlyViewed = async (products) => {
  try {
    await AsyncStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(products));
  } catch (error) {
    console.error('Error saving recently viewed items:', error);
  }
};
