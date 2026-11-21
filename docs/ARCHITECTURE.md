# Frontend Architecture

This document describes how data flows through the frontend and the conventions every feature should follow.

## Stack

- React + TypeScript + Vite
- React Router (`react-router-dom`) for routing
- Axios for HTTP
- Zod for API response validation
- React Context + custom hooks for state
- Vitest + `@testing-library/react` for testing

## Data flow

```
Component -> Context (via custom hook) -> API layer (axios + Zod + adapter) -> Backend
```

Rules:
- Components do not import axios or call the API layer directly. They consume context hooks (`useAuthContext()`, `useCartContext()`, etc.) as well as props and local UI state.
- The API layer **never** touches React state, contexts, or hooks. It only makes HTTP calls, validates the response shape, adapts it to an internal type, and returns typed data or throws.
- Contexts are the only layer allowed to call the API layer.
- Domain types are shared between the layers; raw backend types are represented separately by Zod schemas.

## Folder structure

```
.github/
  workflows/      # CI/CD workflows
docs/
  ARCHITECTURE.md # this file
src/
  adapters/       # transforms validated API types into internal domain types
  api/            # axios instance + one file per resource (userApi.ts, inventoryApi.ts)
  assets/         # static assets (images, icons, etc.)
  components/     # UI, consumes context hooks and props
  contexts/       # one context+provider+hook per domain (AuthContext.tsx)
  hooks/          # reusable hooks
  layouts/        # page shell (header/footer), always mounted, not route content
  pages/          # route pages (ShopPage.tsx, BalancePage.tsx)
  schemas/        # Zod schemas for api response validation
  styles/         # global styles
  tests/          # unit and integration tests, mirrors src/ structure (not co-located)
  types/          # ambient domain types and asset declarations
  utils/          # shared utilities
```

Path alias: `@/*` maps to `./src/*` (configured in both `vite.config.ts` and `tsconfig.json`).

Naming conventions:
- API file: `xApi.ts`, exports an object of plain async functions (`userApi.getCurrentUser`, `userApi.getUsers`)
- Context file: `XContext.tsx`. Providers and hooks are exported; hooks are also default-exported:
  ```ts
  export const XProvider: React.FC<{ children: ReactNode }> = ({ children }) => { ... };
  export const useXContext = () => { ... };
  export default useXContext;
  ```
  Consumers use either the named or default hook export.
- Schema file: `schemas/api.ts` — Zod schemas named `api*` (e.g. `apiUser`, `apiGroup`) with corresponding inferred `Api*` types, representing the **raw backend shape**, not the internal domain type.
- Adapter file: `adapters/xAdapter.ts` — exports conversion functions (e.g. `userAdapter.apiUserToUser`) that convert validated API data into internal domain types.

## Routing

- Defined in `src/App.tsx` using `react-router-dom`'s `<Routes>`/`<Route>`.
- Route-to-page mapping is a plain array (`{ url, component }`) mapped into `<Route>` elements, rather than one `<Route>` written out per page — new pages get added to this array.
- `/login` and `/callback` (OAuth redirect handler) are the only unauthenticated routes.
- Every other route is wrapped in a single `<Route element={<ProtectedRoute/>}>` parent, which uses React Router's nested-route `<Outlet/>` pattern: `ProtectedRoute` checks `isLoggingIn`/`isAuthenticated` from `useAuthContext()` and either shows a loading state, redirects to `/login`, or renders `<Outlet/>` (which renders the matched child route).
- Unknown paths (`*`) redirect to `/` via `<Navigate replace>`.
- `<Header/>` and `<Footer/>` (from `layouts/`) are rendered once, outside `<Routes>`, so they persist across page navigation — they are not part of any route.
- `App.tsx` displays a connection-status banner independently of the current route. Login loading is handled by `ProtectedRoute` and `LoginPage`.

## API layer (axios + Zod + adapters)

API functions that return domain data generally follow this pipeline:

```
axios response -> unwrap response.data -> Zod .safeParse against api* schema -> adapter transforms to internal type -> return
```

- **Axios instance**: `src/api/axiosInstance.ts` uses `baseURL: '/api'`. `setAuthToken(token)` sets or removes the default bearer header. A response interceptor emits `auth:unauthorized` for authenticated 401 responses, excluding token requests; `AuthContext` listens for it and logs out.
- **Authentication**: `AuthContext` installs and stores the token, checks expiry and schedules logout. A remembered client is reauthenticated shortly before expiry using its stored credentials. On startup, remembered sessions restore a valid stored token or attempt the appropriate login flow. Client IDs and secrets are stored in local storage after client login even without "Remember me" and are not cleared by logout.
- **Response envelope**: many resource endpoints return a nested `response.data.data` payload; OAuth token responses are validated directly from `response.data`. Check the endpoint's schema rather than assuming a common envelope.
- **Validation**: API functions use `.safeParse()` against schemas in `schemas/api.ts` and throw on invalid responses. Error logging and wrapping vary between endpoints.
- **Adapters run only on validated data**: the adapter is called with `parsed.data`, never with the raw response. Adapters can assume their input already matches the `Api*` shape and don't need to defensively re-check it.
- **Typing**: API functions generally return internal domain types (`User`, `GroupInfo`) rather than exposing raw backend shapes.

