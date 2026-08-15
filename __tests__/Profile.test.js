import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDoc, getDocs } from 'firebase/firestore';
import { auth } from '../Firebase';
import Profile from '../Profile';

const mockNavigate = jest.fn();
// A stable navigation object: Profile's auth effect depends on it.
const mockNavigation = { navigate: mockNavigate };

jest.mock('../Firebase', () => ({
  db: { name: 'test-db' },
  auth: { onAuthStateChanged: jest.fn(), signOut: jest.fn() },
}));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((db, ...segments) => ({ db, segments })),
  doc: jest.fn((db, ...segments) => ({ db, segments })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  query: jest.fn((ref, ...constraints) => ({ ref, constraints })),
  where: jest.fn(),
  orderBy: jest.fn((field, direction) => ({ field, direction })),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));

const unsubscribe = jest.fn();

const signIn = (uid = 'user-1') => {
  auth.onAuthStateChanged.mockImplementation((callback) => {
    callback({ uid });
    return unsubscribe;
  });
};

const signOut = () => {
  auth.onAuthStateChanged.mockImplementation((callback) => {
    callback(null);
    return unsubscribe;
  });
};

const docSnapshot = (data) => ({
  id: 'doc-id',
  exists: () => data !== null,
  data: () => data,
});

const querySnapshot = (docs) => ({
  docs: docs.map(({ id, ...data }) => ({ id, exists: () => true, data: () => data })),
});

/**
 * Profile fetches, in order: the user doc, the orders collection (plus one shop
 * doc per order), then the wishlist collection (plus one product doc per item).
 */
const mockFirestore = ({ user = { displayName: 'Ada Lovelace', email: 'ada@example.com' }, orders = [], shops = [], wishlist = [], products = [] } = {}) => {
  getDoc.mockReset();
  getDoc.mockImplementationOnce(async () => docSnapshot(user));
  shops.forEach((shop) => getDoc.mockImplementationOnce(async () => docSnapshot(shop)));
  products.forEach((product) => getDoc.mockImplementationOnce(async () => docSnapshot(product)));
  getDoc.mockImplementation(async () => docSnapshot(null));

  getDocs.mockReset();
  getDocs.mockImplementationOnce(async () => querySnapshot(orders));
  getDocs.mockImplementationOnce(async () => querySnapshot(wishlist));
  getDocs.mockImplementation(async () => querySnapshot([]));
};

const order = (overrides = {}) => ({
  id: 'order-1',
  status: 'pending',
  shopId: 'shop-1',
  totalAmount: 99.5,
  createdAt: { toDate: () => new Date('2024-05-04T10:00:00Z') },
  items: [{ name: 'Milk', quantity: 2 }],
  ...overrides,
});

