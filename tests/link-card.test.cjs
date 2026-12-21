const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fromMarkdown } = require("mdast-util-from-markdown");
const { metadata, previewUrl, publicAddress } = require("../desktop/linkPreview.mjs");
const { webUrl, cardMarkdown } = require("../src/linkFormat.mjs");

test("link cards prefer Open Graph, decode entities and respect the final page URL", () => {
  const result = metadata(`<head>
    <title>Page title</title><meta name="twitter:title" content="Tweet">
    <script>const example = '<meta property="og:image" content="wrong">'</script>
    <meta content="  Artes &amp;\n   ciências " property="OG:TITLE">
    <meta name="twitter:image" content="social.jpg">
    <meta content="../image.jpg?x=1&amp;y=2" property="og:image">
    <meta property="og:image" content="second.jpg"></head>`);
  assert.equal(result.title, "Artes & ciências");
  assert.equal(previewUrl(result.images[0], "https://example.com/posts/art/").href, "https://example.com/posts/image.jpg?x=1&y=2");
  assert.deepEqual(result.images.slice(1), ["second.jpg", "social.jpg"]);
  assert.deepEqual(metadata("<title>About &amp; Help</title><body><meta property='og:title' content='ignored'>"),
    { title: "About & Help", images: [] });
  assert.deepEqual(metadata('<meta name="twitter:title" content="Twitter"><meta name="twitter:image" content="/pic.png">'),
    { title: "Twitter", images: ["/pic.png"] });
});

test("only page photos are considered, in order, without duplicate requests or icons", () => {
  const page = metadata(`<link rel="apple-touch-icon" href="logo.png">
    <link rel="icon" href="logo.ico"><link rel="image_src" href="/fallback.jpg">
    <meta itemprop="image" content="/island.jpg">
    <meta property="og:image" content="https://cdn.example.com/penguins.jpg">
    <meta name="twitter:image:src" content="https://cdn.example.com/penguins.jpg">
    <meta property="og:image:secure_url" content="https://cdn.example.com/penguins.jpg">`);
  assert.deepEqual(page.images, ["https://cdn.example.com/penguins.jpg", "/island.jpg", "/fallback.jpg"]);
});

test("batch photos select only explicit cards, preserving local photos and ignoring code", () => {
  const { noteWebLinks } = require("../src/noteLinks.mjs");
  const source = [
    '[Cerro](<https://example.com/m?a=1&amp;b=2> "solaris-card")',
    '[normal](https://example.com/page)',
    '[![](foto.jpg)Ilha](https://example.com/island "solaris-card")',
    '~~~', '[code](https://example.com/code "solaris-card")', '~~~',
    'Veja [aqui][tour]', '', '[tour]: https://example.com/tour "solaris-card"',
  ].join("\n");
  assert.deepEqual(noteWebLinks(source, { cardsOnly: true }).map(x => x.url.href),
    ["https://example.com/m?a=1&b=2", "https://example.com/tour"]);
});

test("the page, redirects and thumbnails must use public web addresses", () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254",
      "100.64.0.1", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1"]) {
    assert.equal(publicAddress(address), false, address);
  }
  assert.ok(publicAddress("2606:4700:4700::1111"));
  assert.ok(publicAddress("1.1.1.1"));
  for (const url of ["file:///private/tmp", "javascript:void(0)", "http://name:pw@example.org/",
      "https://example.org:8080", "//localhost/", "//intranet.local/", "http://127.1", "//[::1]/", "http://0x7f000001/"]) {
    assert.throws(() => previewUrl(url, "https://example.org/"), /Invalid preview URL/);
  }
});

test("only a single web URL is offered and a remote title remains literal Markdown text", () => {
  for (const input of ["https://site.org/ text", "file:///Users/", "javascript:alert(1)", "https://user:pw@example.org",
    "https://one.org\nhttps://two.org", "url", ""]) assert.equal(webUrl(input), undefined);
  const url = webUrl("  https://example.org/(a)?x=1&copy;=2#here  ");
  const title = "A &amp; B [link](https://other.org) ![pic](img) <b> **bold** `code`";
  const doc = fromMarkdown(cardMarkdown(url, title));
  const [link] = doc.children[0].children;
  assert.equal(link.title, "solaris-card");
  assert.equal(link.url, url.href);
  assert.equal(link.children.length, 1);
  assert.equal(link.children[0].type, "text");
  assert.equal(link.children[0].value, title);
});

test("existing links keep precise Markdown ranges and captions without modifying code or images", () => {
  const { noteWebLinks } = require("../src/noteLinks.mjs");
  const source = [
    "🌞 https://exemplo.local/a, <https://exemplo.local/a>.",
    "[**Guia**](https://exemplo.local/a) e [Guia 2][site]",
    "", "[site]: https://exemplo.local/b", "",
    "`https://exemplo.local/code` [Nota](Outra.md) [[Nota]]",
    "[*![foto](a.jpg)*](https://exemplo.local/image)",
    '[Já convertido](<https://exemplo.local/c> "solaris-card")',
    "~~~", "https://exemplo.local/skip", "~~~",
  ].join("\r\n");
  const links = noteWebLinks(source);
  assert.deepEqual(links.map(({ range }) => source.slice(range.start, range.end)), [
    "https://exemplo.local/a", "<https://exemplo.local/a>", "[**Guia**](https://exemplo.local/a)", "[Guia 2][site]",
  ]);
  assert.deepEqual(links.map(link => link.caption), ["", "", "Guia", "Guia 2"]);
  assert.equal(links[3].url.href, "https://exemplo.local/b");
});

