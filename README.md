# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## OAuth 2.0 setup (server-side code exchange)

OAuth uses the Google Identity Services authorization-code flow. Only an authenticated Super Admin can connect Google OAuth. The browser receives a short-lived access token; the Client Secret stays in the Apache server environment and is never sent to JavaScript.

1. Create a Google OAuth client of type **Web application**.
2. Add the app's exact origin to **Authorized JavaScript origins** and **Authorized redirect URIs**. For the Laragon/XAMPP URL `http://localhost/jasvicall`, the origin is `http://localhost`. For Vite, add `http://localhost:5173` as well.
3. Enter the Client ID in the app's OAuth settings.
4. Configure the matching Client Secret in Apache outside the public project files, for example in the Apache server or virtual-host configuration:

   ```apache
   SetEnv JASVICALL_GOOGLE_CLIENT_SECRET "paste-the-client-secret-here"
   ```

5. Restart Apache and sign in to JASVICALL as Super Admin before connecting Google.

Do not put the Client Secret in frontend code, `public/`, or a Git repository. The OAuth backend requires PHP cURL and an authenticated Super Admin session.
