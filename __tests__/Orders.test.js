import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { getDocs, updateDoc } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { Toast } from 'react-native-toast-message/lib/src/Toast';
import UserOrders from '../Orders';

const mockNavigate = jest.fn();

jest.mock('../Firebase', () => ({ db: { name: 'test-db' } }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((db, name) => ({ db, name })),
  query: jest.fn((ref, ...constraints) => ({ ref, constraints })),
  where: jest.fn((field, op, value) => ({ field, op, value })),
  doc: jest.fn((db, collectionName, id) => ({ db, collectionName, id })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  updateDoc: jest.fn(),
}));
jest.mock('firebase/auth', () => ({ getAuth: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const secondsFor = (isoDate) => Math.floor(new Date(isoDate).getTime() / 1000);

const makeOrder = (overrides = {}) => ({
  id: 'order-1234567890',
  userId: 'user-1',
  status: 'pending',
  paymentStatus: 'pending',
  paymentMethod: 'cash',
  totalAmount: 250.5,
  createdAt: { seconds: secondsFor('2024-01-02T10:00:00Z') },
  items: [{ name: 'Milk', quantity: 2, price: 50, imageUrl: 'https://img/milk.png' }],
  ...overrides,
});

const mockSnapshot = (orders) => {
  getDocs.mockResolvedValue({
    forEach: (callback) =>
      orders.forEach(({ id, ...data }) => callback({ id, data: () => data })),
  });
};

const setCurrentUser = (uid) => {
  getAuth.mockReturnValue({ currentUser: uid ? { uid } : null });
};

describe('UserOrders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setCurrentUser('user-1');
    mockSnapshot([]);
    updateDoc.mockResolvedValue(undefined);
  });

  it('shows an error and skips the query when nobody is signed in', async () => {
    setCurrentUser(null);

    render(<UserOrders />);

    expect(await screen.findByText('You must be logged in to view orders')).toBeTruthy();
    expect(getDocs).not.toHaveBeenCalled();
  });

  it('renders the empty state when the user has no orders', async () => {
    render(<UserOrders />);

    expect(await screen.findByText("You haven't placed any orders yet")).toBeTruthy();

    fireEvent.press(screen.getByText('Start Shopping'));
    expect(mockNavigate).toHaveBeenCalledWith('Products');
  });

  it('shows an error message when loading orders fails', async () => {
    getDocs.mockRejectedValue(new Error('network down'));

    render(<UserOrders />);

    expect(
      await screen.findByText('Failed to load orders. Please try again later.')
    ).toBeTruthy();
  });

  it('renders orders newest first', async () => {
    mockSnapshot([
      makeOrder({
        id: 'old-order-1',
        createdAt: { seconds: secondsFor('2024-01-01T10:00:00Z') },
        items: [{ name: 'Bread', quantity: 1, price: 30 }],
      }),
      makeOrder({
        id: 'new-order-2',
        createdAt: { seconds: secondsFor('2024-03-01T10:00:00Z') },
        items: [{ name: 'Eggs', quantity: 1, price: 60 }],
      }),
    ]);

    render(<UserOrders />);

    await screen.findByText('My Orders');
    const ids = screen.getAllByText(/^Order #/).map((node) => node.props.children.join(''));
    expect(ids).toEqual(['Order #new-orde', 'Order #old-orde']);
  });

  it('normalizes a non-numeric total amount to zero', async () => {
    mockSnapshot([makeOrder({ totalAmount: undefined })]);

    render(<UserOrders />);

    expect(await screen.findByText('Total: ₹0.00')).toBeTruthy();
  });

  it('formats the total amount with two decimals', async () => {
    mockSnapshot([makeOrder({ totalAmount: 250.5 })]);

    render(<UserOrders />);

    expect(await screen.findByText('Total: ₹250.50')).toBeTruthy();
    expect(screen.getByText('Payment Pending')).toBeTruthy();
  });

  it('marks paid orders as paid', async () => {
    mockSnapshot([makeOrder({ paymentStatus: 'paid' })]);

    render(<UserOrders />);

    expect(await screen.findByText('Paid')).toBeTruthy();
  });

  it.each([
    ['pending', 'Order Placed'],
    ['processing', 'Preparing'],
    ['shipped', 'Out for Delivery'],
    ['arrived', 'Order Arrived'],
    ['paymentneed', 'Payment Needed'],
    ['payment', 'Payment Complete'],
    ['delivered', 'Delivered'],
    ['cancelled', 'Cancelled'],
    ['refunded', 'Refunded'],
  ])('labels the %s status as "%s"', async (status, label) => {
    mockSnapshot([makeOrder({ status })]);

    render(<UserOrders />);

    expect(await screen.findByText(label)).toBeTruthy();
  });

  it('summarizes item previews beyond the third item', async () => {
    mockSnapshot([
      makeOrder({
        items: [
          { name: 'Milk', quantity: 1, price: 10 },
          { name: 'Bread', quantity: 1, price: 10 },
          { name: 'Eggs', quantity: 1, price: 10 },
          { name: 'Rice', quantity: 1, price: 10 },
          { name: 'Oil', quantity: 1, price: 10 },
        ],
      }),
    ]);

    render(<UserOrders />);

    expect(await screen.findByText('+2 more')).toBeTruthy();
    expect(screen.queryByText('Rice')).toBeNull();
  });

  it.each([
    ['pending', true],
    ['processing', true],
    ['shipped', false],
    ['delivered', false],
    ['cancelled', false],
  ])('shows the cancel action for %s orders: %s', async (status, cancellable) => {
    mockSnapshot([makeOrder({ status })]);

    render(<UserOrders />);

    await screen.findByText('My Orders');
    if (cancellable) {
      expect(screen.getByText('Cancel Order')).toBeTruthy();
    } else {
      expect(screen.queryByText('Cancel Order')).toBeNull();
    }
  });

  it('cancels an order once the user confirms', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockSnapshot([makeOrder({ status: 'pending' })]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Cancel Order'));

    expect(alertSpy).toHaveBeenCalledWith(
      'Cancel Order',
      'Are you sure you want to cancel this order?',
      expect.any(Array)
    );
    const confirm = alertSpy.mock.calls[0][2].find((button) => button.text === 'Yes');
    await confirm.onPress();

    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ collectionName: 'orders', id: 'order-1234567890' }),
      expect.objectContaining({ status: 'cancelled', cancelledAt: expect.any(Date) })
    );
    expect(await screen.findByText('Cancelled')).toBeTruthy();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', text1: 'Order cancelled successfully!' })
    );
    alertSpy.mockRestore();
  });

  it('keeps the order unchanged when the cancel write fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    updateDoc.mockRejectedValue(new Error('write failed'));
    mockSnapshot([makeOrder({ status: 'pending' })]);

    render(<UserOrders />);
    await screen.findByText('My Orders');
    fireEvent.press(screen.getByText('Cancel Order'));
    const confirm = alertSpy.mock.calls[0][2].find((button) => button.text === 'Yes');
    await confirm.onPress();

    expect(await screen.findByText('Order Placed')).toBeTruthy();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', text1: 'Failed to cancel order' })
    );
    alertSpy.mockRestore();
  });

  it('confirms receipt of an arrived order', async () => {
    mockSnapshot([makeOrder({ status: 'arrived' })]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Got My Order'));

    await waitFor(() =>
      expect(updateDoc).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1234567890' }),
        expect.objectContaining({ status: 'paymentneed', receivedAt: expect.any(Date) })
      )
    );
    expect(await screen.findByText('Payment Needed')).toBeTruthy();
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', text1: 'Order received successfully!' })
    );
  });

  it('reports a failure to confirm receipt', async () => {
    updateDoc.mockRejectedValue(new Error('write failed'));
    mockSnapshot([makeOrder({ status: 'arrived' })]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Got My Order'));

    await waitFor(() =>
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'error', text1: 'Failed to confirm order received' })
      )
    );
    expect(screen.getByText('Order Arrived')).toBeTruthy();
  });

  it('confirms a cash payment', async () => {
    mockSnapshot([makeOrder({ status: 'paymentneed', paymentMethod: 'cash' })]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Paid Cash To Delivery Person'));

    await waitFor(() =>
      expect(updateDoc).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'order-1234567890' }),
        expect.objectContaining({
          status: 'payment',
          paymentStatus: 'paid',
          paidAt: expect.any(Date),
        })
      )
    );
    expect(await screen.findByText('Payment Complete')).toBeTruthy();
  });

  it('hides the cash payment action for non-cash orders', async () => {
    mockSnapshot([makeOrder({ status: 'paymentneed', paymentMethod: 'card' })]);

    render(<UserOrders />);

    await screen.findByText('My Orders');
    expect(screen.queryByText('Paid Cash To Delivery Person')).toBeNull();
  });

  it('opens the order details modal with a full breakdown', async () => {
    mockSnapshot([
      makeOrder({
        status: 'delivered',
        subtotal: 200,
        tax: 10,
        deliveryFee: 20,
        discount: 5,
        totalAmount: 225,
        deliveryAddress: { street: '1 Lake Rd', city: 'Pune', state: 'MH', pincode: '411001', phone: '555' },
        items: [{ name: 'Milk', quantity: 2, price: 100 }],
      }),
    ]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Order #order-12'));

    expect(await screen.findByText('Order Details')).toBeTruthy();
    expect(screen.getByText('order-1234567890')).toBeTruthy();
    expect(screen.getByText('₹10.00')).toBeTruthy();
    expect(screen.getByText('₹20.00')).toBeTruthy();
    expect(screen.getByText('-₹5.00')).toBeTruthy();
    expect(screen.getByText('₹225.00')).toBeTruthy();
    expect(screen.getByText('1 Lake Rd')).toBeTruthy();
  });

  it('navigates from the bottom navbar', async () => {
    mockSnapshot([makeOrder()]);

    render(<UserOrders />);
    await screen.findByText('My Orders');

    fireEvent.press(screen.getByText('Home'));
    expect(mockNavigate).toHaveBeenCalledWith('Home');

    fireEvent.press(screen.getByText('Categories'));
    expect(mockNavigate).toHaveBeenCalledWith('Categories');

    fireEvent.press(screen.getByText('Account'));
    expect(mockNavigate).toHaveBeenCalledWith('Account');
  });
});
