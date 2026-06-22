## 1. Text B-Roll

Short text on screen. One or two words, maximum.

![Text B-Roll example](https://prod-files-secure.s3.us-west-2.amazonaws.com/7d39afa1-cc70-81b8-81fa-0003512892ea/0baed746-a5c6-4af6-b9f6-17f7a3facd2b/Level_1_.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=ASIAZI2LB4667WIDY23Q%2F20260622%2Fus-west-2%2Fs3%2Faws4_request&X-Amz-Date=20260622T134925Z&X-Amz-Expires=3600&X-Amz-Security-Token=IQoJb3JpZ2luX2VjED4aCXVzLXdlc3QtMiJHMEUCIQDJse0QFdX3MRWTt6ziiyUZL%2BWnxM5XgqAuR1jMpc0vMgIgEUYxqsttN1J5uTA4vZ2ouKmu6cFTPvbf8PsmDBwRaQIq%2FwMIBxAAGgw2Mzc0MjMxODM4MDUiDPKzgrFPq%2Be2Da7%2FYCrcA44YvGfv8g675P9hSL%2FVLYil%2BjPWbwzSDV2QxSdFPf7ZsBFquDqr9I%2B6tnCMEE2mf%2FLIRv11TJwSOuuqM4OuL%2BOKvLR6wJzNrm4ybV%2FoASMw%2FWkKDJf3M%2B3fz7nhBBXOeOwSHzfxkEgwWWEVI9wccSTu8o6LTfbxNNOWrPl8Vh3SDb4bZNrNSFUYCVWoIYwZKDXPYD2uW8uR6FRj5XnR1wd66iWt6DKBG7zu6XDMATuIci4sl3fA5rbj3kxynVYyN5sdzp%2F%2BZ9sA%2FQCluaX%2BGDsvIXEWpZfli4CWHk51c0zkU%2BWkJQbnquIBgbOGiWIAwuV82yUtKxQw7YaulHDx38Wf3KH4l%2FXFiI%2FUybN0uzYGqh3Fr9sMjEf6tD%2FThabu8%2BSf6PZ3IDLH255exWwKr7dt4qS2Bgrx%2FBuTkPJ1WVqdzWFiGE%2F4DGXut2EBSUKiFTrKx0I7YuE4lq5Bps%2FR7sH1anJx%2FqBezySDjtnkZ%2FRueFM3ahED20kAQjIDejIBfOiwrhngeX3SuyR84atJ5Yo2O16WuRK0Dmy0IilpZsunMUw7UplzqF1FOteLlhNpfZIvbqBjUN4w57Wyi5um%2FaNdWg13OYXw88VQDaOyP6PM9ocWDH%2F3mrh5BjYXMLD15NEGOqUBoCaj7YWqlZCwpmxdNxMaeze795GleRiFGLlyeQF6A%2BQNN2JLMLGt5TJ6eEi6I4f7WrqBZCqskbswa%2Bt%2BbStgcxn3fzpO98bsqWUPq%2BAei4pdnXLUJ%2FDoo%2Bn1X1UljQCB7HEY8%2Br9Pmk29h8mjRcLy163xiZeQkbfAI%2BddKeZuhR51uzn2%2BSZvqvM7a16iVw7cfhd2xWGPPMZFJkoELit3IQyEjlg&X-Amz-Signature=6a0fbee0a8231f0d1933de0b46db5e8c046da27c6c5b5b14fb738b8db00a05a0&X-Amz-SignedHeaders=host&x-amz-checksum-mode=ENABLED&x-id=GetObject)

- Mostly used for section transition or emphasizing some important point
- E.g. on the "the most important thing you need to do before writing a single prompt is planning" — so we can use the "text: Planning" b-roll here
- The text should be one or two words at maximum, the shorter the better
- But the shorter doesn't mean words like "No" as a text b-roll because that's too small. Instead we can use words like "Nope"
- The text b-roll spans 7-8 words at max
- Now even though the text can be of two words, the words itself shouldn't be that long
  - E.g. you can't use the word "Context Management" as a text b-roll, instead just use "context" or anything similar as a text b-roll
- When you add this b-roll as a comment ensure that the spellings are correct and the words are in title case
- Don't use it too frequently in the same section. Like one in a section is fine but too much text B-rolls are overdoing it.

---

## 2. Animation System B-Roll

Our HTML animations, screen-recorded over.

- Use it for
- Explaining architecture, flow, or how systems connect
- Anything abstract that needs a visual model
- Showing relationships between components
- Concepts that don't have a real-world screenshot equivalent
- In order to use it
  - Give the whole paragraph as context and add in the line to animate
  - Zoom the animation to 170% as well
  - Screen record and then hide the cursor
- The animation system contains multiple types of animations including Claude Code terminal animations, explanation style, macOS style for files and more. You can check out the animation styles from the videos
- There is no hard rule of animations not being back to back
- But make sure that there is not too much text on the animations (little text is okay of course but if the animation is 70% text, then it's not acceptable)

---

## 3. Docs B-Roll

Screenshots or screen recordings of any written/published source.

**Includes:**

- GitHub repos (READMEs, code, issues, releases)
- Official documentation pages
- Model/product announcements
- Blog posts, articles, tweets
- Changelogs and release notes
- If you're showing a doc, the viewer's eye needs a target within 1 second. Highlight, zoom, or crop. You have to guide the editor on which line to highlight from the docs
- The highlight on the docs can't be on long sentences at once. Try to keep the highlight words small
  - E.g. from the paragraph "Agent View gives you one place to manage all your Claude Code sessions. You can kick off new agents, send them to the background, and jump in only when Claude needs you — seeing at a glance which agents are waiting on you, which are still working, and which are done." and the vo talks about what agent view is, you can add highlight on "manage all your Claude Code sessions" instead of the whole sentence from the start
- No hard rule of not using back to back but you need to ensure that the highlights are added properly so that the viewer knows where to look, and ensure that the highlight syncs with the voice over

---

## 4. Clip B-Roll

Recorded screen clips of the actual workflow — Claude Code commands, terminal output, file edits, agent runs, browser interactions, etc.

- These include
  - Claude Code commands like init, mcp, compact, clear and more
  - Typing claude and dangerously skip permissions prompts
  - Good UI (visually good UIs) and Bad UI (the generic AI slop type and broken UI generated by Claude)
  - Claude calling mcp tools
  - Context window b-rolls (full, empty, bloated with mcp tools and all)
  - Planning mode
  - Compaction in process
  - Claude scrolling b-roll
  - Claude pulsating b-roll
  - Claude thinking
  - Claude consuming tokens
  - Claude subagents
  - Gemini cli, codex etc clips
  - Any website that you have built or literally anything that you think might support the voiceover
- Only make sure that the clips aren't used repetitively in the same video
