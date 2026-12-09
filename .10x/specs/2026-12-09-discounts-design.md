# Discounts (CRM phase 2) — design (approved 2026-12-09)
Slug `discounts`. Owner approved: group discount = fixed riyals per seat-taking person from N people, per trip; coupons = fixed amount on the whole booking, entered by pilgrim (form) or staff (booking page); limits: end date, max uses, trip; never stacked — larger wins (tie → group). Rated 7.5 → added: once per phone, discount report, coupon↔campaign link, clear "group is better" message, attempt limit, «أعد الحساب» on regroup.
Money: discount is a booking adjustment (kind group|coupon); bookings.amount = original + adjustments; papers label the kinds.
Coupon use counts only bookings pending/review/paid, so cancel/expiry frees it. Used coupon keeps code+amount.
Visa-only (no price) gets no discount. Fully paid booking gets no coupon. People added/removed → admin sees review, nothing changes alone.
Access: coupons + group settings admin; applying a code admin+booking (booking staff see no amounts).
