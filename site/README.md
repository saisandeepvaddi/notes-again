# Notes Again website

Static public site for notesagain.com: plain HTML and CSS with two small scripts: `score.js` draws the review staff on the home page and `download.js` highlights the visitor's operating system. No build step, no external requests.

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

Links are root-relative, so serve the site from the domain root.

Fonts (Besley and Figtree, OFL) are in `fonts/`. Screenshots in `img/` are the real app with made-up demo notes; retake them when the interface changes.

Fonts (Besley and Figtree, OFL) are in `fonts/`. Screenshots in `img/` are the real app with made-up demo notes; retake them when the interface changes.

Fonts (Besley and Figtree, OFL) are in `fonts/`. Screenshots in `img/` are the real app with made-up demo notes; retake them when the interface changes.
