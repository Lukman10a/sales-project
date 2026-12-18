# Paystack webhook fixtures (T40)

Shaped like the payloads Paystack test mode sends, trimmed. `{{...}}`
placeholders (`businessId`, `email`, `customer`, `subscription`, `reference`,
`invoice`, `id`) are filled per test, then the body is signed with
HMAC-SHA512 using the test secret, exactly as Paystack signs it.

Plan code `PLN_std_test` stands for the Standard plan in tests.
