# Contributing to Lipi Studio

Thank you for helping. Lipi Studio is free and open source under the [MIT licence](LICENSE).

## Native-speaker review (the most useful help)

Every Telugu, Hindi and Tamil string in this repository was drafted by an AI assistant. [NATIVE_REVIEW.md](NATIVE_REVIEW.md)
lists each one with its intended English meaning. If you read one of these languages, open an issue or a pull request
that corrects a line, or marks it as checked. Please say which language you reviewed.

## Code

1. Fork the repository and create a branch.
2. Set up: `python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt`
3. Run the tests: `.venv/bin/python -m pytest tests` (and `npm install && npm run e2e` for the browser test).
4. Keep changes small and focused, add a test for new behaviour, and describe what changed in the pull request.

Ground rules:

- No test may call the real Claude API or any other network service; use the fake clients in `tests/`.
- Never commit an API key, token or real personal data. Visitors' keys must never be stored, logged or returned.
- A new phrase-bank or UI string in Telugu, Hindi or Tamil goes into NATIVE_REVIEW.md too (a test checks this).
- The front end stays plain HTML, CSS and JavaScript with no build step.
