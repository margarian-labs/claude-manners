# Checks 14 to 23

Use them together with the 13 in SKILL.md, by the same rules: prove each finding, try to disprove it, worst first. The first two are missing in most apps.

14. **Attempts are limited.** Login, sign-up, password reset and codes, per account and per address. No permanent lock that a stranger could use against someone.
15. **Security headers are set** on every page: a content policy (start in report mode), no framing by other sites, no type guessing, a short referrer. The HTTPS-only header comes last, because browsers remember it.
16. **Session cookies are closed.** Not readable by scripts, sent over HTTPS only, limited to the own site. A new session id after login. Logout and a password change end the session on the server.
17. **Forged requests fail.** Where the browser sends the login by itself, every request that changes something needs a forgery guard. Reading never changes data.
18. **Reset links expire.** Random, one use, short life, stored hashed, and the same answer for unknown emails.
19. **Other sites get no access.** An exact list of allowed sites; never repeat the caller's address with logins allowed. This is not a replacement for access checks.
20. **Input is checked on the server.** Type, length, range and allowed values; the form check is only comfort. Only listed fields can be changed. If the server opens an address a user gave, use an allow list and block internal addresses, also after a redirect.
21. **Settings are separate.** Test and production have different secrets. The app stops when a needed setting is missing. The example file has names only.
22. **Important events are logged.** Login, failed login, role change, export and refund: who, when, what. No passwords, tokens or full personal data. One alert that someone really reads.
23. **Unused packages are gone.** Prove it in code, scripts and settings. After a yes, remove one at a time and run the tests. The lock file is committed.
