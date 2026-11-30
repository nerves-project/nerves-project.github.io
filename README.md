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