Example:
```ts
// api/userApi.ts
import api from './axiosInstance';
import userAdapter from '../adapters/userAdapter';
import { apiGroup } from '../schemas/api';

export const usersApi = {
  getGroupInfo: async (): Promise<GroupInfo> => {
    const response = await api.get('/group');
    const parsed = apiGroup.safeParse(response.data.data.group);
    if (!parsed.success) {
      console.error('Zod: Unexpected /group shape:', parsed.error.issues);
      throw new Error('Failed to parse group info');
    }
    return userAdapter.apiGroupToGroupInfo(parsed.data);
  },
};

export default usersApi;
```

Some functions wrap errors while others throw directly. Preserve useful error details when adding or changing API calls.

## Context layer

- One context per domain/feature (Auth, Cart, Notifications, etc.) — not one giant global context.
- Contexts call the API layer inside actions or effects and expose domain-specific state and actions. Errors are handled according to the action, often using notifications or a boolean result; some actions also rethrow.
- **Expose a custom hook** rather than the raw context:
  ```ts
  export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => { ... };

  export const useAuthContext = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuthContext must be used within AuthProvider');
    return ctx;
  };

  export default useAuthContext;
  ```
  Hooks can be imported by name or as the default export.
- **Provider nesting order matters** and is defined in `src/contexts/Providers.tsx`:

  ```
  ConnectionProvider
    NotificationProvider
      AuthProvider
        TransactionRefreshProvider
          UsersProvider
            InventoryProvider
              TransactionsProvider
                CartProvider
                  ClientProvider
                    ModalProvider
  ```

  **Rule**: a provider must be nested *inside* (as a descendant of) every provider whose context it calls internally via `useXContext()`. This is not arbitrary — it's the required topological order given each provider's actual dependencies:

  | Provider | Depends on (calls internally) |
  |---|---|
  | `ConnectionProvider` | none (polls the API directly) |
  | `NotificationProvider` | none |
  | `AuthProvider` | `useNotificationContext` |
  | `TransactionRefreshProvider` | none |
  | `UsersProvider` | `useAuthContext`, `useNotificationContext`, `useTransactionRefreshContext` |
  | `InventoryProvider` | `useAuthContext`, `useNotificationContext`, `useTransactionRefreshContext` |
  | `TransactionsProvider` | `useUsersContext`, `useInventoryContext`, `useAuthContext`, `useNotificationContext`, `useTransactionRefreshContext` |
  | `CartProvider` | `useTransactionsContext`, `useNotificationContext`, `useAuthContext` |
  | `ClientProvider` | `useAuthContext`, `useNotificationContext` |
  | `ModalProvider` | none |

  If you add a context that calls another context's hook, nest it inside that provider. `TransactionRefreshProvider` breaks the dependency cycle between transactions and user/inventory mutations: deposits and stock refills trigger its signal, and `TransactionsProvider` refetches when the signal changes.

- `ConnectionProvider` checks `/health` on startup, every 60 seconds, on focus, and when the page becomes visible. Two consecutive failures show the offline banner; one successful check clears it.
- Transactions are paginated in batches of 20. The user filter is sent to the server; search, date, type and removed-transaction filters apply only to the loaded page.

## Component layer

- Components consume context hooks and render based on the domain-specific state they expose.
- Components never duplicate context state into local `useState` unless it's purely local UI state (e.g. form input before submit).
- **Pages** (`pages/`) follow the same rule as components — they call context hooks directly (e.g. `useUsersContext()`, `useAuthContext()`, `useModalContext()`) rather than receiving data via props.
- A small subcomponent used only by one page may be defined in that page's file.

## Modal pattern

Three layers, from generic to specific:

1. **`Modal.tsx`** (rendered by `ModalProvider`) — a full-screen overlay. A click on the backdrop itself or the Escape key calls `onClose` (wired to `closeModal()`).
2. **`PopupWindow.tsx`** — the actual visual modal shell almost every modal content component should render into. It provides:
   - An optional `title` header
   - A close button wired to `closeModal()` and an optional `onClose` callback
   - The overlay checks the event target, so clicks inside the popup do not close it.
3. **`ActionPopupWindow.tsx`** — wraps `PopupWindow` with an accept button and defaults `onAccept` to its `onClose` callback. The action must close the modal itself when appropriate.

