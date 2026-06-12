/**
 * Funny denial messages shown when a member tries to touch someone else's data.
 */
export const deniedQuotes = [
  "Bro, boundaries. This task belongs to someone else. Back off.",
  "Are you a stalker? This isn't yours. Move along.",
  "FBI open up! Just kidding, but seriously -- hands off other people's work.",
  "Hold up. This belongs to a colleague. Shall I call HR?",
  "Nice try, hacker. This task has a different owner. Access denied.",
  "Plot twist: you don't own this. Go finish your own tasks first.",
  "Whoa there cowboy. That's not your rodeo. Stick to your own tasks.",
  "This task is someone else's problem. Lucky you, right? Now go do yours.",
  "Unauthorized modification detected. Your manager has been notified. Just kidding. But don't do it again.",
  "Nope. Not yours. Try your own task list -- I hear it's lonely over there.",
];

export function randomDenied(): string {
  return deniedQuotes[Math.floor(Math.random() * deniedQuotes.length)];
}
