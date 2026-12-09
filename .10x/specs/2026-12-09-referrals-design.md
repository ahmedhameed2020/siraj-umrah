# Referrals «ادعُ أهلك» + personal invite links — design (approved 2026-12-09)

## Rules (owner approved, option ب)
- Every pilgrim whose booking is paid and whose trip has departed gets one personal code (e.g. `AHMAD-K7`), shown in the portal.
- Relative: 50 QAR off their booking, only if their phone has never booked before and is not the inviter's phone.
- Inviter: 50 QAR credit, earned the day after the relative's trip departs with the relative's booking paid. Taken off the inviter's next booking automatically.
- Cap: 5 earned rewards per inviter per calendar year.
- Relative's referral discount competes with the group discount (larger wins), like any coupon. The inviter's credit is earned and stacks.
- Amounts and cap are settings (`referral_off`, `referral_reward`, `referral_cap`), defaults 50/50/5, admin-editable on /admin/referrals.
- Money rule: original, then adjustment rows (`coupon` for the relative, `referral` for the inviter's credit), then final. Booking staff and supervisors see referral statuses, never amounts.

## Invite link
- `/i/<CODE>`: server page with OG metadata «<first name> يدعوك لعمرة مع سراج الحرمين», the discount and the next open trip. Button → `/register?code=<CODE>&trip=<id>`.
- Each human open is counted (bots such as WhatsApp's link preview fetcher are not), at most once per visitor per day.

## Screens
1. Portal card «ادعُ أهلك»: code, WhatsApp share, invited/travelled counts, available credit.
2. WhatsApp preview of the link.
3. Register: banner «دعوة من …» and the discount line (existing coupon UI).
4. /admin/referrals: opens / bookings / travelled, rows inviter → relative with status; amounts and settings for admin only.

## Out of scope (later in batch 3)
Pilgrim quotes with consent; 10-second animated story.
