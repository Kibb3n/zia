<!--
  Images live on the readme-images branch; docs/readme-images.md lists every slot.
  A slot still waiting for its image is an IMAGE comment: drop the file in and swap
  the comment for the image.
-->

<div align="center">

<!-- IMAGE logo.svg: the Zia mark, about 96px tall, readable on dark and light -->

# Zia

**Zen, made better.**

A [Sine](https://github.com/CosmoCreeper/Sine) mod that reshapes Zen Browser from the frame in. 

[Install](#install) · [Highlights](#highlights) · [Settings](#settings) · [Good to know](#good-to-know) · [Changelog](CHANGELOG.md)

</div>

> [!IMPORTANT]
> This is a fork of [Zia by z1n-k](https://github.com/z1n-k/zia), which ended with v2.122.28. It adds an [AI sidebar](#chat-with-the-page) and carries on with fixes from there.

![Zia](https://raw.githubusercontent.com/z1n-k/zia/readme-images/hero.webp)

## Install

1. Install [Sine](https://github.com/CosmoCreeper/Sine).
2. In Zen, open **Settings → Sine Mods**, and in Sine's settings turn on **installing JS from unofficial sources**.
3. Paste `Kibb3n/zia` into the box under the marketplace, then restart Zen.

Zia works with all three of Zen's layouts: **Sidebar and Top Toolbar**, **Only Sidebar** and **Collapsed Sidebar**. If Zia doesn't load, open `about:support` and click **Clear startup cache**.

> [!TIP]
> Space and folder icons carry much of the look. [Watch how to set them up](https://vimeo.com/1228144298).

## Highlights

### One card, in the site's colour

The page and its toolbar are one rounded card. The toolbar takes the colour of the site you're on.

<p>
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/toolbar-light.webp" alt="The toolbar on a light page" width="49%">
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/toolbar-dark.webp" alt="The toolbar on a dark page" width="49%">
</p>

<!-- IMAGE nav-buttons.gif (800×200, ~4s loop): back, forward and reload animating -->

<details>
<summary>Colour and toolbar</summary>

- The colour follows the page as you scroll, and each site's is remembered.
- Prefer another colour for a site? Right-click the toolbar, choose **Toolbar Color for This Site…** and click any part of the page.
- Back, forward and reload are animated.
- Right-click an extension's button to give it one of Zia's icons or your own SVG.

</details>

### A quieter address bar

Short rows, one size of text, nothing extra. It sits at the top or the bottom, centred if you like.

<!-- IMAGE address-bar.webp (1600×900): the pop-up open, typing an address -->

<details>
<summary>Address bar details</summary>

- The address reads as `domain / title`.
- As you type an address, the site's icon replaces the magnifying glass.
- Open tabs are marked **Switch to tab**.
- A paperclip copies the page's link.
- The list is short, as Dia's is: up to six suggestions, each just its title, with a bar under them. **Longer pop-up list** in Settings gives you up to ten, each with its address.
- As you type, your search engine's suggestions come under the search, then pages you've been to. For that it's sent what you type, though never from a private window. **Search suggestions** in Settings turns them off.
- With nothing typed, it's where you were: the tabs you used last, in any space, then pages you've been to that aren't open now.
- **Chat**, the last row under what you type, asks the AI in a tab of its own (⌃⌘⏎, or Ctrl+Alt+Enter).
- ⇧⌘⏎ (Ctrl+Shift+Enter) searches for what you typed, whichever row is picked. The rows show their keys.
- The bar's buttons follow what you're doing. With nothing typed: start a chat, reopen what you closed last, start a split, or see your history. With words typed: go straight to the **Top result** (found by DuckDuckGo, whichever search engine you use), ask the AI sidebar about the page you're on (**This site**), search YouTube, start a chat, or look for pictures or maps, as many as fit. With a page picked: open it beside this one or in a private window, or copy its link. The last button says what Return will do.
- Those buttons have keys too: ⌃⌘ and a letter on a Mac, Alt and a letter on Windows and Linux. R reopens, S splits or opens beside, H is your history, T the top result, A asks about this site, Y is YouTube, I images, M maps, P a private window and C copies the link. Chat is ⌃⌘⏎ (Ctrl+Alt+Enter) with nothing typed as well. The buttons show their keys when there's room. When there isn't, hold ⌃⌘ (Alt) and each icon turns into its letter.
- ⌃⌘1 to ⌃⌘6 (Alt+1 to Alt+6) open the list's rows, counted from the top, as Return would. Hold ⌃⌘ (Alt) to see their numbers.

</details>

### The sidebar, refined

Essentials become tiles, a space's colour carries through, and folders get colours, covers and a gentle spring.

<p>
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/sidebar.png" alt="Essentials and folders in the sidebar" width="49%">
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/space-colour.png" alt="A coloured space carried through the sidebar" width="49%">
</p>

<!-- IMAGE tab-drag.gif (600×900, ~5s): a tab dragged into a folder, then onto the essentials, where it becomes a tile -->

<details>
<summary>Tabs and spaces</summary>

- Drag a tab and the rows slide aside for it; over the essentials it becomes a tile. Drag several at once and the rest follow in a stack.
- Hover a tab for a card with a picture of the page, its title and a few actions. Tabs asleep keep their last picture.
- Hold **Cmd** (**Ctrl** on Windows and Linux) to number your tabs, type a number and let go to go there. Settings can make it **Option** (**Alt**) instead.
- **Cmd/Ctrl+Z** reopens what you just closed, folders and splits included.
- Space icons at the foot of the sidebar can shrink to dots, each showing as you point at it.

<img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/tab-numbers.webp" alt="Holding Cmd: each essential and tab shows its number" width="360">

</details>

<details>
<summary>Folders</summary>

- A glass folder in the folder's colour, holding a sheet for each tab inside.
- Give it a colour from its right-click menu, or an icon to show on its front.
- **Bookmark Folder** in its right-click menu saves it whole, subfolders included.

<p>
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/folder-icon-tinted.png" alt="A tinted folder, open, its sheets fanned out" width="49%">
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/folder-icon-empty.png" alt="An empty folder with its Drag tabs here slot" width="49%">
</p>

</details>

<details>
<summary>Icons</summary>

5,166 [Tabler](https://tabler.io/icons) icons for folders and spaces, with a search that knows their tags, or an SVG of your own.

<img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/icon-picker.png" alt="The icon picker" width="360">

</details>

<details>
<summary>Glance</summary>

Zen's link preview gets its own look: a card that springs from an essential, or a small picture of the page tucked under its tab. Optionally, a glance opens with a genie effect, growing out of the link.

Links can open in Glance as you click them: every link, or only links to other sites. Shift+click opens a new tab instead.

<p>
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/glance-essential.png" alt="A glance card from an essential" width="49%">
  <img src="https://raw.githubusercontent.com/z1n-k/zia/readme-images/glance-tab-picture.png" alt="A glanced page tucked under its tab" width="49%">
</p>

</details>

### Frosted where it floats

The compact sidebar, hover cards and address pop-up are frosted, the page blurred behind them. Over a playing video they turn solid, which keeps the video's colours; **Blur over video** keeps the glass. The sidebar can let your desktop show through, too.

![The compact sidebar as frosted glass over a photo](https://raw.githubusercontent.com/z1n-k/zia/readme-images/glass-compact-sidebar.webp)

### Split view, by dragging

Drag a tab over the page and drop cards rise either side. Each site gets its own toolbar.

![Dragging a tab into a split](https://raw.githubusercontent.com/z1n-k/zia/readme-images/split-drag.png)

### Music, in its colours

A player card with the artwork and a soft glow in its colours, and sound bars on playing tabs.

![The music player card](https://raw.githubusercontent.com/z1n-k/zia/readme-images/music-card.png)

### Picture-in-picture, out of the way

Just the video until you hover. Move it with two fingers on the trackpad, no click needed. Throw it at a side of the screen, or right-click it, to tuck it away. Tucked, it can peek out in full as you point at it, and a playing video pops out as you minimise its window or swipe to another desktop, or, if you like, as you leave its tab.

![Picture-in-picture with its controls](https://raw.githubusercontent.com/z1n-k/zia/readme-images/pip-controls.webp)

<!-- IMAGE pip-tuck.gif (1200×700, ~5s): the window thrown at the edge, tucking, then pulled back out -->

### Four videos, one tab

Right-click a video and choose **Add to Multiview**. Up to four videos or live streams share one tab.

![Multiview with four videos](https://raw.githubusercontent.com/z1n-k/zia/readme-images/multiview-wall.webp)

### Easels

A whiteboard in a tab, after Arc's. Press the squiggle on the line under your pinned tabs, by **Clear**, or **Ctrl+Shift+E** on a Mac (**Alt+Shift+E** on Windows and Linux). Write, draw, add shapes and arrows, and paste or drop in pictures and links. The address of a picture becomes the picture, and another easel's link becomes a card that opens it.

An easel takes its space's colour, a little darker. The palette button has other themes, a colour of your own, and a grid, dots or lines to draw on. The **Style** button beside what you pick sets colours, fills, hand-drawn edges, line ends and text. Arrows stick to the shapes you draw them between. Pick several things to align, group or rotate them, scroll any way you like, and press **?** for the shortcuts.

In a text, type `- ` for bullets, `1. ` for numbers or `[] ` for a to-do, and click a to-do's box to tick it. **Tab** moves an item in, **Shift+Tab** back out. **List** in the Style panel does the same for a text you've already written.

Double-click a shape or an arrow to write in it, or press **N** for a sticky note. **Cmd/Ctrl+B** makes words bold and **Cmd/Ctrl+K** makes them a link. Double-click a picture to crop it.

Take a screenshot with Zen's own tool and press **Easel** to put it on one. A piece of a website can be shown live there instead of as a picture: press ▶ on it.

Your easels are in the Library, under **Easels**, and in the address bar: type a name, something written on one, or "easel" for the latest. They're kept in your Zen profile, on your computer. To keep a copy elsewhere or send one to someone, right-click it for **Export as Easel File**, or right-click the easel button for **Back Up All Easels** and **Open Easel File**.

### Chat with the page

Press **Cmd/Ctrl+E**, or the button in the address bar, and an AI sidebar opens beside the page. Ask about it, summarize it, or drag in tabs, files and selected text. It works with Gemini, Claude, ChatGPT, DeepSeek, Ollama, any OpenAI-compatible server, and Apple Intelligence on a Mac.

Ask for pictures ("show me pictures of a red panda") and they're in the answer. With web search on, they also come by themselves with recipes, films, places, animals and people. If a model fails or stops partway, you're offered another to carry on with.

For a question that isn't about a page, type it in the address bar and pick **Chat**. The chat opens in a tab of its own and searches the web, with its sources under each answer. The **Web** button turns searching off for that chat. It uses the sidebar's models, history, Skills and memory. Behind it are your space's gradient and grain, a little lighter in light mode and a little darker in dark mode; **Chat tab background** keeps them one or the other, or plain.

Your chats, the sidebar's too, are in the Library under **Chats**. Search them by name, site or anything said in them, and right-click one to rename or delete it. A chat is deleted a week after its last message; turn off **Delete chats after a week** to keep them.

<details>
<summary>Setting it up</summary>

- A short guide helps you choose a model the first time you open it. Add more, or switch, from the model's icon at its top.
- Your questions, and whatever is attached to them, go to the model you chose. With Apple Intelligence or Ollama they stay on your computer. For pictures, the name of what to show goes to Wikipedia (or Brave or SearXNG, if you search with those): only when you ask for some or web search is on, and never with **Pictures in answers** off. When a page's text isn't enough, the model also gets a screenshot of what's in view. Zia forgets it after 10 minutes, but a cloud model's maker keeps what it's sent by its own rules. It's never taken in private windows or on bank, health, mail, sign-in or checkout pages; **Look at the page** turns it off. The sidebar only searches the web when you press the globe, unless you change **Web search**. A chat from the address bar searches from the start, until you press **Web**. A model on your computer is also told which search or page led you to this one; **How you got here** turns that off, or gives it to any model.
- **Apple Intelligence** is built into macOS 27: run `sudo fm license` in Terminal once and accept Apple's terms. On macOS 26 it goes through [AFM Server](https://github.com/Techopolis/afm-server/releases): move it to Applications, open it once, and add it under **System Settings → General → Login Items** so it's always there. Zia won't open it for you unless you turn on **Open AFM Server for me**.
- **Private Cloud Compute**, off to begin with, adds Apple's larger model to the list on macOS 27. What you ask it goes to Apple's servers. Apple only allows it from Terminal, so the first question gives you a line to paste there. After that, Zia opens a hidden Terminal window when you ask this model something, and it closes 10 minutes after your last question or when you quit Zen. Apple's terms for its `fm` tool limit using its models from other software: read them, and decide whether it's for you.
- It began as [Zen AI Sidebar](https://github.com/Kibb3n/Zen-AI-Sidebar), and picks up that mod's models, chats and memory. You can remove that mod: with both installed, Zia's is the one that runs.
- The idea for the sidebar, and the Apple Intelligence (AFM) code it grew from, come from [Page Summary](https://github.com/Adam62342/summary-2) by [Adam62342](https://github.com/Adam62342). Thank you.

</details>

### And more

- **Bookmarks and History** as a second sidebar beside the page.
- **The Library** drawn the way Zia draws the sidebar. History, Downloads and Boosts are in single lines, with long days folded; **Longer Library lists** in Settings shows everything. In a search, the arrows and Return open what's found.
- **Better boosts**: a boost changes a site's own colours, not just a tint over them. Drag the dots on its colour pad or pick one of 12 palettes, then fonts, spacing, corners, size, pictures and code, in a panel beside the page. **Zap**, there and in the site panel, hides any part of a page with a click. Turn off **Better boosts** for Zen's.
- **The site panel** with reader view along its top. Press **Extensions** to fold them away.
- **PDFs** in Firefox's own viewer, with round buttons and your space's gradient and grain. Option-click (Alt) its **⋮** for page tools: split, delete, reverse, number or watermark pages, add other PDFs, or save as pictures, text or a smaller copy.
- **Smart folders:** a model on your machine names new folders and picks their icons.
- **Download names:** finished downloads renamed by AI, with an undo.

## Settings

Open **Zia Settings** from the **⋯** menu, or with the settings button beside Zia in **Settings → Sine Mods**. Almost everything can be switched off.

<details>
<summary>Every setting and its default</summary>

| Setting | Default |
| --- | --- |
| **Look** | — |
| Site-coloured toolbar | On |
| Accent-coloured loading bar | Off |
| Hide selected-tab glow | Off |
| Site-tinted glow | Off |
| Dim asleep tabs | Off |
| Hide pinned-tab slash | Off |
| Glass | Off |
| Blur over video | Off |
| Zia page corners | On |
| Edge-to-edge page | Off |
| Ultra effects | On |
| **Tabs and essentials** | — |
| Hover cards | On |
| See-through hover cards | On |
| Page pictures | On |
| Folder-coloured cards | Off |
| Sound bars | On |
| Always animate sound bars | Off |
| Tab numbers | On |
| Always show tab numbers | Off |
| Typed number colour | Zia blue |
| Cmd/Ctrl+Z reopens tabs | On |
| Glance thumbnails | On |
| Links open in Glance | Off |
| Narrower essentials | On |
| Two essentials per row | Off |
| Stretch the last essential | Off |
| Split essentials | On |
| **Sidebar and folders** | — |
| Sidebar text size | Default |
| Space name and icon | At the top of the sidebar |
| Space switcher as dots | Off |
| Delete button on folders | On |
| Springy folders | On |
| Folder colour on hover only | Off |
| Centred folder names | Off |
| Icon picker | On |
| Smart folder names | Off |
| Easels | On |
| Zia-style panels | On |
| Panels beside the page | On |
| Zen's Library look | Off |
| Longer Library lists | Off |
| See-through compact sidebar | On |
| Hide toolbar with sidebar out | Off |
| Toolbar over the page | Off |
| Hold Cmd/Ctrl for the sidebar | On |
| **Address bar and new tabs** | — |
| Zia address bar | On |
| Zia address pop-up | On |
| Longer pop-up list | Off |
| Search suggestions | On |
| See-through pop-up | On |
| Site-coloured pop-up | Off |
| Title only | Off |
| Full address | Off |
| Centred address | Off |
| Pop-up text from the left | Off |
| Centred address bar | Off |
| Address bar position: Sidebar, Top or Bottom | Where Zen has it |
| Zia find bar | On |
| Real new tabs | On |
| Search page in new tabs | On |
| New tabs start in the address bar | Off |
| **Page** | — |
| Swipe arrow | On |
| Split drop cards | On |
| Better boosts | On |
| Zia PDF viewer | On |
| Link previews | Off |
| Hide window buttons (Windows, Linux) | Off |
| Dimmed window buttons (Windows) | Off |
| ⋯ menu | On |
| **Media** | — |
| Music player card | On |
| Keep player with picture-in-picture | On |
| YouTube channel art | Off |
| No emoji in the player | On |
| Zia picture-in-picture controls | On |
| Move picture-in-picture with two fingers | On |
| Tuck picture-in-picture | On |
| Tuck into | The nearest side |
| Full peek | Off |
| Auto picture-in-picture | Off |
| Picture-in-picture when minimised | On |
| Picture-in-picture when you swipe away (macOS) | On |
| Multiview | On |
| Multiview icon colour | Zia blue |
| **AI sidebar** | — |
| AI sidebar | On |
| Summarize by itself | YouTube videos only |
| Attach the page | On |
| How you got here | Only models on this computer |
| Look at the page | On |
| Attach selected text | On |
| Send with Enter | On |
| Web search (in the sidebar) | Only with the globe on |
| Pictures in answers | On |
| Search method | Sidebar's own (best) |
| Search provider | Google |
| Brave Search API key | Empty |
| SearXNG address | Empty |
| Sidebar colours | Match my Zen space |
| Chat tab background | My space's, lighter in light mode and darker in dark |
| Chat text size | Medium |
| Button in the address bar | On |
| Memory | Off |
| Remember pages | On |
| Chat history | On |
| Delete chats after a week | On |
| **Apple Intelligence** (macOS) | — |
| Runs through | Automatic (best) |
| Open AFM Server for me | Off |
| Private Cloud Compute | Off |
| AFM Server address | `http://127.0.0.1:11435/v1` |
| AFM Server API key | Empty |
| **Download names** | — |
| Rename downloads with AI | Off |
| AI service | AI sidebar's models |
| Model | Same as the sidebar |
| The service's key, model and address | Per service |
| Renaming log | Off |
| **Install count** | — |
| Count this install | On |
| **Welcome tour** | — |
| Tour after updates | On |

</details>

<details>
<summary>Smart folders and download names</summary>

**Smart folders.** Set `browser.ml.enable` to `true` in `about:config`, restart Zen, then turn on **Smart folder names**. The first use downloads a model of about 25 MB. Nothing is sent anywhere.

**Download names.** Turn on **Rename downloads with AI**, and restart Zen. Names come from the AI sidebar's models: whichever it's using, or one you pick under **Model**. With Apple Intelligence, nothing leaves your Mac. You can also give renaming a service and key of its own under **AI service**. The model is told the page's address, and for a picture gets a small copy of it. Downloads from private windows are never sent.

</details>

<details>
<summary>Zen settings Zia changes</summary>

Mostly as defaults, so a value you set yourself in `about:config` is kept. The exceptions are noted.

- `zen.widget.mac.mono-window-controls` → off, for macOS's own window buttons.
- `zen.urlbar.replace-newtab` → off, unless **Real new tabs** is off.
- `zen.splitView.enable-tab-drop` → off, unless **Split drop cards** is off.
- `browser.urlbar.trimHttps` → on, unless **Full address** is on.
- `browser.urlbar.untrimOnUserInteraction` → off at every start, and its `.featureGate` off, so the address isn't expanded as you click it.
- `browser.urlbar.suggest.calculator` and `browser.urlbar.unitConversion.enabled` → on.
- `browser.search.suggest.enabled` and `browser.urlbar.suggest.searches` → on, unless **Search suggestions** is off.
- `media.videocontrols.picture-in-picture.improved-video-controls.enabled` → on.
- `media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled` follows **Auto picture-in-picture**.
- `media.videocontrols.picture-in-picture.enable-when-occluded.enabled` is on by default while a window is minimised or on another desktop, with **Picture-in-picture when minimised** and **Picture-in-picture when you swipe away**.
- `zen.theme.acrylic-elements` → off, once, if you hadn't set it.

</details>

## Good to know

- Zia is tested on macOS, Windows and Linux, and looks its best in dark mode.
- **Install count:** once a day, Zia downloads a tiny file from the original Zia repository so GitHub can count how many use it. Nothing about you or your browsing is sent, and there's no ID. Turn it off with **Count this install** in Zia Settings.
- Other mods may conflict. If something looks off, turn them off and add them back one at a time.

<details>
<summary>Animations not moving?</summary>

Zia follows your system's reduced motion setting. To let Zen animate anyway, add a **Number** setting named `ui.prefersReducedMotion` in `about:config`, set it to `0` and restart Zen.

</details>

<details>
<summary>For developers</summary>

`zia.uc.js` and `chrome.css` are built from the parts in `src/js` and `src/css`, one file per feature, and the AI sidebar's two files in `ai-sidebar/` from `src/ai-sidebar`. Edit the parts, then run `scripts/build.sh`. `scripts/build.sh --check` runs on every push.

</details>
