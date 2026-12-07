# Batch passport reading: harder inputs (synthetic, 2026-12-06)

Synthetic passports only. These numbers show the engine copes with each kind of damage; they are not
evidence of accuracy on real passports photographed with phones. That is measured in the field pilot.

| Input (29 files, 35 passports) | Result |
|---|---|
| Skewed 6–8° (5) | Before: all 5 unread. After adding straightening on failure: all 5 read, 2 with an unsure field |
| Low resolution, 40% (5) | 4 complete, 1 with an unsure field |
| JPEG quality 12 (5) | 5 complete |
| Gaussian blur (5) | 1 complete, 4 with one unsure field |
| Faint / low contrast (3) | 3 complete |
| PDF, 7 pages (1) | 6 complete, 1 page with 2 unsure fields |
| Same passport twice (2 pairs) | Both pairs flagged «مكرر في الدفعة» |
| Truncated JPEG, random bytes as .pdf, .txt | Each becomes its own row «لم يُقرأ، اكتبه يدويًا», unticked; the rest of the batch continues |

Time: 25 s for the hard set (straightening only runs on photos the plain read failed). 100 clean passports: 28 s.

Memory (Chrome, JS heap): about 7 MB at start, 9 MB peak, 6 MB after the batch, for both the hard set and
100 passports. Images are held as the original files (or one JPEG per PDF page) until saving, then released;
PDF page canvases are emptied as soon as each page is read. The batch is limited to 120 files at a time.

The English name has no check digit in the passport strip, so it is never reported as confirmed: the review
table asks staff to check it every time.