test("Markdown columns keep one searchable source and merge without discarding notes", () => {
  const { markdownColumns, resizeColumns, columnPatch } = require("../src/boardMarkdown.mjs");
  const columns = ["## Chile\n\n🏔️", "", "- [ ] Visitar"];
  const node = columnPatch(columns);
  assert.deepEqual(markdownColumns(node), columns);
  assert.deepEqual(markdownColumns(resizeColumns(columns, 2)), [columns[0], columns[2]]);
  assert.deepEqual(markdownColumns(resizeColumns(columns, 1)), [columns[0] + "\n\n" + columns[2]]);
  assert.deepEqual(markdownColumns(resizeColumns(["Guia"], 3)), ["Guia", "", ""]);
  for (const markdownBreaks of [[-1], [2], [1000], [8, 1], [0, 1, 2], "1"])
    assert.deepEqual(markdownColumns({ ...node, markdownBreaks }), [node.text]);
});

test("a card with a local photo remains a Markdown link and is skipped by batch conversion", () => {
  const { noteWebLinks } = require("../src/noteLinks.mjs");
  const source = cardMarkdown(webUrl("https://example.local/?a=1&b=2"), "Cerro [A]", "Cerro%20A.jpg");
  const link = fromMarkdown(source).children[0].children[0];
  assert.equal(link.children[0].url, "Cerro%20A.jpg");
  assert.equal(link.children[1].value, "Cerro [A]");
  assert.equal(link.url, "https://example.local/?a=1&b=2");
  assert.deepEqual(noteWebLinks(source), []);
});

test("moving a card uses the exact occurrence and keeps surrounding Markdown and the photo", () => {
  const { markdownColumns, moveMarkdownCard } = require("../src/boardMarkdown.mjs");
  const card = cardMarkdown(webUrl("https://site.local/?n=1&b=2"), "Lugar", "Foto%20Azul.png");
  const first = "## Lugares\n\n" + card + "\n\nTexto\n\n" + card + "\n\n- [ ] Reservar";
  const from = { column: 0, start: first.lastIndexOf(card), end: first.lastIndexOf(card) + card.length };
  const columns = [first, "", "## Destinos"];
  const changed = moveMarkdownCard(columns, from, { column: 2 });
  assert.deepEqual(markdownColumns(changed), [
    "## Lugares\n\n" + card + "\n\nTexto\n\n- [ ] Reservar", "", "## Destinos\n\n" + card,
  ]);
  assert.equal(moveMarkdownCard(columns, from, from), undefined);
  assert.equal(moveMarkdownCard(columns, from, { column: 3 }), undefined);
  assert.equal(columns[0], first);
});

test("card moves preserve a task marker, line endings, and both directions of a reorder", () => {
  const { markdownColumns, moveMarkdownCard } = require("../src/boardMarkdown.mjs");
  const url = webUrl("https://site.local/");
  const [a, b, c] = ["A", "B", "C"].map(title => cardMarkdown(url, title));
  const line = "- [x] " + a;
  const first = line + "\r\n- " + b;
  const source = { column: 0, start: 6, end: 6 + a.length };
  assert.deepEqual(markdownColumns(moveMarkdownCard([first, ""], source, { column: 1 })), ["- " + b, line]);
  function reorder(value, from, to, after) {
    const pos = card => ({ column: 0, start: value.indexOf(card), end: value.indexOf(card) + card.length });
    return moveMarkdownCard([value], pos(from), { ...pos(to), after }).text;
  }
  const text = [a, b, c].join("\n\n");
  const result = reorder(text, a, c, true);
  assert.equal(result, [b, c, a].join("\n\n"));
  assert.equal(reorder(result, a, b, false), text);
});

test("resizing Markdown columns only exchanges space between neighbours and keeps both reachable", () => {
  const { shiftColumnDivider, minColumnWidth } = require("../src/boardMarkdown.mjs");
  const widths = [40, 35, 25];
  assert.deepEqual(shiftColumnDivider(widths, 0, 7), [47, 28, 25]);
  assert.deepEqual(shiftColumnDivider(widths, 1, -10), [40, 25, 35]);
  assert.deepEqual(shiftColumnDivider(widths, 1, 100), [40, 60 - minColumnWidth, minColumnWidth]);
  assert.deepEqual(shiftColumnDivider([50, 50], 0, -100), [minColumnWidth, 100 - minColumnWidth]);
  assert.deepEqual(widths, [40, 35, 25]);
});

test("each Markdown column layout restores only usable saved proportions", () => {
  const { savedColumnWidths, columnTracks } = require("../src/boardMarkdown.mjs");
  const layouts = { 2: [60, 40], 3: [40, 35, 25] };
  assert.deepEqual(savedColumnWidths(layouts), layouts);
  assert.equal(columnTracks(2, layouts[2]), "minmax(0,60fr) minmax(0,40fr)");
  assert.equal(columnTracks(3), "repeat(3,minmax(0,1fr))");
  assert.equal(savedColumnWidths(undefined), undefined);
  for (const invalid of [[0, 100], [80, 40], [-5, 105], ["40", 60], [Infinity, 20], [30, 40, 30]]) {
    assert.deepEqual(savedColumnWidths({ ...layouts, 2: invalid }), { 3: layouts[3] });
  }
});
