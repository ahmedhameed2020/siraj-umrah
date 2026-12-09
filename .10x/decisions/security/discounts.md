# discounts — security
Code check endpoint rate-limited (failures only) with one message for all refusals; server re-checks at booking. Coupon/settings admin-only; booking staff apply codes without seeing amounts. Coupon claim atomic. Audit: coupon.created/updated, booking.coupon, booking.group_recomputed, trip.group_discount.
