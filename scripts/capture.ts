/**
 * Renders the profile's images with the renderer of federicolopez.uy and encodes them.
 *
 *   bun scripts/capture.ts                      every image
 *   bun scripts/capture.ts hero rekon-dark      only the names that contain a filter
 *   bun scripts/capture.ts --sheet out/ hero    PNG frames for review, nothing encoded
 *
 * SITE_DIR points to a checkout of the site; it is only read.
 * Needs bun, avifenc, cwebp and Playwright's Chromium (`bun install` in this folder).
 */
import { $ } from 'bun'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import type { Api } from './scenes'

const HERE = import.meta.dir
const ASSETS = resolve(HERE, '../assets')
const SITE = resolve(process.env.SITE_DIR ?? resolve(HERE, '../../04-sitios-web/federicolopez.uy'))

/** Density: the wide column is 846 px on GitHub, the narrow one 293 to 490. */
const SCALE = { wide: 2, narrow: 2.4 }
/** Only the shattering needs 30 frames a second; the rest moves slowly. */
const fpsOf = (scene: string) => (scene === 'hero' ? 30 : 20)
/** AV1 quantizer: 0 is the best, 63 the worst. */
const CQ = 40

type Size = keyof typeof SCALE
interface Job {
  file: string
  scene: string
  size: Size
  theme: 'light' | 'dark'
}
type Page = Window & { api: Api }

const jobs: Job[] = []
for (const size of ['wide', 'narrow'] as const) {
  const suffix = size === 'narrow' ? '-narrow' : ''
  for (const scene of ['hero', 'pentagoo', 'contact']) jobs.push({ file: scene + suffix, scene, size, theme: 'light' })
  for (const scene of ['autop2p', 'rekon', 'trajectory'])
    for (const theme of ['light', 'dark'] as const) jobs.push({ file: `${scene}${suffix}-${theme}`, scene, size, theme })
}

async function bundle() {
  const out = await Bun.build({
    entrypoints: [join(HERE, 'scenes.ts')],
    plugins: [
      {
        name: 'site',
        setup(b) {
          b.onResolve({ filter: /^site:/ }, ({ path }) => {
            const file = join(SITE, path.slice(5))
            return { path: file.endsWith('.json') ? file : `${file}.ts` }
          })
        },
      },
    ],
  })
  if (!out.success) throw new AggregateError(out.logs)
  return out.outputs[0].text()
}

async function serve() {
  const js = await bundle()
  return Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const { pathname } = new URL(req.url)
      if (pathname === '/scenes.js') return new Response(js, { headers: { 'content-type': 'text/javascript' } })
      if (/^\/pe\/[\w-]+\.pe$/.test(pathname)) return new Response(Bun.file(join(SITE, 'public', pathname)))
      if (/^\/fonts\/\w+\.woff2$/.test(pathname)) return new Response(Bun.file(join(SITE, 'app', pathname)))
      return new Response(Bun.file(join(HERE, pathname === '/scenes.css' ? 'scenes.css' : 'scenes.html')))
    },
  })
}

async function open(browser: Browser, url: string, job: Job) {
  const page = await browser.newPage({
    deviceScaleFactor: SCALE[job.size],
    viewport: { width: 900, height: 1000 },
  })
  page.on('pageerror', (e) => console.error(job.file, e))
  await page.goto(url)
  await page.waitForFunction(() => 'api' in window)
  const info = await page.evaluate(
    ({ scene, size, theme }) => (window as unknown as Page).api.load(scene as 'hero', size, theme),
    job,
  )
  const { width, height } = (await page.locator('main').boundingBox())!
  const clip = { x: 0, y: 0, width, height: Math.floor(height) }
  const shot = async (t: number, path: string) => {
    await page.evaluate((s) => (window as unknown as Page).api.seek(s), t)
    await page.screenshot({ path, clip })
  }
  return { page, info, shot }
}

/** Runs `fn` over the items on `lanes` workers. */
async function pool<T>(items: T[], lanes: number, fn: (item: T, lane: number) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: lanes }, async (_, lane) => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item, lane)
    }),
  )
}

/** Identical consecutive frames become one longer frame. */
async function holds(paths: string[]) {
  const runs: { path: string; count: number }[] = []
  let last: unknown
  for (const path of paths) {
    const hash = Bun.hash(await Bun.file(path).arrayBuffer())
    if (hash === last) runs[runs.length - 1].count++
    else runs.push({ path, count: 1 })
    last = hash
  }
  return runs
}

async function render(browser: Browser, url: string, job: Job, tmp: string) {
  const fps = fpsOf(job.scene)
  const dir = join(tmp, job.file)
  await mkdir(dir)
  const first = await open(browser, url, job)
  const still = join(dir, 'still.png')
  await first.shot(first.info.still, still)
  const paths = Array.from({ length: Math.round(first.info.seconds * fps) }, (_, i) =>
    join(dir, `${String(i).padStart(4, '0')}.png`),
  )
  const lanes = paths.length ? [first, await open(browser, url, job)] : [first]
  await pool([...paths.keys()], lanes.length, (i, lane) => lanes[lane].shot(i / fps, paths[i]))
  await Promise.all(lanes.map((l) => l.page.close()))

  const out = join(ASSETS, job.file)
  await $`cwebp -quiet -preset picture -q 88 -m 6 -sharp_yuv ${still} -o ${out}.webp`
  if (paths.length) {
    const frames = (await holds(paths)).flatMap(({ path, count }) => ['--duration', String(count), path])
    const quality = ['-a', 'end-usage=q', '-a', `cq-level=${CQ}`, '--min', '0', '--max', '63']
    await $`avifenc -c aom -s 6 -j 4 -y 444 -d 8 --cicp 1/13/6 ${quality} --fps ${fps} --repetition-count infinite ${frames} ${out}.avif`.quiet()
  }
  await rm(dir, { recursive: true })
  const kb = (ext: string) => `${Math.round(Bun.file(`${out}.${ext}`).size / 1024)} KB ${ext}`
  console.log(job.file, kb('webp'), paths.length ? kb('avif') : '')
}

async function review(browser: Browser, url: string, job: Job, dir: string) {
  const { page, info, shot } = await open(browser, url, job)
  const n = info.seconds ? 10 : 1
  for (let i = 0; i < n; i++) await shot((i / n) * info.seconds, join(dir, `${job.file}-${i}.png`))
  await page.close()
}

const args = process.argv.slice(2)
const sheet = args[0] === '--sheet' ? args.splice(0, 2)[1] : null
const todo = jobs.filter((j) => !args.length || args.some((a) => j.file.includes(a)))
const tmp = await mkdtemp(join(tmpdir(), 'profile-'))
const server = await serve()
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=metal', '--force-color-profile=srgb', '--hide-scrollbars'],
})
try {
  await mkdir(sheet ?? ASSETS, { recursive: true })
  await pool(todo, 4, (job) =>
    sheet ? review(browser, server.url.href, job, sheet) : render(browser, server.url.href, job, tmp),
  )
} finally {
  await browser.close()
  server.stop(true)
  await rm(tmp, { recursive: true, force: true })
}
