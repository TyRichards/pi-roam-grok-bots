# Bots

Turns the coding sidebar into a roster of bots: pinned bots, sections, characterful avatars, live status and a dark bubble-chat look, over ordinary Pi Roam sessions.

![The sidebar with a pinned bot and two sections](docs/desktop.png)

![A bot's panel beside its chat, a routine having just run](docs/panel.png)

| Collapsed | On a phone |
| --- | --- |
| ![The collapsed sidebar](docs/collapsed.png) | ![A chat and the drawer on a phone](docs/phone.png) |

## Install
Needs [Pi Roam](https://pi.dev/roam) 1.12 or newer.

```sh
git clone https://github.com/TyRichards/pi-roam-grok-bots.git
pi-roam plugin install ./pi-roam-grok-bots
```

Pi Roam runs the plugin from that folder, so keep it. To update: `git pull`, then `pi-roam apply`. There is nothing to build and there are no packages to install.

The bots it offers to create are `STARTERS` in `contract.ts`: change their names, colors and shapes there first if you want others.

## Use
- **Create my bots** in the sidebar makes Chief, Tremolo, Money, Paradox, Mission, Ebay and Family with blank instructions, on the model shown there. **+** makes one more.
- Right-click a bot to pin or unpin it, move it to another section or edit it. Dragging works too: a bot to any place in any section, a section by its name.
- A section is a name on a bot: type a new one in the editor to make it. It goes away with its last bot. Click a section's name to fold it, double-click (or F2) to rename it.
- The pill above a chat shows or hides its bot's panel.
- Press **Alt+Up** or **Alt+Down** to step through every visible bot and chat session in the sidebar.
- Hover a bot's reply bubble to reveal **Emoji** (`👍 ❤️ 😂 😮 😢 🙏`), **Reply** (quotes the bubble in a bar at the top of the message box), and **More** (`Copy`, `Copy request ID`, `Read aloud`).
- Type `@` in any chat to mention another bot (with its avatar and section) or a session in any project (with its project name); clicking a sent chip opens it, and the receiving bot gets its session id and path when it has a role there.

- A bot can make another: it makes the session, then asks for its avatar, section and pin with `trr__bots__card__look`. Looks are your own marks, so your open sidebar carries the wish out, once; what you change afterwards stays.
- Ask a bot for a file and it can put a big Download button in the chat (`trr__bots__card__download`). It saves on the device you are using.

## A bot's panel
It stands beside the chat from 1100 px of window on, over the chat below that, and is a sheet on a phone.
- **Avatar**: press the face to pick one of 15 shapes and 11 colors. The bot's answers take the color too. **Reset** goes back to how it was when you opened the picker.
- **About**: a note on what the bot is for. It is yours alone and the bot never reads it.
- **Tasks**: the few big things the bot is on, each with a box to check and, if you like, progress ("5 / 42") and a link a press opens. Drag them into order; done ones fold away. The bot has tools for its own list (`trr__bots__tasks__list`, `add`, `update`, `complete`), and what it changes shows at once. Deleting and reordering are yours.
- **Routines**: prompts sent to the bot on a schedule, on the days and at the time you pick or every hour, each with a switch. Press one to change it, run it now or delete it.
- The gear opens Bot settings: name, section, pin, instructions, **Allow others to edit** (for the bot's creator), Remove from bots. Only the original creator can edit a bot's name, avatar, description (About), and instructions unless they turn on **Allow others to edit** (or for existing bots, the session's Admin claims ownership).

A routine's prompt lands in the bot's own chat and starts it like a message, using its model as any message does. Times follow the time zone of the browser that made it. Pi has to be running: a time missed by up to 6 hours runs once when Pi is back, an older one is skipped. It runs only while whoever set it last may write in that chat, and not while the bot is archived. Schedules only: no webhooks.

## Projects
Pi Roam's own projects, in a group above Other chats: each a folder holding its chats, which start in its folder on disk. **+** makes one; a project's right-click menu has the rest (new chat in it, rename, share, archive), and a chat's **Move…** puts it in one. Regular chats in Projects and Other chats carry a color-coded rounded square (set via **Color** in the chat's `⋯` or right-click menu, using the 11 bot colors) and stay accessible as colored squares when the sidebar is collapsed.

## Chat text size
Your settings (your name at the foot of the sidebar), Preferences, Bots: Small (14 px), Like Grok (15 px, the default), Pi's own (16 px) or Large (18 px). It sizes messages and the box you write in, for you on every device.

## Model providers on and off
Settings lists every model provider with a switch. Off moves the provider into a project named "Switched-off providers" (kept out of the sidebar), so no other chat is offered its models or gets its sign-in; its id, sign-in and settings stay with it. On moves it back. A press on the row opens the provider's settings.

Turning this plugin off doesn't turn providers back on: switch them on first, or use Move… on them in that project.

## In a small window
Beside a tiled window the sidebar stays: it narrows as the chat needs the room (down to 240 px), and below 640 px it folds to the bots' faces by itself. With room again it opens, unless you had folded it. Only below 480 px does it become the phone's drawer.

Pi Roam itself turns into a phone at 768 px and has no setting for it, so the plugin moves that breakpoint for the whole page (`breakpoint.ts`). Through Radius it is the same, below the bar Radius keeps at the top.

## On a phone
The menu button, the open bot and **Invite** (Share) float over the chat; a tap on the bot opens its panel, and ⋯ holds the chat's other views (files, terminals, changes, documents). Opened through Radius, whose bar stays on top, they float just below it, the menu button too. The drawer pushes the chat aside rather than covering it. In the drawer, the button beside + shows unread bots only; press and hold a bot for its menu.

## Off and on
Everything is in this one plugin. Turned off on the Plugins page, Pi Roam's own sidebar, colors and theme come back and the bots are plain sessions. Turned on again, the bots are as they were: looks are the person's own marks on their sessions. Routines don't run while it is off.

## Good to know
- It keeps the page dark while on, whatever the Theme setting says. With the Omarchy theme plugin on, that theme's colors win.
- "Remove from bots" keeps the session and its chat.
- The look hangs on Pi Roam's data attributes (`look.module.css`); an update may change some, and that part then falls back to the stock look.

## Work on it
`npm install --ignore-scripts`, then `npm run check` and `npm test` (Node 26.15.1 or newer, and Chrome or Chromium). `BOTS_SHOTS=/some/folder npm test` keeps screenshots.

## License
[MIT](LICENSE); the Geist font in `fonts/` is under the [SIL Open Font License](fonts/OFL.txt). An independent project, not made or endorsed by Earendil or xAI. The avatars are redrawn in the style of Grok's bots.
