## [Unreleased]

### Added
- Sidebar quick-action buttons (`trr.bots.actions`, `trr__bots__actions__list` / `trr__bots__actions__set`): configurable per-bot buttons shown above **Tasks** in a bot's panel that send a prompt into the chat when clicked.
- Creator-owned bot profiles (`trr.bots.profile`): a bot's name, avatar, description (About), and instructions (`AGENTS.md`) are controlled by the original user who created the bot unless they turn on **Allow others to edit** in Bot settings.
- Hovering a bot's reply bubble reveals **Emoji** (`👍 ❤️ 😂 😮 😢 🙏`), **Reply** (opens a quote bar at the top of the message box with `"Reply..."` and sends it as a quoted reply), and **More** (`Copy`, `Copy request ID`, `Read aloud`) to the right of the bubble.
- A big Download button for a file in the chat (`trr__bots__card__download`), which saves it on the device you are using.
- Regular chats in Projects and Other chats show a color-coded rounded square (set via **Color** in the chat's `⋯` or right-click menu, using the 11 Grok Bot colors) and remain accessible as colored rounded squares in the collapsed sidebar.
- **Alt+Up** / **Alt+Down** steps through every visible bot and chat session in the sidebar, wrapping around at the top and bottom.
- Mention bots (`trr.bots.bot`, with their avatars and sections) and sessions across projects (`trr.bots.session`, with their project name) using `@` in any chat; clicking a sent chip opens that bot or session, and the receiving agent gets its session id and path.
- Agents can make a session one of your bots and set its shape, color, section, pin and About (`trr__bots__card__look`).
- Markdown in the message box as you type: `- ` makes a bullet, `1. ` a number, `> ` a quote and `## ` a headline. A new line goes on with the list; one in an empty bullet ends it, and Backspace at a line's start takes its mark away. What is sent stays the Markdown.
- Tasks in a bot's panel: a short list with progress and links that you and the bot both keep.
- A four-lobe cloud among the avatars; the five-lobe one stays.
- Drag a section by its name to another place; a line shows where a dragged section or bot lands.
- A panel for the open bot: change its avatar, say what it is for (About), and give it routines, prompts sent on a schedule.
- Projects in a group of their own in the sidebar, with a button to make one.
- The chat's text size in your settings, Grok's 15 px unless you pick another.
- Geist, the free font nearest to Grok's, and Grok's smaller gaps between paragraphs.

### Changed
- Triangle avatars redrawn centered on their true centroid with softer, plumper proportions, matching resting tilt, and smoother eye placement and pointer-following animations.
- Other plugins' sidebar buttons (such as Secrets) now appear below Other chats / Archive instead of above Projects.
- On a phone: the menu button stands beside the bot's name through Radius too, the drawer pushes the chat aside, and its rows, buttons, star and unread marks are sized and colored as in Grok's app.
- The avatars' faces turn like a ball: still and tilted at rest, upright and looking at the pointer under it, looking about wide-eyed while the bot works. The triangle and the square are drawn anew.
- The message box is one slim row, its text between + and Send, until the text needs a second line; then the buttons go below it. In a bot's chat Send has the bot's color and the empty box says its name.
- A bot's answers are white on a deeper shade of its avatar's color, whatever the theme (gray for a white bot); other chats keep the plain bubble. No bubble has an outline.
- The icons in the message box are in quiet circles, Send in a bright one once there is something to send.
- The pill above a chat opens the panel; the editor is behind its gear.
- In a small window the sidebar stays beside the chat: it narrows with the window, folds to the bots' faces below 640 px and opens again with room. The phone's drawer starts at 480 px, not 768. The same through Radius.

## [0.1.0]

### Added
- The bots' sidebar with a pinned grid, sections, live status, a bot editor and a dark chat look.
- A switch for each model provider in Settings.
- Other plugins' sidebar buttons, and the colors of a theme such as Omarchy's.
- Collapsed, the sidebar is a strip of faces; "More unreads" jumps to a reply out of view; an odd pinned bot stands centered.
- On a phone: the menu button with an unread dot, the bot and Invite float over the chat, its views are behind "⋯", and the drawer lists every bot as one row.
