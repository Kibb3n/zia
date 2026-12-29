# AI sidebar

The chat beside the page began as [Zen AI Sidebar](https://github.com/Kibb3n/Zen-AI-Sidebar)
by Kibben (version 1.15.0), reworked for Zia. It keeps that mod's MIT licence
(`LICENSE`), and what it includes from others is listed in
`THIRD_PARTY_NOTICES.md`.

The idea for the sidebar, and the Apple Intelligence (AFM) code it grew from,
come from [Page Summary](https://github.com/Adam62342/summary-2) by
[Adam62342](https://github.com/Adam62342).

- `ai-sidebar.js`: built from the parts in `src/ai-sidebar/js`.
- `ai-sidebar.css`: built from the parts in `src/ai-sidebar/css`, drawn with
  Zia's colours, corners and glass.

Don't edit either here: change the parts and run `scripts/build.sh`.

Zia loads both only with "AI sidebar" (`zia.features.ai-sidebar`) on
(`src/js/28w-ai-sidebar.js`). Its settings and files keep Zen AI Sidebar's
names (`mod.dia-sidebar.*`, `dia-sidebar-*.json` in the profile), so models,
chats and memory carry over from it.
