# Voice2Govt

Voice2Govt is an independent student project for reporting local issues and tracking follow-up. It has no government affiliation or integration with an official grievance system. Submitting a report stores it with the operator of this installation.

## What runs

- [Frontend](frontend/) contains the browser interface, forms and voice recorder.
- [Backend](backend/) serves the interface and handles authentication, reports and assignments.
- Both run at one HTTPS address. The website opens at `/` and its service health check is `/api/health`.

A single Node.js process serves the existing browser interface and the same-origin HTTP API. The UI uses JavaScript, HTML and CSS. The server uses built-in Node modules. No third-party npm packages are required.

Citizens can file reports, attach evidence, record voice notes and give feedback. Volunteers assist residents. Mediators review cases, assign work and verify completion. Department Workers report progress. Collectors coordinate escalations and record funding references. Admins configure locations, permissions and staff access. A funding reference does not authorize expenditure or transfer money.

The browser records audio with MediaRecorder. The API saves the recording as an attachment for playback. This version does not transcribe, infer categories, or run an AI model.

## Tests

Use Node.js 22.16 or a later 22.x patch and run these commands in the repository root.

```sh
npm run check
npm test
```

The tests use disposable directories, generated secrets and isolated test records. The workflow test replaces the email MX lookup in its temporary copy. The service test launches Node on a temporary port and checks HTTP responses and restarts. Neither test needs a production disk, a public hostname or access to a live account.

## Deployment

Use a Node web service with HTTPS and a persistent disk. GitHub Pages cannot run this server. See [DEPLOY.md](DEPLOY.md) for Railway and Render setup, first sign-in and operational limits.

Keep personal data, recordings, local databases, credentials, and environment files out of Git. Use only non-sensitive test material until the installation has appropriate privacy and security controls.
