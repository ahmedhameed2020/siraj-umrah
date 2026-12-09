# Referrals — approach
Code = first Latin name token (A–Z, ≤6) + '-' + 2 chars from an unambiguous alphabet; retry on clash. Visitor hash = SHA-256(ip + ua + day + code) truncated. Credit amount on a booking = min(available, booking value after discount).
