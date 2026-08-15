export const CURRENCY_SYMBOL = '₹';

export const PLACEHOLDER_IMAGE_SMALL = 'https://via.placeholder.com/100';
export const PLACEHOLDER_IMAGE_MEDIUM = 'https://via.placeholder.com/150';

export const formatAmount = (amount) => {
  if (amount === null || amount === undefined) return '0.00';
  const numAmount = typeof amount === 'number' ? amount : Number(amount);
  return isNaN(numAmount) ? '0.00' : numAmount.toFixed(2);
};

export const formatCurrency = (amount) => `${CURRENCY_SYMBOL}${formatAmount(amount)}`;

// Firestore timestamps arrive either as {seconds}, as a Timestamp with toDate(),
// or already as a Date depending on how the document was written.
export const toDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return null;
};

export const formatTime = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
};

export const formatDate = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleDateString() : '';
};

export const formatDateTime = (value) => {
  const date = toDate(value);
  return date ? date.toLocaleString() : '';
};

export const formatLongDate = (value) => {
  const date = toDate(value);
  if (!date) return '';
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const shortId = (id, length = 8) => (id ? String(id).slice(0, length) : '');
