# TechLoop Development Standards

## Goal

Write code that is understandable, safe to change, testable, and secure.

## Application Code

- Use descriptive names. Prefix booleans with `is`, `has`, or `can`, and event
  handlers with `handle`.
- Keep React components, Django views, and functions focused. Use serializers
  for DRF validation and service modules or named functions for page API calls.
- Use semantic HTML, labels, accessible button names, keyboard focus states,
  and loading, empty, success, and error states for data-driven pages.
- Avoid duplicate code and unexplained comments. Include migrations for model
  changes and do not remove behavior without checking its dependencies.

## Security

### Authentication and authorization

- Use Django password hashing. Never store or expose plaintext passwords,
  credentials, OTPs, tokens, or secrets in source code, logs, API responses,
  or browser console output.
- Protect private endpoints with explicit permission classes. Enforce ownership
  and roles on the backend; frontend checks are never security controls.
- Only authorized admins may manage product listings. Prevent users from
  changing protected fields such as `role`, `is_staff`, or `is_superuser`.
- OTPs must expire, have limited attempts, become unusable after verification,
  and use secure account-verification and password-reset flows.

### APIs and data

- Validate every request with DRF serializers. Treat submitted IDs, prices,
  roles, ownership, and payment status as untrusted.
- Use appropriate HTTP methods, status codes, pagination, safe errors, and rate
  limiting for sensitive endpoints such as login, registration, OTP, and reset.
- Use the Django ORM for untrusted data. Store credentials in environment
  variables, apply database constraints, and use transactions for orders,
  payments, inventory, and similarly critical operations.
- Do not expose database errors, internal stack traces, customer information,
  or admin-only information in responses.

### Business, payment, and upload safety

- Enforce customer data isolation. Customers cannot access or modify another
  customer's data or orders.
- Calculate prices and totals on the backend. Check availability, prevent orders
  for unavailable or archived products, and prevent duplicate orders or
  inconsistent inventory.
- Never store card numbers, CVVs, or payment credentials. Verify provider
  payment status and webhook signatures on the backend before marking paid;
  prevent duplicate payment processing.
- Validate upload type and size on the backend, do not rely on file extensions,
  generate safe filenames, block executable uploads, and restrict access.

### Deployment and frontend security

- In production use `DEBUG = False`, a private `SECRET_KEY`, correct
  `ALLOWED_HOSTS`, HTTPS, secure cookies, CSRF protection, and a restricted
  CORS allow-list. Keep Django and dependencies updated.
- Do not expose browser-readable secrets, render untrusted HTML, or rely only
  on frontend validation. Carefully assess any sensitive data stored in
  localStorage.
- Keep detailed technical errors in restricted server logs. Never log secrets,
  passwords, OTPs, tokens, or payment data; record important administrative and
  financial activity.

## Verification

- Run checks relevant to the files and behavior changed, and state which checks
  were not run and why.
- For frontend changes, run `npm run lint`; also run `npm run build` for app
  behavior, routes, dependencies, or build configuration changes.
- For Django changes, run `python manage.py check`; after model changes run
  `python manage.py makemigrations --check`; run targeted tests, or the full
  suite when the change is cross-cutting.
- For security-sensitive work, test authorization, unauthorized access, data
  isolation, changed API validation, and the affected OTP or payment workflow.

## Final Rule

Security is enforced by the backend. Every completed feature must be
understandable, testable, maintainable, and secure.
