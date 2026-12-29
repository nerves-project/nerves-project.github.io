# Nerves website

## Get started

The website uses Hugo and Node.js. We're using `asdf` to manage versions, so
first install the `hugo` and `nodejs` plugins if you haven't already.

```sh
asdf plugin add hugo
asdf plugin add nodejs
```

Then install dependencies:

```sh
asdf install
bin/setup
```

Run the development server.

```sh
bin/server
```

The stylesheets are compiled with Dart Sass, which `bin/setup` installs through
the `sass-embedded` npm package. `bin/server` puts it on the `PATH` for Hugo, so
use it rather than running `hugo server` directly.

Visit [localhost:1313](http://localhost:1313).

## Gadgets

A gadget is a small interactive piece for a blog post or case study: a 3D model, a
diagram you can play with, a live chart. Each lives in its own folder in
`assets/gadgets/NAME/` and goes into a page with the `gadget` shortcode:

```markdown
{{< gadget name="tagbase" caption="The machines, running." >}}
What shows without JavaScript and while it loads.
{{< /gadget >}}
```

The folder holds:

- `index.js`, the module: `export function mount(figure, { stage, files, params })`.
  `stage` is the element to draw in, `files` maps each file in `files/` to its URL
  and `params` holds the shortcode's other parameters. It can import npm packages
  (from `package.json`); Hugo bundles them into the module.
- `style.scss`, its styles (optional).
- `files/`, anything it loads, such as models, images or data (optional).

A page that doesn't use a gadget loads nothing of it. On a page that does,
`assets/js/gadgets.js` loads the module and its styles when the gadget comes
near the screen; until then, and if it fails, the fallback shows. The frame the
gadget sits in, and the room it keeps on the page, are in
`assets/scss/_gadgets.scss`; `ratio` sets its shape (`ratio="4/3"`, default 16/10)
and `ratio_mobile` its shape on phones.

`place` puts a gadget somewhere other than in a frame in the column:

- `place="bleed"`: in the flow of the text, with no frame or background, and
  running out to the right edge of the window.
- `place="backdrop"`: behind the top of the page, out of the flow, as
  decoration. `width` and `height` (CSS lengths) set its size, from the page's
  top right corner.

`tagbase`, in the TAGBASE case study, is an example of both: a graphite sketch
of a machine behind the start of the page, and each machine running in a band
next to its part of the text (three.js and three models).

A 3D model straight out of CAD is far more detailed than a page needs.
`bin/slim_models.mjs` simplifies one (to within 0.1 mm, by default), drops what
the exporter left in it and compresses it; its header says how to run it. The
TAGBASE machines went from 22 MB to 4.4 MB that way.

## Release activity from Hex.pm

`hex_packages.txt` lists the Nerves packages on Hex.pm that we track, one per
line. `bin/sync_hex_packages` looks each of them up and writes `data/hex.json`:
the latest version and publishing date per package, who wrote the commits
since the release before it (from GitHub, with their avatars saved to
`static/img/hex-authors`), and a summary (releases and
packages released in the last 30, 90 and 365 days) that templates read as
`hugo.Data.hex`. The Code page shows a line from it.

The `github pages` workflow runs the script before each deploy and once a day
on a schedule, without committing the result. The committed `data/hex.json` is
what local builds, pull request builds and a build that cannot reach Hex.pm
use. To refresh it:

```sh
GITHUB_TOKEN=$(gh auth token) ./bin/sync_hex_packages
```

Without a token the authors are left as they are.

## Adding to the newsletter archive

The `Newsletter sync` workflow runs every Friday and opens a pull request with
any issues that are in the [archive on underjord.io](https://underjord.io/nerves-newsletter-archive.html)
but not here yet. To do the same locally:

```sh
./bin/sync_newsletters --dry-run  # list what's missing
./bin/sync_newsletters
```

To add a single issue by hand, get the URL to the HTML source
(usually found at the top where it says `No images? Click here`) then run the
script:

```sh
./bin/add_newsletter URL
```

See `./bin/add_newsletter --help` for customization and more info.

Both scripts strip the email markup (inline styles, the logo header, the
unsubscribe footer, the recurring "how to help" sections) and replace
Campaign Monitor's click-tracking links with where they point, so the issue
reads like a regular page on the site. Pass `--raw` to keep the email as-is. The cleaning lives in
`bin/newsletter_cleaner.exs`. To re-run it over issues that still contain the
raw email HTML:

```sh
./bin/clean_newsletters [FILE...]
```
