// Statuses used by the customer orders screen.
const ORDER_STATUS_META = {
  pending: { label: 'Order Placed', color: '#FFC107' },
  processing: { label: 'Preparing', color: '#2196F3' },
  shipped: { label: 'Out for Delivery', color: '#9C27B0' },
  arrived: { label: 'Order Arrived', color: '#00BCD4' },
  paymentneed: { label: 'Payment Needed', color: '#FF9800' },
  payment: { label: 'Payment Complete', color: '#4CAF50' },
  delivered: { label: 'Delivered', color: '#8BC34A' },
  cancelled: { label: 'Cancelled', color: '#F44336' },
};

const DEFAULT_STATUS_COLOR = '#9E9E9E';

// Statuses used by the shop fulfilment flow shown as "active orders".
const ACTIVE_ORDER_STATUS_META = {
  pending: { label: 'Pending', color: '#FFC107' },
  confirmed: { label: 'Confirmed', color: '#2196F3' },
  preparing: { label: 'Preparing', color: '#FF9800' },
  out_for_delivery: { label: 'Out for Delivery', color: '#8BC34A' },
};

const ACTIVE_ORDER_FALLBACK = { label: 'Delivered', color: '#4CAF50' };

export const ACTIVE_ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'out_for_delivery'];

export const CANCELLABLE_STATUSES = ['pending', 'processing'];

export const getStatusText = (status) =>
  ORDER_STATUS_META[status]?.label ||
  (status ? status.charAt(0).toUpperCase() + status.slice(1) : '');

export const getStatusColor = (status) =>
  ORDER_STATUS_META[status]?.color || DEFAULT_STATUS_COLOR;

export const getActiveOrderStatusText = (status) =>
  (ACTIVE_ORDER_STATUS_META[status] || ACTIVE_ORDER_FALLBACK).label;

export const getActiveOrderStatusColor = (status) =>
  (ACTIVE_ORDER_STATUS_META[status] || ACTIVE_ORDER_FALLBACK).color;

export const canCancelOrder = (order) => CANCELLABLE_STATUSES.includes(order?.status);

// Ordered delivery milestones. `statuses` lists the order statuses at which the
// step counts as completed; `null` means the step completes as soon as the order
// exists. `timeField` is the order field holding the milestone timestamp.
export const ORDER_TIMELINE = [
  { title: 'Order Placed', timeField: 'createdAt', statuses: null },
  {
    title: 'Processing',
    statuses: ['processing', 'shipped', 'arrived', 'paymentneed', 'payment', 'delivered'],
  },
  {
    title: 'Out for Delivery',
    statuses: ['shipped', 'arrived', 'paymentneed', 'payment', 'delivered'],
  },
  {
    title: 'Arrived',
    timeField: 'arrivedAt',
    statuses: ['arrived', 'paymentneed', 'payment', 'delivered'],
  },
  {
    title: 'Order Received',
    timeField: 'receivedAt',
    statuses: ['paymentneed', 'payment', 'delivered'],
  },
  { title: 'Payment', timeField: 'paidAt', statuses: ['payment', 'delivered'] },
  { title: 'Completed', timeField: 'deliveredAt', statuses: ['delivered'] },
];

// Optional order timestamps rendered in the order details list.
export const ORDER_TIMESTAMP_ROWS = [
  { label: 'Arrived At', field: 'arrivedAt' },
  { label: 'Received At', field: 'receivedAt' },
  { label: 'Paid At', field: 'paidAt' },
  { label: 'Delivered At', field: 'deliveredAt' },
  { label: 'Cancelled At', field: 'cancelledAt' },
];

export const isTimelineStepCompleted = (step, status) =>
  status !== 'cancelled' && (!step.statuses || step.statuses.includes(status));
