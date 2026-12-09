# Referrals — security
- Code enumeration: same /api/coupon rate limit and single refusal message. Codes reveal only a first name the inviter chose to share.
- Self-referral / repeat customers blocked by phone key; reward only after paid + departed (no book-and-cancel farming); yearly cap.
- Double spend of credit: conditional insert checks earned − spent inside the batch.
- Opens: IP+UA hashed with day and code, truncated; no raw IP stored. Bots filtered.
- Money hidden from booking staff on /admin/referrals (server-side role check). Settings action admin-only, same-origin check of /admin/do.
- /i/ page is noindex.
