import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { chromium } from "playwright"

const endpoint = process.env.OPENCODE_CDP_ENDPOINT ?? "http://127.0.0.1:9222"
const requireBoard = process.argv.includes("--require-board")
const outputDir = "test-results/desktop"

await mkdir(outputDir, { recursive: true })

let browser
try {
  browser = await chromium.connectOverCDP(endpoint, { timeout: 5_000 })
} catch (error) {
  console.error(`Cannot connect to OpenCode Desktop at ${endpoint}.`)
  console.error("Save your work, exit Desktop, then run scripts/start-opencode-cdp.ps1 and retry.")
  console.error(error.message)
  process.exitCode = 1
}

if (browser) {
  try {
    const pages = browser.contexts().flatMap((context) => context.pages())
    console.log(`Connected to Desktop. Chromium pages: ${pages.length}`)

    for (const [index, page] of pages.entries()) {
      console.log(`[${index}] title=${JSON.stringify(await page.title())} url=${page.url()}`)
    }

    assert.ok(pages.length > 0, "OpenCode Desktop exposed no renderer pages over CDP")

    const page = pages.find((candidate) => candidate.url().startsWith("oc://")) ?? pages[0]
    page.on("pageerror", (error) => console.error(`[pageerror] ${error.message}`))
    page.on("console", (message) => {
      if (message.type() === "error") console.error(`[console.error] ${message.text()}`)
    })

    await page.screenshot({ path: `${outputDir}/desktop.png`, fullPage: false })
    const bodyText = await page.locator("body").innerText({ timeout: 10_000 }).catch(() => "")
    console.log(`Renderer body preview: ${JSON.stringify(bodyText.slice(0, 700))}`)

    if (requireBoard) {
      assert.match(bodyText, /Board/i, "Board is not visible. Open AgentDock Board in Desktop, then rerun.")
      console.log("Board smoke assertion passed.")
    } else {
      console.log("Desktop renderer smoke check passed. Open AgentDock Board and run npm run desktop:test for the Board assertion.")
    }
  } finally {
    // Do not close the user's Desktop browser; this process only attaches to it.
    await browser.close()
  }
}