**How to open a modal**: call `openModal(<YourPopupComponent {...props} />)` from `useModalContext()`, typically from a click handler in a page or component (e.g. `BalancePage`'s `UserBalance` subcomponent).

**How a modal closes itself**: content components call `closeModal()` (from `useModalContext()`) after a successful action. `RefillPopup` does this when its `refillAction` returns true and notifies the user on failure.

**Convention**: use `PopupWindow` or `ActionPopupWindow` for the standard popup layout and close button; the overlay handles backdrop clicks.

## Types

- Location: `src/types/global.d.ts` — ambient/global, so internal domain types (`User`, `GroupInfo`) are used across the codebase without explicit imports.
- Raw backend response types live separately as Zod-inferred types in `schemas/api.ts` (`ApiUser`, `ApiGroup`, etc.) — these are **not** the same as the internal domain types and should never be used directly in components or contexts.
- Since types are hand-written (not generated from backend), **when the backend contract changes, the schema + adapter + type + API function must all be updated simultaneously.**

## Environment & tooling

- **No build-time API URL.** The frontend uses relative `/api/*` paths. `API_URL` configures Vite's development and preview proxy; it is not baked into the frontend bundle.
- **`axiosInstance.ts`**: `baseURL: '/api'`. The OAuth redirect in `authApi.userAuthenticate` also uses a relative path (`/api/oauth2/authorize`).
- **Who forwards `/api/*` to the backend, per environment**:
  - **Production (Docker)**: `nginx.conf`'s `location /api/` proxies to the backend container, stripping the `/api` prefix before forwarding (`proxy_pass http://strecklista-backend:8080/;` — note the trailing slash, which is what does the stripping).
  - **Local dev (`npm run dev`)**: Vite's `server.proxy['/api']` forwards to `API_URL` (default `http://localhost:8080`) and strips the prefix (`rewrite: path => path.replace(/^\/api/, '')`).
  - **`npm run preview`**: Vite inherits the server proxy configuration for preview, which loads environment settings in production mode.
  - All proxies must strip the prefix identically, since the backend's real routes have no `/api` prefix (e.g. `/group/item`, not `/api/group/item`).
- ⚠️ If you're ever debugging a "requests aren't reaching the backend" issue in a new environment, check that whatever's serving the built app in front of it (nginx, or an equivalent reverse proxy) actually has an `/api/*` → backend rule with the prefix stripped — the app itself has no fallback and no way to reach the backend without one.
- **Theme**: `initTheme()` in `src/main.tsx` restores browser-local colour overrides before React renders. The style page can reset them.

## Testing

- Framework: **Vitest** (`describe`/`it`/`expect`/`vi`) + `@testing-library/react` + `@testing-library/user-event`.
- Test files live under `src/tests/`, mirroring the `src/` folder structure (`tests/api/`, `tests/layout/`), rather than being co-located next to the source file.
- **Mocking axios**: `vi.mock('../../api/axiosInstance')`, then cast the mocked module to an object of `vi.fn()`s for `get`/`post`/`patch` and set return values per-test with `mockResolvedValueOnce` / `mockRejectedValueOnce`.
- **No shared global `render()` test util yet** — each test file defines its own local wrapper function for the providers it needs, e.g.:
  ```tsx
  function renderWithBrowserRouter(children: React.ReactNode) {
    return render(
      <BrowserRouter>
        <NotificationProvider><AuthProvider>{children}</AuthProvider></NotificationProvider>
      </BrowserRouter>
    );
  }
  ```
  If more tests start needing the same provider combinations, consider consolidating into a shared test-utils file rather than duplicating these wrappers per test file.

## Golden path example

Use this as the template when adding a new resource end-to-end:

1. `schemas/api.ts` — define the raw `api*` Zod schema (e.g. `apiProduct`) and inferred `Api*` type
2. `types/global.d.ts` — define the internal domain type (`Product`)
3. `adapters/productAdapter.ts` — `apiProductToProduct(apiProduct): Product`
4. `api/productApi.ts` — `getProduct`, `createProduct`, etc. (unwrap response -> `.safeParse` -> adapt -> return)
5. `contexts/ProductContext.tsx` — `ProductProvider`, `useProductContext()` + `export default useProductContext` (calls the API layer and surfaces failures appropriately)
6. Add `ProductProvider` to `contexts/Providers.tsx` in the correct nesting position relative to any context it depends on
7. `components/ProductCard.tsx` or `pages/ProductPage.tsx` — consumes `useProductContext()`

## Anti-patterns to avoid

- ❌ Calling axios directly inside a component
- ❌ Putting business logic in the API layer
- ❌ Exporting a context object directly instead of a hook
- ❌ Duplicating context state into local component state
- ❌ Using `any` for API response types
- ❌ Using an `Api*` schema type directly in a component or context instead of the adapted internal type
- ❌ Calling `.parse()` instead of `.safeParse()` in the API layer (throws an uncontrolled ZodError instead of a clean, logged failure)
- ❌ Wrapping the parse+adapt step in a try/catch that re-throws a generic error, masking the original Zod validation error
- ❌ Skipping `PopupWindow`/`ActionPopupWindow` when a modal needs the standard popup layout and close button
- ❌ Adding a new context provider to `Providers.tsx` without checking whether it needs to sit inside a provider it depends on
- ❌ Constructing an absolute backend URL in frontend code (e.g. reintroducing a build-time API base variable) — always use a relative `/api/*` path and let the reverse proxy route it

---
*This is a living document — update it when conventions change or new patterns are introduced.*
