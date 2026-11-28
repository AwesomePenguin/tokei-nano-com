import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = mkdtempSync(path.join(tmpdir(), "tokei-works-test-"));
const languages = ["", "en", "zh-cn"];

function build(name, featuredWork = "") {
  const destination = path.join(output, name);
  const args = ["--destination", destination];
  if (featuredWork) {
    const config = path.join(output, `${name}.toml`);
    writeFileSync(config, `[params]\nfeatured_work = ${JSON.stringify(featuredWork)}\n`);
    args.push("--config", `${path.join(root, "hugo.toml")},${config}`);
  }
  const result = spawnSync("hugo", args, {
    cwd: root,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return { ...result, destination };
}

function html(destination, ...segments) {
  return readFileSync(path.join(destination, ...segments, "index.html"), "utf8");
}

function fragment(source, start, end) {
  const startIndex = source.indexOf(start);
  assert.notEqual(startIndex, -1);
  const endIndex = source.indexOf(end, startIndex);
  assert.notEqual(endIndex, -1);
  return source.slice(startIndex, endIndex);
}

let standard;
before(() => {
  standard = build("standard");
  assert.equal(standard.status, 0, standard.stdout + standard.stderr);
});
after(() => rmSync(output, { recursive: true, force: true }));

test("all languages share the latest work's release data and introduction", () => {
  for (const language of languages) {
    const home = html(standard.destination, language);
    const work = html(standard.destination, language, "works", "hoshinoko");
    assert.match(home, /data-work="hoshinoko"/);
    assert.match(home, /class="hero"/);
    assert.doesNotMatch(work, /class="hero"/);
    assert.match(work, /<h1 id="release-title">星の子<\/h1>/);
    assert.match(home, /images\/sp4-hero-1600.jpg/);
    assert.match(home, /og:image" content="https:\/\/tokeinano.com\/images\/sp4-cover-1440.jpg"/);
    assert.equal(
      fragment(home, '<div class="release-countdown"', '<div class="share-action">'),
      fragment(work, '<div class="release-countdown"', '<div class="share-action">'),
    );
    assert.equal(
      fragment(home, '<section class="song-story"', '</section>'),
      fragment(work, '<section class="song-story"', '</section>'),
    );
    const prefix = language ? `${language}/` : "";
    assert.ok(home.includes(`data-share-url="https://tokeinano.com/${prefix}works/hoshinoko/"`));
    assert.ok(home.includes(`class="work-back" href="/${prefix}works/"`));
    assert.ok(home.includes({
      "": "すべての作品を見る",
      en: "View all works",
      "zh-cn": "查看全部作品",
    }[language]));
    assert.match(work, /data-release-at="2026-12-11T00:00:00"/);
    assert.match(work, /hyperfollow\/821d432\/D3NabA1tw6I/);
    const listenUrls = [...work.matchAll(/href="([^"]+)"[^>]*data-release-link hidden/g)]
      .map(([, url]) => url);
    assert.deepEqual(listenUrls, [
      "https://open.spotify.com/album/7Dl2wfmta6DuB26CT1JyfE",
      "https://music.apple.com/album/6835474295",
      "https://music.youtube.com/playlist?list=OLAK5uy_ngTRpZcWMbBgNYQkdq49zu1PA5lj-8BuE",
    ]);
    assert.match(work, /href="https:\/\/www.youtube.com\/channel\/UC5Mh4QhLUjsADBSxrZg5r4Q"/);
    const alias = html(standard.destination, language, "works", "boshimei");
    assert.ok(alias.includes(`https://tokeinano.com/${prefix}works/bohimei/`));
  }
});

test("public credits use the Lost Raven alias without exposing personal contact details", () => {
  for (const language of languages) {
    const home = html(standard.destination, language);
    const statement = html(standard.destination, language, "ai");
    for (const page of [home, statement]) {
      assert.match(page, /© 2026 Lost Raven/);
    }
    assert.match(home, /<dd>Lost Raven<\/dd>/);
    assert.deepEqual(
      [...home.matchAll(/mailto:([^"]+)/g)].map(([, address]) => address),
      ["contact@tokeinano.com"],
    );
    assert.deepEqual([...statement.matchAll(/mailto:([^"]+)/g)], []);
  }
});

test("cover grid includes upcoming and released works, ordered by release", () => {
  for (const language of languages) {
    const index = html(standard.destination, language, "works");
    assert.equal((index.match(/class="work-card reveal"/g) || []).length, 3);
    assert.ok(index.indexOf("works/hoshinoko/") < index.indexOf("works/bohimei/"));
    assert.ok(index.indexOf("works/bohimei/") < index.indexOf("works/hello-world/"));
    assert.doesNotMatch(index, /class="about"|class="credits"/);
    assert.match(html(standard.destination, language, "works", "bohimei"), /class="about"/);
    assert.match(index, /sp3-cover-960.jpg/);
    assert.match(index, /sp4-cover-960.jpg/);
    assert.match(index, /hello-world-cover-960.jpg/);
    const oldWork = html(standard.destination, language, "works", "hello-world");
    assert.match(oldWork, /data-release-at="2026-10-09T00:00:00(?:\+|&#43;)08:00"/);
    assert.match(oldWork, /album\/4oVGEkeK2NIf6gkYfdeK84/);
    assert.doesNotMatch(oldWork, /data-presave-link/);
  }
});

test("manual override changes homepage content, hero, metadata, and share target only", () => {
  const overridden = build("override", "hello-world");
  assert.equal(overridden.status, 0, overridden.stdout + overridden.stderr);
  for (const language of languages) {
    const home = html(overridden.destination, language);
    assert.match(home, /data-work="hello-world"/);
    assert.match(home, /images\/tokei-nano-hero-1600.jpg/);
    assert.match(home, /og:image" content="https:\/\/tokeinano.com\/images\/hello-world-cover-1440.jpg"/);
    assert.match(home, /data-share-url="https:\/\/tokeinano.com\/(?:en\/|zh-cn\/)?works\/hello-world\/"/);
    assert.match(html(overridden.destination, language, "works", "bohimei"), /data-work="bohimei"/);
    assert.match(html(overridden.destination, language, "works", "hoshinoko"), /data-work="hoshinoko"/);
  }
});

test("unknown manual override fails explicitly", () => {
  const invalid = build("invalid", "missing-work");
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stdout + invalid.stderr, /must match exactly one published work/);
});

test("localized SP3 copy and English title annotation appear on both surfaces", () => {
  const sp3 = build("sp3", "bohimei");
  assert.equal(sp3.status, 0, sp3.stdout + sp3.stderr);
  for (const language of languages) {
    for (const segments of [[language], [language, "works", "bohimei"]]) {
      const page = html(sp3.destination, ...segments);
      assert.doesNotMatch(page, /自行车看起来变小了|照片早已在墙上微笑|悼念的不是|the bicycle looks smaller|a photograph is already smiling|memorial to youth|小さく見える自転車|壁の中ですでに笑う写真|この曲が弔う/);
      if (language === "en") {
        assert.match(page, /class="work-title-note">Bohimei — Epitaph/);
        if (segments.length === 1) {
          assert.match(page, /The tomorrows we shared became the snow field of memories\./);
        }
      } else {
        assert.ok(page.includes(language === "zh-cn" ? "事前预约" : "事前予約"));
      }
    }
  }
});

test("share targets have complete localized social metadata and existing JPEG artwork", () => {
  for (const language of languages) {
    for (const work of ["hoshinoko", "bohimei", "hello-world"]) {
      const prefix = language ? `${language}/` : "";
      const permalink = `https://tokeinano.com/${prefix}works/${work}/`;
      const page = html(standard.destination, language, "works", work);
      for (const property of ["og:title", "og:description", "og:image", "og:image:alt"]) {
        assert.ok(new RegExp(`<meta property="${property}" content="[^"]+">`).test(page), property);
      }
      for (const name of ["twitter:title", "twitter:description", "twitter:image", "twitter:image:alt"]) {
        assert.ok(new RegExp(`<meta name="${name}" content="[^"]+">`).test(page), name);
      }
      assert.ok(page.includes(`<meta property="og:url" content="${permalink}">`));
      assert.ok(page.includes(`<link rel="canonical" href="${permalink}">`));
      assert.ok(page.includes(`data-share-url="${permalink}"`));
      assert.match(page, /twitter:card" content="summary_large_image"/);
      assert.match(page, /og:image:type" content="image\/jpeg"/);
      const image = page.match(/property="og:image" content="([^"]+)"/)[1];
      const imageUrl = new URL(image);
      assert.equal(imageUrl.origin, "https://tokeinano.com");
      assert.match(imageUrl.pathname, /-1440.jpg$/);
      const imagePath = path.join(standard.destination, ...imageUrl.pathname.split("/").filter(Boolean));
      assert.ok(existsSync(imagePath));
      assert.deepEqual([...readFileSync(imagePath).subarray(0, 3)], [0xff, 0xd8, 0xff]);
      if (language === "en" && work === "bohimei") {
        assert.match(page, /data-share-title="墓碑銘 — Bohimei — Epitaph —/);
      }
      if (language === "en" && work === "hoshinoko") {
        assert.match(page, /data-share-title="星の子 — Hoshinoko —/);
      }
    }
  }
});

test("SP4 responsive image sources all exist in the build", () => {
  for (const segments of [[], ["works"], ["works", "hoshinoko"]]) {
    const page = html(standard.destination, ...segments);
    const images = [...page.matchAll(/\/images\/sp4-[\w-]+\.(?:avif|webp|jpg)/g)]
      .map(([image]) => image);
    assert.ok(images.length > 0);
    for (const image of images) {
      assert.ok(existsSync(path.join(standard.destination, ...image.split("/").filter(Boolean))), image);
    }
  }
});
