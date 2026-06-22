This guide is in three parts:

1. **Setup** — one-time configuration. Follow once.
2. **Habits** — behaviors you build. Use every day.
3. **Recording workflow** — what happens before, during, and after a recording.

---

## Part 1 — Setup (one-time)

### Apps to install

1. Warp — terminal
2. Zen browser — used instead of Chrome because it has no top bar
3. Google Chrome
4. LocalSend — for sharing files in the office
5. Raycast — Spotlight replacement (we use its clipboard too)
6. ChatGPT app
7. Claude desktop app
8. Claude Code
9. Cursor
10. VS Code — used for showing code files and the file tree to illustrate structure (skills, agentic frameworks, etc.)
11. Screen Studio — recording

Install all of these. Keep your system on **dark mode** at all times. That's what we use in videos.

### Display & zoom

- Set the main display size **one step below the default** scaled resolution. This applies on both your Mac display and any 4K external.

Once the display is set, use these zoom levels per app:

- **Zen browser, documentation sites:** 125% (`⌘+` to zoom in, `⌘-` to zoom out)
- **Zen browser, non-documentation sites:** 150%
- **VS Code:** zoom in 2 levels (default + 2)
- **Warp:** zoom in 2 levels

Always show only the panes the viewer needs to see. If you're in VS Code and 5 files are open, only the one you're talking about should be visible.

### Hot corners

System Settings → Desktop & Dock → Hot Corners. Set:

- **Top-left:** —
- **Top-right:** —
- **Bottom-left:** Desktop
- **Bottom-right:** —

That's it. Nothing else.

### Dock — auto-hide, always

System Settings → Desktop & Dock → **Automatically hide and show the Dock**. Leave this on permanently. Not just during recording. Always.

### Wallpaper

Pick a solid dark wallpaper and keep it. The desktop briefly shows between cuts and should look the same across all producers.

### Screenshots

Two types of screenshots:

1. **General screenshots** (sending to people, sharing in chat): use keyboard shortcuts. Configured below.
2. **B-roll screenshots for video:** use Raycast — open Raycast (`⌘Space`), type "screenshot", select **Capture Selected Window**.

### Configure the screenshot tool first

Open the Screenshot menu by typing screenshot in Raycast. Click **Options**.

- **Save to: Desktop** (not anywhere else)
- **Show Floating Thumbnail: untick it**

This has to be done before changing the shortcut, because the screenshot tool needs to know where to save and not show the floating preview.

### Then change the shortcut

System Settings → Keyboard → Keyboard Shortcuts → **Screenshots**.

- Set **Copy picture of selected area to the clipboard** to `⌘/`.

### Spotlight → Raycast swap (in this exact order)

1. **Install Raycast and confirm it works on its default `⌥Space`.** Safety check — don't kill Spotlight before you know Raycast is alive.
2. **Disable Spotlight's `⌘Space` binding.** System Settings → Keyboard → Keyboard Shortcuts → **Spotlight** → untick "Show Spotlight search".
3. **In Raycast, change the hotkey to `⌘Space`.** Open Raycast, press `⌘,` to open Settings. Set:
   - Launch Raycast at login: **on**
   - Raycast Hotkey: `⌘Space`
   - Show Raycast in menu bar: **off**

### Raycast clipboard history

Open Raycast Settings (`⌘,`), top menu bar → **Extensions** → search "clip".
You'll see three items under Clipboard History. Set:

- **Clipboard History** hotkey: `⌘⌥C`

### Caps Lock

We don't disable it in settings. We just never use it. See the Habits section.

### Finder adjustments

Open Finder. In the View menu, make sure these are **shown** (not hidden):

- Toolbar
- Path Bar
- Status Bar

The menu shows "Hide X" when X is already visible, and "Show X" when it's hidden. If you see "Show Toolbar / Show Path Bar / Show Status Bar", click each. If they already say "Hide", they're on — leave them alone.

### Add to Finder sidebar favorites

In the path bar at the bottom of Finder, navigate to **Macintosh HD → Users**. Find the folder with your username:

- **Drag your username folder** into the Favorites sidebar on the left.
- Open the username folder, find **Developer**, **drag that** into Favorites too.

(The Developer folder is created in the next step.)

### Developer folder

Open Warp:

```
mkdir ~/Developer && cd ~/Developer
```

This is where all project work goes. Clone open-source tools here, create demo projects here.

### Per-app config

**VS Code:**

- Theme: **Dark 2026 (Default Dark)**. How to set: hover **Code** menu → **Settings** → **Themes** → **Color Theme** → select Dark 2026.
- Zoom: +2 from default.

**Warp:**

- **Vertical tab layout: on.**
- **Warp Agent: off.**
- Zoom: 2 levels in.

**Zen browser:**

- Documentation sites: 125% zoom.
- Other sites: 150% zoom.

---

## Part 2 — Habits to develop

These aren't settings. They're muscle memory. Build them now.

- **⌘Tab for app switching.** Never use the mouse to switch apps. Hard rule. Mouse switching gives the editor more work.
- **⌘Space for opening apps and searching.** That's Raycast.
- **⌘⌥C for clipboard history.** Use it instead of scrolling back.
- **General screenshots → keyboard shortcuts. B-roll screenshots → Raycast.** Don't mix them.
- **Caps Lock is never used.** If you need capitals, hold **Shift**. Two reasons:
  - When Caps Lock is on, the macOS cursor shows a blue indicator. That blue mark cannot appear in the video.
  - Standard typing rule — Shift for capitals.
- **Demo / burner accounts only.** When showing Gmail, Slack, Notion, Discord, or anything similar, never use personal accounts. Use a dedicated demo account per service.

Spend time learning macOS shortcuts in general. The faster you are on the keyboard, the faster recording goes.

---

## Part 3 — Recording workflow

### Before you record

- **Do Not Disturb: on.** A Slack ping or macOS notification mid-recording is a re-shoot.
- Dock is already hidden (from setup).
- Demo accounts logged in if you're showing those apps.

### Naming the Screen Studio recording

Screen Studio gives recordings a random name. Rename it before you record:

1. Open Screen Studio. The current project name is at the top of the window, followed by `.screenstudio`.
2. Click the name, then double-click to edit.
3. Type the new name. **Use the section name from the script** (or the name of the comment on the line you're recording for). The editor needs this to match.
4. Press Enter. The window blinks — that confirms the new name is saved.

### Finding your recordings

You don't render in Screen Studio. You just save and send the files to whoever is rendering.
To find your saved files:

- Screen Studio → **File** → **Show project in Finder** (not "Open project").
- This opens: `/Users/<your-username>/Screen Studio Projects/<recording-name>.screenstudio`

To get this folder to exist in the first place, you need to have made at least one recording.

### Sending clips for rendering

1. In Finder, hold `⌘` and click each clip you want to send. This selects multiple.
2. Right-click → **Compress**. You'll get a file called `Archive.zip`.
3. Double-click the zip name to rename it. Use the **video title** as the name.
4. Send the renamed zip via **LocalSend**.

**Who you send it to:** ask the head producer. The person rendering changes between videos, so don't assume.
