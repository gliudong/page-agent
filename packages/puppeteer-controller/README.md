# @page-test/puppeteer-controller

Node.js [`IPageController`][ipc] implementation backed by [Puppeteer][pptr], plus a high-level YAML task runner. Lets you drive [page-agent][pa] against a real browser from a Node script or CI pipeline — no browser extension required.

Part of the [page-agent][pa] monorepo. See [`docs/puppeteer-hybrid-architecture.md`](../../docs/puppeteer-hybrid-architecture.md) for the architecture.

## Install

```bash
npm install @page-test/puppeteer-controller puppeteer
```

Puppeteer (`^22`) is a peer runtime dependency — install it alongside this package.

## Quick start — run a YAML task

```ts
import { runYamlTask } from '@page-test/puppeteer-controller'

const { report } = await runYamlTask({
  file: './demo.yaml',
  llm: {
    baseURL: process.env.LLM_BASE_URL!,
    model: process.env.LLM_MODEL_NAME!,
    apiKey: process.env.LLM_API_KEY,
  },
  launch: { headless: false }, // default is headless: true
})

console.log(report.summary)
```

The YAML format is the same one consumed by the browser-side `PageAgent.runTest` — see [`docs/yaml-test-dsl-spec.md`](../../docs/yaml-test-dsl-spec.md) for the full schema. A worked example lives at the repo root: [`demo.yaml`](../../demo.yaml).

### Run the example in this repo

If you've cloned the repo, there's a self-contained, copy-pasteable example at [`example/run-yaml-task.mjs`](./example/run-yaml-task.mjs) showing the minimal `runYamlTask` call. Because the monorepo is source-first (dev `main` → `src/*.ts`), you can't run it with plain Node directly — use `verify-published.mjs`, which stages the packages as if published, installs them, and runs the example inside that environment:

```bash
# 1. Build all workspace packages
npm run build:libs

# 2. Run the example through the published-consumption path
LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL_NAME=qwen3:14b \
  node packages/puppeteer-controller/example/verify-published.mjs
```

The example itself is what you'd copy into your own project after `npm install @page-test/puppeteer-controller` — see its header for all options (`CHROME_PATH`, `HEADED`, custom task yaml).

### Environment variables

The runner itself takes config via the `llm` option, but the example script (`scripts/run-demo.mjs`) follows the convention used elsewhere in the repo:

| Variable         | Required | Description                       |
| ---------------- | -------- | --------------------------------- |
| `LLM_BASE_URL`   | yes      | LLM API base URL                  |
| `LLM_MODEL_NAME` | yes      | Model name                        |
| `LLM_API_KEY`    | no       | API key (omit for local providers)|
| `CHROME_PATH`    | no       | Override Chrome executable path   |
| `CHROME_PROFILE` | no       | Run inside an existing profile by name (e.g. `JCLocal`) or dir (e.g. `Profile 1`) |
| `HEADED`         | no       | `1` to run with a visible browser |

### Run the bundled example

```bash
LLM_BASE_URL=... LLM_MODEL_NAME=... LLM_API_KEY=... \
  node packages/puppeteer-controller/scripts/run-demo.mjs
```

## API

### `runYamlTask(options): Promise<RunYamlTaskResult>`

Executes a YAML test spec end-to-end in a Puppeteer-launched browser. Owns the full browser lifecycle (launch → navigate → run → close), so callers don't manage puppeteer directly.

**`RunYamlTaskOptions`**

| Field           | Type                       | Description                                                            |
| --------------- | -------------------------- | ---------------------------------------------------------------------- |
| `file`          | `string`                   | Path to a YAML file. Mutually exclusive with `yaml`.                   |
| `yaml`          | `string`                   | YAML content as a string. Mutually exclusive with `file`.              |
| `llm`           | `{ baseURL, model, apiKey? }` | LLM endpoint config (required).                                    |
| `launch`        | `{ headless?, executablePath?, userDataDir?, profileDirectory?, ... }` | Puppeteer launch options. Default `{ headless: true }`. Pass `userDataDir` + `profileDirectory` to reuse a logged-in Chrome profile (cookies/sessions); this forces headed mode. ⚠️ Close the regular Chrome using that profile first.  |
| `agent`         | `{ maxSteps?, language?, stepDelay? }` | Agent tuning. `maxSteps` defaults to 40.                |
| `controller`    | `{ viewportExpansion? }`   | `-1` full page, `0` viewport only (default), positive = expand N px.   |
| `navigateWaitMs`| `number`                   | Extra wait after `page.goto` for SPA render. Default `1000`.           |

**Returns** `{ report: TestReport, rawHistory: HistoricalEvent[] }`.

The runner registers the `assert` / `query` / `wait_for_condition` testing tools (mirroring `PageAgent.runTest`), so `aiAssert` / `aiQuery` / `aiWaitFor` steps in the YAML work out of the box.

### `PuppeteerController`

Lower-level: implements [`IPageController`][ipc] over a Puppeteer `Page`. Use this directly when you want to manage the browser yourself and drive `PageAgentCore` manually.

```ts
import puppeteer from 'puppeteer'
import { PuppeteerController } from '@page-test/puppeteer-controller'
import { PageAgentCore } from '@page-test/core'

const browser = await puppeteer.launch({ headless: false })
const page = await browser.newPage()
await page.goto('https://example.com')

const controller = new PuppeteerController(page)
const agent = new PageAgentCore({
  baseURL: '...', model: '...', apiKey: '...',
  pageController: controller,
})

const result = await agent.execute('Fill in the form and submit')
await browser.close()
```

**Constructor:** `new PuppeteerController(page: Page, config?: { viewportExpansion?, domBundlePath? })`

The controller injects a prebuilt DOM extraction bundle via `page.evaluateOnNewDocument`, so `window.__pageAgent*` helpers survive every navigation. The bundle path is resolved automatically from `@page-test/page-controller/dom-bundle-path` — build it first with `npm run build` in `packages/page-controller`.

[pa]: https://github.com/YOUR_GITHUB_USER/page-agent
[pptr]: https://pptr.dev/
[ipc]: https://github.com/YOUR_GITHUB_USER/page-agent/blob/main/packages/page-controller/src/IPageController.ts
