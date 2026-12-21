export interface LineItemCalculation {
  measuredQuantity: number;
  billableQuantity: number;
  unitPrice: number;
  totalPrice: number;
  isMinimumApplied: boolean;
}

export interface OrderTotalsCalculation {
  subtotal: number;
  discount: number;
  grandTotal: number;
}

/**
 * Calculates line item billing quantities and total price based on unit price and minimum order unit.
 *
 * @param quantity The measured quantity (weight in kg or pieces in pcs)
 * @param unitPrice Price per unit in IDR
 * @param minUnit Minimum threshold unit (default: 1.0)
 * @returns LineItemCalculation with rounded integer total price and min applied flag
 */
export function calculateLineItemTotal(
  quantity: number,
  unitPrice: number,
  minUnit: number = 1.0
): LineItemCalculation {
  if (typeof quantity !== 'number' || isNaN(quantity) || quantity <= 0) {
    throw new Error('Quantity must be greater than zero');
  }

  const effectiveMinUnit = typeof minUnit === 'number' && !isNaN(minUnit) && minUnit > 0 ? minUnit : 1.0;
  const billableQuantity = Math.max(quantity, effectiveMinUnit);
  const totalPrice = Math.round(billableQuantity * unitPrice);
  const isMinimumApplied = quantity < effectiveMinUnit;

  return {
    measuredQuantity: quantity,
    billableQuantity,
    unitPrice,
    totalPrice,
    isMinimumApplied,
  };
}

/**
 * Aggregates order totals from individual line item prices and applies clamped discount.
 *
 * @param items Array of line items with totalPrice
 * @param discount Optional discount amount in IDR (default: 0)
 * @returns OrderTotalsCalculation
 */
export function calculateOrderTotals(
  items: { totalPrice: number }[],
  discount: number = 0
): OrderTotalsCalculation {
  const subtotal = items.reduce((acc, item) => acc + (item.totalPrice || 0), 0);
  const clampedDiscount = Math.max(0, Math.min(discount, subtotal));
  const grandTotal = Math.max(0, subtotal - clampedDiscount);

  return {
    subtotal,
    discount: clampedDiscount,
    grandTotal,
  };
}
