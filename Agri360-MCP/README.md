# Agri360 MCP

A Next.js App Router demo for deciding where to plant and how to manage a parcel. The first view is a simulated chilli plot near Lam, Guntur. The dashboard and agents share real saved boundaries, permissions, drafts and review decisions. Soil, neighbours, weather, prices, risk, travel times and model comparisons are synthetic.

## Start on a Mac or PC

Install Node.js 22.14+ (tested on 24). In the extracted project folder run

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Choose **Quick demo tour**. No key or model download is required. For the production build, stop the dev server, run `npm run build`, then `npm start`. Open it online once to cache the production shell. The current parcel snapshot is kept in localStorage. Offline views are read-only.

**First browser pairing.** Use one trusted local machine. The first browser on loopback gets an HttpOnly operator cookie. If you switch browsers, run `npm run owner` in this folder, restart and use the new value of AGRI_OWNER_KEY in .env.local. The key is for the operator only. Local data lives in .agri/workspace.json. Back up that directory before moving machines. Do not publish it or expose this demo server to the public internet.

## Optional Google Maps

Copy .env.example to .env.local if you have no local file yet. Enable the [Maps JavaScript API](https://developers.google.com/maps/documentation/javascript/get-api-key) in Google Cloud, review billing, and restrict a browser key to that API and your origin, for example http://127.0.0.1:3000/*. Set NEXT_PUBLIC_MAPS_API_KEY in .env.local. Restart development or rebuild production. The browser key is public by design. Leave it blank for the vector atlas.

Use the search icon for decimal latitude and longitude, then **Draw parcel**. Click three or more corners, enter a name and save. In **Edit**, drag corners, click to insert or select a vertex and remove it. The overlay uses local planar coordinates for small parcels. The atlas is illustrative. Satellite mode changes the base map only.

## Connect an MCP client

1. Open **MCP vault**. Enable only the tools needed. Click **Issue token**, then **Copy config with token** before reloading. The single 24-hour bearer session can be rotated or revoked. Do not show the token on a recording.
2. Add the JSON to a compatible Streamable HTTP client on this computer. Use the client's equivalent server and header settings if its config format differs. The local endpoint is `http://127.0.0.1:3000/api/mcp`. A cloud agent cannot reach your laptop's loopback address.
3. In the connected agent ask “Read the soil and boundaries of lam-east. Propose a Chilli plan with drip irrigation and hold for field inspection.” Refresh the client tool list after changing permissions. Open **Audit & arena** to review the request. The panel polls every 3.5 seconds.

```json
{
  "mcpServers": {
    "agri360": {
      "type": "http",
      "url": "http://127.0.0.1:3000/api/mcp",
      "headers": { "Authorization": "Bearer <SESSION_TOKEN>" }
    }
  }
}
```

To test with the included official SDK client on macOS, open a second Terminal window in the project folder, start bash, then paste the token only when prompted. In the vault use **Reveal** privately to select just the token. The second command below is optional and creates one pending draft.

```bash
read -rs -p 'MCP token: ' AGRI_MCP_TOKEN && export AGRI_MCP_TOKEN
npm run test:mcp
npm run test:mcp -- --draft
unset AGRI_MCP_TOKEN
```

The private hosted edition has separate storage and an additional sign-in boundary. Its native site connection uses /mcp with host-managed identity and the same tool switches. Revoking a bearer session affects /api/mcp. Disable individual scopes to revoke tools for both paths. For third-party clients use the local project above.

## Contracts and limits

- POST JSON-RPC 2.0 supports initialize, server/discover, ping, tools/list, tools/call, resources/list and resources/read. GET returns 405. Each saved parcel exposes agri://parcel/{id}/boundary and /soil subject to the matching tool permission.
- get_field_boundaries, get_soil_suitability and get_spray_window take parcel_id. get_weather_forecast takes lat, lng and days (1–7). get_mandi_net_margins takes crop, lat and lng. All input schemas reject additional properties.
- propose_farm_plan takes parcel_id, crop, irrigation_type (drip or flood) and spray_schedule (a review note up to 180 characters). Supported crops are Chilli, Cotton, Maize, Rice and Groundnut. A plan always starts pending_approval. Only the dashboard can record approval or rejection. Stale drafts must be rejected. There is no execution path to field equipment, SMS, suppliers or chemical services.
- The 5×5 grid scores cell centres. Averages use centres inside the plot. Buyer values are INR for one 100 kg load less haulage and handling, before production costs. Travel rings assume 32 km/h, a 1.3 distance factor and four minutes of handling. They are schematic estimates. Boundary checks use three fixed example polygons near Lam.
- The drift screen uses invented thresholds. Never treat its suggested check time as permission to spray. Verify actual label directions, conditions, local requirements and sensitive areas with a qualified adviser. [Drift background](https://www.epa.gov/reducing-pesticide-drift/introduction-pesticide-drift).
- This is a single-operator hackathon build. Local storage uses one Node process. The private host uses a versioned D1 row. Normalise the audit log and add real authentication, access controls, rate limits and retention rules before production use. Crop and scenario comparisons are illustrative, with no validated yield or safety predictions.

## Code and checks

app/ contains the page and Node routes. components/ contains the atlas, editor and inspectors. lib/geo.ts handles geometry, lib/services.ts exposes swappable SoilSource, WeatherSource and MarketSource interfaces, and lib/rpc.ts handles MCP. lib/workspace.ts gates owner actions. lib/local.ts and lib/worker.ts implement storage adapters. The optional hosting build is skipped without the original private deployment manifest.

Run `npm run typecheck` and `npm test`. The suite includes an official SDK client using an in-process HTTP transport, schema rejection, permissions, revocation, concurrent decisions and geometry. See [MCP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) for client details.

Developed with AI assistance. Document your own changes and contribution history before entering a hackathon.
