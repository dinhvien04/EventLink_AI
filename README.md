<a href="https://eventlink-ai.vercel.app/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/eventlink-night.svg#still">
    <img src="./docs/assets/eventlink-night.svg" width="100%" alt="EventLink AI — Discover events in Vietnam and plan the whole trip. Open the live app.">
  </picture>
</a>

<p align="center">
  <strong><a href="https://eventlink-ai.vercel.app/">Explore events</a></strong>
  &nbsp; · &nbsp; <a href="https://eventlink-ai.vercel.app/assistant">Ask AI</a>
  &nbsp; · &nbsp; <a href="https://eventlink-ai.vercel.app/map">Map</a>
  &nbsp; · &nbsp; <a href="https://eventlink-ai.vercel.app/concerts/calendar">Calendar</a>
  &nbsp; · &nbsp; <a href="docs/README.md">Documentation</a>
  &nbsp; · &nbsp; <a href="#tiếng-việt">Tiếng Việt</a>
</p>

# Can I go for 100,000 ₫?

A free workshop across town can still cost a student two bus fares, lunch and an afternoon. **EventLink AI** helps people in Vietnam find events, check the source and work out what it will cost to get there.

> **Try this in the [AI Assistant](https://eventlink-ai.vercel.app/assistant)**<br>
> “Find a free workshop in Hanoi this weekend. I have 100,000 ₫ for the whole trip. Is there any information about wheelchair access?”

| ✦ Find a date | ✦ Check the details | ✦ Plan the trip |
| :--- | :--- | :--- |
| Browse workshops, job fairs, festivals and [concerts](https://eventlink-ai.vercel.app/concerts). Filter by city, date or price. | Open an event to see the source, ticket status and accessibility information. Save a date to your [watchlist](https://eventlink-ai.vercel.app/watchlist). | Check the [venue map](https://eventlink-ai.vercel.app/map), add travel and food in the [budget planner](https://eventlink-ai.vercel.app/planner), then export the event to your calendar. |

### What can you trust?

**A date on the calendar doesn’t guarantee a seat.** EventLink keeps those questions separate. Check the original source again before travelling.

- **Tickets** &nbsp;·&nbsp; A sale link alone does not establish availability. Missing prices stay unknown. The 3D pass is a preview and cannot be used for admission.
- **Access** &nbsp;·&nbsp; Missing accessibility information stays unknown. Ask the organizer before relying on a particular accommodation.
- **Location** &nbsp;·&nbsp; Only sourced venues get pins. Events without coordinates stay in the list. *Near me* asks first and calculates straight-line distance on your device. The optional street layer requests tiles for the visible area from OpenStreetMap.

## Tiếng Việt

**Vé miễn phí, cả chuyến đi hết bao nhiêu?** EventLink AI giúp bạn tìm sự kiện ở Việt Nam, kiểm tra nguồn đăng ký và tính cả chi phí đi lại, ăn uống trước khi quyết định.

> [Hỏi thử trợ lý](https://eventlink-ai.vercel.app/assistant)<br>
> “Cuối tuần này ở Hà Nội có workshop miễn phí nào không? Mình có 100.000 đồng cho cả chuyến đi. Địa điểm có lối vào cho xe lăn không?”

Tìm được lịch phù hợp, bạn có thể [xem bản đồ](https://eventlink-ai.vercel.app/map), [lưu theo dõi](https://eventlink-ai.vercel.app/watchlist) hoặc [lập ngân sách](https://eventlink-ai.vercel.app/planner). Nếu nguồn chưa xác nhận còn vé, hãy kiểm tra lại với ban tổ chức trước khi lên đường.

## Under the hood

The [Next.js app](src/app) uses TypeScript and React. The assistant starts with the catalog for supported requests. When configured, Cloudflare Workers AI can call server tools to look up events and inspect sources. The application checks the evidence behind ticket claims.

| Layer | How it works | Code |
| :--- | :--- | :--- |
| Discovery | Search reviewed schedules in Neon Postgres. Live search uses Tavily first, with Exa behind the shared quota policy. | [Catalog](src/server/db/catalog-search.ts) · [Search](src/server/search) |
| Assistant | Carry context across follow-up questions and compare options against the same constraints. | [Conversation](src/lib/concierge-runtime.ts) · [Workers AI](src/server/ai) |
| Map | Load Leaflet on demand, group nearby pins and keep the list usable when the map API is unavailable. | [Map UI](src/components/map) · [Coordinates](docs/archive/sprint-06/SPRINT6_VENUE_COORDINATES.md) |
| Planning | Track events, estimate trip costs and review recorded outcomes. | [Planner](src/server/planner) · [Watchlist](src/server/watchlist) · [Impact](src/server/impact) |

## Run locally

Use **Node.js 24** and npm.

```sh
git clone https://github.com/dinhvien04/EventLink_AI.git
cd EventLink_AI
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). You can start the interface without credentials. Without a configured database, catalog and workspace requests can report that the service is unavailable. Use the fixture tests below to try those flows locally.

<details>
<summary><strong>Optional services and local configuration</strong></summary>

Use [`.env.example`](.env.example) as a starting point for an untracked `.env.local`. Use an isolated development database. Keep provider credentials on the server.

- [Database readiness](docs/archive/sprint-06/SPRINT6_DATABASE_READINESS.md) covers the runtime role and required schema.
- [Map activation](docs/archive/sprint-06/SPRINT6_MAP_ACTIVATION.md) covers the separate map flag, venue review and rollback.
- [Workers AI configuration](src/server/ai/workers-ai.ts) defines the required account, token and model settings.

The browser tests use fixtures. Leave paid services and scheduled collection disabled for test runs.

</details>

<details>
<summary><strong>Run the checks used by GitHub Actions</strong></summary>

```sh
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

For a smaller first run, use `npm test` for the UI unit tests. Guarded Neon integration tests require a separate test database and skip when it is unavailable.

[CI workflow](.github/workflows/eventlink-ci.yml) · [Test runs](https://github.com/dinhvien04/EventLink_AI/actions/workflows/eventlink-ci.yml)

</details>

---

<p align="center">
  <strong>EventLink AI &nbsp; ✦ &nbsp; Made for Vietnam</strong><br>
  <a href="PROJECT_PLAN.md">Project plan</a> &nbsp; · &nbsp;
  <a href="src/contracts/eventlink.ts">API contracts</a> &nbsp; · &nbsp;
  <a href="https://github.com/dinhvien04/EventLink_AI/issues">Report an issue</a>
</p>
