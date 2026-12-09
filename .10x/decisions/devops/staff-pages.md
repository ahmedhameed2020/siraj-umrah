# staff-pages — devops
One PR. After merge: `npm run db:remote` (applies 0030, and 0028/0029 if the trip-day PR's migrations are still pending). Rollback: revert the PR; the two columns are harmless if left.