describe('Profile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.getItem.mockResolvedValue(null);
    signIn();
    mockFirestore();
  });

  it('shows a loading state before the user resolves', () => {
    auth.onAuthStateChanged.mockImplementation(() => unsubscribe);

    render(<Profile />);

    expect(screen.getByText('Loading your profile...')).toBeTruthy();
  });

  it('redirects to login when there is no signed in user', async () => {
    signOut();

    render(<Profile />);

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Login'));
  });

  it('unsubscribes from the auth listener on unmount', () => {
    const { unmount } = render(<Profile />);

    unmount();

    expect(unsubscribe).toHaveBeenCalled();
  });

  it('renders an error state when the user document is missing', async () => {
    mockFirestore({ user: null });

    render(<Profile />);

    expect(await screen.findByText('Error loading profile data')).toBeTruthy();

    fireEvent.press(screen.getByText('Go to Login'));
    expect(mockNavigate).toHaveBeenCalledWith('Login');
  });

  it('renders the profile header from the user document', async () => {
    mockFirestore({
      user: {
        displayName: 'Ada Lovelace',
        email: 'ada@example.com',
        phoneNumber: '+91 99999 99999',
        address: { formatted: '12 Analytical Engine Rd' },
      },
    });

    render(<Profile />);

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('ada@example.com')).toBeTruthy();
    expect(screen.getByText('+91 99999 99999')).toBeTruthy();
    expect(screen.getByText('12 Analytical Engine Rd')).toBeTruthy();
    // Avatar falls back to the display name initial.
    expect(screen.getByText('A')).toBeTruthy();
  });

  it('falls back to first/last name, a placeholder phone and an empty address', async () => {
    mockFirestore({ user: { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com' } });

    render(<Profile />);

    expect(await screen.findByText('Grace Hopper')).toBeTruthy();
    expect(screen.getByText('No phone number')).toBeTruthy();
    expect(screen.getByText('No address saved')).toBeTruthy();
    expect(screen.getByText('G')).toBeTruthy();
  });

  it('falls back to a "U" avatar initial without any name', async () => {
    mockFirestore({ user: { email: 'anon@example.com' } });

    render(<Profile />);

    expect(await screen.findByText('U')).toBeTruthy();
  });

  it('renders orders with their shop name, status and total', async () => {
    mockFirestore({
      orders: [order({ status: 'out_for_delivery' })],
      shops: [{ name: 'Lake Grocers' }],
    });

    render(<Profile />);

    expect(await screen.findByText('Lake Grocers')).toBeTruthy();
    expect(screen.getByText('OUT FOR DELIVERY')).toBeTruthy();
    expect(screen.getByText('₹99.50')).toBeTruthy();
    expect(screen.getByText('May 4, 2024')).toBeTruthy();
  });

  it('labels the shop as unknown when the shop document is missing', async () => {
    mockFirestore({ orders: [order()], shops: [null] });

    render(<Profile />);

    expect(await screen.findByText('Unknown Shop')).toBeTruthy();
  });

  it('shows a zero total when an order has no amount', async () => {
    mockFirestore({ orders: [order({ totalAmount: undefined })], shops: [{ name: 'Lake Grocers' }] });

    render(<Profile />);

    expect(await screen.findByText('₹0.00')).toBeTruthy();
  });

  it('summarizes order items beyond the second one', async () => {
    mockFirestore({
      orders: [
        order({
          items: [
            { name: 'Milk', quantity: 1 },
            { name: 'Bread', quantity: 1 },
            { name: 'Eggs', quantity: 1 },
            { name: 'Rice', quantity: 1 },
          ],
        }),
      ],
      shops: [{ name: 'Lake Grocers' }],
    });

    render(<Profile />);

    expect(await screen.findByText('+2 more items')).toBeTruthy();
    expect(screen.queryByText('Eggs')).toBeNull();
  });

  it('opens order details', async () => {
    mockFirestore({ orders: [order()], shops: [{ name: 'Lake Grocers' }] });

    render(<Profile />);
    await screen.findByText('Lake Grocers');

    fireEvent.press(screen.getByText('View Details'));

    expect(mockNavigate).toHaveBeenCalledWith('OrderDetails', { orderId: 'order-1' });
  });

  it('shows the empty orders state and links to the shop', async () => {
    render(<Profile />);

    expect(await screen.findByText('No Orders Yet')).toBeTruthy();

    fireEvent.press(screen.getByText('Shop Now'));
    expect(mockNavigate).toHaveBeenCalledWith('Home');
  });

  it('renders wishlist items on the wishlist tab', async () => {
    mockFirestore({
      wishlist: [{ id: 'w1', productId: 'p1' }],
      products: [{ name: 'Organic Honey', price: 349, originalPrice: 399 }],
    });

    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Wishlist'));

    expect(await screen.findByText('Organic Honey')).toBeTruthy();
    expect(screen.getByText('₹349')).toBeTruthy();
    expect(screen.getByText('₹399')).toBeTruthy();

    fireEvent.press(screen.getByText('Organic Honey'));
    expect(mockNavigate).toHaveBeenCalledWith('ProductDetails', { productId: 'doc-id' });
  });

  it('skips wishlist entries whose product no longer exists', async () => {
    mockFirestore({ wishlist: [{ id: 'w1', productId: 'p1' }], products: [null] });

    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Wishlist'));

    expect(await screen.findByText('Your Wishlist is Empty')).toBeTruthy();
  });

  it('renders recently viewed items from storage', async () => {
    AsyncStorage.getItem.mockResolvedValue(
      JSON.stringify([{ id: 'p9', name: 'Cold Brew', price: 199 }])
    );

    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Recent'));

    expect(await screen.findByText('Cold Brew')).toBeTruthy();
    expect(AsyncStorage.getItem).toHaveBeenCalledWith('recentlyViewed');
  });

  it('shows the empty recently viewed state when storage is empty', async () => {
    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Recent'));

    expect(await screen.findByText('No Recently Viewed Items')).toBeTruthy();
  });

  it('survives unreadable recently viewed storage', async () => {
    AsyncStorage.getItem.mockResolvedValue('not-json');

    render(<Profile />);

    await screen.findByText('Ada Lovelace');
    await waitFor(() => expect(console.error).toHaveBeenCalled());
  });

  it('keeps rendering when fetching orders fails', async () => {
    getDocs.mockReset();
    getDocs.mockRejectedValue(new Error('firestore down'));

    render(<Profile />);

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('No Orders Yet')).toBeTruthy();
  });

  it('signs the user out and returns home', async () => {
    auth.signOut.mockResolvedValue(undefined);

    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Sign Out'));

    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(mockNavigate).toHaveBeenCalledWith('Home');
  });

  it('stays on the profile when signing out fails', async () => {
    auth.signOut.mockRejectedValue(new Error('sign out failed'));

    render(<Profile />);
    await screen.findByText('Ada Lovelace');

    fireEvent.press(screen.getByText('Sign Out'));

    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalledWith('Home');
  });
});
