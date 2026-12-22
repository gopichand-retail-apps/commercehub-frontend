# CommerceHub frontend

- Common Ground storefront and merchant offers workspace with synthetic sessions and simulated checkout.
- Next.js 16, React and TypeScript. Node 24 and npm. The app stays on loopback for local work.
- Frontend and API defaults are 5301 and 5302. Playwright uses isolated ports 5303 and 5304.
- All authored UI copy belongs in `public/commercehub-model.json`. The provider validates fetched and bundled models.
- Mock API selection defaults to true. See the README for the mock and real origin settings.
- Money uses integer minor units. The API owns prices, stock, authorization and order state.
- Run `npm.cmd run dev` locally. Run `npm.cmd run format:check`, `lint`, `typecheck`, `test:unit`, `build` and `test:e2e` before delivery.
- See [README](README.md), [architecture](docs/architecture.md) and the backend [OpenAPI contract](../commercehub-backend/docs/openapi.yaml).
