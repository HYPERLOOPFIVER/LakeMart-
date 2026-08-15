import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';
import * as Location from 'expo-location';
import Home from '../Home';
import { auth } from '../Firebase';
import { store, resetStore, batches } from '../test-support/firestoreFake';

const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate };

jest.mock('../Firebase', () => ({
  db: { name: 'test-db' },
  auth: { onAuthStateChanged: jest.fn(), currentUser: null },
}));
jest.mock('firebase/firestore', () => require('../test-support/firestoreFake').firestoreFake);
jest.mock('react-native-toast-message', () => ({ show: jest.fn(), hide: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));

const PRODUCTS = {
  'products/p1': {
    name: 'Whole Milk',
    description: 'Fresh dairy milk',
    category: 'dairy',
    price: 60,
    imageUrl: 'https://img/milk.png',
    tags: ['breakfast'],
    trending: true,
    shopId: 'shop-1',
  },
  'products/p2': {
    name: 'Bananas',
    description: 'Sweet fruit',
    category: 'fruits',
    price: 40,
    imageUrl: 'https://img/banana.png',
    tags: ['snack'],
  },
};

const signIn = (uid = 'user-1') => {
  auth.currentUser = { uid, email: 'user@example.com', displayName: 'Ada' };
  auth.onAuthStateChanged.mockImplementation((callback) => {
    callback(auth.currentUser);
    return jest.fn();
  });
};

const signOut = () => {
  auth.currentUser = null;
  auth.onAuthStateChanged.mockImplementation((callback) => {
    callback(null);
    return jest.fn();
  });
};

const renderHome = async () => {
  const utils = render(<Home />);
  await waitFor(() => expect(screen.getByText('All Products')).toBeTruthy());
  return utils;
};

const openCart = () => fireEvent.press(screen.getByTestId('home-cart-button'));

describe('Home', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetStore(PRODUCTS);
    AsyncStorage.getItem.mockResolvedValue(null);
    global.fetch = jest.fn();
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    signIn();
  });

  describe('catalogue', () => {
    it('renders products and trending products from firestore', async () => {
      await renderHome();

      expect(screen.getByText('Trending Now')).toBeTruthy();
      expect(screen.getAllByText('Whole Milk').length).toBeGreaterThan(0);
      expect(screen.getByText('Bananas')).toBeTruthy();
      expect(screen.getByText('₹40')).toBeTruthy();
    });

    it('filters products by category and clears the filter again', async () => {
      await renderHome();

      fireEvent.press(screen.getByText('Fruits'));

      // The category tile and the section heading both read "Fruits" once filtered.
      await waitFor(() => expect(screen.getAllByText('Fruits')).toHaveLength(2));
      expect(screen.queryByText('Whole Milk')).toBeNull();

      fireEvent.press(screen.getByText('Clear Filter'));

      await waitFor(() => expect(screen.getByText('All Products')).toBeTruthy());
      expect(screen.getAllByText('Whole Milk').length).toBeGreaterThan(0);
    });

    it('shows an empty state when firestore has no products', async () => {
      resetStore({});

      render(<Home />);

      expect(await screen.findByText('No products found')).toBeTruthy();
    });

    it('keeps rendering when the product query fails', async () => {
      resetStore({}, { failGetDocs: true });

      render(<Home />);

      expect(await screen.findByText('No products found')).toBeTruthy();
      expect(console.error).toHaveBeenCalled();
    });

    it('records viewed products in storage, most recent first', async () => {
      await renderHome();

      fireEvent.press(screen.getByText('Bananas'));

      expect(mockNavigate).toHaveBeenCalledWith('ProductDetail', {
        product: expect.objectContaining({ id: 'p2' }),
      });
      const [key, value] = AsyncStorage.setItem.mock.calls.at(-1);
      expect(key).toBe('recentlyViewed');
      expect(JSON.parse(value)).toEqual([expect.objectContaining({ id: 'p2' })]);
    });
  });

  describe('search', () => {
    const openSearch = () =>
      fireEvent.press(screen.getByText('Search for groceries, vegetables...'));

    it('matches products by name', async () => {
      await renderHome();
      openSearch();

      fireEvent.changeText(screen.getByPlaceholderText('Search for groceries, vegetables...'), 'milk');

      await waitFor(() => expect(screen.getByText('Results for "milk"')).toBeTruthy());
      // ₹40 is the price of the only other product, so the grid holds milk alone.
      expect(screen.queryByText('₹40')).toBeNull();
    });

    it('matches products by description and by tag', async () => {
      await renderHome();
      openSearch();
      const input = screen.getByPlaceholderText('Search for groceries, vegetables...');

      fireEvent.changeText(input, 'sweet fruit');
      await waitFor(() => expect(screen.getByText('Results for "sweet fruit"')).toBeTruthy());
      expect(screen.getByText('₹40')).toBeTruthy();

      fireEvent.changeText(input, 'breakfast');
      await waitFor(() => expect(screen.getByText('Results for "breakfast"')).toBeTruthy());
      expect(screen.getAllByText('Whole Milk').length).toBeGreaterThan(0);
      expect(screen.queryByText('₹40')).toBeNull();
    });

    it('saves a submitted search term to the user history', async () => {
      await renderHome();
      openSearch();

      fireEvent.changeText(screen.getByPlaceholderText('Search for groceries, vegetables...'), 'rice');
      fireEvent.press(screen.getByText('Search for "rice"'));

      await waitFor(() =>
        expect(
          Object.entries(store).some(
            ([path, value]) =>
              path.startsWith('users/user-1/searchHistory/') && value.query === 'rice'
          )
        ).toBe(true)
      );
    });

    it('applies a popular search term', async () => {
      await renderHome();
      openSearch();

      fireEvent.press(screen.getByText('Milk'));

      await waitFor(() => expect(screen.getByText('Results for "Milk"')).toBeTruthy());
    });

    it('resets the search from the empty state', async () => {
      await renderHome();
      openSearch();

      fireEvent.changeText(
        screen.getByPlaceholderText('Search for groceries, vegetables...'),
        'nothing matches this'
      );
      await screen.findByText('No products found');

      fireEvent.press(screen.getByText('Reset Search'));

      await waitFor(() => expect(screen.getByText('All Products')).toBeTruthy());
    });
  });

  describe('cart', () => {
    it('asks a signed out visitor to log in before adding to the cart', async () => {
      signOut();
      await renderHome();

      fireEvent.press(screen.getAllByText('Add')[0]);

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Please log in to add items to cart' })
        )
      );
      expect(mockNavigate).toHaveBeenCalledWith('Login');
    });

    it('adds a product to the cart and keeps the cart total in sync', async () => {
      await renderHome();

      fireEvent.press(screen.getAllByText('Add')[0]);

      await waitFor(() =>
        expect(store['carts/user-1']).toEqual(
          expect.objectContaining({
            items: [expect.objectContaining({ productId: 'p1', quantity: 1, price: 60 })],
            total: 60,
          })
        )
      );
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Whole Milk added to cart' })
      );
    });

    it('increments the quantity when the product is already in the cart', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 1, price: 60, name: 'Whole Milk' }],
        total: 60,
      };
      await renderHome();

      fireEvent.press(screen.getAllByText('Add')[0]);

      await waitFor(() => expect(store['carts/user-1'].total).toBe(120));
      expect(store['carts/user-1'].items[0].quantity).toBe(2);
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Added another Whole Milk to cart' })
      );
    });

    it('shows the cart badge and a priced breakdown in the cart modal', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 2, price: 60, name: 'Whole Milk' }],
        total: 120,
      };
      await renderHome();

      expect(within(await screen.findByTestId('home-cart-badge')).getByText('2')).toBeTruthy();

      openCart();

      expect(screen.getByText('Your Cart (2)')).toBeTruthy();
      expect(screen.getByText('₹120.00')).toBeTruthy(); // subtotal
      expect(screen.getByText('₹9.60')).toBeTruthy(); // 8% tax
      expect(screen.getByText('₹149.60')).toBeTruthy(); // subtotal + tax + ₹20 delivery
    });

    it('shows an empty cart message when there is nothing in the cart', async () => {
      await renderHome();

      openCart();

      expect(screen.getByText('Your cart is empty')).toBeTruthy();
    });

    it('changes the quantity of a cart item', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 2, price: 60, name: 'Whole Milk' }],
        total: 120,
      };
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('+'));

      await waitFor(() => expect(store['carts/user-1'].total).toBe(180));
      expect(store['carts/user-1'].items[0].quantity).toBe(3);
    });

    it('removes a cart item when its quantity drops to zero', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 1, price: 60, name: 'Whole Milk' }],
        total: 60,
      };
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('-'));

      await waitFor(() => expect(store['carts/user-1'].items).toEqual([]));
      expect(store['carts/user-1'].total).toBe(0);
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Removed Whole Milk from cart' })
      );
    });

    it('clears the whole cart', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 2, price: 60, name: 'Whole Milk' }],
        total: 120,
      };
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('Clear'));

      await waitFor(() => expect(store['carts/user-1'].items).toEqual([]));
      expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ text1: 'Cart cleared' }));
    });

    it('falls back to a placeholder product for cart items that no longer exist', async () => {
      store['carts/user-1'] = {
        items: [{ productId: 'ghost', quantity: 1, price: 10, name: 'Ghost' }],
        total: 10,
      };
      await renderHome();

      openCart();

      expect(screen.getByText('Product not found')).toBeTruthy();
    });
  });

  describe('checkout', () => {
    const cartWithMilk = () => {
      store['carts/user-1'] = {
        items: [{ productId: 'p1', quantity: 2, price: 60, name: 'Whole Milk' }],
        total: 120,
      };
    };

    const withAddress = () => {
      store['users/user-1'] = {
        displayName: 'Ada',
        address: { formatted: '12 Lake Road', street: '12 Lake Road', city: 'Pune', state: 'MH', pincode: '411001' },
      };
    };

    it('offers no checkout button while the cart is empty', async () => {
      withAddress();
      await renderHome();

      openCart();

      expect(screen.queryByText('Place Order')).toBeNull();
      expect(screen.getByText('Your cart is empty')).toBeTruthy();
    });

    it('asks for a delivery address before placing an order', async () => {
      cartWithMilk();
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('Place Order'));

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Please set your delivery address first' })
        )
      );
      expect(batches).toHaveLength(0);
    });

    it('requires complete card details when paying by card', async () => {
      cartWithMilk();
      withAddress();
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('Credit/Debit Card'));
      fireEvent.press(screen.getByText('Place Order'));

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Please enter your complete card details' })
        )
      );
      expect(batches).toHaveLength(0);
    });

    it('places a cash order, clears the cart and navigates to orders', async () => {
      cartWithMilk();
      withAddress();
      await renderHome();
      openCart();

      fireEvent.changeText(
        screen.getByPlaceholderText('Special instructions for your order'),
        'Leave at the door'
      );
      fireEvent.press(screen.getByText('Place Order'));

      await waitFor(() => expect(batches).toHaveLength(1));
      const orders = Object.entries(store).filter(([path]) => path.startsWith('orders/'));
      expect(orders).toHaveLength(1);
      const [, order] = orders[0];
      expect(order).toEqual(
        expect.objectContaining({
          userId: 'user-1',
          shopId: 'shop-1',
          status: 'pending',
          paymentMethod: 'cash',
          paymentStatus: 'pending',
          notes: 'Leave at the door',
          subtotal: 120,
          deliveryFee: 20,
          tax: 9.6,
          total: 149.6,
        })
      );
      expect(order.items).toEqual([
        expect.objectContaining({ productId: 'p1', quantity: 2, price: 60 }),
      ]);
      // The same order is mirrored under the user and the shop, and the cart is emptied.
      expect(store[`users/user-1/orders/${order.orderId}`]).toBeDefined();
      expect(store[`shops/shop-1/orders/${order.orderId}`]).toBeDefined();
      expect(store['carts/user-1'].items).toEqual([]);
      expect(mockNavigate).toHaveBeenCalledWith('Orders', {
        newOrderIds: [order.orderId],
        screen: 'ActiveOrders',
      });
    });

    it('stores masked card details when paying by card', async () => {
      cartWithMilk();
      withAddress();
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('Credit/Debit Card'));
      fireEvent.changeText(screen.getByPlaceholderText('Card Number'), '4111111111111234');
      fireEvent.changeText(screen.getByPlaceholderText('MM/YY'), '12/29');
      fireEvent.changeText(screen.getByPlaceholderText('CVC'), '123');
      fireEvent.changeText(screen.getByPlaceholderText('Name on Card'), 'Ada Lovelace');
      fireEvent.press(screen.getByText('Place Order'));

      await waitFor(() => expect(batches).toHaveLength(1));
      const [, order] = Object.entries(store).find(([path]) => path.startsWith('orders/'));
      expect(order.paymentStatus).toBe('paid');
      expect(order.paymentDetails).toEqual({ last4: '1234', brand: 'Visa' });
    });

    it('reports a failed order and keeps the cart', async () => {
      resetStore(PRODUCTS, { failCommit: true });
      cartWithMilk();
      withAddress();
      await renderHome();
      openCart();

      fireEvent.press(screen.getByText('Place Order'));

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Failed to place your order' })
        )
      );
      expect(store['carts/user-1'].items).toHaveLength(1);
    });
  });

  describe('wishlist', () => {
    it('asks a signed out visitor to log in', async () => {
      signOut();
      await renderHome();

      fireEvent.press(screen.getAllByTestId('home-wishlist-button')[0]);

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Please log in to add to wishlist' })
        )
      );
      expect(mockNavigate).toHaveBeenCalledWith('Login');
    });

    it('adds a product to the wishlist', async () => {
      await renderHome();

      fireEvent.press(screen.getAllByTestId('home-wishlist-button')[0]);

      await waitFor(() =>
        expect(
          Object.entries(store).some(
            ([path, value]) =>
              path.startsWith('users/user-1/wishlist/') && value.productId === 'p1'
          )
        ).toBe(true)
      );
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Added to wishlist' })
      );
    });

    it('removes a product that is already wishlisted', async () => {
      store['users/user-1/wishlist/w1'] = { productId: 'p1' };
      await renderHome();

      fireEvent.press(screen.getAllByTestId('home-wishlist-button')[0]);

      await waitFor(() => expect(store['users/user-1/wishlist/w1']).toBeUndefined());
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Removed from wishlist' })
      );
    });
  });

  describe('delivery address', () => {
    const openAddressModal = () => fireEvent.press(screen.getByText('Set your location'));

    it('saves a manually entered address for the signed in user', async () => {
      store['users/user-1'] = { displayName: 'Ada' };
      await renderHome();
      openAddressModal();

      fireEvent.press(screen.getByText('Enter Manually'));
      fireEvent.changeText(screen.getByPlaceholderText('Street Address'), '12 Lake Road');
      fireEvent.changeText(screen.getByPlaceholderText('City'), 'Pune');
      fireEvent.press(screen.getByText('Save Address'));

      await waitFor(() =>
        expect(store['users/user-1'].address).toEqual(
          expect.objectContaining({ street: '12 Lake Road', city: 'Pune' })
        )
      );
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ text1: 'Address saved successfully!' })
      );
    });

    it('sends a signed out visitor to login instead of saving', async () => {
      signOut();
      await renderHome();
      openAddressModal();

      fireEvent.press(screen.getByText('Save Address'));

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Please login to save your address' })
        )
      );
      expect(mockNavigate).toHaveBeenCalledWith('Login');
    });

    it('reverse geocodes the current position and stores it', async () => {
      store['users/user-1'] = { displayName: 'Ada' };
      Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
      Location.getCurrentPositionAsync.mockResolvedValue({
        coords: { latitude: 18.5, longitude: 73.8 },
      });
      global.fetch.mockResolvedValue({
        json: async () => ({
          display_name: '12 Lake Road, Pune',
          address: { road: 'Lake Road', house_number: '12', city: 'Pune', state: 'MH', postcode: '411001' },
        }),
      });

      await renderHome();

      await waitFor(() =>
        expect(store['users/user-1'].address).toEqual(
          expect.objectContaining({ city: 'Pune', pincode: '411001', street: 'Lake Road 12' })
        )
      );
      expect(screen.getByText('12 Lake Road, Pune')).toBeTruthy();
    });

    it('warns when the location lookup fails', async () => {
      Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
      Location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 1, longitude: 2 } });
      global.fetch.mockRejectedValue(new Error('offline'));

      await renderHome();

      await waitFor(() =>
        expect(Toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text1: 'Failed to get your location' })
        )
      );
    });

    it('does not look up a location without permission', async () => {
      Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });

      await renderHome();

      expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
      expect(screen.getByText('Set your location')).toBeTruthy();
    });
  });

  describe('active orders', () => {
    it('lists the orders that are still in progress', async () => {
      store['users/user-1/orders/o1'] = {
        status: 'out_for_delivery',
        shopId: 'shop-1',
        total: 149.6,
        deliverySlot: '10:00 - 10:15',
        items: [{ productId: 'p1', quantity: 2 }],
      };
      store['users/user-1/orders/o2'] = {
        status: 'delivered',
        shopId: 'shop-1',
        total: 50,
        deliverySlot: '9:00 - 9:15',
        items: [{ productId: 'p2', quantity: 1 }],
      };
      store['shops/shop-1'] = { name: 'Lake Grocers' };

      await renderHome();

      expect(await screen.findByText('#o1')).toBeTruthy();
      expect(screen.getByText('Out for Delivery')).toBeTruthy();
      expect(screen.getByText('₹149.60')).toBeTruthy();
      expect(screen.getByText('1 item')).toBeTruthy();
      expect(screen.getByText('Delivery: 10:00 - 10:15')).toBeTruthy();
      expect(screen.queryByText('#o2')).toBeNull();

      fireEvent.press(screen.getByText('#o1'));
      expect(mockNavigate).toHaveBeenCalledWith('OrderDetails', { orderId: 'o1' });
    });
  });

  describe('navigation', () => {
    it('navigates from the bottom bar', async () => {
      await renderHome();

      fireEvent.press(screen.getByText('Categories'));
      expect(mockNavigate).toHaveBeenCalledWith('Categories');

      fireEvent.press(screen.getByText('Orders'));
      expect(mockNavigate).toHaveBeenCalledWith('Orders');

      fireEvent.press(screen.getByText('Account'));
      expect(mockNavigate).toHaveBeenCalledWith('Account');
    });

    it('opens the wishlist screen from the header', async () => {
      await renderHome();

      fireEvent.press(screen.getByTestId('home-wishlist-header-button'));

      expect(mockNavigate).toHaveBeenCalledWith('Wishlist');
    });
  });
});
