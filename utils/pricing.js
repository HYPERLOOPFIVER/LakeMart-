export const DELIVERY_FEE = 20;
export const TAX_RATE = 0.08;

export const calculateTax = (subtotal) => subtotal * TAX_RATE;

export const calculateOrderTotals = (subtotal) => {
  const tax = calculateTax(subtotal);
  return {
    subtotal,
    deliveryFee: DELIVERY_FEE,
    tax,
    total: subtotal + DELIVERY_FEE + tax,
  };
};
