# Shared by bin/clean_newsletters and bin/add_newsletter. Expects Floki and Req
# to be loaded already (via Mix.install in the calling script).

defmodule NewsletterCleaner do
  @moduledoc """
  Turns a Campaign Monitor newsletter export into plain, semantic HTML that
  sits inside the site's own layout and styles.

  Everything that only made sense in an inbox is dropped: the preheader, the
  logo header, the footer with its forward/preferences/unsubscribe links, MSO
  conditional comments, spacer blocks, the recurring "how to help" sections,
  inline styles and classes. What is left is headings, paragraphs, lists,
  links, images and quotes.

  Rows with several columns are kept as Bulma `columns` so photo galleries and
  side-by-side blocks keep their shape (and stack on small screens, like the
  email did).
  """

  # Sections that were repeated, word for word, at the end of most issues.
  @boilerplate_headings [
    "Supporting the Nerves project",
    "Participating in the community",
    "How you can help Nerves",
    "Got questions?"
  ]

  # The newsletter's accent colour. A paragraph set entirely in it is a
  # subheading; a few words in it inside a sentence are usually code.
  @accent_colors ["#80bfc4", "rgb(128,191,196)"]

  # Loud colours used for emphasis now and then.
  @strong_colors ["#ff00ff", "#00ffee", "#ff7700", "#40ccc5"]

  @block_tags ~w(h2 h3 h4 p ul ol li blockquote figure figcaption div hr pre)
  @void_tags ~w(br hr img)

  @tracking_link ~r{^https?://[a-z0-9]+\.createsend1\.com/t/}

  @doc "Is this one of Campaign Monitor's click-tracking redirects?"
  def tracking_link?(href), do: href =~ @tracking_link

  @doc "Click-tracking links used in the content of a newsletter."
  def tracking_links(html) do
    html
    |> Floki.parse_document!()
    |> content_layouts()
    |> Floki.attribute("a", "href")
    |> Enum.filter(&tracking_link?/1)
    |> Enum.uniq()
  end

  @doc "Does this HTML still look like the raw email export?"
  def email_html?(html), do: html =~ ~s(class="layout)

  @doc """
  Clean a newsletter.

  Returns `%{html: html, summary: summary}` where `summary` is the email's
  preheader text (often empty).

  Options:

    * `:resolve_link` - function mapping an href to the one to use
    * `:keep_boilerplate` - keep the recurring "how to help" sections
  """
  def clean(html, opts \\ []) do
    resolve = Keyword.get(opts, :resolve_link, & &1)
    keep_boilerplate? = Keyword.get(opts, :keep_boilerplate, false)

    doc = Floki.parse_document!(html)

    nodes =
      doc
      |> content_layouts()
      |> Enum.flat_map(&layout(&1, keep_boilerplate?))
      |> map_links(resolve)

    # Some issues have placeholder preheaders like "..".
    summary = doc |> Floki.find(".preheader .snippet") |> Floki.text() |> squish()
    summary = if summary =~ ~r/\p{L}{3}/u, do: summary, else: ""

    %{html: render(nodes), summary: summary}
  end

  # -- Layout -----------------------------------------------------------------

  defp content_layouts(doc) do
    doc
    |> Floki.find(".layout")
    |> Enum.reject(&("email-footer" in classes(&1)))
  end

  defp layout(el, keep_boilerplate?) do
    raw_columns = Floki.find(el, ".layout__inner > .column")
    multi? = length(raw_columns) > 1

    columns =
      raw_columns
      |> Enum.map(fn col ->
        nodes = column(col, multi?)
        nodes = if keep_boilerplate?, do: nodes, else: drop_boilerplate(nodes)
        {column_class(col), nodes}
      end)
      |> Enum.reject(fn {_class, nodes} -> nodes == [] end)

    case columns do
      [] ->
        []

      [{_class, nodes}] ->
        nodes

      columns ->
        [
          {"div", [{"class", "columns newsletter-columns"}],
           Enum.map(columns, fn {class, nodes} -> {"div", [{"class", class}], nodes} end)}
        ]
    end
  end

  defp column_class(col) do
    classes = classes(col)

    cond do
      "wide" in classes -> "column is-two-thirds"
      "narrow" in classes -> "column is-one-third"
      true -> "column"
    end
  end

  # A column is a stack of blocks: text, image, video or spacer.
  defp column({_tag, _attrs, kids}, multi?) do
    kids
    |> Enum.flat_map(&block/1)
    |> add_captions(multi?)
    |> Enum.flat_map(fn {_kind, nodes} -> nodes end)
    |> link_lists()
    |> release_headings()
  end

  # Several paragraphs in a row that are each just a link read better as a list.
  defp link_lists(nodes) do
    nodes
    |> Enum.chunk_by(&sole_link?/1)
    |> Enum.flat_map(fn
      [first, _ | _] = run ->
        if sole_link?(first),
          do: [{"ul", [], Enum.map(run, fn {"p", _, kids} -> {"li", [], kids} end)}],
          else: run

      run ->
        run
    end)
  end

  # A paragraph that is only a link to a release ("nerves, v1.15.1") followed
  # by its notes is really a subheading.
  defp release_headings([{"p", _, [{"a", _, _} = link]} = p, {next, _, _} = following | rest])
       when next in ~w(p ul ol blockquote) do
    if Floki.text(link) =~ ~r/\bv?\d+\.\d+|\breleased?\b/i,
      do: [{"h4", [], [link]} | release_headings([following | rest])],
      else: [p | release_headings([following | rest])]
  end

  defp release_headings([node | rest]), do: [node | release_headings(rest)]
  defp release_headings([]), do: []

  defp sole_link?({"p", _, [{"a", _, _}]}), do: true
  defp sole_link?(_), do: false

  defp block(node), do: node |> convert() |> blockify() |> classify()

  defp classify([]), do: []

  defp classify(nodes) do
    if Enum.all?(nodes, &match?({"figure", _, _}, &1)),
      do: [{:image, nodes}],
      else: [{:text, nodes}]
  end

  # In galleries an image is followed by a short text block describing it.
  # Turn those pairs into figures with captions.
  defp add_captions(
         [{:image, [{"figure", attrs, kids}]}, {:text, paragraphs} | rest],
         true = multi?
       ) do
    if caption?(paragraphs) do
      lines =
        paragraphs
        |> Enum.map(fn {"p", _, kids} -> kids end)
        |> Enum.intersperse([{"br", [], []}])
        |> Enum.concat()

      figure = {"figure", attrs, kids ++ [{"figcaption", [], lines}]}
      [{:image, [figure]} | add_captions(rest, multi?)]
    else
      [{:image, [{"figure", attrs, kids}]} | add_captions([{:text, paragraphs} | rest], multi?)]
    end
  end

  defp add_captions([block | rest], multi?), do: [block | add_captions(rest, multi?)]
  defp add_captions([], _multi?), do: []

  defp caption?(nodes) do
    Enum.all?(nodes, &match?({"p", _, _}, &1)) and length(nodes) <= 2 and
      String.length(Floki.text(nodes)) <= 200
  end

  defp video(el) do
    img = el |> Floki.find("img") |> List.first()
    alt = attr(img, "alt") || ""

    # Thumbnails are either plain YouTube ones or YouTube ones run through a
    # Vimeo filter that paints a play button on top. Use the plain one; the
    # play button is drawn in CSS.
    {src, href} =
      case Regex.run(~r{(?:ytimg|youtube)\.com/vi/([\w-]+)/}, attr(img, "src") || "") do
        [_, id] ->
          {"https://i.ytimg.com/vi/#{id}/hqdefault.jpg", "https://www.youtube.com/watch?v=#{id}"}

        nil ->
          {attr(img, "src"), el |> Floki.attribute("a", "href") |> List.first()}
      end

    if src && href do
      img = {"img", [{"src", src}, {"alt", alt}, {"loading", "lazy"}], []}

      [
        {"figure", [{"class", "newsletter-video"}],
         [{"a", [{"href", href}, {"title", alt}], [img]}]}
      ]
    else
      []
    end
  end

  defp drop_boilerplate(nodes), do: drop_boilerplate(nodes, nil)

  defp drop_boilerplate([{tag, _, _} = node | rest], skipping) when tag in ~w(h2 h3 h4) do
    level = heading_level(tag)

    cond do
      skipping && level > skipping -> drop_boilerplate(rest, skipping)
      squish(Floki.text(node)) in @boilerplate_headings -> drop_boilerplate(rest, level)
      true -> [node | drop_boilerplate(rest, nil)]
    end
  end

  defp drop_boilerplate([_node | rest], skipping) when skipping != nil,
    do: drop_boilerplate(rest, skipping)

  defp drop_boilerplate([node | rest], nil), do: [node | drop_boilerplate(rest, nil)]
  defp drop_boilerplate([], _skipping), do: []

  defp heading_level("h" <> n), do: String.to_integer(n)

  # -- Element conversion -----------------------------------------------------

  # Converts a raw node into a list of clean nodes. Wrapper elements (div,
  # table cells, plain spans) are unwrapped, everything else loses its
  # attributes. Accent-coloured spans become a temporary "x-accent" element
  # that the paragraph pass turns into a heading, code or strong.
  defp convert(text) when is_binary(text) do
    [text |> String.replace(["​", "﻿"], "") |> String.replace(" ", " ")]
  end

  defp convert({:comment, _}), do: []
  defp convert({:pi, _, _}), do: []
  defp convert({:doctype, _, _, _}), do: []

  defp convert({"div", _, _} = el) do
    if "video" in classes(el),
      do: video(el),
      else: el |> elem(2) |> Enum.flat_map(&convert/1)
  end

  defp convert({tag, attrs, kids}) do
    kids = Enum.flat_map(kids, &convert/1)

    case tag do
      "h1" -> [{"h2", [], kids}]
      "h2" -> [{"h3", [], kids}]
      "h" <> _ when tag in ~w(h3 h4 h5 h6) -> [{"h4", [], kids}]
      "p" -> [{"p", if(small?(attrs), do: [{"small", ""}], else: []), kids}]
      "b" -> [{"strong", [], kids}]
      "i" -> [{"em", [], kids}]
      t when t in ~w(ul ol li blockquote strong em code sup sub pre) -> [{t, [], kids}]
      t when t in ~w(br hr) -> [{t, [], []}]
      "a" -> link(attrs, kids)
      "img" -> image(attrs)
      t when t in ~w(span font) -> span(attrs, kids)
      _ -> kids
    end
  end

  defp link(attrs, kids) do
    case List.keyfind(attrs, "href", 0) do
      {"href", href} when href != "" -> [{"a", [{"href", String.trim(href)}], kids}]
      _ -> kids
    end
  end

  defp image(attrs) do
    case List.keyfind(attrs, "src", 0) do
      {"src", src} ->
        width =
          case List.keyfind(attrs, "width", 0) do
            {"width", w} -> if w =~ ~r/^\d+$/, do: [{"width", w}], else: []
            nil -> []
          end

        alt = with {"alt", alt} <- List.keyfind(attrs, "alt", 0), do: alt, else: (_ -> "")
        [{"img", [{"src", src}, {"alt", alt}] ++ width ++ [{"loading", "lazy"}], []}]

      nil ->
        []
    end
  end

  defp span(attrs, kids) do
    style = attr_value(attrs, "style") |> String.downcase() |> String.replace(~r/\s+/, "")
    color = attr_value(attrs, "color") |> String.downcase()
    color = with [_, c] <- Regex.run(~r/(?:^|;)color:([^;]+)/, style), do: c, else: (_ -> color)

    cond do
      style =~ "display:none" -> []
      "font-courier" in String.split(attr_value(attrs, "class")) -> [{"code", [], kids}]
      color in @accent_colors -> [{"x-accent", [], kids}]
      color in @strong_colors -> [{"strong", [], kids}]
      true -> kids
    end
  end

  defp small?(attrs),
    do: Enum.any?(String.split(attr_value(attrs, "class")), &(&1 in ~w(size-11 size-12)))

  # -- Blocks -----------------------------------------------------------------

  # Wraps runs of loose inline content in paragraphs (or figures, when the run
  # is only images) and tidies every block.
  defp blockify(nodes) do
    nodes
    |> Enum.chunk_by(&block?/1)
    |> Enum.flat_map(fn
      [first | _] = run ->
        if block?(first), do: Enum.flat_map(run, &tidy_block/1), else: tidy_block({"p", [], run})
    end)
  end

  defp tidy_block({"p", attrs, kids}) do
    kids
    |> tidy_inline()
    |> trim_edges()
    |> split_on_double_br()
    |> Enum.flat_map(&paragraph/1)
    |> Enum.map(fn
      {"p", _, kids} when attrs != [] -> {"p", [], [{"small", [], kids}]}
      node -> node
    end)
  end

  defp tidy_block({h, _, kids}) when h in ~w(h2 h3 h4) do
    kids =
      kids
      |> replace_br_with_space()
      |> unwrap_accent()
      |> tidy_inline()
      |> trim_edges()

    if blank?(kids), do: [], else: [{h, [], kids}]
  end

  defp tidy_block({list, _, kids}) when list in ~w(ul ol) do
    items = kids |> Enum.filter(&match?({"li", _, _}, &1)) |> Enum.flat_map(&tidy_block/1)
    if items == [], do: [], else: [{list, [], items}]
  end

  defp tidy_block({"li", _, kids}) do
    kids =
      kids
      |> Enum.chunk_by(&block?/1)
      |> Enum.flat_map(fn [first | _] = run ->
        if block?(first),
          do: Enum.flat_map(run, &tidy_block/1),
          else: run |> tidy_inline() |> inline_accents() |> trim_edges()
      end)

    if blank?(kids), do: [], else: [{"li", [], kids}]
  end

  defp tidy_block({"blockquote", _, kids}) do
    case blockify(kids) do
      [] -> []
      kids -> [{"blockquote", [], kids}]
    end
  end

  defp tidy_block({"div", _, kids}), do: blockify(kids)
  defp tidy_block({tag, attrs, kids}), do: [{tag, attrs, kids}]

  # Decide what a tidied paragraph really is.
  defp paragraph([]), do: []

  defp paragraph(kids) do
    meaningful = Enum.reject(kids, &(is_binary(&1) and String.trim(&1) == ""))

    cond do
      Enum.all?(meaningful, &image?/1) ->
        meaningful |> Enum.reject(&match?({"br", _, _}, &1)) |> Enum.map(&{"figure", [], [&1]})

      blank?(kids) ->
        []

      true ->
        case meaningful do
          [accent] ->
            if accent?(accent), do: [heading(accent)], else: [{"p", [], inline_accents(kids)}]

          # "Title<br>Description" items: the first line becomes a subheading.
          [{"a", _, _} = link, {"br", _, _} | rest] ->
            [{"h4", [], [link]} | paragraph(trim_edges(rest))]

          [{"strong", _, title}, {"br", _, _} | rest] ->
            [{"h4", [], inline_accents(title)} | paragraph(trim_edges(rest))]

          [accent, {"br", _, _} | rest] ->
            if accent?(accent),
              do: [heading(accent) | paragraph(trim_edges(rest))],
              else: [{"p", [], inline_accents(kids)}]

          _ ->
            [{"p", [], inline_accents(kids)}]
        end
    end
  end

  defp accent?({"x-accent", _, _}), do: true
  defp accent?({"strong", _, [{"x-accent", _, _}]}), do: true
  defp accent?(_), do: false

  defp heading(node),
    do: {"h4", [], node |> List.wrap() |> unwrap_accent() |> unwrap_strong() |> trim_edges()}

  defp unwrap_strong([{"strong", _, kids}]), do: kids
  defp unwrap_strong(nodes), do: nodes

  defp unwrap_accent(nodes) do
    Enum.flat_map(nodes, fn
      {"x-accent", _, kids} -> unwrap_accent(kids)
      {tag, attrs, kids} -> [{tag, attrs, unwrap_accent(kids)}]
      text -> [text]
    end)
  end

  # Accent words inside a sentence: code if they look like code, otherwise
  # plain emphasis.
  defp inline_accents(nodes) do
    Enum.map(nodes, fn
      {"x-accent", _, kids} ->
        kids = inline_accents(kids)
        if code?(Floki.text(kids)), do: {"code", [], kids}, else: {"strong", [], kids}

      {tag, attrs, kids} ->
        {tag, attrs, inline_accents(kids)}

      text ->
        text
    end)
  end

  defp code?(text) do
    text = String.trim(text)
    text =~ ~r/^(mix|iex) / or (not String.contains?(text, " ") and text =~ ~r/[_.\/#?:]/)
  end

  defp image?({"img", _, _}), do: true

  defp image?({"a", _, kids}),
    do: kids != [] and Enum.all?(Enum.reject(kids, &(&1 == " ")), &image?/1)

  defp image?({"br", _, _}), do: true
  defp image?(_), do: false

  defp split_on_double_br(nodes) do
    nodes
    |> Enum.chunk_while(
      {[], 0},
      fn
        {"br", _, _} = br, {acc, brs} ->
          {:cont, {[br | acc], brs + 1}}

        node, {acc, brs} when brs >= 2 ->
          {:cont, acc |> Enum.drop(brs) |> Enum.reverse(), {[node], 0}}

        node, {acc, _brs} ->
          {:cont, {[node | acc], 0}}
      end,
      fn {acc, _} -> {:cont, Enum.reverse(acc), nil} end
    )
    |> Enum.map(&trim_edges/1)
    |> Enum.reject(&(&1 == []))
  end

  defp replace_br_with_space(nodes) do
    Enum.map(nodes, fn
      {"br", _, _} -> " "
      {tag, attrs, kids} -> {tag, attrs, replace_br_with_space(kids)}
      text -> text
    end)
  end

  defp block?({tag, _, _}), do: tag in @block_tags
  defp block?(_), do: false

  # -- Inline whitespace --------------------------------------------------------

  # Some issues were saved pretty-printed, which puts whitespace inside links
  # ("<a> Click here </a>") and before punctuation ("<a>post</a> ."). Collapse
  # whitespace, move it outside inline elements and drop it where it can't
  # have been intended.
  defp tidy_inline(nodes) do
    nodes
    |> Enum.flat_map(&tidy_inline_node/1)
    |> merge_text()
    |> fix_punctuation()
    |> trim_around_br()
    |> Enum.reject(&(&1 == ""))
  end

  defp tidy_inline_node(text) when is_binary(text),
    do: [text |> squash() |> code_spans()] |> List.flatten()

  defp tidy_inline_node({tag, _, _} = node) when tag in ~w(br img), do: [node]

  defp tidy_inline_node({tag, attrs, kids}) do
    kids = tidy_inline(kids)
    {lead, kids} = pop_leading_space(kids)
    {kids, trail} = pop_trailing_space(kids)

    if blank?(kids) and not Enum.any?(kids, &match?({"img", _, _}, &1)) do
      if lead != [] or trail != [], do: [" "], else: []
    else
      lead ++ [{tag, attrs, kids}] ++ trail
    end
  end

  # `code` written with backticks in the editor.
  defp code_spans(text) do
    ~r/`([^`]+)`/
    |> Regex.split(text, include_captures: true)
    |> Enum.map(fn part ->
      case Regex.run(~r/^`([^`]+)`$/, part) do
        [_, code] -> {"code", [], [code]}
        nil -> part
      end
    end)
  end

  defp pop_leading_space([" " <> rest | kids]),
    do: {[" "], if(rest == "", do: kids, else: [rest | kids])}

  defp pop_leading_space(kids), do: {[], kids}

  defp pop_trailing_space(kids) do
    case List.last(kids) do
      text when is_binary(text) ->
        if String.ends_with?(text, " ") do
          rest = String.trim_trailing(text)
          {List.delete_at(kids, -1) ++ if(rest == "", do: [], else: [rest]), [" "]}
        else
          {kids, []}
        end

      _ ->
        {kids, []}
    end
  end

  defp merge_text([a, b | rest]) when is_binary(a) and is_binary(b),
    do: merge_text([squash(a <> b) | rest])

  defp merge_text([a | rest]), do: [a | merge_text(rest)]
  defp merge_text([]), do: []

  defp fix_punctuation([{tag, _, _} = el, text | rest]) when is_binary(text) and tag != "br" do
    text = String.replace(text, ~r/^ (?=[.,;:!?)\]]|['’]s\b)/u, "")
    [el | fix_punctuation([text | rest])]
  end

  defp fix_punctuation([text, {tag, _, _} = el | rest]) when is_binary(text) and tag != "br" do
    text = String.replace(text, ~r/([(\[]) $/, "\\1")
    [text | fix_punctuation([el | rest])]
  end

  defp fix_punctuation([node | rest]), do: [node | fix_punctuation(rest)]
  defp fix_punctuation([]), do: []

  defp trim_around_br([text, {"br", _, _} = br | rest]) when is_binary(text),
    do: [String.trim_trailing(text) | trim_around_br([br | rest])]

  defp trim_around_br([{"br", _, _} = br, text | rest]) when is_binary(text),
    do: [br | trim_around_br([String.trim_leading(text) | rest])]

  defp trim_around_br([node | rest]), do: [node | trim_around_br(rest)]
  defp trim_around_br([]), do: []

  # Trim whitespace and line breaks at the start and end of a block.
  defp trim_edges(nodes) do
    nodes
    |> Enum.reject(&(&1 == ""))
    |> drop_leading_blank()
    |> Enum.reverse()
    |> drop_leading_blank(:trailing)
    |> Enum.reverse()
  end

  defp drop_leading_blank(nodes, side \\ :leading)
  defp drop_leading_blank([{"br", _, _} | rest], side), do: drop_leading_blank(rest, side)

  defp drop_leading_blank([text | rest], side) when is_binary(text) do
    trimmed = if side == :leading, do: String.trim_leading(text), else: String.trim_trailing(text)
    if trimmed == "", do: drop_leading_blank(rest, side), else: [trimmed | rest]
  end

  defp drop_leading_blank(nodes, _side), do: nodes

  defp squash(text), do: String.replace(text, ~r/\s+/u, " ")

  defp squish(text),
    do: text |> String.replace(" ", " ") |> String.replace(~r/\s+/u, " ") |> String.trim()

  defp blank?(nodes) do
    Floki.text(nodes) |> String.trim() == "" and Floki.find(nodes, "img") == []
  end

  # -- Links ------------------------------------------------------------------

  defp map_links(nodes, resolve) do
    Enum.map(nodes, fn
      {"a", attrs, kids} ->
        attrs =
          Enum.map(attrs, fn
            {"href", href} -> {"href", resolve.(href)}
            a -> a
          end)

        {"a", attrs, map_links(kids, resolve)}

      {tag, attrs, kids} ->
        {tag, attrs, map_links(kids, resolve)}

      text ->
        text
    end)
  end

  # -- Rendering --------------------------------------------------------------

  @doc false
  def render(nodes), do: Enum.map_join(nodes, "\n", &render_block(&1, 0))

  defp render_block({tag, attrs, kids}, depth) do
    indent = String.duplicate("  ", depth)

    if Enum.any?(kids, &block?/1) do
      inner =
        kids
        |> Enum.chunk_by(&block?/1)
        |> Enum.flat_map(fn [first | _] = run ->
          if block?(first),
            do: Enum.map(run, &render_block(&1, depth + 1)),
            else: [indent <> "  " <> String.trim(render_inline(run))]
        end)
        |> Enum.reject(&(String.trim(&1) == ""))

      Enum.join([indent <> open_tag(tag, attrs) | inner] ++ [indent <> "</#{tag}>"], "\n")
    else
      indent <> render_inline([{tag, attrs, kids}])
    end
  end

  defp render_block(text, depth), do: String.duplicate("  ", depth) <> escape(text)

  defp render_inline(nodes) do
    Enum.map_join(nodes, fn
      {tag, attrs, _} when tag in @void_tags -> open_tag(tag, attrs)
      {tag, attrs, kids} -> open_tag(tag, attrs) <> render_inline(kids) <> "</#{tag}>"
      text -> escape(text)
    end)
  end

  defp open_tag(tag, attrs) do
    "<" <> tag <> Enum.map_join(attrs, fn {k, v} -> ~s( #{k}="#{escape_attr(v)}") end) <> ">"
  end

  defp escape(text),
    do:
      text
      |> String.replace("&", "&amp;")
      |> String.replace("<", "&lt;")
      |> String.replace(">", "&gt;")

  defp escape_attr(text),
    do: text |> String.replace("&", "&amp;") |> String.replace("\"", "&quot;")

  # -- Helpers ----------------------------------------------------------------

  defp classes(el), do: el |> Floki.attribute("class") |> Enum.flat_map(&String.split/1)
  defp attr(nil, _name), do: nil
  defp attr(el, name), do: el |> Floki.attribute(name) |> List.first()

  defp attr_value(attrs, name) do
    case List.keyfind(attrs, name, 0) do
      {^name, value} -> value
      nil -> ""
    end
  end
end

defmodule NewsletterCleaner.Links do
  @moduledoc """
  Resolves Campaign Monitor click-tracking links to where they point, so the
  archive doesn't depend on the tracking service. Results are cached in a JSON
  file so re-runs don't hit the service again.
  """

  @doc "Returns a map of tracking link => destination for the links it could resolve."
  def resolve(urls, cache_path) do
    cache = load(cache_path)
    todo = urls |> Enum.uniq() |> Enum.reject(&Map.has_key?(cache, &1))

    if todo != [], do: IO.puts("|- Resolving #{length(todo)} tracking links")

    found =
      todo
      |> Task.async_stream(&{&1, follow(&1)},
        max_concurrency: 8,
        timeout: 60_000,
        on_timeout: :kill_task
      )
      |> Enum.flat_map(fn
        {:ok, {url, dest}} when is_binary(dest) -> [{url, dest}]
        _ -> []
      end)
      |> Map.new()

    failed = length(todo) - map_size(found)

    if failed > 0,
      do: IO.puts("|- #{failed} tracking links could not be resolved and were kept as-is")

    cache = Map.merge(cache, found)
    if found != %{}, do: File.write!(cache_path, JSON.encode!(cache))
    cache
  end

  defp follow(url) do
    case Req.get(url, redirect: false, retry: :transient, max_retries: 2, receive_timeout: 20_000) do
      {:ok, %{status: status} = resp} when status in 300..399 ->
        resp |> Req.Response.get_header("location") |> List.first()

      _ ->
        nil
    end
  end

  defp load(path) do
    case File.read(path) do
      {:ok, json} -> JSON.decode!(json)
      {:error, _} -> %{}
    end
  end
end
