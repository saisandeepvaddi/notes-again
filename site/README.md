# Notes Again website

Static public site for notesagain.com: plain HTML and CSS with small scripts: `copy.js` copies the AI prompts, `score.js` draws the review staff on the home page and `download.js` highlights the visitor's operating system. No build step, no external requests.

## Preview

```sh
python3 -m http.server -d site 8400
```

Open <http://localhost:8400>.

## Deploy to Cloudflare Pages

Create a Pages project from this repository with these settings:

- Build command: none
- Build output directory: `site`
- Custom domain: `notesagain.com`

`_redirects` serves the Firefox add-on's update list at `/firefox/updates.json`. Installed add-ons rely on that address, so keep it.

Links are root-relative, so serve the site from the domain root.

Fonts (Besley and Figtree, OFL) are in `fonts/`. Screenshots in `img/` are the real app with made-up demo notes; retake them when the interface changes.

AI prompts are written into the pages; `llms.txt` links the repository docs. Update both when install steps or doc paths change.
