---
title: Blog
eyebrow: Blog
# The H1. The word inside the span gets the highlighter swipe.
heading: Notes from the <span class="hl">workbench</span>
lede: >-
  The Nerves Newsletter lands here every couple of weeks: releases, hardware, talks and the
  occasional rabbit hole. In between, the Nerves team and guest writers dig into what they're
  building.
description: >-
  The Nerves blog: every issue of the Nerves Newsletter, plus posts from the Nerves team and
  guest writers.

# ---------------------------------------------------------------------------------------------
# How the blog works
#
# /blog/ lists two kinds of entries, newest first, grouped by year:
#   - Newsletter issues: the HTML files in content/newsletter/ (URLs stay /newsletter/…).
#   - Posts: Markdown files in this folder, content/blog/<yyyy-mm-dd-slug>.md (URL /blog/<file name>/).
# Both show up in the blog feed at /blog/index.xml.
#
# Writing a post: copy content/blog/2026-11-27-example-post.md (a draft that shows every part
# of the template) and fill in the front matter:
#
#   title:        The post title.
#   date:         2026-11-27. Sets the order and the year group on /blog/.
#   draft:        true while you work on it. Drafts never publish (`bin/server -D` shows them).
#   description:  One or two sentences. Used on the blog cards, in the RSS feed and as the
#                 page description for search engines and link previews.
#   author:       A key in data/authors.yaml, e.g. `lars` or `nerves-team`. The byline, avatar,
#                 role and "About the author" card come from there; add new authors to that
#                 file, with their photo in static/img/authors/.
#   role:         Optional. Overrides the author's role under the byline, e.g. "Guest writer".
#   guest:        true for a guest post: a short note at the top says the Nerves Project reviewed
#                 and helped edit it (the text is guest_note in data/blog.yaml).
#
# A one-off guest writer can skip data/authors.yaml: set `author:` to their name and add any of
#   author_initials: The letters in the avatar. Defaults to the initials of `author`.
#   author_image: A square photo in static/, e.g. img/authors/jane-doe.jpg. Without it the
#                 avatar shows the initials.
#   author_bio:   One or two sentences for the "About the author" card at the end. Without it
#                 there is no author card.
#   author_links: Links in the author card, e.g.
#                   author_links:
#                     - name: GitHub
#                       url: https://github.com/janedoe
#
# Use ## headings for the sections: the "On this page" rail is built from them (it shows up
# once a post has two or more). Code fences can take a file name for the bar above the code:
#   ```elixir {filename="lib/my_app/application.ex"}
# ---------------------------------------------------------------------------------------------
---
