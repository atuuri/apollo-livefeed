# apollo-livefeed

A project for experimenting with AI-assisted development and providing test 
data for another project (https://github.com/atuuri/user-reactions-widget). 
The code here was written by Claude in Claude Code sessions, working from a 
spec and from feedback.

It is the web UI of **Apollo Live Feed**
([apollolivefeed.com](https://apollolivefeed.com)): the Apollo program from
Kennedy's challenge on 25 May 1961 to the Apollo 11 splashdown on 24 July
1969, replayed as a live text feed. The whole run plays in one week and
starts again every Monday 00:00 UTC. Everyone sees the same moment.

This repository is a showcase, not a kit for running the site. It holds
the page only: a static TypeScript app built with Vite, tested with Vitest
and Playwright. **The feed data is not included.** The page receives a few
events at a time from the site's API while it plays, and the tests use
placeholder events (`npm test`). Comments that mention "the site's spec"
refer to a document kept with the data.

## Licence

Code: Apache-2.0 (see `LICENSE`). Fonts: SIL Open Font Licence, from the
`@fontsource` packages. No NASA insignia, logos or patches are used. Feed
data: not included, not licensed.
